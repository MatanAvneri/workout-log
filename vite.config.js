// Builds the app into dist/ for GitHub Pages. npm run dev serves it locally; npm run build makes the site.
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { VitePWA } from "vite-plugin-pwa";

export default defineConfig({
  base: "./", // relative paths: works at /workout-log/ on Pages and at / locally
  plugins: [
    react(),
    VitePWA({
      filename: "sw.js", // same name as the old hand-written worker, so installed phones swap to this one
      injectRegister: false, // main.tsx registers it
      manifest: false, // public/manifest.webmanifest is used as it is
      workbox: {
        globPatterns: ["**/*.{js,css,html,png,webmanifest}"], // every built file is cached for offline use
        skipWaiting: true,
        clientsClaim: true, // a new version takes over on the next launch
      },
    }),
  ],
});
