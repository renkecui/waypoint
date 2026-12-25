import { expect, test } from "vitest";
import { readReturn, sha256 } from "../src/google";

const jwt = (nonce: string) => `h.${btoa(JSON.stringify({ nonce })).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "")}.s`;
const pending = JSON.stringify({ state: "s1", nonce: "n1" });

test("ignores normal pages", async () => {
  expect(await readReturn("#/trips", pending)).toBeNull();
  expect(await readReturn("", null)).toBeNull();
});
test("accepts the answer to the login this tab started", async () => {
  const token = jwt(await sha256("n1"));
  expect(await readReturn(`#state=s1&id_token=${token}`, pending)).toEqual({ token, nonce: "n1" });
});
test("refuses a token this tab didn't ask for", async () => {
  const token = jwt(await sha256("n1"));
  for (const [hash, p] of [[`#state=other&id_token=${token}`, pending], [`#id_token=${token}`, pending], [`#state=s1&id_token=${token}`, null], [`#state=s1&id_token=${jwt("x")}`, pending], ["#state=s1&id_token=junk", pending]] as const)
    expect(await readReturn(hash, p)).toEqual({ error: "failed" });
});
test("knows when the user cancelled", async () => {
  expect(await readReturn("#error=access_denied&state=s1", pending)).toEqual({ error: "cancelled" });
});
