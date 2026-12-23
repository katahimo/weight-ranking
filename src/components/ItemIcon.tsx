import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { fetchWikiThumbnail, getCachedWikiThumbnail } from '../utils/wikiImage';

/**
 * 比較用絵文字（comparisonIcon）から対応するイラストIDへのマッピング
 */
export const EMOJI_TO_ICON_ID: Record<string, string> = {
  '🧒': 'child',
  '🥛': 'milk',
  '🐳': 'baby_whale',
  '🐘': 'elephant',
  '🐋': 'blue_whale',
  '🌲': 'sequoia',
  '🏢': 'harukas',
  '🗻': 'fuji',
  '🌕': 'moon',
  '🌍': 'earth',
  '🪐': 'jupiter',
  '☀️': 'sun',
  '🌌': 'galaxy',
  '🚗': 'car',
  '✏️': 'pencil',
};

/** 用意したイラストの URL。ファイルがない id もあるので、読めないときの代わりは呼ぶ側で用意する */
export function itemIconUrl(itemId: string | undefined, emoji: string): string | null {
  const id = itemId || EMOJI_TO_ICON_ID[emoji];
  return id ? `${import.meta.env.BASE_URL}img/items/${encodeURIComponent(id)}.webp` : null;
}

interface ItemIconProps {
  /** アイテムID（public/img/items/<id>.webp を参照） */
  itemId?: string;
  /** 明示的に指定された画像URL（カスタム・キャッシュ済みURLなど） */
  imageUrl?: string;
  /** Wikipedia API フォールバック検索用のアイテム名（plainName） */
  queryName?: string;
  /** 最終フォールバック用の絵文字 */
  emoji: string;
  /** アイコンのラベル（alt用。装飾の場合は空） */
  alt?: string;
  /** 表示サイズクラス（例: "w-16 h-16"） */
  className?: string;
  /** フォールバック絵文字用のテキストサイズクラス（例: "text-5xl"） */
  emojiClassName?: string;
  /** 白背景向けの自然な物体の影の強さ（宇宙テーマなど暗い背景では 'none'） */
  shadow?: 'none' | 'sm' | 'md' | 'lg';
  /** マウスオーバーで大きなプレビューを表示するか（デフォルト true） */
  hoverZoom?: boolean;
  /** 宇宙テーマなど暗い背景での拡大プレビュー用 */
  darkPreview?: boolean;
}

const SHADOW_CLASS: Record<NonNullable<ItemIconProps['shadow']>, string> = {
  none: '',
  sm: '[filter:drop-shadow(0_2px_3px_rgba(0,0,0,0.16))]',
  md: '[filter:drop-shadow(0_4px_6px_rgba(0,0,0,0.18))_drop-shadow(0_1px_2px_rgba(0,0,0,0.10))]',
  lg: '[filter:drop-shadow(0_8px_12px_rgba(0,0,0,0.22))_drop-shadow(0_2px_4px_rgba(0,0,0,0.12))]',
};

interface ZoomPos {
  left: number;
  top: number;
}

