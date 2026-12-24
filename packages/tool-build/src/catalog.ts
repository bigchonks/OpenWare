import { existsSync, readFileSync } from "node:fs";
import { basename, join, resolve } from "node:path";
import type { Plugin } from "vite";
import { CATALOG_FILE } from "../../tool-sdk/src/agent/calls.ts";

const REPO_ROOT = resolve(import.meta.dirname, "../../..");

/** The description of a tool's commands, which the owner writes from its spec. */
export const catalogPath = (toolDir: string): string =>
	join(REPO_ROOT, "product/agents", `${basename(toolDir)}.json`);

const packed = (toolDir: string): string =>
	JSON.stringify(JSON.parse(readFileSync(catalogPath(toolDir), "utf8")));

/** Puts the description of the tool's commands beside its page, where the shell's assistant has
 * the tool read it, and serves it from the development server. */
export function catalogPlugin(toolDir: string): Plugin {
	const described = existsSync(catalogPath(toolDir));
	return {
		name: "openware-catalog",
		generateBundle() {
			if (described)
				this.emitFile({ type: "asset", fileName: CATALOG_FILE, source: packed(toolDir) });
		},
		configureServer(server) {
			server.middlewares.use((request, response, next) => {
				const { pathname } = new URL(request.url ?? "", "http://localhost");
				if (!described || !pathname.endsWith(`/${CATALOG_FILE}`)) return next();
				response.setHeader("Content-Type", "application/json");
				response.end(packed(toolDir));
			});
		},
	};
}
