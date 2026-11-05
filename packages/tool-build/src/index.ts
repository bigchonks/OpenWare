import { existsSync, readdirSync } from "node:fs";
import { basename, join, resolve } from "node:path";
import { loadRegistry } from "@suite/structure/manifests";
import type { Plugin } from "vite";
import solid from "vite-plugin-solid";
import type { ViteUserConfig } from "vitest/config";
import { checkBudget } from "./budget.ts";

export { bundleSize, checkBudget } from "./budget.ts";
export { shellHeaders, toolHeaders } from "./headers.ts";

const REPO_ROOT = resolve(import.meta.dirname, "../../..");

function crateAliases(toolDir: string): { find: string; replacement: string }[] {
	const cratesDir = join(toolDir, "crates");
	if (!existsSync(cratesDir)) return [];
	return readdirSync(cratesDir).map((crate) => ({
		find: `@crates/${crate}`,
		replacement: join(cratesDir, crate, "pkg/index.js"),
	}));
}

function budgetPlugin(toolId: string, outDir: string): Plugin {
	return {
		name: "suite-bundle-budget",
		apply: "build",
		closeBundle() {
			const project = loadRegistry(REPO_ROOT).projects.find((candidate) =>
				candidate.paths.includes(`tools/${toolId}/**`),
			);
			if (project === undefined) throw new Error(`No project owns tools/${toolId}/**`);
			const problem = checkBudget(outDir, project.bundle_budget_kb);
			if (problem !== null) throw new Error(problem);
		},
	};
}

/** The Vite and Vitest configuration every tool uses. */
export function toolConfig(toolDir: string): ViteUserConfig {
	const toolId = basename(toolDir);
	const outDir = join(toolDir, "dist");
	return {
		root: toolDir,
		// Builds are served under /<build-id>/, so every asset URL is relative.
		base: "./",
		plugins: [solid(), budgetPlugin(toolId, outDir)],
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
