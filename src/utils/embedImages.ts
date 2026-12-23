import { itemIconUrl } from '../components/ItemIcon';
import type { RankedEntry } from '../types';
import { fetchFreeItemImage } from './wikiImage';

export interface EmbeddedImage {
  dataUrl: string;
  /** 外部の写真のとき、もとのページ */
  creditUrl?: string;
}

const FETCH_TIMEOUT_MS = 8000;
/** 紙面での表示は 60px 角。印刷でも粗く見えない大きさ */
const MAX_EDGE = 320;
const SHRINK_OVER_BYTES = 60_000;

function toDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

async function shrink(blob: Blob): Promise<string> {
  const bitmap = await createImageBitmap(blob);
  const scale = Math.min(1, MAX_EDGE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  canvas.getContext('2d')?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return canvas.toDataURL('image/webp', 0.85);
}

/** 画像を data URL にする。取得できない・画像でない・CORS で読めないときは null */
async function fetchAsDataUrl(url: string): Promise<string | null> {
  try {
    const res = await fetch(url, {
      referrerPolicy: 'no-referrer',
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });
    const blob = await res.blob();
    // 存在しないパスに HTML を 200 で返すサーバーがあるため、種類も確かめる
    if (!res.ok || !blob.type.startsWith('image/')) return null;
    if (blob.size > SHRINK_OVER_BYTES) {
      try {
        return await shrink(blob);
      } catch {
        // SVG など、縮小できない形式はそのまま埋め込む
      }
    }
    return await toDataUrl(blob);
  } catch {
    return null;
  }
}

/** 画面の ItemIcon と同じ順(用意したイラスト → 指定の画像 → Wikipedia)で探す */
async function embedImage({ item }: RankedEntry): Promise<EmbeddedImage | null> {
  const localUrl = itemIconUrl(item.isEstimated ? undefined : item.id, item.emoji);
  const local = localUrl && (await fetchAsDataUrl(localUrl));
  if (local) return { dataUrl: local };

  const custom = item.imageUrl && (await fetchAsDataUrl(item.imageUrl));
  if (custom) return { dataUrl: custom, creditUrl: item.imageAttributionUrl };

  const wiki = await fetchFreeItemImage(item.plainName);
  const photo = wiki && (await fetchAsDataUrl(wiki.imageUrl));
  return photo ? { dataUrl: photo, creditUrl: wiki.pageUrl } : null;
}

/** 画像が見つかった行だけを entryId で引けるようにして返す */
export async function embedImages(entries: RankedEntry[]): Promise<Map<string, EmbeddedImage>> {
  const images = new Map<string, EmbeddedImage>();
  await Promise.all(
    entries.map(async (entry) => {
      const image = await embedImage(entry);
      if (image) images.set(entry.entryId, image);
    })
  );
  return images;
}
