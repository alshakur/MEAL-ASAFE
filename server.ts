import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import type { NextFunction, Request, Response } from 'express';
import { getApp, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { GoogleGenAI } from '@google/genai';

type AnalysisFocus = 'executive' | 'risks' | 'audit';
type ProtectedRole = 'me' | 'direction';

interface ScryptHashRecord {
  saltHex: string;
  hashHex: string;
}

interface AuthTokenPayload {
  jti: string;
  role: ProtectedRole;
  iat: number;
  exp: number;
}

interface VerifiedUser {
  uid: string;
  email: string;
}

interface MealAnalysisPayload {
  projectName: string;
  projectCode: string;
  activeYear: number;
  focus: AnalysisFocus;
  summaryMetrics: {
    totalActivities: number;
    completedActivities: number;
    physicalRate: number;
    trackerRate: number;
    indicatorRate: number;
    measurableIndicators: number;
    totalIndicators: number;
    beneficiariesReached: number;
    beneficiariesPlanned: number;
    budgetPrevu: number;
    budgetExecute: number;
    budgetRate: number;
    completenessScore: number;
    qualityScore: number;
    anomaliesCount: number;
    incompleteFinancialCount: number;
    incompleteFinancialAmount: number;
    topAnomalies: string[];
  };
}

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function resolveFirebaseProjectId(): string {
  const fromEnv =
    process.env.FIREBASE_PROJECT_ID?.trim() ||
    process.env.VITE_FIREBASE_PROJECT_ID?.trim() ||
    process.env.GOOGLE_CLOUD_PROJECT?.trim();
  if (fromEnv) return fromEnv;

  const configPath = path.resolve(__dirname, 'firebase-applet-config.json');
  if (fs.existsSync(configPath)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(configPath, 'utf-8')) as {
        projectId?: string;
      };
      if (parsed.projectId && parsed.projectId !== 'remixed-project-id') {
        return parsed.projectId;
      }
    } catch {
      // Ignore malformed local config and fall through
    }
  }
  return '';
}

const FIREBASE_PROJECT_ID = resolveFirebaseProjectId();

// Initialize Firebase Admin SDK singleton with projectId only (verifyIdToken requires no IAM role)
const adminApp =
  getApps().length > 0
    ? getApp()
    : FIREBASE_PROJECT_ID
      ? initializeApp({ projectId: FIREBASE_PROJECT_ID })
      : initializeApp();
const adminAuth = getAuth(adminApp);

// =============================================================================
// Role-based password authentication (server-side only; scrypt + HMAC Bearer)
// =============================================================================
const AUTH_SESSION_SECRET =
  process.env.AUTH_SESSION_SECRET?.trim() || crypto.randomBytes(32).toString('hex');
const AUTH_TOKEN_TTL_MS = 8 * 60 * 60 * 1000; // 8 hours
const MIN_SETUP_PASSWORD_LENGTH = 8;
const MAX_PASSWORD_LENGTH = 200;

// In-memory claimed fallback hashes (used only when process.env passcode is unset)
const claimedRoleHashes: Partial<Record<ProtectedRole, ScryptHashRecord>> = {};
// In-memory revoked token JTIs (for explicit logout)
const revokedTokenIds = new Map<string, number>();

// IP-based brute-force protection for auth endpoints (10 attempts per 5 minutes)
const AUTH_RATE_WINDOW_MS = 5 * 60 * 1000;
const AUTH_RATE_MAX_ATTEMPTS = 10;
const ipAuthAttempts = new Map<string, number[]>();

function isAuthRateLimited(ipKey: string): boolean {
  const now = Date.now();
  const windowStart = now - AUTH_RATE_WINDOW_MS;
  const recent = (ipAuthAttempts.get(ipKey) ?? []).filter((ts) => ts > windowStart);
  if (recent.length >= AUTH_RATE_MAX_ATTEMPTS) {
    ipAuthAttempts.set(ipKey, recent);
    return true;
  }
  recent.push(now);
  ipAuthAttempts.set(ipKey, recent);
  return false;
}

