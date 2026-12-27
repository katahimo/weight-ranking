import { ExternalLink } from 'lucide-react';

export const COMMERCE_DISCLOSURE_URL = 'https://katahimo.com/tokushoho/';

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
        みんなのAI 利用料（チップ）　先生・保護者の方へ
      </h3>
      <p>
        じしょにない「もの」の重さを AI で調べる機能の利用料です。役に立ったら、任意でお支払いください。お支払いがなくても、使える機能は同じです。
      </p>
      <p className="font-bold text-ink">
        {USAGE_FEES.map(({ yen }) => `${yen}円`).join('・')}（税込）から選択、1回払い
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
