import React, { useLayoutEffect, useRef, useState } from 'react';

interface DigitBarProps {
  /** 整数部の数字(1kg 未満は "0") */
  int: string;
  /** 小数部の数字(なければ空文字) */
  frac: string;
  /** 表示中の行の中で最も長い整数部のけた数。小数点の位置を全行でそろえるのに使う */
  maxInt: number;
  /** 表示中の行の中で最も長い小数部のけた数 */
  maxFrac: number;
  color: string;
}

const GROUP_GAP = 2;
const MIN_CELL = 3;
const MAX_CELL = 15;
const TEXT_MIN_CELL = 10;

/** 4 けたの区切りのすき間の数(整数部は一の位から、小数部は小数点から数える) */
function gapCount(len: number): number {
  return Math.max(0, Math.ceil(len / 4) - 1);
}

/**
 * 重さを 1 けた 1 マスで並べたグラフ。小数点の位置を行どうしでそろえるので、
 * 重いものほど左へ長く、軽いものほど小数点の右に 0 が多く並ぶ。
 */
export const DigitBar: React.FC<DigitBarProps> = ({ int, frac, maxInt, maxFrac, color }) => {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    observer.observe(el);
    setWidth(el.clientWidth);
    return () => observer.disconnect();
  }, []);

  const hasFracCol = maxFrac > 0;
  const pointW = hasFracCol ? 5 : 0;
  const gaps = (gapCount(maxInt) + gapCount(maxFrac)) * GROUP_GAP + pointW;
  const cols = maxInt + maxFrac;
  const cell = width
    ? Math.max(MIN_CELL, Math.min(MAX_CELL, Math.floor((width - gaps) / Math.max(1, cols))))
    : MIN_CELL;
  const showText = cell >= TEXT_MIN_CELL;
  const height = showText ? 16 : 10;

  // 一番上の位(0 以外で最初に出る数字)を探す。その数字から右が「数の長さ」になる
  const all = int + frac;
  const firstSig = all.search(/[1-9]/);

  const renderCell = (d: string, globalIdx: number, gapBefore: boolean, isFrac: boolean) => {
    const significant = d !== '0';
    const beforeFirst = firstSig === -1 || globalIdx < firstSig;
    // 整数部の先頭の 0(1kg 未満の「0.」)と、小数点直後で有効数字より前の 0 を区別して見せる
    const isPlaceholderZero = !significant && beforeFirst && !isFrac;
    return (
      <span
        key={`${isFrac ? 'f' : 'i'}-${globalIdx}`}
        className="font-num inline-flex items-center justify-center shrink-0 font-extrabold leading-none"
        style={{
          width: cell,
          height,
          marginLeft: gapBefore ? GROUP_GAP : 0,
          fontSize: Math.max(9, Math.round(cell * 0.78)),
          backgroundColor: significant ? color : isPlaceholderZero ? 'transparent' : '#E3ECE7',
          color: significant ? '#fff' : '#55625D',
          borderRadius: 2,
          boxShadow: significant ? 'none' : 'inset 0 0 0 1px rgba(30, 42, 38, 0.14)',
        }}
      >
        {showText ? d : ''}
      </span>
    );
  };

  const intPad = maxInt - int.length;
  const fracPad = maxFrac - frac.length;

  return (
    <div
      ref={ref}
      className="w-full min-w-0 flex items-center overflow-hidden"
      // 幅を中身(マスの数)から決めず、親の幅に合わせる。これがないと行が横にはみ出す
      style={{ contain: 'inline-size' }}
      aria-hidden="true"
    >
      {/* 整数部: 右(一の位)でそろえる */}
      {Array.from({ length: intPad }, (_, i) => {
        const pos = maxInt - 1 - i;
        return (
          <span
            key={`ip-${i}`}
            className="shrink-0"
            style={{ width: cell, marginLeft: i > 0 && pos % 4 === 3 ? GROUP_GAP : 0 }}
          />
        );
      })}
      {int.split('').map((d, i) => {
        const pos = int.length - 1 - i;
        const gapBefore = intPad + i > 0 && pos % 4 === 3;
        return renderCell(d, i, gapBefore, false);
      })}
      {hasFracCol && (
        <span
          className="shrink-0 flex items-end justify-center"
          style={{ width: pointW, height }}
        >
          {frac && <span className="block w-[3px] h-[3px] rounded-full bg-[#1E2A26]" />}
        </span>
      )}
      {frac.split('').map((d, i) => renderCell(d, int.length + i, i > 0 && i % 4 === 0, true))}
      {Array.from({ length: fracPad }, (_, i) => (
        <span key={`fp-${i}`} className="shrink-0" style={{ width: cell }} />
      ))}
    </div>
  );
};
