import { defineConfig, type Plugin } from "vite";

const AI_URL = "https://waypoint-ai.renkecui-5b4.workers.dev"; // as in src/config.ts

/**
 * Content Security Policy for the built site. GitHub Pages can't send headers,
 * so it goes in a meta tag. The app may only talk to Firebase, for login and
 * the user's own data, and to the chat's helper (worker/). (Added at build time only, so the dev server's live reload works.)
 */
const CSP = [
  "default-src 'none'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data:",
  "font-src 'self'",
  `connect-src https://identitytoolkit.googleapis.com https://securetoken.googleapis.com https://firestore.googleapis.com ${AI_URL}`,
  "manifest-src 'self'",
  "base-uri 'none'",
  "form-action 'none'",
  "object-src 'none'",
].join("; ");

const csp = (): Plugin => ({
  name: "csp-meta",
  apply: "build",
  transformIndexHtml: (html) =>
    html.replace("<!--CSP-->", `<meta http-equiv="Content-Security-Policy" content="${CSP}">`),
});

export default defineConfig({
  // Relative paths so the build works at https://<user>.github.io/<repo>/
  base: "./",
  plugins: [csp()],
  build: { sourcemap: false, target: "es2022" },
  test: { environment: "node" },
} as never);
