/** UI に出すエラー。retryable は「もういちど ためす」ボタンの表示判定に使う。 */
export class AiError extends Error {
  constructor(
    message: string,
    readonly kind: 'no-key' | 'passcode' | 'auth' | 'quota' | 'not-found' | 'busy' | 'refusal' | 'other',
    readonly retryable: boolean
  ) {
    super(message);
    this.name = 'AiError';
  }
}

export interface AvailableAiModel {
  id: string;
  displayName: string;
  description: string;
  recommended: boolean;
  requiresPaidKey: boolean;
}
