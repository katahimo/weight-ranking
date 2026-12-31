import React from 'react';
import { counterOf } from '../data/counters';
import { CATEGORY_SHORT_LABELS } from '../data/defaultItems';
import type { RankedEntry, RankingSortOrder } from '../types';
import type { EmbeddedImage } from '../utils/embedImages';
import { type RankingScope, layoutDigits, rankingTitleRuby } from '../utils/rankingView';
import { type DigitParts, formatWeightCompactRuby } from '../utils/weightMath';
import { ItemDetails } from './ItemDetails';
import { RubyText } from './RubyText';

export interface RankingSheetProps {
  /** 紙面に載せる行(並べ替え・分野の絞り込み済み) */
  entries: RankedEntry[];
  scope: RankingScope;
  sortOrder: RankingSortOrder;
  images: Map<string, EmbeddedImage>;
  date: Date;
}

/** 4 けたの区切りのすき間と、小数点を置くすき間(px) */
const GROUP_GAP = 3;
const POINT_GAP = 9;

/**
 * 紙面のスタイル。書き出した HTML は単独で開くので、アプリの CSS や Web フォントに頼らない。
 */
export const RANKING_SHEET_CSS = `
.sheet { box-sizing: border-box; max-width: 780px; margin: 0 auto; color: #1E2A26;
  font-family: "UD Digi Kyokasho NK-B", "UD デジタル 教科書体 NK-B", "BIZ UDPGothic", "Hiragino Maru Gothic ProN", "Yu Gothic UI", "Meiryo", sans-serif;
  -webkit-print-color-adjust: exact; print-color-adjust: exact; }
.sheet * { box-sizing: border-box; }
.sheet header { display: flex; align-items: flex-end; justify-content: space-between; gap: 16px;
  border-bottom: 3px solid var(--accent); padding-bottom: 8px; margin-bottom: 10px; }
.sheet h1 { font-size: 24px; line-height: 1.6; margin: 0; }
.sheet .meta { font-size: 12px; color: #55625D; white-space: nowrap; }
.sheet .guide { font-size: 11px; line-height: 1.9; color: #55625D; margin: 0 0 8px; }
.sheet ol { list-style: none; margin: 0; padding: 0; }
.sheet li { display: flex; align-items: center; gap: 12px; padding: 8px 0;
  border-bottom: 1px solid #D5E0DB; break-inside: avoid; }
.sheet .rank { flex: none; width: 36px; height: 36px; border-radius: 9px; display: flex; align-items: center;
  justify-content: center; font-size: 17px; font-weight: 800; background: #EAF1ED; color: #55625D; }
.sheet .rank.top { background: var(--accent); color: #fff; }
.sheet .icon { flex: none; width: 60px; height: 60px; display: flex; align-items: center; justify-content: center; font-size: 42px; line-height: 1; }
.sheet .icon img { width: 100%; height: 100%; object-fit: contain; }
.sheet .body { flex: 1; min-width: 0; }
.sheet .line { display: flex; flex-wrap: wrap; align-items: baseline; gap: 0 14px; }
.sheet .name { font-size: 17px; font-weight: 700; line-height: 1.7; }
.sheet .weight { font-size: 17px; font-weight: 800; color: var(--accent); }
.sheet .tag { font-size: 11px; color: #55625D; }
.sheet .bar { display: flex; margin: 3px 0; }
.sheet .bar.right { justify-content: flex-end; }
.sheet .bar span { height: 20px; display: flex; align-items: center; justify-content: center; color: #1E2A26;
  background: var(--accent-soft); border: 1px solid var(--accent); border-left-width: 0; border-right-color: var(--accent-line); }
.sheet .bar span:first-child, .sheet .bar span.group, .sheet .bar span.point { border-left-width: 1px; }
.sheet .bar span.end { border-right-color: var(--accent); }
.sheet .bar span.group { margin-left: ${GROUP_GAP}px; }
.sheet .bar span.point { margin-left: ${POINT_GAP}px; position: relative; }
.sheet .bar span.point::before { content: ""; position: absolute; left: -7px; bottom: 0; width: 5px; height: 5px; border-radius: 50%; background: #1E2A26; }
@media screen and (max-width: 600px) { .sheet .bar span { color: transparent; } }
.sheet .item-details { font-size: 11px; line-height: 1.9; color: #55625D; overflow-wrap: anywhere; }
.sheet .item-details summary { cursor: pointer; }
.sheet .item-details p { margin: 2px 0 0; }
.sheet .item-details a { color: inherit; }
@media print { .sheet .item-details:not([open]), .sheet .item-details summary { display: none; } }
`;

