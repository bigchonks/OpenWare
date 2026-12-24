import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { normalizePath, type Plugin } from "vite";
import solid from "vite-plugin-solid";
import type { ViteUserConfig } from "vitest/config";
import { agentPlugin } from "./agent-build.ts";
import { catalogPlugin } from "./catalog.ts";
import { localesPlugin } from "./locales.ts";

export { shellHeaders, toolHeaders } from "./headers.ts";

function crateAliases(toolDir: string): { find: string; replacement: string }[] {
	const cratesDir = join(toolDir, "crates");
	if (!existsSync(cratesDir)) return [];
	return readdirSync(cratesDir).map((crate) => ({
		find: `@crates/${crate}`,
		replacement: join(cratesDir, crate, "pkg/index.js"),
	}));
}

export const OPENWARE_STYLES = "@openware/tool-sdk/styles.css";

/** Imports Openware stylesheet at the start of the tool's entry, before the tool's own styles,
 * so every tool inherits it. Its rules sit in a cascade layer, so the tool's rules win. */
export function openwareStylesPlugin(toolDir: string): Plugin {
	const entry = normalizePath(join(toolDir, "src/main.tsx"));
	return {
		name: "openware-styles",
		enforce: "pre",
		transform(code, id) {
			if (normalizePath(id) !== entry) return null;
			// On the first line, so the entry's line numbers stay the same.
			return { code: `import "${OPENWARE_STYLES}";${code}`, map: null };
		},
	};
}

/** The Vite and Vitest configuration every tool uses. */
export function toolConfig(toolDir: string): ViteUserConfig {
	const outDir = join(toolDir, "dist");
	return {
		root: toolDir,
		// Builds are served under /<build-id>/, so every asset URL is relative.
		base: "./",
		plugins: [
			openwareStylesPlugin(toolDir),
			solid(),
			localesPlugin(toolDir),
			catalogPlugin(toolDir),
			agentPlugin(toolDir, outDir, crateAliases(toolDir)),
		],
		resolve: { alias: crateAliases(toolDir) },
		build: {
			outDir,
			emptyOutDir: true,
			target: "es2024",
			// connect-src 'self' blocks data: URLs, so WebAssembly is never inlined.
			assetsInlineLimit: (file: string) => (file.endsWith(".wasm") ? false : undefined),
		},
		test: {
			environment: "jsdom",
			include: ["src/**/*.test.{ts,tsx}"],
			setupFiles: [join(import.meta.dirname, "vitest-setup.ts")],
			passWithNoTests: true,
			// Lets @solidjs/testing-library clean up the DOM after each test.
			globals: true,
		},
	};
}