function getEnvRolePassword(role: ProtectedRole): string {
  const raw =
    role === 'me'
      ? process.env.ME_ACCESS_PASSWORD
      : process.env.DIRECTION_ACCESS_PASSWORD;
  return (raw ?? '').trim();
}

function hashPasswordScrypt(password: string): ScryptHashRecord {
  const salt = crypto.randomBytes(16);
  const derived = crypto.scryptSync(password, salt, 64);
  return {
    saltHex: salt.toString('hex'),
    hashHex: derived.toString('hex'),
  };
}

function verifyPasswordScrypt(password: string, record: ScryptHashRecord): boolean {
  const salt = Buffer.from(record.saltHex, 'hex');
  const expected = Buffer.from(record.hashHex, 'hex');
  const candidate = crypto.scryptSync(password, salt, expected.length);
  if (candidate.length !== expected.length) return false;
  return crypto.timingSafeEqual(candidate, expected);
}

function verifyRolePassword(role: ProtectedRole, candidate: string): boolean {
  const envPassword = getEnvRolePassword(role);
  if (envPassword.length > 0) {
    // Compare SHA-256 digests in constant time to avoid leaking password length
    const expectedHash = crypto.createHash('sha256').update(envPassword, 'utf8').digest();
    const candidateHash = crypto.createHash('sha256').update(candidate, 'utf8').digest();
    return crypto.timingSafeEqual(expectedHash, candidateHash);
  }
  const stored = claimedRoleHashes[role];
  if (!stored) return false;
  return verifyPasswordScrypt(candidate, stored);
}

function getRoleCredentialStatus(role: ProtectedRole): { configured: boolean; source: 'env' | 'setup' | 'unset' } {
  if (getEnvRolePassword(role).length > 0) {
    return { configured: true, source: 'env' };
  }
  if (claimedRoleHashes[role]) {
    return { configured: true, source: 'setup' };
  }
  return { configured: false, source: 'unset' };
}

function pruneRevokedTokens(): void {
  const now = Date.now();
  for (const [jti, exp] of revokedTokenIds.entries()) {
    if (exp <= now) revokedTokenIds.delete(jti);
  }
}

function issueRoleToken(role: ProtectedRole): { token: string; role: ProtectedRole; expiresAt: number } {
  const now = Date.now();
  const payload: AuthTokenPayload = {
    jti: crypto.randomBytes(16).toString('hex'),
    role,
    iat: now,
    exp: now + AUTH_TOKEN_TTL_MS,
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const signature = crypto
    .createHmac('sha256', AUTH_SESSION_SECRET)
    .update(encoded, 'utf8')
    .digest('base64url');
  return {
    token: `${encoded}.${signature}`,
    role,
    expiresAt: payload.exp,
  };
}

function verifyRoleToken(token: string): AuthTokenPayload | null {
  if (!token || token.length > 2048) return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, signature] = parts;
  if (!encoded || !signature) return null;

  const expectedSig = crypto
    .createHmac('sha256', AUTH_SESSION_SECRET)
    .update(encoded, 'utf8')
    .digest();
  let actualSig: Buffer;
  try {
    actualSig = Buffer.from(signature, 'base64url');
  } catch {
    return null;
  }
  if (actualSig.length !== expectedSig.length) return null;
  if (!crypto.timingSafeEqual(actualSig, expectedSig)) return null;

  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as Partial<AuthTokenPayload>;
    if (
      typeof parsed.jti !== 'string' ||
      (parsed.role !== 'me' && parsed.role !== 'direction') ||
      typeof parsed.exp !== 'number' ||
      typeof parsed.iat !== 'number'
    ) {
      return null;
    }
    if (parsed.exp <= Date.now()) return null;
    pruneRevokedTokens();
    if (revokedTokenIds.has(parsed.jti)) return null;
    return parsed as AuthTokenPayload;
  } catch {
    return null;
  }
}

