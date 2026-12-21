import { defineConfig, type Plugin } from "vite";

/**
 * Content Security Policy for the built site. GitHub Pages can't send headers,
 * so it goes in a meta tag. The app makes no network requests: everything stays
 * in the browser. (Added at build time only, so the dev server's live reload works.)
 */
const CSP = [
  "default-src 'none'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data:",
  "font-src 'self'",
  "connect-src 'none'",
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
