import type { AiEstimatePayload } from './estimateSchema';

export interface ServerEstimateResult {
  ok: true;
  estimate: AiEstimatePayload;
}

export interface ServerEstimateBlocked {
  ok: false;
  blocked: true;
  message: string;
}

export type PasscodeReason = 'passcode-required' | 'passcode-wrong' | 'passcode-locked';

export interface ServerEstimateFallback {
  ok: false;
  blocked: false;
  reason: 'not-configured' | 'quota-exceeded' | 'server-paused' | 'network-or-server' | PasscodeReason;
  message?: string;
}

export type ServerEstimateResponse =
  | ServerEstimateResult
  | ServerEstimateBlocked
  | ServerEstimateFallback;

const DEFAULT_SERVER_API_BASE_URL = 'https://omosa-api-206092549258.asia-northeast1.run.app';

export function getServerApiBaseUrl(): string {
  const envVal = import.meta.env.VITE_API_BASE_URL as string | undefined;
  const raw = envVal !== undefined ? envVal : DEFAULT_SERVER_API_BASE_URL;
  return raw.trim().replace(/\/+$/, '');
}

/**
 * Cloud Run バックエンド（共有キャッシュ + Vertex AI 検索グラウンディング + 3層安全フィルタ）へ問い合わせる。
 * クレジット切れ・日次上限・サーバー停止・通信障害時は blocked=false を返し、フロント側で個人APIキーへ自動フォールバックする。
 */
export async function estimateViaServer(query: string, passcode: string): Promise<ServerEstimateResponse> {
  const baseUrl = getServerApiBaseUrl();
  if (!baseUrl) {
    return { ok: false, blocked: false, reason: 'not-configured' };
  }

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 18_000);

  try {
    const res = await fetch(`${baseUrl}/api/estimate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ query, passcode }),
      signal: ctrl.signal,
    });
    clearTimeout(timer);

    const data = (await res.json().catch(() => ({}))) as {
      estimate?: AiEstimatePayload;
      cached?: boolean;
      sourceUrl?: string;
      sourceName?: string;
      code?: string;
      message?: string;
    };

    if (res.ok && data.estimate) {
      return {
        ok: true,
        estimate: {
          ...data.estimate,
          sourceUrl: data.sourceUrl,
          sourceName: data.sourceName,
          fromSharedCache: Boolean(data.cached),
        },
      };
    }

    // 教育フィルタによるブロックはフォールバック禁止（そのまま子ども向けメッセージを表示）
    if (res.status === 422 || data.code === 'inappropriate') {
      return {
        ok: false,
        blocked: true,
        message:
          data.message?.replace(/\{[^}]+\}/g, '') ||
          'このことばは しらべられないよ。ほかの ものの 重さを しらべてみよう！',
      };
    }

    if (
      data.code === 'passcode-required' ||
      data.code === 'passcode-wrong' ||
      data.code === 'passcode-locked'
    ) {
      return { ok: false, blocked: false, reason: data.code, message: data.message };
    }
    if (data.code === 'quota-exceeded') {
      return { ok: false, blocked: false, reason: 'quota-exceeded', message: data.message };
    }
    if (data.code === 'server-paused') {
      return { ok: false, blocked: false, reason: 'server-paused', message: data.message };
    }

    return { ok: false, blocked: false, reason: 'network-or-server', message: data.message };
  } catch {
    clearTimeout(timer);
    return { ok: false, blocked: false, reason: 'network-or-server' };
  }
}

export type PasscodeCheck = 'ok' | 'wrong' | 'locked' | 'unreachable';

export async function verifyPasscode(passcode: string): Promise<PasscodeCheck> {
  const baseUrl = getServerApiBaseUrl();
  if (!baseUrl) return 'unreachable';
  try {
    const res = await fetch(`${baseUrl}/api/passcode/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ passcode }),
      signal: AbortSignal.timeout(10_000),
    });
    const data = (await res.json().catch(() => ({}))) as { ok?: boolean; code?: string };
    if (res.ok && data.ok) return 'ok';
    if (data.code === 'passcode-locked') return 'locked';
    if (data.code === 'passcode-wrong' || data.code === 'passcode-required') return 'wrong';
    return 'unreachable';
  } catch {
    return 'unreachable';
  }
}

export interface SharedEstimateRecord {
  key: string;
  query: string;
  estimate: AiEstimatePayload;
  sourceUrl?: string;
  sourceName?: string;
  hitCount: number;
  createdAt: number | null;
}

export async function listSharedEstimates(): Promise<{
  items: SharedEstimateRecord[];
  adminConfigured: boolean;
}> {
  const baseUrl = getServerApiBaseUrl();
  if (!baseUrl) {
    return { items: [], adminConfigured: false };
  }
  const res = await fetch(`${baseUrl}/api/estimates`, { cache: 'no-store' });
  if (!res.ok) {
    throw new Error('共有キャッシュの読み込みに失敗しました。');
  }
  const data = (await res.json()) as {
    items?: SharedEstimateRecord[];
    adminConfigured?: boolean;
  };
  return {
    items: Array.isArray(data.items) ? data.items : [],
    adminConfigured: Boolean(data.adminConfigured),
  };
}

export async function deleteSharedEstimate(
  key: string,
  adminPassword: string
): Promise<{ ok: true } | { ok: false; message: string }> {
  const baseUrl = getServerApiBaseUrl();
  if (!baseUrl) {
    return { ok: false, message: 'サーバーURLが設定されていません。' };
  }
  try {
    const res = await fetch(`${baseUrl}/api/estimates/${encodeURIComponent(key)}`, {
      method: 'DELETE',
      headers: { 'X-Admin-Password': adminPassword },
    });
    const data = (await res.json().catch(() => ({}))) as { ok?: boolean; message?: string };
    if (res.ok && data.ok) {
      return { ok: true };
    }
    return { ok: false, message: data.message || '削除に失敗しました。' };
  } catch {
    return { ok: false, message: '通信エラーが発生しました。' };
  }
}
