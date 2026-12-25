/**
 * End-to-end encryption between a phone and a computer that share a secret key from pairing.
 *
 * Each connection mixes a fresh X25519 exchange with the shared key, in the style of Noise NNpsk0:
 * - only someone with the shared key can complete it, so the relay cannot pose as either side
 * - a key stolen later cannot decrypt traffic recorded earlier
 * Messages use a counter as the nonce, so dropped, repeated or reordered ones fail to decrypt.
 */
import { xchacha20poly1305 } from '@noble/ciphers/chacha.js';
import { x25519 } from '@noble/curves/ed25519.js';
import { hkdf } from '@noble/hashes/hkdf.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { concatBytes, utf8ToBytes } from '@noble/hashes/utils.js';
import { base64urlnopad as b64 } from '@scure/base';

/** Must be cryptographically secure. Passed in because React Native has no built-in source. */
export type Random = (bytes: number) => Uint8Array;

export const encode = (bytes: Uint8Array) => b64.encode(bytes);
export const decode = (text: string) => b64.decode(text);

/** The address of a computer on the relay. Only the holder of the token can claim it. */
export const roomFor = (hostToken: string) => encode(sha256(utf8ToBytes(hostToken)));

const handshakeKey = (key: Uint8Array) => hkdf(sha256, key, undefined, utf8ToBytes('butler v1 handshake'), 32);

function seal(key: Uint8Array, data: Uint8Array, context: Uint8Array, random: Random): string {
  const nonce = random(24);
  return encode(concatBytes(nonce, xchacha20poly1305(key, nonce, context).encrypt(data)));
}

function unseal(key: Uint8Array, box: string, context: Uint8Array): Uint8Array {
  const bytes = decode(box);
  return xchacha20poly1305(key, bytes.subarray(0, 24), context).decrypt(bytes.subarray(24));
}

export class Session {
  private readonly sendKey: Uint8Array;
  private readonly receiveKey: Uint8Array;
  private sent = 0;
  private received = 0;

  constructor(sendKey: Uint8Array, receiveKey: Uint8Array) {
    this.sendKey = sendKey;
    this.receiveKey = receiveKey;
  }

  encrypt(message: unknown): string {
    const data = utf8ToBytes(JSON.stringify(message));
    return encode(xchacha20poly1305(this.sendKey, counterNonce(this.sent++)).encrypt(data));
  }

  /** Throws if the message was changed, repeated or out of order. The session is then unusable. */
  decrypt(text: string): unknown {
    const data = xchacha20poly1305(this.receiveKey, counterNonce(this.received)).decrypt(decode(text));
    this.received++;
    return JSON.parse(new TextDecoder().decode(data));
  }
}

function counterNonce(count: number): Uint8Array {
  const nonce = new Uint8Array(24);
  // Two halves, because not every phone's JavaScript engine has setBigUint64.
  const view = new DataView(nonce.buffer);
  view.setUint32(16, Math.floor(count / 2 ** 32));
  view.setUint32(20, count % 2 ** 32);
  return nonce;
}

function deriveKeys(shared: Uint8Array, psk: Uint8Array, phone: Uint8Array, computer: Uint8Array) {
  const keys = hkdf(sha256, concatBytes(shared, psk), concatBytes(phone, computer), utf8ToBytes('butler v1 session'), 64);
  return { fromPhone: keys.slice(0, 32), fromComputer: keys.slice(32) };
}

/** Phone side. Send `hello`, then pass the computer's answer to `finish`. */
export function greet(id: string, key: Uint8Array, random: Random) {
  const secret = random(32);
  const phone = x25519.getPublicKey(secret);
  return {
    hello: JSON.stringify({ id, box: seal(handshakeKey(key), phone, utf8ToBytes(id), random) }),
    finish(answer: string): Session {
      const computer = unseal(handshakeKey(key), answer, phone);
      const keys = deriveKeys(x25519.getSharedSecret(secret, computer), key, phone, computer);
      return new Session(keys.fromPhone, keys.fromComputer);
    },
  };
}

/** Computer side. Throws if the phone is unknown or does not hold the right key. */
export function answer(hello: string, findKey: (id: string) => Uint8Array | undefined, random: Random) {
  const { id, box } = JSON.parse(hello) as { id: unknown; box: unknown };
  if (typeof id !== 'string' || typeof box !== 'string') throw new Error('Bad greeting');
  const key = findKey(id);
  if (!key) throw new Error('Unknown phone');
  const phone = unseal(handshakeKey(key), box, utf8ToBytes(id));
  const secret = random(32);
  const computer = x25519.getPublicKey(secret);
  const keys = deriveKeys(x25519.getSharedSecret(secret, phone), key, phone, computer);
  return {
    id,
    answer: seal(handshakeKey(key), computer, phone, random),
    session: new Session(keys.fromComputer, keys.fromPhone),
  };
}