function parseProtectedRole(val: unknown): ProtectedRole | null {
  return val === 'me' || val === 'direction' ? val : null;
}

function getClientIpKey(req: Request): string {
  return (req.ip || req.socket.remoteAddress || 'unknown').slice(0, 80);
}

// Rate limiter per authenticated UID (15 calls per 5-minute sliding window)
const RATE_WINDOW_MS = 5 * 60 * 1000;
const RATE_MAX_REQUESTS = 15;
const uidRequestTimestamps = new Map<string, number[]>();

function isRateLimited(uid: string): boolean {
  const now = Date.now();
  const windowStart = now - RATE_WINDOW_MS;
  const recent = (uidRequestTimestamps.get(uid) ?? []).filter((ts) => ts > windowStart);
  if (recent.length >= RATE_MAX_REQUESTS) {
    uidRequestTimestamps.set(uid, recent);
    return true;
  }
  recent.push(now);
  uidRequestTimestamps.set(uid, recent);
  return false;
}

// Shared Gemini client utility (server-side only; User-Agent required for telemetry)
let cachedAiClient: GoogleGenAI | null = null;
function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  if (!cachedAiClient) {
    cachedAiClient = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
  }
  return cachedAiClient;
}

async function requireFirebaseAuth(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({
      error: 'Authentification requise : jeton Firebase Bearer manquant.',
    });
    return;
  }

  const idToken = authHeader.slice('Bearer '.length).trim();
  if (!idToken || idToken.length > 8192) {
    res.status(401).json({ error: 'Format de jeton Firebase invalide.' });
    return;
  }

  try {
    const decoded = await adminAuth.verifyIdToken(idToken);
    if (!decoded.email_verified) {
      res.status(403).json({
        error: 'Compte Google non vérifié. Un email vérifié est requis.',
      });
      return;
    }
    const authUser: VerifiedUser = {
      uid: decoded.uid,
      email: decoded.email ?? '',
    };
    res.locals.authUser = authUser;
    next();
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Jeton expiré ou invalide';
    res.status(401).json({
      error: `Jeton Firebase refusé (${message}). Reconnectez-vous puis réessayez.`,
    });
  }
}

function clampFinite(val: unknown, fallback = 0): number {
  const num = Number(val);
  return Number.isFinite(num) ? num : fallback;
}

function sanitizeText(val: unknown, maxLen: number, fallback = ''): string {
  if (typeof val !== 'string') return fallback;
  return val.replace(/[\u0000-\u001F\u007F]/g, ' ').trim().slice(0, maxLen) || fallback;
}

