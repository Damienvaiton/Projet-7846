/// <reference types="vitest/config" />
import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";
import mkcert from "vite-plugin-mkcert";
import { VitePWA } from "vite-plugin-pwa";

// data.geopf.fr: IGN map tiles. data: is used by Leaflet for empty tiles.
const csp = [
  "default-src 'self'",
  "img-src 'self' data: https://data.geopf.fr",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'self'",
].join("; ");

const securityHeaders = {
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Referrer-Policy": "no-referrer",
  "Permissions-Policy": "geolocation=(self), camera=(), microphone=()",
};

// Also written into the built page, so it applies whatever serves the files.
// Not used in dev: React hot reload needs inline scripts.
const cspMetaTag: Plugin = {
  name: "csp-meta-tag",
  apply: "build",
  transformIndexHtml: () => [
    {
      tag: "meta",
      attrs: { "http-equiv": "Content-Security-Policy", content: csp },
      injectTo: "head-prepend",
    },
  ],
};

export default defineConfig(({ mode }) => ({
  test: {
    coverage: {
      reporter: ["text-summary", "text"],
      // Screens are covered by the browser tests, not counted here.
      thresholds: { statements: 78, branches: 70, functions: 65, lines: 75 },
    },
  },
  plugins: [
    react(),
    cspMetaTag,
    VitePWA({
      registerType: "autoUpdate",
      workbox: {
        globPatterns: ["**/*.{js,css,html,png,woff2}"],
        navigateFallbackDenylist: [/^\/api\//],
      },
      manifest: {
        name: "Plein rentable",
        short_name: "Plein",
        description: "Trouver la station-service vraiment la plus rentable",
        lang: "fr",
        id: "/",
        start_url: "/",
        scope: "/",
        display: "standalone",
        theme_color: "#141a22",
        background_color: "#eef1f4",
        icons: [
          { src: "icon-192.png", sizes: "192x192", type: "image/png" },
          { src: "icon-512.png", sizes: "512x512", type: "image/png" },
          // The drawing sits inside the safe zone, so it can be cropped by Android.
          { src: "icon-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
        ],
      },
    }),
    // HTTPS only for phone testing (geolocation and install).
    mode === "phone" && mkcert(),
  ],
  server: {
    headers: securityHeaders,
    // xfwd: lets the API rate limit each device separately.
    proxy: { "/api": { target: "http://127.0.0.1:3000", xfwd: true } },
  },
  preview: {
    headers: {
      ...securityHeaders,
      "Content-Security-Policy": `${csp}; frame-ancestors 'none'`,
    },
  },
}));