export const ItemIcon: React.FC<ItemIconProps> = ({
  itemId,
  imageUrl,
  queryName,
  emoji,
  alt = '',
  className = 'w-12 h-12',
  emojiClassName = 'text-4xl',
  shadow = 'sm',
  hoverZoom = true,
  darkPreview = false,
}) => {
  const localUrl = itemIconUrl(itemId, emoji);
  const [localFailed, setLocalFailed] = useState(false);
  const [customFailed, setCustomFailed] = useState(false);
  const [wikiFailed, setWikiFailed] = useState(false);
  const [wikiUrl, setWikiUrl] = useState<string | null>(() =>
    queryName ? getCachedWikiThumbnail(queryName) ?? null : null
  );
  const [zoomPos, setZoomPos] = useState<ZoomPos | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);

  useEffect(() => {
    setLocalFailed(false);
    setCustomFailed(false);
    setWikiFailed(false);
    setZoomPos(null);
  }, [localUrl, imageUrl, queryName]);

  const hasLocal = Boolean(localUrl && !localFailed);
  const hasCustom = Boolean(!hasLocal && imageUrl && !customFailed);
  const shouldTryWiki = Boolean(!hasLocal && !hasCustom && queryName);

  useEffect(() => {
    if (!shouldTryWiki || !queryName) return;
    const cached = getCachedWikiThumbnail(queryName);
    if (cached !== undefined) {
      setWikiUrl(cached);
      return;
    }
    let cancelled = false;
    fetchWikiThumbnail(queryName).then((url) => {
      if (!cancelled) setWikiUrl(url);
    });
    return () => {
      cancelled = true;
    };
  }, [shouldTryWiki, queryName]);

  const handleMouseEnter = () => {
    if (!hoverZoom || !imgRef.current) return;
    const rect = imgRef.current.getBoundingClientRect();
    const boxSize = 336;
    const gap = 14;
    const vw = window.innerWidth;
    const vh = window.innerHeight;

    // 右側に十分なスペースがあれば右、なければ左、どちらも狭ければ中央寄り
    let left = rect.right + gap;
    if (left + boxSize > vw - 12) {
      left = rect.left - boxSize - gap;
    }
    if (left < 12) {
      left = Math.max(12, Math.min(vw - boxSize - 12, rect.left + rect.width / 2 - boxSize / 2));
    }

    let top = rect.top + rect.height / 2 - boxSize / 2;
    top = Math.max(12, Math.min(vh - boxSize - 12, top));

    setZoomPos({ left, top });
  };

  const handleMouseLeave = () => {
    if (zoomPos) setZoomPos(null);
  };

  // 表示する画像ソースを決定（1: ローカルWebP, 2: imageUrl, 3: Wikipedia API）
  let activeSrc: string | null = null;
  let isLocalCutout = false;
  let onImgError: () => void = () => {};

  if (hasLocal && localUrl) {
    activeSrc = localUrl;
    isLocalCutout = true;
    onImgError = () => setLocalFailed(true);
  } else if (hasCustom && imageUrl) {
    activeSrc = imageUrl;
    onImgError = () => setCustomFailed(true);
  } else if (wikiUrl && !wikiFailed) {
    activeSrc = wikiUrl;
    onImgError = () => setWikiFailed(true);
  }

  if (activeSrc) {
    const useDarkBox = darkPreview || shadow === 'none';
    const previewPortal =
      hoverZoom && zoomPos && typeof document !== 'undefined'
        ? createPortal(
            <div
              className={`fixed z-[9999] pointer-events-none w-[336px] h-[336px] p-4 rounded-2xl border-2 shadow-2xl flex flex-col items-center justify-center gap-2 transition-opacity duration-150 ${
                useDarkBox
                  ? 'bg-[#0E1633]/95 border-[#4A5E9E] text-[#F3F0E6]'
                  : 'bg-white/98 border-[#B7C8C1] text-[#1E2A26]'
              }`}
              style={{ left: zoomPos.left, top: zoomPos.top }}
              aria-hidden="true"
            >
              <img
                src={activeSrc}
                alt=""
                referrerPolicy={isLocalCutout ? undefined : 'no-referrer'}
                className={`w-full h-full max-h-[276px] object-contain rounded-lg ${
                  isLocalCutout && !useDarkBox
                    ? '[filter:drop-shadow(0_10px_14px_rgba(0,0,0,0.20))]'
                    : ''
                }`}
              />
              {(queryName || alt) && (
                <div className="text-xs font-bold truncate max-w-full opacity-85">
                  {queryName || alt}
                </div>
              )}
            </div>,
            document.body
          )
        : null;

    return (
      <>
        <img
          ref={imgRef}
          src={activeSrc}
          alt={alt}
          loading="lazy"
          decoding="async"
          referrerPolicy={isLocalCutout ? undefined : 'no-referrer'}
          onError={onImgError}
          onMouseEnter={handleMouseEnter}
          onMouseLeave={handleMouseLeave}
          className={`inline-block object-contain select-none shrink-0 ${
            isLocalCutout ? SHADOW_CLASS[shadow] : 'rounded-lg'
          } ${hoverZoom ? 'cursor-zoom-in' : ''} ${className}`}
          aria-hidden={alt ? undefined : true}
        />
        {previewPortal}
      </>
    );
  }

  // 4. 写真がない場合は絵文字へフォールバック
  return (
    <span
      className={`inline-flex items-center justify-center leading-none select-none shrink-0 ${emojiClassName}`}
      aria-hidden={alt ? undefined : true}
    >
      {emoji}
    </span>
  );
};
