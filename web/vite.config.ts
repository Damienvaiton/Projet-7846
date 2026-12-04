import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import mkcert from "vite-plugin-mkcert";
import { VitePWA } from "vite-plugin-pwa";

export default defineConfig(({ mode }) => ({
  plugins: [
    react(),
    VitePWA({
      registerType: "autoUpdate",
      manifest: {
        name: "Plein rentable",
        short_name: "Plein",
        description: "Trouver la station-service vraiment la plus rentable",
        lang: "fr",
        display: "standalone",
        theme_color: "#14532d",
        background_color: "#ffffff",
        icons: [
          { src: "icon-192.png", sizes: "192x192", type: "image/png" },
          { src: "icon-512.png", sizes: "512x512", type: "image/png" },
        ],
      },
    }),
    // HTTPS only for phone testing (geolocation and install).
    mode === "phone" && mkcert(),
  ],
  server: {
    proxy: { "/api": "http://127.0.0.1:3000" },
  },
}));
