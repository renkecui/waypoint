import { describe, expect, it } from "vitest";
import { deriveKey, newSalt, open, seal } from "../src/crypto";

describe("encryption", () => {
  it("round-trips with the right passphrase and fails with the wrong one", async () => {
    const salt = newSalt();
    const key = await deriveKey("correct horse battery staple", salt, 1000);
    const sealed = await seal('{"secret":1}', key, salt, 1000);
    expect(sealed.data).not.toContain("secret");
    expect(await open(sealed, key)).toBe('{"secret":1}');
    const wrong = await deriveKey("wrong passphrase!", salt, 1000);
    await expect(open(sealed, wrong)).rejects.toThrow();
  });

  it("detects tampering", async () => {
    const salt = newSalt();
    const key = await deriveKey("another long passphrase", salt, 1000);
    const sealed = await seal("hello", key, salt, 1000);
    const bytes = Uint8Array.from(atob(sealed.data), (c) => c.charCodeAt(0));
    bytes[0] = bytes[0]! ^ 1;
    await expect(open({ ...sealed, data: btoa(String.fromCharCode(...bytes)) }, key)).rejects.toThrow();
  });
});
