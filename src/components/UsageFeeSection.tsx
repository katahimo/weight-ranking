import { ExternalLink } from 'lucide-react';

export const COMMERCE_DISCLOSURE_URL = 'https://katahimo.com/tokushoho/';
export const USAGE_FEE_PAGE_URL = 'https://katahimo.com/kensaku-ai/';
const PAYMENT_SAFETY_URL = `${USAGE_FEE_PAGE_URL}#safe`;

const API_PRICING_URL = 'https://cloud.google.com/vertex-ai/generative-ai/pricing';

interface UsageFee {
  yen: number;
  /** Stripe の Payment Link。未作成の間は null */
  paymentUrl: string | null;
}

/** 金額かリンクを変えるときは、katahimo-site の portfolio/kensaku-ai/ と portfolio/tokushoho/ も直す */
const USAGE_FEES: UsageFee[] = [
  { yen: 100, paymentUrl: 'https://buy.stripe.com/aFabITgL75MFeyz55tbZe00' },
  { yen: 300, paymentUrl: 'https://buy.stripe.com/4gM6ozeCZ1wp9ef2XlbZe01' },
  { yen: 500, paymentUrl: 'https://buy.stripe.com/cNi9AL7ax0slbmnfK7bZe02' },
  { yen: 1000, paymentUrl: 'https://buy.stripe.com/3cI28j0M94IB9ef69xbZe03' },
];

export function UsageFeeSection() {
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
      {payable.length === 0 && <p>お支払いの受付は準備中です。</p>}
      {payable.length > 0 && (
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
      {payable.length > 0 && (
        <p>
          カード、Apple Pay、Google Pay のどれでも、お支払いは決済会社 Stripe の画面で行います。カード番号やパスワードは、運営者には届きません。
          <a
            href={PAYMENT_SAFETY_URL}
            target="_blank"
            rel="noreferrer"
            className="font-bold text-accent-ink underline underline-offset-2"
          >
            支払い画面と安全対策の説明
          </a>
        </p>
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
