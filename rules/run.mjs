// Starts the Firestore emulator, runs rules/check.mjs against firestore.rules, and always stops the emulator.
// Usage: npm run test:rules [-- <other rules file>]. Needs Java 11 or newer, and nothing from npm.
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { createConnection } from "node:net";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

// Google's own build, at a fixed version. The same file and folder firebase-tools uses.
const JAR = "cloud-firestore-emulator-v1.19.8.jar";
const SHA256 = "9d43599ed6151199e8d604dc87fac51218e49e5f3a48519b1ae560bbe5e3382d";
const URL_ = `https://storage.googleapis.com/firebase-preview-drop/emulator/${JAR}`;

const here = (f) => fileURLToPath(new URL(f, import.meta.url));
const rules = process.argv[2] ? resolve(process.argv[2]) : here("../firestore.rules");
const port = Number(process.env.RULES_PORT ?? 18081);

async function getJar() {
  const dir = join(homedir(), ".cache/firebase/emulators"), path = join(dir, JAR);
  const cached = existsSync(path);
  if (!cached) console.log(`Downloading ${URL_}`);
  const bytes = cached ? await readFile(path) : await download();
  if (createHash("sha256").update(bytes).digest("hex") !== SHA256) throw new Error(`${cached ? path : URL_} isn't the expected file. Not running it.`);
  if (!cached) {
    await mkdir(dir, { recursive: true });
    const part = `${path}.${process.pid}`;
    await writeFile(part, bytes);
    await rename(part, path).catch(async (e) => { await rm(part, { force: true }); throw e; });
  }
  return path;
}
async function download() {
  const r = await fetch(URL_, { signal: AbortSignal.timeout(120_000) });
  if (!r.ok) throw new Error(`Download failed: ${r.status}`);
  return Buffer.from(await r.arrayBuffer());
}

const portInUse = () => new Promise((done) => {
  const s = createConnection({ host: "127.0.0.1", port });
  s.once("connect", () => { s.destroy(); done(true); });
  s.once("error", () => done(false));
});

const running = new Set();
function start(cmd, args, options) {
  const p = spawn(cmd, args, options);
  running.add(p);
  p.ended = new Promise((done) => {
    p.once("error", (e) => { running.delete(p); done(e); });
    p.once("exit", (code) => { running.delete(p); done(code); });
  });
  return p;
}
// However this script ends, nothing it started keeps running.
process.on("exit", () => running.forEach((p) => p.kill("SIGKILL")));
for (const [signal, code] of [["SIGINT", 130], ["SIGTERM", 143], ["SIGHUP", 129]]) process.on(signal, () => process.exit(code));

async function main() {
  const jar = await getJar();
  // Another emulator there may have other rules or data, so don't test against it.
  if (await portInUse()) throw new Error(`Port ${port} is in use. Set RULES_PORT to a free one.`);

  let log = "", stopped = false;
  const emulator = start("java", ["-jar", jar, "--host", "127.0.0.1", "--port", String(port)], { stdio: ["ignore", "pipe", "pipe"] });
  for (const s of [emulator.stdout, emulator.stderr]) s.on("data", (d) => (log = (log + d).slice(-5000)));
  emulator.ended.then((e) => { stopped = true; if (e instanceof Error) log += e.message; });

  const deadline = Date.now() + 30_000;
  while (!(await portInUse())) {
    if (stopped || Date.now() > deadline) throw new Error(`The emulator didn't start. Is Java installed?\n${log}`);
    await new Promise((r) => setTimeout(r, 100));
  }
  if (stopped) throw new Error(`The emulator stopped.\n${log}`);

  const env = { ...process.env, RULES_EMULATOR: `http://127.0.0.1:${port}`, RULES_FILE: rules };
  return (await start(process.execPath, ["--test", "--test-reporter=spec", here("check.mjs")], { stdio: "inherit", env }).ended) === 0 ? 0 : 1;
}

const code = await main().catch((e) => { console.error(e.message); return 1; });
// Wait until it's really gone, so the port is free for the next run.
await Promise.all([...running].map((p) => { p.kill("SIGKILL"); return p.ended; }));
process.exit(code);
