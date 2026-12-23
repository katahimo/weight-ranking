import assert from 'node:assert/strict';
import { test } from 'node:test';
import { clientIdFrom, createPasscodeGate } from './passcodeGate.js';

const MINUTE = 60_000;

function setup(passcode = 'sakura neko pan') {
  const clock = { time: 0 };
  const gate = createPasscodeGate(passcode, () => clock.time);
  const failDistinct = (clientId: string, count: number) => {
    for (let i = 0; i < count; i++) assert.equal(gate.check(clientId, `guess-${i}`), 'wrong');
  };
  return { clock, gate, failDistinct };
}

test('正しいあいことばは全角・大文字・前後の空白が違っても通る', () => {
  const { gate } = setup('Sakura2');
  assert.equal(gate.check('a', 'Sakura2'), 'ok');
  assert.equal(gate.check('a', '  ｓａｋｕｒａ２　'), 'ok');
  assert.equal(gate.check('a', 'sakura3'), 'wrong');
});

test('あいことば未設定なら何でも通る', () => {
  for (const unset of ['', '   ']) {
    const { gate } = setup(unset);
    assert.equal(gate.required, false);
    assert.equal(gate.check('a', ''), 'ok');
    assert.equal(gate.check('a', 'anything'), 'ok');
  }
});

test('空欄は missing で、失敗に数えない', () => {
  const { gate } = setup();
  for (let i = 0; i < 50; i++) assert.equal(gate.check('a', ' 　'), 'missing');
  assert.equal(gate.check('a', 'sakura neko pan'), 'ok');
});

test('同じ間違いを何度送っても 1 回と数える', () => {
  const { gate } = setup();
  for (let i = 0; i < 100; i++) assert.equal(gate.check('school', 'old passcode'), 'wrong');
  assert.equal(gate.check('school', 'sakura neko pan'), 'ok');
});

test('違う間違いが 100 個で、その接続元だけ正しいあいことばもロックする', () => {
  const { gate, failDistinct } = setup();
  failDistinct('a', 99);
  assert.equal(gate.check('a', 'sakura neko pan'), 'ok');
  assert.equal(gate.check('a', 'guess-99'), 'wrong');
  assert.equal(gate.check('a', 'sakura neko pan'), 'locked');
  assert.equal(gate.check('b', 'sakura neko pan'), 'ok');
});

test('ロックは最初の失敗から 10 分で解け、数え直しになる', () => {
  const { clock, gate, failDistinct } = setup();
  failDistinct('a', 100);
  clock.time = 10 * MINUTE - 1;
  assert.equal(gate.check('a', 'sakura neko pan'), 'locked');
  clock.time = 10 * MINUTE;
  assert.equal(gate.check('a', 'sakura neko pan'), 'ok');
  failDistinct('a', 100);
  assert.equal(gate.check('a', 'sakura neko pan'), 'locked');
});

test('接続元は X-Forwarded-For の末尾を使う', () => {
  assert.equal(clientIdFrom('1.1.1.1, 203.0.113.5', '10.0.0.1'), '203.0.113.5');
  assert.equal(clientIdFrom(undefined, '10.0.0.1'), '10.0.0.1');
  assert.equal(clientIdFrom('', '::ffff:192.0.2.7'), '192.0.2.7');
});

test('IPv6 は /64 が同じなら同じ接続元になる', () => {
  const id = (ip: string) => clientIdFrom(ip, undefined);
  assert.equal(id('2001:db8::1'), id('2001:0DB8:0:0:ffff:ffff:ffff:ffff'));
  assert.equal(id('2001:db8:0:1::'), id('2001:db8::1:0:0:0:9'));
  assert.notEqual(id('2001:db8::1'), id('2001:db8:0:1::1'));
  assert.notEqual(id('::1'), id('2001:db8::1'));
});
