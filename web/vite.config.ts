import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// 결과물(dist)은 Go 서버가 go:embed 로 내장한다. 개발 중에는 /api 만 Go 서버로 넘긴다.
export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: { "@": decodeURIComponent(new URL("./src", import.meta.url).pathname) },
  },
  server: {
    port: 5173,
    proxy: { "/api": "http://localhost:8080" },
  },
  build: { outDir: "dist", sourcemap: false },
});
