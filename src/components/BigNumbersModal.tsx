import React from 'react';
import { X } from 'lucide-react';
import { BIG_NUMBER_TABLE } from '../utils/weightMath';
import { RubyText } from './RubyText';

interface BigNumbersModalProps {
  open: boolean;
  onClose: () => void;
}

export const BigNumbersModal: React.FC<BigNumbersModalProps> = ({ open, onClose }) => {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="big-numbers-title"
      onClick={onClose}
    >
      <div
        className="bg-[#FFF8E8] border-2 border-[#E2D5B9] rounded-2xl max-w-5xl w-full max-h-[88vh] overflow-y-auto p-6 lg:p-8 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 mb-6">
          <div>
            <h2 id="big-numbers-title" className="text-2xl lg:text-4xl font-extrabold text-[#2A2A2A]">
              <RubyText text="大{おお}きな 数{かず}の なまえ" />
            </h2>
            <p className="text-base text-[#6B6257] mt-1">
              <RubyText text="1の あとに 0が いくつ ならぶかな？（4けたごとに かわるよ）" />
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="とじる"
            className="p-2.5 rounded-xl bg-white border border-[#E2D5B9] text-[#2A2A2A] hover:bg-[#F3EAD5] transition-colors cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-3.5">
          {BIG_NUMBER_TABLE.map(([kanji, kana, zeros], idx) => (
            <div
              key={kanji}
              className={`bg-white rounded-xl border-2 p-4 flex flex-col items-center justify-center text-center min-h-[124px] ${
                idx >= 13 ? 'border-[#E8731A]' : 'border-[#E2D5B9]'
              }`}
            >
              <div
                className={`font-extrabold text-[#2A2A2A] leading-snug ${
                  kanji.length === 1
                    ? 'text-4xl'
                    : kanji.length === 3
                      ? 'text-2xl'
                      : 'text-xl'
                }`}
              >
                <RubyText text={`${kanji}{${kana}}`} />
              </div>
              <div className="font-num text-sm font-bold text-[#E8731A] mt-2">
                0が {zeros}こ
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
