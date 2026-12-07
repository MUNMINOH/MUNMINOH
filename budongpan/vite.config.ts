import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// `npm run dev:web` 으로 화면만 띄울 때는 API 를 wrangler dev(8787)로 넘깁니다.
export default defineConfig({
  plugins: [react()],
  server: { proxy: { "/api": "http://localhost:8787" } },
  build: { outDir: "dist", sourcemap: false },
});
