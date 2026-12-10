import React from 'react';
import type { WeightValue } from '../types';
import {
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

/**
 * Renders the signature 4-cell Japanese place-value grid (万・億・兆・京・垓・𥝱...)
 * directly faithful to the classroom worksheet HTML, plus decimal support for light items (< 1kg).
 */
export const NumberGrid: React.FC<NumberGridProps> = ({
  weight,
  space = false,
  compact = false,
  animateKey,
}) => {
  const intDigits = getIntegerDigitsString(weight);
  const fracDigits = getFractionDigitsString(weight);
  const groups = splitIntoFourDigitGroups(intDigits);
  const groupCount = groups.length;
  const totalCols = groupCount * 4 + (fracDigits ? fracDigits.length + 1 : 0);

  // Adaptive cell size so even 53-digit cosmic numbers stay legible and never clip
  const cellWidth = compact
    ? Math.max(16, Math.min(30, Math.floor(420 / Math.max(4, totalCols))))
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
  const fontSize = Math.max(13, Math.round(cellWidth * 0.68));
  const unitFontSize = Math.max(13, Math.min(22, Math.round(cellWidth * 0.44)));

  const totalAnimChars = intDigits.length + fracDigits.length;
  const stepMs = Math.min(60, 1100 / Math.max(1, totalAnimChars));

  let reverseIdx = intDigits.length;

  const borderColor = space ? 'border-[#C9D2F0]' : 'border-[#2A2A2A]';
  const cellDivider = space ? 'border-[#3A4A80]' : 'border-[#C4B89E]';
  const cellBg = space ? 'bg-[#1B2650] text-white' : 'bg-white text-[#2A2A2A]';
  const blankBg = space ? 'bg-[#141D40]' : 'bg-[#F1E9D6]';

  return (
    <div
      key={animateKey}
      className="flex flex-wrap items-end justify-center gap-x-2.5 gap-y-3 max-w-full"
      aria-label="4マスごとの位取り表"
    >
      {groups.map((grp, grpIdx) => {
        const unitIdx = groupCount - 1 - grpIdx;
        const unitStr = unitLabelRuby(unitIdx);
        const blanksCount = Math.max(0, 4 - grp.length);

        return (
          <div key={`g-${grpIdx}`} className="flex flex-col items-center">
            <div
              className="whitespace-nowrap font-bold leading-snug mb-1 min-h-[1.5em]"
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
                    style={{ width: `${cellWidth}px`, height: `${cellHeight}px`, fontSize: `${fontSize}px` }}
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
              className="whitespace-nowrap font-bold leading-snug mb-1 min-h-[1.5em] text-[#6B6257]"
              style={{ fontSize: `${Math.max(12, unitFontSize - 2)}px` }}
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
                  style={{ width: `${cellWidth}px`, height: `${cellHeight}px`, fontSize: `${fontSize}px` }}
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

      <div
        className="font-num font-extrabold leading-none pb-2 pl-1"
        style={{ fontSize: `${Math.max(18, Math.round(cellWidth * 0.62))}px` }}
      >
        kg
      </div>
    </div>
  );
};
