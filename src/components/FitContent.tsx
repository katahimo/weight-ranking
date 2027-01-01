import React, { useCallback, useLayoutEffect, useRef } from 'react';

/** これより縮めると、ふりがなが教室の後ろから読めない。足りない分は枠の中でスクロールさせる */
const MIN_ZOOM = 0.75;
const ZOOM_STEP = 0.01;

interface FitContentProps {
  /** 親の高さが画面に固定されているときだけ true にする */
  enabled: boolean;
  className?: string;
  children: React.ReactNode;
}

/** 親の枠から縦にはみ出すときだけ、はみ出さなくなるところまで中身を縮める */
export const FitContent: React.FC<FitContentProps> = ({ enabled, className, children }) => {
  const contentRef = useRef<HTMLDivElement>(null);

  const fit = useCallback(() => {
    const content = contentRef.current;
    const frame = content?.parentElement;
    if (!content || !frame) return;

    let zoom = 1;
    content.style.zoom = '';
    if (!enabled) return;
    // scrollHeight は端数の丸めで 1px 大きく出ることがある
    while (frame.scrollHeight > frame.clientHeight + 1 && zoom > MIN_ZOOM) {
      zoom = Math.max(MIN_ZOOM, zoom - ZOOM_STEP);
      content.style.zoom = zoom.toFixed(2);
    }
  }, [enabled]);

  useLayoutEffect(fit);

  useLayoutEffect(() => {
    const content = contentRef.current;
    const frame = content?.parentElement;
    if (!enabled || !content || !frame) return;
    const observer = new ResizeObserver(fit);
    observer.observe(frame);
    observer.observe(content);
    return () => observer.disconnect();
  }, [enabled, fit]);

  return (
    <div ref={contentRef} className={className}>
      {children}
    </div>
  );
};
