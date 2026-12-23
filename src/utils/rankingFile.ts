import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import {
  RANKING_SHEET_CSS,
  RankingSheet,
  type RankingSheetProps,
} from '../components/RankingSheet';
import { CATEGORY_ORDER } from '../data/defaultItems';
import type { RankedEntry, RankingExportFile, WeightItem, WeightValue } from '../types';

const APP_NAME = 'ものとその重さ ランキング';
const DATA_ELEMENT_ID = 'omosa-ranking-data';
const PRINT_HOST_ID = 'print-sheet';

function renderSheetHtml(props: RankingSheetProps): string {
  const container = document.createElement('div');
  const root = createRoot(container);
  flushSync(() => root.render(createElement(RankingSheet, props)));
  const html = container.innerHTML;
  root.unmount();
  return html;
}

// ---------------------------------------------------------------- 書き出し

/** 画像も読み込み用データも 1 つに収めた HTML。allEntries は絞り込みに関係なく全件を渡す */
export function buildRankingHtml(sheet: RankingSheetProps, allEntries: RankedEntry[]): string {
  const payload: RankingExportFile = {
    version: 1,
    exportedAt: sheet.date.toISOString(),
    appName: APP_NAME,
    entries: allEntries,
  };
  // データの中の "</script>" で要素が閉じないようにする
  const json = JSON.stringify(payload).replace(/</g, '\\u003c');
  return `<!doctype html>
<html lang="ja">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${APP_NAME}</title>
<style>
@page { size: A4; margin: 12mm; }
body { margin: 0; padding: 16px; background: #fff; }
.tools { max-width: 780px; margin: 0 auto 16px; padding: 10px 14px; border-radius: 10px; background: #E4EFEA;
  display: flex; align-items: center; gap: 14px; font: 13px/1.6 sans-serif; color: #184237; }
.tools button { flex: none; padding: 8px 18px; border: 0; border-radius: 8px; background: #245E4F; color: #fff; font: bold 14px sans-serif; cursor: pointer; }
@media print { body { padding: 0; } .tools { display: none; } }
${RANKING_SHEET_CSS}</style>
</head>
<body>
<div class="tools"><button type="button" onclick="print()">印刷する</button><span>アプリの「読み込み」でこのファイルを選ぶと、ランキング（全${allEntries.length}件）を元に戻せます。</span></div>
${renderSheetHtml(sheet)}
<script type="application/json" id="${DATA_ELEMENT_ID}">${json}</script>
</body>
</html>
`;
}

