import { shellHeaders } from "@suite/tool-build/headers";
import { loadEnv } from "vite";
import solid from "vite-plugin-solid";
import { defineConfig } from "vitest/config";
import { registryPlugin } from "./registry-plugin.ts";

const DEFAULT_TOOLS_ORIGIN = "http://{tool}.tools.localhost:4174";

export default defineConfig(({ mode }) => {
	const toolsOrigin = loadEnv(mode, import.meta.dirname).VITE_TOOLS_ORIGIN ?? DEFAULT_TOOLS_ORIGIN;
	return {
		plugins: [solid(), registryPlugin()],
		define: { "import.meta.env.VITE_TOOLS_ORIGIN": JSON.stringify(toolsOrigin) },
		build: { target: "es2024" },
		test: { environment: "jsdom", include: ["src/**/*.test.{ts,tsx}"] },
		server: { port: 5173, strictPort: true },
		preview: {
			host: "127.0.0.1",
			port: 4173,
			strictPort: true,
			headers: shellHeaders(toolsOrigin.replace("{tool}", "*")),
		},
	};
});
