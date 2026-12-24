// 書き込み用ワークシートの PDF を作る(npm run worksheet)。
// BIZ UDPGothic と Chrome が入った PC で実行し、できた PDF をコミットする。
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { BIG_NUMBER_TABLE, unitLabelRuby } from '../src/utils/weightMath.ts';

const OUT = fileURLToPath(new URL('../public/worksheet/omosa-worksheet.pdf', import.meta.url));
const CHROME = process.env.CHROME_PATH ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe';
// 新しいプロファイルで起動するたびに Windows のログオン失敗が記録されるため、固定のものを使う
const PROFILE =
  process.env.CHROME_PROFILE ?? path.join(homedir(), 'AppData/Local/headless-browser-profile/chrome');

const ruby = (text) =>
  text.replace(/([一-龠々\u{20000}-\u{2FFFF}]+)\{([^}]+)\}/gu, '<ruby>$1<rt>$2</rt></ruby>');
const range = (n) => Array.from({ length: n }, (_, i) => i);
/** 4 けたの区切りの名前。いちばん右の区切りには呼び名がないので空 */
const unitName = (i) => ruby(unitLabelRuby(i));

/** 4 けたずつのマスを横に並べる。cell(place) は 1 マス分の HTML(place は右から 0 始まりのけた) */
const groupsHtml = (count, cell, label = () => '') =>
  range(count)
    .map((_, col) => {
      const unit = count - 1 - col;
      const four = range(4).map((k) => cell(unit * 4 + 3 - k)).join('');
      return `<div class="group ${unit % 2 ? 'tint' : ''}">${label(unit)}<span>${four}</span></div>`;
    })
    .join('');

// ---------------------------------------------------------------- 1 ページ目: 大きな 数の なまえ

/** [漢字, かな, 0 の数] */
const PLACES = [['一', 'いち', 0], ['十', 'じゅう', 1], ['百', 'ひゃく', 2], ...BIG_NUMBER_TABLE];
const UNIT_COUNT = PLACES.at(-1)[2] / 4 + 1;

const namesTable = `<div class="names">
<div class="line top"><b>なまえ</b><b class="zeros">${ruby('0の 数{かず}')}</b><div class="grid">${groupsHtml(UNIT_COUNT, () => '<i></i>', (unit) => `<b>${unitName(unit)}</b>`)}</div></div>
${PLACES.map(([kanji, kana, zeros]) => {
  const cell = (place) =>
    place > zeros ? '<i class="none"></i>' : place === zeros ? '<i class="one">1</i>' : '<i>0</i>';
  return `<div class="line"><b>${ruby(`${kanji}{${kana}}`)}</b><b class="zeros">${zeros}</b><div class="grid">${groupsHtml(UNIT_COUNT, cell)}</div></div>`;
}).join('')}</div>`;

// ---------------------------------------------------------------- 2・3 ページ目: 書き込む表

/** thing・cell・gap は「もの」の欄、1 マス、4 けたの区切りの幅(mm)。decimals は小数のマスの数 */
function table({ rows, thing, groups, cell, gap, unit, decimals = 0 }) {
  const row = (isHead) => {
    const label = isHead ? (i) => `<b>${unitName(i)}</b>` : undefined;
    const digits = groupsHtml(groups, (place) => `<i>${isHead ? place + 1 : ''}</i>`, label);
    const fraction = decimals
      ? `<em></em><div class="group fraction">${isHead ? `<b>${ruby('小数{しょうすう}')}</b>` : ''}<span>${'<i></i>'.repeat(decimals)}</span></div>`
      : '';
    return `<div class="row ${isHead ? 'head' : ''}"><div class="thing">${isHead ? 'もの' : ''}</div><div class="grid">${digits}${fraction}<strong>${unit}</strong></div></div>`;
  };
  return `<div class="table" style="--cell:${cell}mm;--gap:${gap}mm;--thing:${thing}mm">${row(true)}${row(false).repeat(rows)}</div>`;
}

const sheetHeader = (title) => `<header><h1>${ruby(title)}</h1><div class="who">
<span class="blank short"></span>${ruby('年{ねん}')}<span class="blank short"></span>${ruby('組{くみ}')}
<span class="label">${ruby('名前{なまえ}')}</span><span class="blank long"></span></div></header>`;

const gramTable = table({ rows: 4, thing: 60, groups: 1, cell: 9.2, gap: 2, unit: 'g', decimals: 2 });

const PAGES = [
  `<header><h1>${ruby('大{おお}きな 数{かず}の なまえ')}</h1><p>${ruby('1の あとに 0が ならぶよ。4けたごとに 位{くらい}の なまえが かわるよ。')}</p></header>
${namesTable}`,
  `${sheetHeader('大{おお}きな ものの 重{おも}さ')}
<p>${ruby('右{みぎ}はしの マスから つめて 書{か}こう。')}</p>
${table({ rows: 13, thing: 50, groups: 8, cell: 6.3, gap: 1.6, unit: 'kg' })}`,
  `${sheetHeader('小{ちい}さな ものの 重{おも}さ')}
<h2>${ruby('何{なん} g かな？')}</h2>
<div class="pair">${gramTable}${gramTable}</div>
<h2>${ruby('1g より 軽{かる}い ものは、何{なん}こ あつまると 1g に なるかな？')}</h2>
${table({ rows: 7, thing: 39, groups: 8, cell: 6.2, gap: 1.6, unit: 'こで 1g' })}`,
];