export function downloadRankingHtml(sheet: RankingSheetProps, allEntries: RankedEntry[]): void {
  const blob = new Blob([buildRankingHtml(sheet, allEntries)], { type: 'text/html' });
  const url = URL.createObjectURL(blob);
  const { date } = sheet;
  const ymd = [date.getFullYear(), date.getMonth() + 1, date.getDate()]
    .map((n) => String(n).padStart(2, '0'))
    .join('-');
  const a = document.createElement('a');
  a.href = url;
  a.download = `omosa-ranking-${ymd}.html`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  // すぐに消すと、保存が始まる前に無効になるブラウザがある
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

// ---------------------------------------------------------------- 印刷

/** 紙面を body の直下に置いて印刷する。印刷時にアプリ本体を隠すのは index.css */
export async function printRanking(sheet: RankingSheetProps): Promise<void> {
  document.getElementById(PRINT_HOST_ID)?.remove();
  const host = document.createElement('div');
  host.id = PRINT_HOST_ID;
  // アプリの CSS と混ざらないよう shadow DOM に入れる
  const shadow = host.attachShadow({ mode: 'open' });
  shadow.innerHTML = `<style>${RANKING_SHEET_CSS}</style>${renderSheetHtml(sheet)}`;
  document.body.appendChild(host);
  await Promise.allSettled([...shadow.querySelectorAll('img')].map((img) => img.decode()));

  // iOS は print() も afterprint も印刷画面が閉じる前に終わるので、次に画面を操作したときに片付ける
  const cleanup = () => {
    host.remove();
    window.removeEventListener('pointerdown', cleanup);
    window.removeEventListener('keydown', cleanup);
  };
  window.addEventListener('pointerdown', cleanup);
  window.addEventListener('keydown', cleanup);
  window.print();
}

// ---------------------------------------------------------------- 読み込み

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;
const asText = (v: unknown): string | undefined => (typeof v === 'string' && v ? v : undefined);
const asHttpUrl = (v: unknown): string | undefined =>
  typeof v === 'string' && /^https?:\/\//i.test(v) ? v : undefined;
const asImageUrl = (v: unknown): string | undefined =>
  asHttpUrl(v) ?? (typeof v === 'string' && v.startsWith('data:image/') ? v : undefined);

function parseWeight(v: unknown): WeightValue | null {
  if (!isRecord(v)) return null;
  const { mode, mantissa, digits, decimalKg } = v;
  if (mode === 'decimal') {
    return typeof decimalKg === 'number' && decimalKg >= 0 ? { mode, decimalKg } : null;
  }
  if (mode === 'integer' && typeof mantissa === 'string' && /\d/.test(mantissa)) {
    return { mode, mantissa, digits: typeof digits === 'number' ? digits : undefined };
  }
  return null;
}

function parseItem(v: unknown): WeightItem | null {
  if (!isRecord(v)) return null;
  const weight = parseWeight(v.weight);
  const id = asText(v.id);
  const name = asText(v.name);
  if (!weight || !id || !name) return null;
  return {
    id,
    name,
    plainName: asText(v.plainName) ?? name.replace(/\{[^}]+\}/g, ''),
    aliases: Array.isArray(v.aliases) ? v.aliases.filter((a) => typeof a === 'string') : [],
    sub: asText(v.sub) ?? '',
    emoji: asText(v.emoji) ?? '⚖️',
    imageUrl: asImageUrl(v.imageUrl),
    imageAttributionUrl: asHttpUrl(v.imageAttributionUrl),
    category: CATEGORY_ORDER.find((c) => c === v.category) ?? 'everyday',
    weight,
    space: v.space === true,
    comparisonText: asText(v.comparisonText),
    counter: asText(v.counter),
    comparisonIcon: asText(v.comparisonIcon),
    comparisonCount: typeof v.comparisonCount === 'number' ? v.comparisonCount : undefined,
    source: asText(v.source) ?? '',
    sourceUrl: asHttpUrl(v.sourceUrl),
    isEstimated: v.isEstimated === true,
    estimateReason: asText(v.estimateReason),
    isCustom: v.isCustom === true,
  };
}

/** 書き出した HTML と、以前の版が書き出した JSON の両方を読む。読めなければ、画面に出す文で例外を投げる */
export function parseRankingFile(text: string): RankedEntry[] {
  let json = text;
  if (text.trimStart().startsWith('<')) {
    // DOMParser で開いた文書のスクリプトは動かない
    const doc = new DOMParser().parseFromString(text, 'text/html');
    json = doc.getElementById(DATA_ELEMENT_ID)?.textContent ?? '';
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch {
    throw new Error('ランキングの ファイルでは ないようです。');
  }
  const rawEntries = !Array.isArray(parsed) && isRecord(parsed) ? parsed.entries : parsed;
  if (!Array.isArray(rawEntries)) throw new Error('ファイルの けいしきが ちがいます。');

  const entries = new Map<string, RankedEntry>();
  for (const raw of rawEntries) {
    if (!isRecord(raw)) continue;
    const item = parseItem(raw.item);
    const entryId = asText(raw.entryId);
    if (!item || !entryId) continue;
    entries.set(entryId, {
      entryId,
      item,
      addedAt: typeof raw.addedAt === 'number' ? raw.addedAt : Date.now(),
      askedQuery: asText(raw.askedQuery) ?? item.plainName,
    });
  }
  if (entries.size === 0) throw new Error('よみこめる ランキングデータが ありませんでした。');
  return [...entries.values()];
}
