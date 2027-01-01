import solid from "vite-plugin-solid";
import { defineConfig } from "vitest/config";
import { guides } from "./guides.ts";

export default defineConfig({
	plugins: [solid(), guides()],
	build: { target: "es2024" },
	test: { environment: "jsdom", include: ["src/**/*.test.{ts,tsx}", "guides.test.ts"] },
	server: { port: 5175, strictPort: true },
	preview: { host: "127.0.0.1", port: 4177, strictPort: true },
});
