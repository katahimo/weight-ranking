import React from 'react';
import type { WeightValue } from '../types';
import {
  describeWeightDisplay,
  getFractionDigitsString,
  getIntegerDigitsString,
  splitIntoFourDigitGroups,
  unitLabelRuby,
} from '../utils/weightMath';
import { RubyText } from './RubyText';

interface NumberGridProps {
  weight: WeightValue;
  space?: boolean;
  compact?: boolean;
  animateKey?: string;
}

interface FourCellBlocksProps {
  intDigits: string;
  fracDigits?: string;
  space: boolean;
  compact: boolean;
  maxColsOverride?: number;
}

const FourCellBlocks: React.FC<FourCellBlocksProps> = ({
  intDigits,
  fracDigits = '',
  space,
  compact,
  maxColsOverride,
}) => {
  const groups = splitIntoFourDigitGroups(intDigits);
  const groupCount = groups.length;
  const totalCols =
    maxColsOverride ?? groupCount * 4 + (fracDigits ? fracDigits.length + 1 : 0);

  const cellWidth = compact
    ? Math.max(14, Math.min(28, Math.floor(390 / Math.max(4, totalCols))))
    : totalCols <= 8
      ? 52
      : totalCols <= 16
        ? 44
        : totalCols <= 28
          ? 36
          : totalCols <= 40
            ? 30
            : 26;

  const cellHeight = Math.round(cellWidth * 1.24);
  const fontSize = Math.max(12, Math.round(cellWidth * 0.68));
  const unitFontSize = Math.max(12, Math.min(22, Math.round(cellWidth * 0.44)));

  const totalAnimChars = intDigits.length + fracDigits.length;
  const stepMs = Math.min(60, 1100 / Math.max(1, totalAnimChars));
  let reverseIdx = intDigits.length;

  const borderColor = space ? 'border-[#C9D2F0]' : 'border-[#2A2A2A]';
  const cellDivider = space ? 'border-[#3A4A80]' : 'border-[#C4B89E]';
  const cellBg = space ? 'bg-[#1B2650] text-white' : 'bg-white text-[#2A2A2A]';
  const blankBg = space ? 'bg-[#141D40]' : 'bg-[#F1E9D6]';

  return (
    <>
      {groups.map((grp, grpIdx) => {
        const unitIdx = groupCount - 1 - grpIdx;
        const unitStr = unitLabelRuby(unitIdx);
        const blanksCount = Math.max(0, 4 - grp.length);

        return (
          <div key={`g-${grpIdx}`} className="flex flex-col items-center">
            <div
              className="whitespace-nowrap font-bold leading-snug mb-1 min-h-[1.45em]"
              style={{ fontSize: `${unitFontSize}px` }}
            >
              {unitStr ? <RubyText text={unitStr} /> : <span>&nbsp;</span>}
            </div>
            <div className={`flex border-2 ${borderColor} rounded-[3px] overflow-hidden`}>
              {Array.from({ length: blanksCount }).map((_, bIdx) => (
                <span
                  key={`b-${bIdx}`}
                  className={`flex items-center justify-center ${blankBg} ${
                    bIdx > 0 ? `border-l ${cellDivider}` : ''
                  }`}
                  style={{ width: `${cellWidth}px`, height: `${cellHeight}px` }}
                />
              ))}
              {[...grp].map((ch, cIdx) => {
                reverseIdx--;
                const delay = Math.round(reverseIdx * stepMs);
                const hasLeftBorder = blanksCount > 0 || cIdx > 0;
                return (
                  <span
                    key={`c-${cIdx}`}
                    className={`font-num font-extrabold flex items-center justify-center ${cellBg} ${
                      hasLeftBorder ? `border-l ${cellDivider}` : ''
                    }`}
                    style={{
                      width: `${cellWidth}px`,
                      height: `${cellHeight}px`,
                      fontSize: `${fontSize}px`,
                    }}
                  >
                    <span
                      className="digit-cell-pop inline-block"
                      style={{ animationDelay: `${delay}ms` }}
                    >
                      {ch}
                    </span>
                  </span>
                );
              })}
            </div>
          </div>
        );
      })}

      {fracDigits && (
        <div className="flex items-end gap-1.5">
          <span
            className="font-num font-extrabold leading-none pb-1"
            style={{ fontSize: `${Math.round(fontSize * 1.1)}px` }}
          >
            .
          </span>
          <div className="flex flex-col items-center">
            <div
              className={`whitespace-nowrap font-bold leading-snug mb-1 min-h-[1.45em] ${
                space ? 'text-[#AEB8DA]' : 'text-[#6B6257]'
              }`}
              style={{ fontSize: `${Math.max(11, unitFontSize - 2)}px` }}
            >
              <RubyText text="小数{しょうすう}" />
            </div>
            <div className={`flex border-2 border-dashed ${borderColor} rounded-[3px] overflow-hidden`}>
              {[...fracDigits].map((ch, fIdx) => (
                <span
                  key={`f-${fIdx}`}
                  className={`font-num font-extrabold flex items-center justify-center ${cellBg} ${
                    fIdx > 0 ? `border-l ${cellDivider}` : ''
                  }`}
                  style={{
                    width: `${cellWidth}px`,
                    height: `${cellHeight}px`,
                    fontSize: `${fontSize}px`,
                  }}
                >
                  <span
                    className="digit-cell-pop inline-block"
                    style={{ animationDelay: `${Math.round((fIdx + 1) * 55)}ms` }}
                  >
                    {ch}
                  </span>
                </span>
              ))}
            </div>
          </div>
        </div>
      )}
    </>
  );
};

