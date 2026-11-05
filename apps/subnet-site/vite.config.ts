import solid from "vite-plugin-solid";
import { defineConfig } from "vitest/config";

export default defineConfig({
	plugins: [solid()],
	build: { target: "es2024" },
	test: { environment: "jsdom", include: ["src/**/*.test.{ts,tsx}"] },
	server: { port: 5175, strictPort: true },
	preview: { host: "127.0.0.1", port: 4177, strictPort: true },
});
