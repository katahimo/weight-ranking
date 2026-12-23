import { createHash, timingSafeEqual } from 'node:crypto';
import { isIPv6 } from 'node:net';

export type PasscodeVerdict = 'ok' | 'missing' | 'wrong' | 'locked';

const WINDOW_MS = 10 * 60 * 1000;
/** 学校は全員が同じ IP になりやすい。少ないと、数人のいたずらで全員が止まる。 */
const MAX_DISTINCT_WRONG = 100;

function normalize(passcode: string): string {
  return passcode.normalize('NFKC').trim().toLowerCase();
}

function digest(value: string): Buffer {
  return createHash('sha256').update(value).digest();
}

/** あいことばの照合と総当たり対策。失敗の記録はこのインスタンスのメモリだけに持つ。 */
export function createPasscodeGate(expectedPasscode: string, now: () => number = Date.now) {
  const expected = normalize(expectedPasscode);
  const expectedDigest = digest(expected);
  // 同じ IP の端末が同じ古いあいことばを送っても 1 回と数えるため、違う値だけを覚える
  const failures = new Map<string, { until: number; wrong: Set<string> }>();

  function dropExpired(time: number) {
    // 期間が一定なので、登録順がそのまま期限順になる
    for (const [clientId, entry] of failures) {
      if (entry.until > time) break;
      failures.delete(clientId);
    }
  }

  return {
    required: expected !== '',
    check(clientId: string, passcode: string): PasscodeVerdict {
      if (!expected) return 'ok';
      const given = normalize(passcode);
      if (!given) return 'missing';

      const time = now();
      dropExpired(time);
      const entry = failures.get(clientId);
      if (entry && entry.wrong.size >= MAX_DISTINCT_WRONG) return 'locked';

      const givenDigest = digest(given);
      if (timingSafeEqual(givenDigest, expectedDigest)) return 'ok';

      const record = entry ?? { until: time + WINDOW_MS, wrong: new Set<string>() };
      record.wrong.add(givenDigest.toString('base64'));
      failures.set(clientId, record);
      return 'wrong';
    },
  };
}

/** IPv6 は端末ごとにアドレスを変えられるので /64 でまとめる。 */
function bucketAddress(address: string): string {
  const mapped = address.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/i);
  if (mapped) return mapped[1];
  if (!isIPv6(address)) return address;

  const [head, tail] = address
    .split('%')[0]
    .replace(/\d+\.\d+\.\d+\.\d+$/, '0:0')
    .split('::');
  const groups = head ? head.split(':') : [];
  if (tail !== undefined) {
    const rest = tail ? tail.split(':') : [];
    groups.push(...Array<string>(8 - groups.length - rest.length).fill('0'), ...rest);
  }
  const prefix = groups.slice(0, 4).map((g) => parseInt(g, 16).toString(16));
  return `${prefix.join(':')}::/64`;
}

/** Cloud Run は本当の接続元を X-Forwarded-For の末尾に足す。それより前は偽装できる。 */
export function clientIdFrom(
  xForwardedFor: string | string[] | undefined,
  remoteAddress: string | undefined
): string {
  const last = String(xForwardedFor ?? '')
    .split(',')
    .pop()
    ?.trim();
  return bucketAddress(last || remoteAddress || 'unknown');
}
