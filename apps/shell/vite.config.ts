import solid from "vite-plugin-solid";
import { defineConfig } from "vitest/config";

// The built shell is served by the site Worker (services/platform). `vite dev` forwards the release
// manifest to a running local stack on port 4173.
export default defineConfig({
	plugins: [solid()],
	build: { target: "es2024" },
	test: { environment: "jsdom", include: ["src/**/*.test.{ts,tsx}"] },
	server: {
		port: 5173,
		strictPort: true,
		proxy: { "/releases": "http://127.0.0.1:4173" },
	},
});
