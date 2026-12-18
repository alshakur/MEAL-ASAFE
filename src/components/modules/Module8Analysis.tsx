import React from 'react';
import { AlertOctagon, Award, Compass, ThumbsUp } from 'lucide-react';
import { ComputedMealMetrics, formatMoney } from '../../utils/auditEngine';

interface Module8AnalysisProps {
  metrics: ComputedMealMetrics;
  projectId?: string;
  projectName?: string;
  activeYear?: number;
  onOpenReportModal: () => void;
}

export const Module8Analysis: React.FC<Module8AnalysisProps> = ({
  metrics: m,
  projectId = 'proj-ve-asafe',
  projectName = 'Voix EssentiELLES',
  activeYear = 2026,
  onOpenReportModal,
}) => {
  const isBaselineVe2026 = projectId === 'proj-ve-asafe' && activeYear === 2026 && m.totalActs >= 5;

  if (!isBaselineVe2026) {
    return (
      <div className="space-y-5">
        <div className="meal-card p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
            <div>
              <h2 className="text-sm font-bold text-[#0B2545] dark:text-white">
                Analyse Décisionnelle — {projectName} ({activeYear})
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Synthèse dynamique générée à partir des données saisies pour cet exercice
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => window.print()}
                className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold whitespace-nowrap shrink-0"
              >
                Vue impression / Export PDF
              </button>
              <button
                type="button"
                onClick={onOpenReportModal}
                className="px-3 py-1.5 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold whitespace-nowrap shrink-0"
              >
                Générer le rapport périodique
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40">
              <h3 className="text-xs font-bold text-[#0B2545] dark:text-white flex items-center gap-2 mb-2.5">
                <Award className="w-4 h-4 text-teal-600" />
                <span>Synthèse opérationnelle ({activeYear})</span>
              </h3>
              <ul className="space-y-1.5 text-xs text-slate-600 dark:text-slate-300 list-disc pl-4 leading-relaxed tabular-nums">
                <li>{m.totalActs} activité(s) active(s) enregistrée(s) · avancement Traker moyen : {m.execRateTracker} %.</li>
                <li>Bénéficiaires touchés documentés : {m.benefTouches} (cible prévue : {m.benefPrevus}).</li>
                <li>Indicateurs GAR : {m.measurableCount} mesurable(s) sur {m.indicators.length} (taux moyen : {m.indicatorRate ?? 0} %).</li>
              </ul>
            </div>

            <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40">
              <h3 className="text-xs font-bold text-[#0B2545] dark:text-white flex items-center gap-2 mb-2.5">
                <Compass className="w-4 h-4 text-blue-600" />
                <span>Budget, qualité &amp; actions recommandées</span>
              </h3>
              <ul className="space-y-1.5 text-xs text-slate-600 dark:text-slate-300 list-disc pl-4 leading-relaxed tabular-nums">
                <li>Budget prévu : {formatMoney(m.budgetPrevu)} · exécuté : {formatMoney(m.budgetExecute)} ({m.budgetRate} %).</li>
                <li>Score de complétude documentaire : {m.audit.completenessScore} % · Score qualité : {m.audit.qualityScore} % ({m.audit.anomalies.length} anomalie(s)).</li>
                <li>Poursuivre la saisie des réalisations, justificatifs et écritures comptables pour alimenter la revue périodique {activeYear}.</li>
              </ul>
            </div>
          </div>
        </div>
      </div>
    );
  }

  const blocks = [
    {
      title: 'Principales performances vérifiées',
      icon: Award,
      color: 'text-teal-600',
      items: [
        'VE-001 & VE-002 (A1) : 2 ateliers réalisés à Pété/Galoya (38 pers. : 19 F / 19 H, 14 engagements) et Guédiawaye (41 pers. : 21 F / 20 H, 10 engagements) ; lettre de recommandation de district obtenue (Supreme Lifelines / Amref Health Africa).',
        'VE-003 (A2 — Forum JIF) : 251 participants désagrégés (199 femmes/filles soit 79,28 %, 52 hommes soit 20,72 %) et 1 rapport final (15 p.).',
        'VE-004 (A3 — Sessions scolaires) : 20/20 séances (15/06–03/12/2026) dans 8 établissements : 486 participants (413 filles soit 82,6 % de la cible, 73 garçons), 85 % connaissant leurs droits et 1 cas VBG orienté.',
      ],
    },
    {
      title: 'Points forts du dispositif',
      icon: ThumbsUp,
      color: 'text-emerald-600',
      items: [
        `Exécution solide : ${m.physicalRate} % d’exécution physique quantifiée, ${m.indicatorRate ?? 0} % d’atteinte GAR et 100 % du budget exécutif consommé (${formatMoney(m.budgetPrevu)}).`,
        'Partenariats structurants : 100 % des 13 postes + district sanitaire de Guédiawaye, district de Pété, CDEPS et réseau RVES (100 % de participation).',
        'Excellente efficience des actions de masse : 1 440 FCFA/participant sur VE-004 (sessions scolaires) et 13 446 FCFA/participant sur VE-003 (Forum JIF).',
      ],
    },
    {
      title: 'Difficultés & écarts constatés',
      icon: AlertOctagon,
      color: 'text-rose-600',
      items: [
        'VE-004 (A3) : 413 filles sensibilisées sur 500 (-87 filles ; 486 total avec 73 garçons en écoles mixtes) ; retards liés aux inondations d’hivernage à Cambérène.',
        'VE-005 (A4) : transfert RVES (100 000 FCFA), décharge CSVA et rapport narratif A4 archivés ; visites de plaidoyer (50) reportées au plan d’action 2027.',
        `Traçabilité comptable : ${m.financial.incompleteEntries.length} écritures du Journal (${formatMoney(m.financial.incompleteAmount)}) sans date et/ou bénéficiaire (rubriques 5.1, 5.2, S.1, S.2, 3.1) et signature Forum p.13.`,
      ],
    },
    {
      title: 'Recommandations & perspectives 2027',
      icon: Compass,
      color: 'text-blue-600',
      items: [
        'Priorité 1 : Compléter immédiatement les 28 écritures du Journal (Module 6) et apposer la signature p.13 du rapport Forum VE-003 avant tout audit externe.',
        'Priorité 2 : Activer le suivi trimestriel des 24 engagements (Guédiawaye & Pété/Galoya) et lancer le calendrier des visites de plaidoyer reportées en 2027.',
        'Priorité 3 : Programmer 3 à 4 séances complémentaires ciblées filles pour combler l’écart (-87 filles) sur VE-004 et formaliser le protocole écrit de référencement VBG.',
      ],
    },
  ];

  const roadmap2027 = [
    { chantier: 'Suivi des 24 engagements', base: '10 Guédiawaye + 14 Pété/Galoya', action: 'Revue trimestrielle avec CDS, mairies et sous-préfectures ; archivage des preuves écrites', owner: 'Secrétaire exécutive', status: 'À lancer Q1' },
    { chantier: 'Visites de plaidoyer', base: '50 visites reportées au plan 2027', action: 'Déployer un calendrier mensuel avec fiches de visite standardisées auprès des autorités', owner: 'Chef de projet VE', status: 'Reporté 2027' },
    { chantier: 'Rattrapage cible filles (VE-004)', base: '413 / 500 filles (-87 filles ; +73 G)', action: 'Programmer 3–4 séances additionnelles ciblées filles tout en valorisant les garçons alliés', owner: 'Chargé de programme', status: 'Planifié' },
    { chantier: 'Finalisation audit comptable', base: `100 % exécuté (${formatMoney(m.budgetPrevu)})`, action: 'Compléter dates/bénéficiaires manquants (5.1, 5.2, S.1, S.2) et signer rapport Forum p.13', owner: 'RAF / Comptable', status: m.financial.incompleteEntries.length === 0 ? 'Clôturé' : 'En cours' },
  ];

  return (
    <div className="space-y-5">
      <div className="meal-card p-5">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
          <div>
            <h2 className="text-sm font-bold text-[#0B2545] dark:text-white">Espace d'Analyse Décisionnelle &amp; Recommandations</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">Synthèse générée dynamiquement à partir des données vérifiées du jeu actif</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => window.print()}
              className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold whitespace-nowrap shrink-0"
            >
              Vue impression / Export PDF
            </button>
            <button
              type="button"
              onClick={onOpenReportModal}
              className="px-3 py-1.5 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold whitespace-nowrap shrink-0"
            >
              Générer le rapport périodique
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {blocks.map((b) => {
            const Icon = b.icon;
            return (
              <div key={b.title} className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40">
                <h3 className="text-xs font-bold text-[#0B2545] dark:text-white flex items-center gap-2 mb-2.5">
                  <Icon className={`w-4 h-4 ${b.color}`} />
                  <span>{b.title}</span>
                </h3>
                <ul className="space-y-1.5 text-xs text-slate-600 dark:text-slate-300 list-disc pl-4 leading-relaxed">
                  {b.items.map((it) => (
                    <li key={it}>{it}</li>
                  ))}
                </ul>
              </div>
            );
          })}
        </div>
      </div>

      {/* Feuille de route 2027 */}
      <div className="meal-card p-5 overflow-x-auto">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <div>
            <h3 className="text-sm font-bold text-[#0B2545] dark:text-white">Feuille de route « Suivi &amp; Transition 2027 »</h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">Passerelle opérationnelle pour capitaliser les acquis 2026 et sécuriser les suites du plaidoyer</p>
          </div>
          <span className="text-xs font-semibold text-blue-700 dark:text-blue-400 font-mono-num">Horizon Q1–Q4 2027</span>
        </div>
        <table className="w-full text-left text-xs border-collapse">
          <thead>
            <tr className="bg-slate-50/90 dark:bg-slate-800/60 border-y border-slate-200 dark:border-slate-700 text-[11px] uppercase tracking-wider text-slate-500 dark:text-slate-400">
              <th className="py-2.5 px-3 font-semibold">Chantier</th>
              <th className="py-2.5 px-3 font-semibold">Base 2026</th>
              <th className="py-2.5 px-3 font-semibold">Action prioritaire 2027</th>
              <th className="py-2.5 px-3 font-semibold">Porteur</th>
              <th className="py-2.5 px-3 font-semibold text-right">Statut</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {roadmap2027.map((r) => (
              <tr key={r.chantier} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors">
                <td className="py-2.5 px-3 font-semibold">{r.chantier}</td>
                <td className="py-2.5 px-3">{r.base}</td>
                <td className="py-2.5 px-3">{r.action}</td>
                <td className="py-2.5 px-3">{r.owner}</td>
                <td className={`py-2.5 px-3 text-right font-semibold ${r.status === 'Clôturé' ? 'text-emerald-600' : 'text-amber-600'}`}>{r.status}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* VBG + Impact catalytique */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="meal-card p-5 space-y-3">
          <h3 className="text-sm font-bold text-[#0B2545] dark:text-white">Chaîne de protection VBG &amp; équité de milieu</h3>
          <div className="p-3.5 rounded-lg border border-rose-200 dark:border-rose-900/50 bg-rose-50/60 dark:bg-rose-950/20 text-xs space-y-1.5">
            <div className="font-bold text-rose-800 dark:text-rose-300">Suivi anonymisé du référencement VBG (Cambérène — 24/11/2026)</div>
            <p className="text-slate-700 dark:text-slate-300">
              <strong>1 cas identifié et référé</strong> — aucune donnée personnelle stockée. Orientation engagée et suivi en cours en lien avec les{' '}
              <strong>13 postes et le district sanitaire de Guédiawaye</strong> (100 % impliqués).
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Recommandation éthique : formaliser un protocole écrit de référencement (délai cible &lt;48h, fiche de contre-référence anonyme).
            </p>
          </div>
          <div className="grid grid-cols-2 gap-3 text-xs tabular-nums">
            <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
              <div className="text-slate-500">Écoles élémentaires (12 séances)</div>
              <div className="text-lg font-bold text-[#0B2545] dark:text-white mt-0.5">295 élèves</div>
              <div className="text-[11px] text-teal-600 font-medium">60,7 % du total VE-004</div>
            </div>
            <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
              <div className="text-slate-500">Centres de sauvegarde (8 séances)</div>
              <div className="text-lg font-bold text-[#0B2545] dark:text-white mt-0.5">191 jeunes</div>
              <div className="text-[11px] text-teal-600 font-medium">39,3 % (public vulnérable)</div>
            </div>
          </div>
        </div>

        <div className="meal-card p-5 space-y-3">
          <h3 className="text-sm font-bold text-[#0B2545] dark:text-white">Impact catalytique, effet levier &amp; pérennité</h3>
          <div className="p-3.5 rounded-lg border border-emerald-200 dark:border-emerald-900/50 bg-emerald-50/60 dark:bg-emerald-950/20 text-xs space-y-1.5">
            <div className="font-bold text-emerald-800 dark:text-emerald-300">Effet levier financement — Projet Supreme Lifelines (Amref Health Africa)</div>
            <p className="text-slate-700 dark:text-slate-300">
              <strong>IND-08 atteint (1 / 1) :</strong> obtention d'une <strong>lettre de recommandation de district</strong> pour un nouveau projet{' '}
              <em>Supreme Lifelines</em> porté avec Amref Health Africa.
            </p>
          </div>
          <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/40 text-xs space-y-1.5">
            <div className="font-bold text-[#0B2545] dark:text-white">Ancrage partenarial durable</div>
            <p className="text-slate-700 dark:text-slate-300">
              Collaboration consolidée avec le <strong>CDEPS de Guédiawaye</strong> (Forum JIF VE-003), le{' '}
              <strong>district sanitaire de Guédiawaye et ses 13 postes</strong> (100 %), le <strong>district sanitaire de Pété</strong> et le réseau{' '}
              <strong>RVES</strong> (participation 100 %).
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};