function validateAnalysisPayload(body: unknown): MealAnalysisPayload | null {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return null;
  const raw = body as Record<string, unknown>;
  const focus = raw.focus;
  if (focus !== 'executive' && focus !== 'risks' && focus !== 'audit') {
    return null;
  }
  const metrics = raw.summaryMetrics;
  if (!metrics || typeof metrics !== 'object' || Array.isArray(metrics)) {
    return null;
  }
  const m = metrics as Record<string, unknown>;
  const topAnomalies = Array.isArray(m.topAnomalies)
    ? m.topAnomalies
        .slice(0, 10)
        .map((item) => sanitizeText(item, 220))
        .filter((item) => item.length > 0)
    : [];

  return {
    projectName: sanitizeText(raw.projectName, 140, 'Projet MEAL'),
    projectCode: sanitizeText(raw.projectCode, 20, 'MEAL'),
    activeYear: Math.min(2100, Math.max(2000, Math.trunc(clampFinite(raw.activeYear, 2026)))),
    focus,
    summaryMetrics: {
      totalActivities: Math.max(0, Math.trunc(clampFinite(m.totalActivities))),
      completedActivities: Math.max(0, Math.trunc(clampFinite(m.completedActivities))),
      physicalRate: Math.min(1000, Math.max(0, clampFinite(m.physicalRate))),
      trackerRate: Math.min(1000, Math.max(0, clampFinite(m.trackerRate))),
      indicatorRate: Math.min(1000, Math.max(0, clampFinite(m.indicatorRate))),
      measurableIndicators: Math.max(0, Math.trunc(clampFinite(m.measurableIndicators))),
      totalIndicators: Math.max(0, Math.trunc(clampFinite(m.totalIndicators))),
      beneficiariesReached: Math.max(0, Math.trunc(clampFinite(m.beneficiariesReached))),
      beneficiariesPlanned: Math.max(0, Math.trunc(clampFinite(m.beneficiariesPlanned))),
      budgetPrevu: Math.max(0, clampFinite(m.budgetPrevu)),
      budgetExecute: Math.max(0, clampFinite(m.budgetExecute)),
      budgetRate: Math.min(1000, Math.max(0, clampFinite(m.budgetRate))),
      completenessScore: Math.min(100, Math.max(0, clampFinite(m.completenessScore))),
      qualityScore: Math.min(100, Math.max(0, clampFinite(m.qualityScore))),
      anomaliesCount: Math.max(0, Math.trunc(clampFinite(m.anomaliesCount))),
      incompleteFinancialCount: Math.max(0, Math.trunc(clampFinite(m.incompleteFinancialCount))),
      incompleteFinancialAmount: Math.max(0, clampFinite(m.incompleteFinancialAmount)),
      topAnomalies,
    },
  };
}

