const PARAM = 'pass';

/** 開くだけであいことばが設定されるリンク。# より後ろはサーバーへ送られない。 */
export function buildPasscodeLink(passcode: string): string {
  const hash = new URLSearchParams({ [PARAM]: passcode });
  return `${window.location.origin}${window.location.pathname}#${hash}`;
}

/** URL の # にあいことばがあれば取り出し、アドレス欄と履歴から消す。 */
export function takePasscodeFromHash(): string | null {
  const passcode = new URLSearchParams(window.location.hash.slice(1)).get(PARAM)?.trim();
  if (!passcode) return null;
  window.history.replaceState(window.history.state, '', window.location.pathname + window.location.search);
  return passcode;
}
