import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// `vite` alone is for working on the page. It passes data requests to a dashboard started with start.ts.
export default defineConfig({
  plugins: [react()],
  server: { host: "127.0.0.1", proxy: { "/api": "http://127.0.0.1:4777" } },
});