/**
 * Renders the signature 4-cell Japanese place-value grid (万・億・兆・京・垓・𥝱...)
 * - >= 1 kg: kg grid
 * - 1 g <= w < 1 kg: g grid
 * - < 1 g: 1-significant-digit fraction (numerator over 4-cell Japanese place-value denominator) in g
 */
export const NumberGrid: React.FC<NumberGridProps> = ({
  weight,
  space = false,
  compact = false,
  animateKey,
}) => {
  const display = describeWeightDisplay(weight);

  // Case 1: Sub-1g fraction display (e.g. 1/1000 g, 2/100億 g, 1/100溝 g)
  if (display.kind === 'g-fraction' && display.fraction) {
    const { numerator, denominatorDigits, denominatorPow10 } = display.fraction;
    const borderColor = space ? 'border-[#C9D2F0]' : 'border-[#2A2A2A]';
    const barColor = space ? 'bg-[#C9D2F0]' : 'bg-[#2A2A2A]';
    const cellBg = space ? 'bg-[#1B2650] text-white' : 'bg-white text-[#2A2A2A]';
    const numCellW = compact ? 28 : 48;
    const numCellH = Math.round(numCellW * 1.18);
    const numFontSize = Math.round(numCellW * 0.68);
    const denomCols = Math.ceil((denominatorDigits.length || 4) / 4) * 4;

    return (
      <div
        key={animateKey}
        className="flex items-center justify-center gap-3 max-w-full"
        aria-label={`分数表示 ${display.compactPlain}`}
      >
        <div className="flex flex-col items-center gap-2 max-w-full">
          {/* Numerator box */}
          <div className="flex flex-col items-center">
            <div className={`flex border-2 ${borderColor} rounded-[3px] overflow-hidden`}>
              <span
                className={`font-num font-extrabold flex items-center justify-center ${cellBg}`}
                style={{
                  width: `${numCellW}px`,
                  height: `${numCellH}px`,
                  fontSize: `${numFontSize}px`,
                }}
              >
                <span className="digit-cell-pop inline-block">{numerator}</span>
              </span>
            </div>
          </div>

          {/* Fraction bar */}
          <div className={`w-full min-w-[120px] h-[3px] rounded-full ${barColor}`} />

          {/* Denominator 4-cell place-value grid */}
          {denominatorDigits ? (
            <div className="flex flex-wrap items-end justify-center gap-x-2 gap-y-2 max-w-full">
              <FourCellBlocks
                intDigits={denominatorDigits}
                space={space}
                compact={compact}
                maxColsOverride={denomCols}
              />
            </div>
          ) : (
            <div className="font-num font-extrabold text-xl">
              10<sup>{denominatorPow10}</sup>
            </div>
          )}
        </div>

        <div
          className="font-num font-extrabold leading-none pl-1"
          style={{ fontSize: compact ? '20px' : '32px' }}
        >
          g
        </div>
      </div>
    );
  }

  // Case 2: 1 g <= w < 1 kg -> display in grams (g)
  if (display.kind === 'g' && display.gramsValue !== undefined) {
    const gStr = String(display.gramsValue);
    const [gInt, gFrac = ''] = gStr.split('.');
    const unitPx = compact ? 18 : 30;
    return (
      <div
        key={animateKey}
        className="flex flex-wrap items-end justify-center gap-x-2.5 gap-y-3 max-w-full"
        aria-label="4マスごとの位取り表（グラム）"
      >
        <FourCellBlocks
          intDigits={gInt || '0'}
          fracDigits={gFrac}
          space={space}
          compact={compact}
        />
        <div
          className="font-num font-extrabold leading-none pb-2 pl-1"
          style={{ fontSize: `${unitPx}px` }}
        >
          g
        </div>
      </div>
    );
  }

  // Case 3: >= 1 kg -> display in kilograms (kg)
  const intDigits = getIntegerDigitsString(weight);
  const fracDigits = getFractionDigitsString(weight);
  const groups = splitIntoFourDigitGroups(intDigits);
  const totalCols = groups.length * 4 + (fracDigits ? fracDigits.length + 1 : 0);
  const cellWidth = compact
    ? Math.max(14, Math.min(28, Math.floor(390 / Math.max(4, totalCols))))
    : totalCols <= 8
      ? 52
      : totalCols <= 16
        ? 44
        : totalCols <= 28
          ? 36
          : totalCols <= 40
            ? 30
            : 26;

  return (
    <div
      key={animateKey}
      className="flex flex-wrap items-end justify-center gap-x-2.5 gap-y-3 max-w-full"
      aria-label="4マスごとの位取り表（キログラム）"
    >
      <FourCellBlocks
        intDigits={intDigits}
        fracDigits={fracDigits}
        space={space}
        compact={compact}
      />
      <div
        className="font-num font-extrabold leading-none pb-2 pl-1"
        style={{ fontSize: `${Math.max(18, Math.round(cellWidth * 0.62))}px` }}
      >
        kg
      </div>
    </div>
  );
};