/** 白黒で印刷しても読めるよう、数字は淡い地に濃い色で刷り、棒の長さは枠線でも示す */
const DigitCells: React.FC<{
  parts: DigitParts;
  maxInt: number;
  maxFrac: number;
  anchor: 'left' | 'right';
}> = ({ parts, maxInt, maxFrac, anchor }) => {
  const intLen = parts.int.length;
  const lastIndex = intLen + parts.frac.length - 1;
  // 4 けたの区切りは、整数部は一の位から、小数部は小数点から数える
  const startsGroup = (i: number) => (intLen - i) % 4 === 0;
  const cols = maxInt + maxFrac;
  // すき間を引いた残りを等分する。どの行も同じ幅にして、けたの位置をそろえる
  const gaps =
    (Math.ceil(maxInt / 4) - 1) * GROUP_GAP +
    (maxFrac > 0 ? POINT_GAP + (Math.ceil(maxFrac / 4) - 1) * GROUP_GAP : 0);
  const width = `min(16px, calc((100% - ${gaps}px) / ${cols}))`;
  const fontSize = cols > 60 ? 11 : 13;
  return (
    <div
      className={`bar ${anchor}`}
      style={{ font: `700 ${fontSize}px/1 Arial, sans-serif` }}
      aria-hidden="true"
    >
      {[...(parts.int + parts.frac)].map((digit, i) => {
        const isPoint = i === intLen;
        const classes = [
          isPoint ? 'point' : i > 0 && startsGroup(i) && 'group',
          (i === lastIndex || startsGroup(i + 1)) && 'end',
        ];
        return (
          <span key={i} className={classes.filter(Boolean).join(' ') || undefined} style={{ width }}>
            {digit}
          </span>
        );
      })}
    </div>
  );
};

/** 印刷と HTML 書き出しで共用する、ランキングの紙面 */
export const RankingSheet: React.FC<RankingSheetProps> = ({
  entries,
  scope,
  sortOrder,
  images,
  date,
}) => {
  const isLightest = sortOrder === 'lightest';
  const { digitParts, maxInt, maxFrac } = layoutDigits(entries, sortOrder);
  const style = {
    '--accent': isLightest ? '#1E7C9B' : '#C8323C',
    '--accent-line': isLightest ? '#A3CEDC' : '#EBB4B8',
    '--accent-soft': isLightest ? '#E3F1F6' : '#FBE9EA',
  } as React.CSSProperties;

  return (
    <div className="sheet" style={style}>
      <header>
        <h1>
          <RubyText text={rankingTitleRuby(scope, sortOrder)} />
        </h1>
        <div className="meta">
          {isLightest ? '軽い順' : '重い順'}・{entries.length}こ・{date.toLocaleDateString('ja-JP')}
        </div>
      </header>
      <p className="guide">
        <RubyText
          text={
            isLightest
              ? '左{ひだり}はしが 1g。0が 多{おお}いほど 軽{かる}いよ（10g より 重{おも}いものは グラフなし）'
              : '右{みぎ}はしが 1kg。左{ひだり}に 長{なが}いほど 重{おも}いよ（1kg より 軽{かる}いものは グラフなし）'
          }
        />
      </p>
      <ol>
        {entries.map(({ entryId, item }, idx) => {
          const image = images.get(entryId);
          const parts = digitParts.get(entryId);
          return (
            <li key={entryId}>
              <span className={idx < 3 ? 'rank top' : 'rank'}>{idx + 1}</span>
              <span className="icon">{image ? <img src={image.dataUrl} alt="" /> : item.emoji}</span>
              <div className="body">
                <div className="line">
                  <span className="name">
                    <RubyText text={item.name} />
                  </span>
                  <span className="weight">
                    <RubyText text={formatWeightCompactRuby(item.weight, counterOf(item))} />
                  </span>
                  <span className="tag">
                    {CATEGORY_SHORT_LABELS[item.category]}
                    {item.isEstimated && '・AI推定'}
                  </span>
                </div>
                {parts && (
                  <DigitCells
                    parts={parts}
                    maxInt={maxInt}
                    maxFrac={maxFrac}
                    anchor={isLightest ? 'left' : 'right'}
                  />
                )}
                <ItemDetails item={item} photoCreditUrl={image?.creditUrl} />
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
};
