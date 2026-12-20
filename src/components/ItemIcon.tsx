import React, { useEffect, useState } from 'react';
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
}

const SHADOW_CLASS: Record<NonNullable<ItemIconProps['shadow']>, string> = {
  none: '',
  sm: '[filter:drop-shadow(0_2px_3px_rgba(0,0,0,0.16))]',
  md: '[filter:drop-shadow(0_4px_6px_rgba(0,0,0,0.18))_drop-shadow(0_1px_2px_rgba(0,0,0,0.10))]',
  lg: '[filter:drop-shadow(0_8px_12px_rgba(0,0,0,0.22))_drop-shadow(0_2px_4px_rgba(0,0,0,0.12))]',
};

export const ItemIcon: React.FC<ItemIconProps> = ({
  itemId,
  imageUrl,
  queryName,
  emoji,
  alt = '',
  className = 'w-12 h-12',
  emojiClassName = 'text-4xl',
  shadow = 'sm',
}) => {
  const resolvedId = itemId || EMOJI_TO_ICON_ID[emoji];
  const [localFailed, setLocalFailed] = useState(false);
  const [customFailed, setCustomFailed] = useState(false);
  const [wikiFailed, setWikiFailed] = useState(false);
  const [wikiUrl, setWikiUrl] = useState<string | null>(() =>
    queryName ? getCachedWikiThumbnail(queryName) ?? null : null
  );

  useEffect(() => {
    setLocalFailed(false);
    setCustomFailed(false);
    setWikiFailed(false);
  }, [resolvedId, imageUrl, queryName]);

  const hasLocal = Boolean(resolvedId && !localFailed);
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

  // 1. 辞書255件のローカル WebP リアル写真
  if (hasLocal && resolvedId) {
    const src = `${import.meta.env.BASE_URL}img/items/${resolvedId}.webp`;
    return (
      <img
        src={src}
        alt={alt}
        loading="lazy"
        decoding="async"
        onError={() => setLocalFailed(true)}
        className={`inline-block object-contain select-none shrink-0 ${SHADOW_CLASS[shadow]} ${className}`}
        aria-hidden={alt ? undefined : true}
      />
    );
  }

  // 2. 明示的に指定された imageUrl
  if (hasCustom && imageUrl) {
    return (
      <img
        src={imageUrl}
        alt={alt}
        loading="lazy"
        decoding="async"
        referrerPolicy="no-referrer"
        onError={() => setCustomFailed(true)}
        className={`inline-block object-cover rounded-xl select-none shrink-0 ${className}`}
        aria-hidden={alt ? undefined : true}
      />
    );
  }

  // 3. 辞書にない項目（AI推定・カスタム追加）は Wikipedia API の写真を角丸表示
  if (wikiUrl && !wikiFailed) {
    return (
      <img
        src={wikiUrl}
        alt={alt}
        loading="lazy"
        decoding="async"
        referrerPolicy="no-referrer"
        onError={() => setWikiFailed(true)}
        className={`inline-block object-cover rounded-xl select-none shrink-0 ${className}`}
        aria-hidden={alt ? undefined : true}
      />
    );
  }

  // 3. 写真がない場合は絵文字へフォールバック
  return (
    <span
      className={`inline-flex items-center justify-center leading-none select-none shrink-0 ${emojiClassName}`}
      aria-hidden={alt ? undefined : true}
    >
      {emoji}
    </span>
  );
};
