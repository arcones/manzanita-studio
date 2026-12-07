import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

function netlifyRedirects(): string {
  const rules = ["/demo /index.html 200", "/demo/ /index.html 200"];
  const configuredOrigin = process.env.META_API_ORIGIN?.trim();
  if (configuredOrigin) {
    const origin = new URL(configuredOrigin);
    if (origin.protocol !== "https:" || origin.username || origin.password || origin.pathname !== "/" || origin.search || origin.hash) {
      throw new Error("META_API_ORIGIN must be an HTTPS origin without credentials or a path");
    }
    rules.unshift(`/api/meta/* ${origin.origin}/api/meta/:splat 200`);
  }
  return `${rules.join("\n")}\n`;
}

const metaPublicOrigin = process.env.META_PUBLIC_ORIGIN;
const identityOrigin = process.env.NETLIFY_IDENTITY_ORIGIN;

export default defineConfig({
  plugins: [
    react(),
    {
      name: "netlify-redirects",
      apply: "build",
      generateBundle() {
        this.emitFile({ type: "asset", fileName: "_redirects", source: netlifyRedirects() });
      },
    },
  ],
  server: {
    port: 5173,
    allowedHosts: metaPublicOrigin ? [new URL(metaPublicOrigin).hostname] : [],
    proxy: {
      "/api": "http://127.0.0.1:3000",
      ...(identityOrigin ? { "/.netlify/identity": { target: new URL(identityOrigin).origin, changeOrigin: true } } : {}),
    },
  },
});
