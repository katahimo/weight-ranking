/**
 * 日本語 Wikipedia API からアイテムのサムネイル写真と記事URLを無料・APIキー不要で取得するユーティリティ。
 * 辞書にない項目（AI推定・カスタム追加）の写真表示および出典リンク（imageAttributionUrl）に使用する。
 */

export interface FreeItemImage {
  imageUrl: string;
  pageUrl: string;
}

const cache = new Map<string, FreeItemImage | null>();
const inflight = new Map<string, Promise<FreeItemImage | null>>();

function cleanTitle(raw: string): string {
  return raw
    .replace(/\{[^}]+\}/g, '')
    .replace(/[（(][^）)]*[）)]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function isUsableImageUrl(url: unknown): url is string {
  if (typeof url !== 'string' || !url.startsWith('http')) return false;
  // 地図や記号SVGなどのアイコン系は避け、写真系を優先
  if (/\.svg(\.png)?(\?|$)/i.test(url)) return false;
  return true;
}

async function fetchWithTimeout(url: string, ms = 5000): Promise<Response> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), ms);
  try {
    return await fetch(url, { signal: ctrl.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function queryRestSummary(title: string): Promise<FreeItemImage | null> {
  try {
    const res = await fetchWithTimeout(
      `https://ja.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(title)}`
    );
    if (!res.ok) return null;
    const data = (await res.json()) as {
      type?: string;
      title?: string;
      thumbnail?: { source?: string };
      content_urls?: { desktop?: { page?: string } };
    };
    if (data.type === 'disambiguation') return null;
    const src = data.thumbnail?.source;
    if (!isUsableImageUrl(src)) return null;
    const pageUrl =
      data.content_urls?.desktop?.page ||
      `https://ja.wikipedia.org/wiki/${encodeURIComponent(data.title || title)}`;
    return { imageUrl: src, pageUrl };
  } catch {
    return null;
  }
}

async function queryMediaWikiSearch(query: string): Promise<FreeItemImage | null> {
  try {
    const url =
      `https://ja.wikipedia.org/w/api.php?action=query&generator=search` +
      `&gsrsearch=${encodeURIComponent(query)}&gsrlimit=3` +
      `&prop=pageimages|info&inprop=url&piprop=thumbnail&pithumbsize=640&format=json&origin=*`;
    const res = await fetchWithTimeout(url);
    if (!res.ok) return null;
    const data = (await res.json()) as {
      query?: {
        pages?: Record<
          string,
          { index?: number; title?: string; fullurl?: string; thumbnail?: { source?: string } }
        >;
      };
    };
    const pages = Object.values(data.query?.pages ?? {}).sort(
      (a, b) => (a.index ?? 99) - (b.index ?? 99)
    );
    for (const page of pages) {
      const src = page.thumbnail?.source;
      if (isUsableImageUrl(src)) {
        const pageUrl =
          page.fullurl ||
          `https://ja.wikipedia.org/wiki/${encodeURIComponent(page.title || query)}`;
        return { imageUrl: src, pageUrl };
      }
    }
    return null;
  } catch {
    return null;
  }
}

export async function fetchFreeItemImage(name: string): Promise<FreeItemImage | null> {
  const key = cleanTitle(name);
  if (!key) return null;

  if (cache.has(key)) return cache.get(key) ?? null;
  const existing = inflight.get(key);
  if (existing) return existing;

  const promise = (async () => {
    let result = await queryRestSummary(key);
    if (!result) {
      result = await queryMediaWikiSearch(key);
    }
    cache.set(key, result);
    inflight.delete(key);
    return result;
  })();

  inflight.set(key, promise);
  return promise;
}

export function getCachedWikiThumbnail(name: string): string | null | undefined {
  const key = cleanTitle(name);
  if (!key) return null;
  if (!cache.has(key)) return undefined;
  return cache.get(key)?.imageUrl ?? null;
}

export async function fetchWikiThumbnail(name: string): Promise<string | null> {
  const res = await fetchFreeItemImage(name);
  return res?.imageUrl ?? null;
}
