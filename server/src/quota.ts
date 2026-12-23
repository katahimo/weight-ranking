import { FieldValue, type Firestore } from '@google-cloud/firestore';

export interface QuotaRequest {
  dayKey: string;
  monthKey: string;
  dailyLimit: number;
  monthlyLimit: number;
}

// 全員が同じ 2 文書を更新するため、同時に走らせるとトランザクションが競合して十数秒待つ。インスタンス内では 1 件ずつ流す
let queue: Promise<unknown> = Promise.resolve();

/**
 * Vertex AI を呼ぶ前に 1 回分の枠を確保する。
 * Firestore のエラーはそのまま投げる(数えられないときは呼ばない)。AI が失敗しても返却しない(トークンは消費され得る)。
 */
export function reserveAiCall(db: Firestore, request: QuotaRequest): Promise<'reserved' | 'exhausted'> {
  const result = queue.then(() => reserveInTransaction(db, request));
  queue = result.catch(() => {});
  return result;
}

async function reserveInTransaction(
  db: Firestore,
  { dayKey, monthKey, dailyLimit, monthlyLimit }: QuotaRequest
): Promise<'reserved' | 'exhausted'> {
  const dailyRef = db.collection('meta').doc(`daily_${dayKey}`);
  const monthlyRef = db.collection('meta').doc(`monthly_${monthKey}`);

  return db.runTransaction(async (tx) => {
    const [dailySnap, monthlySnap] = await tx.getAll(dailyRef, monthlyRef);
    const daily = Number(dailySnap.data()?.count || 0);
    const monthly = Number(monthlySnap.data()?.count || 0);
    // 上限が NaN でも通さないよう、「未満なら許可」の形で判定する
    if (!(daily < dailyLimit && monthly < monthlyLimit)) return 'exhausted';

    const updatedAt = FieldValue.serverTimestamp();
    tx.set(dailyRef, { count: daily + 1, updatedAt }, { merge: true });
    tx.set(monthlyRef, { count: monthly + 1, updatedAt }, { merge: true });
    return 'reserved';
  });
}
