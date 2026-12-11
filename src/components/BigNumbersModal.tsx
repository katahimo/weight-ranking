import React, { useEffect, useLayoutEffect, useRef } from 'react';
import { X } from 'lucide-react';
import { BIG_NUMBER_TABLE } from '../utils/weightMath';
import { RubyText } from './RubyText';

interface BigNumbersModalProps {
  open: boolean;
  onClose: () => void;
}

/** 4 けたごとの区切り(右から 0 番目が一の位の区切り)。見出しに出す位の名前。 */
const GROUP_LABELS: ReadonlyArray<readonly [string, string]> = [
  ['一', 'いち'],
  ...BIG_NUMBER_TABLE.filter(([, , zeros]) => zeros % 4 === 0).map(
    ([kanji, kana]) => [kanji, kana] as const
  ),
];
const GROUP_COUNT = GROUP_LABELS.length;

/** 表の行。千より小さい一・十・百を先頭に加える */
const ROWS: ReadonlyArray<readonly [string, string, number]> = [
  ['一', 'いち', 0],
  ['十', 'じゅう', 1],
  ['百', 'ひゃく', 2],
  ...BIG_NUMBER_TABLE,
];

/** 「1 の後に 0 を zeros 個」を、右端をそろえた 4 けたの区切りに分ける。空きのマスは null。 */
function toGroups(zeros: number): Array<Array<string | null>> {
  const digits = ['1', ...Array<string>(zeros).fill('0')];
  const padded = [...Array<null>((4 - (digits.length % 4)) % 4).fill(null), ...digits];
  const groups: Array<Array<string | null>> = [];
  for (let i = 0; i < padded.length; i += 4) groups.push(padded.slice(i, i + 4));
  return groups;
}

export const BigNumbersModal: React.FC<BigNumbersModalProps> = ({ open, onClose }) => {
  const scrollRef = useRef<HTMLDivElement>(null);

  // 画面が狭いときは、一の位(右端)が見える位置から表示する
  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (open && el) el.scrollLeft = el.scrollWidth;
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-[#16201D]/55 flex items-center justify-center p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="big-numbers-title"
      onClick={onClose}
    >
      <div
        className="bg-white border-2 border-[#D5E0DB] rounded-2xl max-w-[1360px] w-full max-h-[92vh] flex flex-col shadow-xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 px-5 sm:px-7 pt-5 sm:pt-6 pb-4 border-b border-[#D5E0DB]">
          <div>
            <h2 id="big-numbers-title" className="text-2xl lg:text-3xl font-extrabold text-[#1E2A26]">
              <RubyText text="大{おお}きな 数{かず}の なまえ" />
            </h2>
            <p className="text-sm lg:text-base text-[#55625D] mt-1">
              <RubyText text="1の あとに 0が ならぶよ。4けたごとに 位{くらい}の なまえが かわるよ。" />
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="とじる"
            className="p-2.5 rounded-xl bg-white border border-[#D5E0DB] text-[#1E2A26] hover:bg-[#EAF1ED] transition-colors cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div ref={scrollRef} className="overflow-auto flex-1">
          <table className="big-zeros border-separate border-spacing-0 mx-auto my-4 sm:my-5">
            <thead>
              <tr>
                <th
                  scope="col"
                  className="big-zeros-name sticky left-0 top-0 z-20 bg-white align-bottom text-[#55625D] font-bold"
                >
                  <span className="big-zeros-head-label flex items-end justify-between gap-3">
                    <span>なまえ</span>
                    <span>
                      <RubyText text="0の 数{かず}" />
                    </span>
                  </span>
                </th>
                {Array.from({ length: GROUP_COUNT }, (_, col) => {
                  const [kanji, kana] = GROUP_LABELS[GROUP_COUNT - 1 - col];
                  return (
                    <th
                      key={kanji}
                      scope="col"
                      className="big-zeros-head sticky top-0 z-10 bg-white align-bottom text-[#55625D] font-bold"
                    >
                      <RubyText text={`${kanji}{${kana}}`} />
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody>
              {ROWS.map(([kanji, kana, zeros]) => {
                const groups = toGroups(zeros);
                const emptyCols = GROUP_COUNT - groups.length;
                return (
                  <tr key={kanji} className="group">
                    <th
                      scope="row"
                      className="big-zeros-name sticky left-0 z-10 bg-white text-left font-normal group-hover:bg-[#F5F8F6]"
                    >
                      <span className="flex items-end justify-between gap-3">
                        <span className="text-lg sm:text-xl font-extrabold text-[#1E2A26] leading-none whitespace-nowrap">
                          <RubyText text={`${kanji}{${kana}}`} />
                        </span>
                        <span
                          className="font-num text-xl sm:text-2xl font-extrabold text-[#245E4F] leading-none tabular-nums"
                          aria-label={`0が ${zeros}こ`}
                        >
                          {zeros}
                        </span>
                      </span>
                    </th>
                    {Array.from({ length: emptyCols }, (_, i) => (
                      <td key={`e-${i}`} className="big-zeros-slot" />
                    ))}
                    {groups.map((cells, gi) => {
                      // 右から数えた区切りの番号。偶数・奇数で地色を変え、4 けたずつ数えやすくする
                      const fromRight = groups.length - 1 - gi;
                      return (
                        <td key={gi} className="big-zeros-slot">
                          <span
                            className={`big-zeros-group ${fromRight % 2 === 1 ? 'is-alt' : ''}`}
                            aria-hidden="true"
                          >
                            {cells.map((d, ci) => (
                              <span
                                key={ci}
                                className={`big-zeros-cell font-num ${
                                  d === '1' ? 'is-one' : d === null ? 'is-empty' : ''
                                }`}
                              >
                                {d ?? ''}
                              </span>
                            ))}
                          </span>
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
