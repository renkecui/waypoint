/**
 * Optional at-rest encryption for the browser copy of the data.
 * AES-256-GCM with a key derived from a passphrase by PBKDF2-SHA-256.
 * The passphrase and key never leave memory; nothing is sent over the network.
 */

export const KDF_ITERATIONS = 600_000;

export interface Sealed {
  v: 1;
  alg: "AES-GCM";
  kdf: "PBKDF2-SHA256";
  iter: number;
  salt: string; // base64
  iv: string; // base64
  data: string; // base64 ciphertext
}

const enc = new TextEncoder();
const dec = new TextDecoder();

export const b64 = (u: Uint8Array): string => {
  let s = "";
  for (const b of u) s += String.fromCharCode(b);
  return btoa(s);
};
export const unb64 = (s: string): Uint8Array => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

export async function deriveKey(passphrase: string, salt: Uint8Array, iterations = KDF_ITERATIONS): Promise<CryptoKey> {
  const base = await crypto.subtle.importKey("raw", enc.encode(passphrase), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", hash: "SHA-256", salt: salt as BufferSource, iterations },
    base,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

export async function seal(plaintext: string, key: CryptoKey, salt: Uint8Array, iterations = KDF_ITERATIONS): Promise<Sealed> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv: iv as BufferSource }, key, enc.encode(plaintext)));
  return { v: 1, alg: "AES-GCM", kdf: "PBKDF2-SHA256", iter: iterations, salt: b64(salt), iv: b64(iv), data: b64(ct) };
}

/** Throws if the passphrase is wrong or the data was tampered with. */
export async function open(sealed: Sealed, key: CryptoKey): Promise<string> {
  const pt = await crypto.subtle.decrypt({ name: "AES-GCM", iv: unb64(sealed.iv) as BufferSource }, key, unb64(sealed.data) as BufferSource);
  return dec.decode(pt);
}

export const isSealed = (x: unknown): x is Sealed =>
  !!x && typeof x === "object" && (x as Sealed).alg === "AES-GCM" && typeof (x as Sealed).data === "string";

export const newSalt = () => crypto.getRandomValues(new Uint8Array(16));
