export interface ParsedApiResponse<T> {
  ok: boolean;
  status: number;
  isJson: boolean;
  data: T | null;
  rawText: string;
}

/**
 * Resolves an API route against an optional VITE_API_BASE_URL (e.g. Cloud Run backend
 * paired with a static GitHub Pages frontend). Defaults to same-origin relative path.
 */
export function resolveApiUrl(path: string): string {
  const env = import.meta.env as Record<string, string | undefined>;
  const base = (env.VITE_API_BASE_URL ?? '').trim().replace(/\/+$/, '');
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  return base ? `${base}${normalizedPath}` : normalizedPath;
}

/**
 * Safely parses a fetch Response as JSON without throwing
 * "Unexpected token '<', '<!doctype ...' is not valid JSON"
 * when static hosts (e.g. GitHub Pages) return an HTML fallback page.
 */
export async function parseJsonResponse<T>(res: Response): Promise<ParsedApiResponse<T>> {
  const contentType = (res.headers.get('content-type') ?? '').toLowerCase();
  const rawText = await res.text();
  const trimmed = rawText.trim();

  if (!trimmed) {
    return {
      ok: res.ok,
      status: res.status,
      isJson: false,
      data: null,
      rawText,
    };
  }

  const looksLikeHtml =
    contentType.includes('text/html') ||
    trimmed.startsWith('<!') ||
    trimmed.toLowerCase().startsWith('<html');

  if (looksLikeHtml) {
    return {
      ok: res.ok,
      status: res.status,
      isJson: false,
      data: null,
      rawText,
    };
  }

  try {
    const parsed = JSON.parse(trimmed) as T;
    return {
      ok: res.ok,
      status: res.status,
      isJson: true,
      data: parsed,
      rawText,
    };
  } catch {
    return {
      ok: res.ok,
      status: res.status,
      isJson: false,
      data: null,
      rawText,
    };
  }
}

/**
 * Returns true only when the response indicates no JSON API backend exists
 * (HTML SPA fallback, 404 Not Found, or 405 Method Not Allowed on static hosts).
 * Never treats real backend JSON errors (401, 409, 429, 500, 503) as static fallback.
 */
export function isStaticApiUnavailable<T>(parsed: ParsedApiResponse<T>): boolean {
  if (parsed.isJson) return false;
  return parsed.status === 404 || parsed.status === 405 || parsed.status === 200;
}