async function startServer(): Promise<void> {
  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');

  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  app.use(express.json({ limit: '64kb' }));

  app.get('/api/health', (_req, res) => {
    res.status(200).json({
      status: 'ok',
      firebaseProjectConfigured: Boolean(FIREBASE_PROJECT_ID),
      geminiConfigured: Boolean(getGeminiClient()),
      authConfigured: {
        me: getRoleCredentialStatus('me').configured,
        direction: getRoleCredentialStatus('direction').configured,
      },
    });
  });

  // Public credential readiness status (never reveals passwords or hashes)
  app.get('/api/auth/status', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.status(200).json({
      roles: {
        me: getRoleCredentialStatus('me'),
        direction: getRoleCredentialStatus('direction'),
      },
      minPasswordLength: MIN_SETUP_PASSWORD_LENGTH,
    });
  });

  // One-time first-run password claim (locked once env var or initial hash is set)
  app.post('/api/auth/setup', (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    if (isAuthRateLimited(getClientIpKey(req))) {
      res.status(429).json({
        error: 'Trop de tentatives. Patientez quelques minutes avant de réessayer.',
      });
      return;
    }

    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const role = parseProtectedRole(body.role);
    const password = typeof body.password === 'string' ? body.password : '';
    const confirmPassword = typeof body.confirmPassword === 'string' ? body.confirmPassword : '';

    if (!role) {
      res.status(400).json({ error: 'Profil invalide (Chargé S&E ou Direction requis).' });
      return;
    }
    const status = getRoleCredentialStatus(role);
    if (status.configured) {
      res.status(409).json({
        error:
          status.source === 'env'
            ? 'Le mot de passe de ce profil est déjà géré par les variables serveur.'
            : 'Le mot de passe initial de ce profil a déjà été défini.',
      });
      return;
    }
    if (password.length < MIN_SETUP_PASSWORD_LENGTH) {
      res.status(400).json({
        error: `Le mot de passe doit contenir au moins ${MIN_SETUP_PASSWORD_LENGTH} caractères.`,
      });
      return;
    }
    if (password.length > MAX_PASSWORD_LENGTH) {
      res.status(400).json({ error: 'Mot de passe trop long.' });
      return;
    }
    if (password !== confirmPassword) {
      res.status(400).json({ error: 'Les deux mots de passe ne correspondent pas.' });
      return;
    }

    claimedRoleHashes[role] = hashPasswordScrypt(password);
    const issued = issueRoleToken(role);
    res.status(201).json(issued);
  });

  // Role login verifying password strictly on server
  app.post('/api/auth/login', (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    if (isAuthRateLimited(getClientIpKey(req))) {
      res.status(429).json({
        error: 'Trop de tentatives de connexion. Patientez quelques minutes.',
      });
      return;
    }

    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const role = parseProtectedRole(body.role);
    const password = typeof body.password === 'string' ? body.password : '';

    if (!role) {
      res.status(400).json({ error: 'Profil invalide (Chargé S&E ou Direction requis).' });
      return;
    }
    const status = getRoleCredentialStatus(role);
    if (!status.configured) {
      res.status(409).json({
        error: 'Aucun mot de passe défini pour ce profil. Effectuez la configuration initiale.',
        needsSetup: true,
      });
      return;
    }
    if (!password || password.length > MAX_PASSWORD_LENGTH || !verifyRolePassword(role, password)) {
      res.status(401).json({
        error: 'Mot de passe incorrect pour ce profil.',
      });
      return;
    }

    const issued = issueRoleToken(role);
    res.status(200).json(issued);
  });

  // Verify active Bearer role session token
  app.get('/api/auth/session', (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      res.status(401).json({ valid: false, error: 'Jeton de session manquant.' });
      return;
    }
    const token = authHeader.slice('Bearer '.length).trim();
    const verified = verifyRoleToken(token);
    if (!verified) {
      res.status(401).json({ valid: false, error: 'Session expirée ou invalide.' });
      return;
    }
    res.status(200).json({
      valid: true,
      role: verified.role,
      expiresAt: verified.exp,
    });
  });

  // Explicit logout invalidates the current Bearer token on the server
  app.post('/api/auth/logout', (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith('Bearer ')) {
      const token = authHeader.slice('Bearer '.length).trim();
      const verified = verifyRoleToken(token);
      if (verified) {
        revokedTokenIds.set(verified.jti, verified.exp);
      }
    }
    res.status(200).json({ ok: true });
  });

  app.post('/api/gemini/analyze', requireFirebaseAuth, async (req, res) => {
    const authUser = res.locals.authUser as VerifiedUser;
    if (isRateLimited(authUser.uid)) {
      res.status(429).json({
        error: 'Quota temporaire atteint (15 synthèses par 5 minutes). Patientez avant de relancer.',
      });
      return;
    }

    const payload = validateAnalysisPayload(req.body);
    if (!payload) {
      res.status(400).json({
        error: 'Paramètres d’analyse invalides ou incomplets.',
      });
      return;
    }

    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error: 'Clé GEMINI_API_KEY absente ou non configurée sur le serveur.',
      });
      return;
    }

    const focusLabels: Record<AnalysisFocus, string> = {
      executive: 'Synthèse exécutive globale (performance physique, GAR, portée et cap stratégique)',
      risks: 'Analyse des risques, sous-exécutions, écarts budgétaires et vulnérabilités opérationnelles',
      audit: 'Préparation d’audit bailleur (complétude documentaire, traçabilité comptable et levée des anomalies)',
    };

    const sm = payload.summaryMetrics;
    const promptInput = [
      `Projet : ${payload.projectName} (${payload.projectCode}) — Exercice ${payload.activeYear}`,
      `Angle demandé : ${focusLabels[payload.focus]}`,
      `Données agrégées vérifiées (aucune donnée personnelle) :`,
      `- Activités : ${sm.completedActivities} clôturées / ${sm.totalActivities} actives`,
      `- Taux d'exécution physique : ${sm.physicalRate} % | Avancement Tracker moyen : ${sm.trackerRate} %`,
      `- Indicateurs GAR : ${sm.measurableIndicators}/${sm.totalIndicators} mesurables (taux moyen : ${sm.indicatorRate} %)`,
      `- Bénéficiaires touchés : ${sm.beneficiariesReached} sur ${sm.beneficiariesPlanned} prévus`,
      `- Budget prévu : ${sm.budgetPrevu} FCFA | Exécuté : ${sm.budgetExecute} FCFA (${sm.budgetRate} %)`,
      `- Qualité & Audit : complétude ${sm.completenessScore} %, score qualité ${sm.qualityScore} %, ${sm.anomaliesCount} anomalie(s)`,
      `- Traçabilité financière : ${sm.incompleteFinancialCount} écriture(s) incomplète(s) représentant ${sm.incompleteFinancialAmount} FCFA`,
      sm.topAnomalies.length > 0
        ? `- Anomalies principales : ${sm.topAnomalies.join(' ; ')}`
        : '- Anomalies principales : aucune anomalie critique signalée',
    ].join('\n');

    try {
      const interaction = await ai.interactions.create({
        model: 'gemini-4-hydrogen',
        system_instruction:
          'Tu es un auditeur senior MEAL (Suivi, Évaluation, Redevabilité et Apprentissage) pour des programmes humanitaires et de développement en Afrique de l’Ouest. ' +
          'Rédige une analyse factuelle, concise et directement actionnable en français, strictement fondée sur les métriques fournies (sans inventer de chiffres).',
        input: promptInput,
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              headline: {
                type: 'string',
                description: 'Titre synthétique en une phrase courte (max 110 caractères).',
              },
              executiveSummary: {
                type: 'string',
                description: 'Résumé décisionnel factuel en 2 à 3 phrases.',
              },
              priorities: {
                type: 'array',
                items: { type: 'string' },
                description: '3 constats chiffrés majeurs issus des métriques.',
              },
              riskAlerts: {
                type: 'array',
                items: { type: 'string' },
                description: '2 à 3 points de vigilance ou écarts à surveiller.',
              },
              recommendedActions: {
                type: 'array',
                items: { type: 'string' },
                description: '3 actions correctives concrètes et priorisées.',
              },
            },
            required: [
              'headline',
              'executiveSummary',
              'priorities',
              'riskAlerts',
              'recommendedActions',
            ],
          },
        },
      });

      const rawText = interaction.output_text?.trim();
      if (!rawText) {
        res.status(502).json({
          error: 'Le service Gemini a renvoyé une réponse vide.',
        });
        return;
      }

      const parsed = JSON.parse(rawText) as Record<string, unknown>;
      res.status(200).json({
        generatedAt: new Date().toISOString(),
        focus: payload.focus,
        analysis: parsed,
      });
    } catch (err) {
      const status =
        typeof (err as { status?: number })?.status === 'number'
          ? (err as { status: number }).status
          : 502;
      const safeStatus = status >= 400 && status < 600 ? status : 502;
      const message = err instanceof Error ? err.message : 'Erreur lors de la requête Gemini';
      res.status(safeStatus).json({
        error: `Échec de génération IA (${message}).`,
      });
    }
  });

  // Catch unknown /api routes with JSON 404 before SPA fallback
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'Route API introuvable.' });
  });

  const httpServer = http.createServer(app);
  const isProduction = process.env.NODE_ENV === 'production';
  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: process.env.DISABLE_HMR === 'true' ? false : { server: httpServer },
        ws: { server: httpServer },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    const indexHtml = path.join(distDir, 'index.html');
    app.use(express.static(distDir, { index: false }));
    app.get('*', (_req, res) => {
      if (!fs.existsSync(indexHtml)) {
        res.status(500).send('Build client introuvable (dist/index.html manquant).');
        return;
      }
      res.sendFile(indexHtml);
    });
  }

  const port = Number(process.env.PORT) || 3000;
  httpServer.listen(port, '0.0.0.0', () => {
    console.log(`Serveur MEAL prêt sur http://0.0.0.0:${port} (${isProduction ? 'production' : 'développement'})`);
  });
}

startServer().catch((err) => {
  console.error('Échec critique au démarrage du serveur :', err);
  process.exit(1);
});
