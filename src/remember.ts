/**
 * "Remember on this device": keeps the encryption key in this browser's IndexedDB.
 * The key is a non-extractable CryptoKey, so its bytes can't be read back out, and the
 * passphrase itself is never stored. Not a cookie: cookies are sent to the web server.
 */
export interface Remembered {
  key: CryptoKey;
  salt: string; // base64; must match the stored data's salt
}

const run = <T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> =>
  new Promise((resolve, reject) => {
    const req = indexedDB.open("waypoint", 1);
    req.onupgradeneeded = () => req.result.createObjectStore("keys");
    req.onerror = () => reject(req.error);
    req.onsuccess = () => {
      const db = req.result, tx = db.transaction("keys", mode), r = fn(tx.objectStore("keys"));
      tx.oncomplete = () => { db.close(); resolve(r.result); };
      tx.onerror = tx.onabort = () => { db.close(); reject(tx.error); };
    };
  });

export const recallKey = async (): Promise<Remembered | undefined> => {
  try {
    return (await run("readonly", (s) => s.get("main"))) as Remembered | undefined;
  } catch {
    return undefined;
  }
};
export const rememberKey = (v: Remembered) => run("readwrite", (s) => s.put(v, "main"));
export const forgetKey = () => run("readwrite", (s) => s.delete("main"));