const html = `<!doctype html><html lang="ja"><meta charset="utf-8"><title>重さしらべ ワークシート</title><style>
@page { size: A4 landscape; margin: 0; }
* { box-sizing: border-box; }
body { margin: 0; color: #1E2A26; font-family: "BIZ UDPGothic"; }
section { width: 297mm; height: 210mm; padding: 9mm 10mm; overflow: hidden; break-after: page; }
section:last-child { break-after: auto; }
rt { font-size: 50%; }
i { font-style: normal; }
header { display: flex; align-items: flex-end; justify-content: space-between; }
h1 { margin: 0; font-size: 7mm; line-height: 1.5; }
h2 { margin: 3mm 0 1.5mm; font-size: 4.8mm; line-height: 1.7; }
p { margin: 1mm 0 1.5mm; font-size: 4mm; line-height: 1.7; }
.who { display: flex; align-items: flex-end; font-size: 4.6mm; }
.blank { display: inline-block; height: 10mm; border-bottom: .4mm solid; margin: 0 1.5mm; }
.short { width: 14mm; } .long { width: 72mm; margin-right: 0; } .label { margin-left: 6mm; }
.grid { display: flex; align-items: flex-end; gap: var(--gap); }
.group { display: flex; flex-direction: column; align-items: center; height: 100%; }
.group span { flex: 1; display: flex; border: .4mm solid; }
.group i { width: var(--cell); }
.tint i { background: #E6EFEA; }

.names { --cell: 3mm; --gap: 1mm; margin-top: 2mm; }
.line { display: flex; align-items: center; height: 7.6mm; border-top: .2mm solid #D5E0DB; }
.line > b { width: 25mm; font-size: 4.2mm; line-height: 1; padding-top: 1.4mm; white-space: nowrap; }
.line > .zeros { width: 13mm; padding: 0 3mm 0 0; text-align: right; color: #245E4F; }
.names .group { width: 12.2mm; }
.names .group span { flex: none; height: 4.8mm; border: 0; }
.names .group i { outline: .2mm solid #87938E; outline-offset: -.1mm; text-align: center; font: 700 2.9mm/4.8mm "BIZ UDPGothic"; }
.names .group i.none { outline: 0; background: none; }
.names .group i.one { color: #C8323C; }
.top { height: 8mm; border: 0; align-items: flex-end; padding-bottom: 1mm; }
.top > b, .top > .zeros { font-size: 3.2mm; color: #55625D; padding-top: 0; white-space: nowrap; }
.top .group b { font-size: 2.9mm; line-height: 1; white-space: nowrap; }
.top .group span { display: none; }

.pair { display: flex; justify-content: space-between; }
.row { display: flex; justify-content: space-between; gap: var(--gap); height: 11.8mm; }
.row + .row { margin-top: -.4mm; }
.thing { width: var(--thing); border: .4mm solid; }
.table .group i + i { border-left: .25mm dotted #87938E; }
.head { height: 11mm; }
.head .thing { display: flex; align-items: flex-end; justify-content: center; padding-bottom: 1mm; font-size: 4mm; font-weight: 700; }
.head .group b { min-height: 6.6mm; font-size: 3.9mm; line-height: 7mm; white-space: nowrap; }
.head .group i { text-align: center; font-size: 2.5mm; line-height: 3.6mm; color: #55625D; }
.head em, .head strong { visibility: hidden; }
.fraction span { border-style: dashed; }
.head .fraction b { font-size: 3.2mm; }
em { width: 1.6mm; height: 1.6mm; border-radius: 50%; background: currentColor; }
strong { font-size: 5mm; white-space: nowrap; line-height: 1; margin-bottom: 1.5mm; }
</style>${PAGES.map((page) => `<section>${page}</section>`).join('')}</html>`;

const dir = mkdtempSync(path.join(tmpdir(), 'omosa-worksheet-'));
try {
  const source = path.join(dir, 'worksheet.html');
  writeFileSync(source, html);
  execFileSync(
    CHROME,
    [
      '--headless=new',
      `--user-data-dir=${PROFILE}`,
      '--no-pdf-header-footer',
      `--print-to-pdf=${OUT}`,
      pathToFileURL(source).href,
    ],
    { stdio: 'inherit', timeout: 60_000 }
  );
} finally {
  rmSync(dir, { recursive: true, force: true });
}
console.log(`${OUT} (${Math.round(statSync(OUT).size / 1024)} KB)`);
