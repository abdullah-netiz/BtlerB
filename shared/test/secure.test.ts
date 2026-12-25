import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { test } from 'node:test';
import { answer, encode, fromPairingCode, greet, toPairingCode } from '../src/index.ts';

const random = (n: number) => new Uint8Array(randomBytes(n));

function connect() {
  const key = random(32);
  const greeting = greet('phone', key, random);
  const reply = answer(greeting.hello, (id) => (id === 'phone' ? key : undefined), random);
  return { phone: greeting.finish(reply.answer), computer: reply.session, greeting, reply, key };
}

test('both sides can talk', () => {
  const { phone, computer } = connect();
  assert.deepEqual(computer.decrypt(phone.encrypt({ text: 'hallo 👋' })), { text: 'hallo 👋' });
  assert.deepEqual(phone.decrypt(computer.encrypt([1, 2])), [1, 2]);
});

test('changed, repeated, skipped and reflected messages are refused', () => {
  const flip = (text: string) => (text[0] === 'A' ? 'B' : 'A') + text.slice(1);
  let { phone, computer } = connect();
  const first = phone.encrypt('one');
  assert.throws(() => computer.decrypt(flip(first)));
  computer.decrypt(first);
  assert.throws(() => computer.decrypt(first), 'repeated');
  phone.encrypt('dropped by the relay');
  assert.throws(() => computer.decrypt(phone.encrypt('three')), 'skipped');
  ({ phone, computer } = connect());
  assert.throws(() => phone.decrypt(phone.encrypt('mine')), 'reflected');
});

test('the wrong key and unknown phones are refused', () => {
  const { greeting } = connect();
  assert.throws(() => answer(greeting.hello, () => random(32), random));
  assert.throws(() => answer(greeting.hello, () => undefined, random), /Unknown phone/);
});

test('an answer from another connection is refused', () => {
  const { key, reply } = connect();
  assert.throws(() => greet('phone', key, random).finish(reply.answer));
});

test('a repeated greeting gives an attacker nothing', () => {
  const { greeting, key, phone } = connect();
  const recorded = phone.encrypt('stop');
  const again = answer(greeting.hello, () => key, random);
  assert.throws(() => again.session.decrypt(recorded));
});

test('pairing codes survive a round trip and reject other text', () => {
  const credentials = { relay: 'wss://relay.example', room: 'r', id: 'i', key: encode(random(32)) };
  assert.deepEqual(fromPairingCode(` ${toPairingCode(credentials)}\n`), credentials);
  for (const bad of ['', 'https://example.com', 'butler:', 'butler:AAAA', toPairingCode({ ...credentials, relay: 'http://x' })]) {
    assert.throws(() => fromPairingCode(bad), /not a Butler pairing code/);
  }
});
