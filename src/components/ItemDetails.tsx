import React from 'react';
import type { ItemCategory, WeightItem } from '../types';
import { RubyText } from './RubyText';

/** 分野ごとの「重さの しらべかた」の解説(ふりがな記法) */
const CATEGORY_WEIGHT_NOTES: Record<ItemCategory, string> = {
  animal:
    '同{おな}じ 種類{しゅるい}でも、大{おお}きさや 育{そだ}ちかたで 重{おも}さは かわるよ。ここでは 代表的{だいひょうてき}な 重{おも}さを のせているよ。恐竜{きょうりゅう}など 大昔{おおむかし}の 生{い}き物{もの}は、化石{かせき}などから 計算{けいさん}した 重{おも}さだよ。',
  fictional:
    'お話{はなし}の 中{なか}の 生{い}き物{もの}だから、本当{ほんとう}の 重{おも}さは わからないよ。にている 生{い}き物{もの}などから 考{かんが}えた 重{おも}さだよ。',
  everyday:
    '大{おお}きさや 材料{ざいりょう}、中身{なかみ}の 量{りょう}で 重{おも}さは かわるよ。ここでは 代表的{だいひょうてき}な ものの 重{おも}さを のせているよ。',
  vehicle:
    '型{かた}や、のせている 人{ひと}・荷物{にもつ}・燃料{ねんりょう}の 量{りょう}で 重{おも}さは かわるよ。ここでは 代表的{だいひょうてき}な 重{おも}さを のせているよ。',
  building:
    '建物{たてもの}は はかりに のせられないので、使{つか}った 鉄{てつ}や コンクリートの 量{りょう}などから 計算{けいさん}するよ。どこまでを 数{かぞ}えるかで 重{おも}さは かわるよ。',
  nature:
    'はかりに のせられない ものは、大{おお}きさと、同{おな}じ 大{おお}きさあたりの 重{おも}さ（密度{みつど}）などから 計算{けいさん}するよ。大{おお}きさが いろいろな ものは、代表的{だいひょうてき}な 大{おお}きさで 考{かんが}えているよ。',
  space:
    '星{ほし}は はかりに のせられないので、引力{いんりょく}で まわりの 星{ほし}や 探査機{たんさき}が どう 動{うご}くかなどから 計算{けいさん}するよ。',
};

const isHttpUrl = (url: string | undefined): url is string => !!url && /^https?:\/\//i.test(url);

const SourceLink: React.FC<{ href: string; children: React.ReactNode }> = ({ href, children }) => (
  <a href={href} target="_blank" rel="noopener noreferrer">
    {children}
  </a>
);

interface ItemDetailsProps {
  item: WeightItem;
  /** 表示している写真のもとのページ */
  photoCreditUrl?: string;
  className?: string;
  /** 関連リンクなど、説明の最後に足すもの */
  children?: React.ReactNode;
}

/**
 * 開くと、重さの解説と出典を読める「くわしい説明」。
 * 書き出した HTML でも使うので、開閉は JS に頼らず <details> で行う。
 */
export const ItemDetails: React.FC<ItemDetailsProps> = ({
  item,
  photoCreditUrl = item.imageUrl ? item.imageAttributionUrl : undefined,
  className = '',
  children,
}) => (
  <details className={`item-details ${className}`}>
    <summary>
      <RubyText text="くわしい 説明{せつめい}" />
    </summary>
    <p>
      <RubyText text={CATEGORY_WEIGHT_NOTES[item.category]} />
    </p>
    {item.isEstimated && (
      <p>
        <RubyText text="この 重{おも}さは AIが 推定{すいてい}した、おおよその 値{あたい}だよ。" />
        {item.estimateReason && <> 推定の根拠: {item.estimateReason}</>}
      </p>
    )}
    {(item.source || isHttpUrl(item.sourceUrl)) && (
      <p>
        重さの出典: {item.source}
        {isHttpUrl(item.sourceUrl) && (
          <>
            {' '}
            <SourceLink href={item.sourceUrl}>出典のページ</SourceLink>
          </>
        )}
      </p>
    )}
    {isHttpUrl(photoCreditUrl) && (
      <p>
        写真の出典: <SourceLink href={photoCreditUrl}>写真のもとのページ</SourceLink>
      </p>
    )}
    {children}
  </details>
);
