import { ExternalLink } from 'lucide-react';

export const COMMERCE_DISCLOSURE_URL = 'https://katahimo.com/tokushoho/';

const API_PRICING_URL = 'https://cloud.google.com/vertex-ai/generative-ai/pricing';

interface UsageFee {
  yen: number;
  /** Stripe の Payment Link。未作成の間は null */
  paymentUrl: string | null;
}

/** 金額を変えるときは、特定商取引法に基づく表記(katahimo-site の portfolio/tokushoho/)も直す */
const USAGE_FEES: UsageFee[] = [
  { yen: 100, paymentUrl: null },
  { yen: 300, paymentUrl: null },
  { yen: 500, paymentUrl: null },
];

interface UsageFeeSectionProps {
  /** あいことばを確認できた人にだけ支払いボタンを出す */
  passcodeVerified: boolean;
}

export function UsageFeeSection({ passcodeVerified }: UsageFeeSectionProps) {
  const payable = USAGE_FEES.flatMap(({ yen, paymentUrl }) => (paymentUrl ? [{ yen, paymentUrl }] : []));

  return (
    <section
      aria-labelledby="usage-fee-title"
      className="rounded-xl border border-line bg-paper-2 p-3.5 flex flex-col gap-2 text-xs text-sub leading-relaxed"
    >
      <h3 id="usage-fee-title" className="text-sm font-extrabold text-ink">
        検索AI利用料　先生・保護者の方へ
      </h3>
      <p>
        このアプリに登録されていないものは、AI が重さを調べます。AI が新しく調べるたびに、運営者に料金がかかります。目安は 100 回で約 200 円です（
        <a
          href={API_PRICING_URL}
          target="_blank"
          rel="noreferrer"
          className="font-bold text-accent-ink underline underline-offset-2"
        >
          Google の公式料金
        </a>
        から計算）。
      </p>
      <p>
        よろしければ、お気持ちで利用料をお支払いください。お支払いは任意です。支払わなくても、すべての機能を同じように使えます。
      </p>
      <p className="font-bold text-ink">
        {USAGE_FEES.map(({ yen }) => `${yen}円`).join('・')}（税込）から選べます。1 回払いで、自動で続けて請求されることはありません。
      </p>
      {payable.length === 0 && <p>お支払いの受付は準備中です。</p>}
      {payable.length > 0 && !passcodeVerified && <p>あいことばを確認すると、支払いボタンを表示します。</p>}
      {payable.length > 0 && passcodeVerified && (
        <div className="flex flex-wrap gap-2">
          {payable.map(({ yen, paymentUrl }) => (
            <a
              key={yen}
              href={paymentUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-accent text-white font-extrabold hover:bg-accent-ink transition-colors"
            >
              {yen}円を支払う
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          ))}
        </div>
      )}
      <p>
        <a
          href={COMMERCE_DISCLOSURE_URL}
          target="_blank"
          rel="noreferrer"
          className="font-bold text-accent-ink underline underline-offset-2"
        >
          特定商取引法に基づく表記
        </a>
      </p>
    </section>
  );
}
