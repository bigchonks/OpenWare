import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { Plugin } from "vite";

// A tool's catalogs, one for each language, are data its page fetches when the shell names a
// language (connect in @openware/tool-sdk): the build holds them beside the page, as written but
// without the spacing. The source catalog is also part of the tool's code, which imports it.

/** The folder of a tool, and of its build, that holds one catalog for each language. */
export const LOCALES = "locales";

function catalogs(toolDir: string): string[] {
	const dir = join(toolDir, LOCALES);
	return existsSync(dir) ? readdirSync(dir).filter((name) => name.endsWith(".json")) : [];
}

/** The catalog as the build holds it. A catalog that is not JSON stops the build, by name. */
function packed(toolDir: string, name: string): string {
	const text = readFileSync(join(toolDir, LOCALES, name), "utf8");
	try {
		return JSON.stringify(JSON.parse(text));
	} catch (error) {
		throw new Error(`${LOCALES}/${name} is not JSON: ${(error as Error).message}`);
	}
}

/** Puts the tool's catalogs in its build, and serves them from the development server. */
export function localesPlugin(toolDir: string): Plugin {
	return {
		name: "openware-locales",
		generateBundle() {
			for (const name of catalogs(toolDir)) {
				const fileName = `${LOCALES}/${name}`;
				this.emitFile({ type: "asset", fileName, source: packed(toolDir, name) });
			}
		},
		configureServer(server) {
			server.middlewares.use((request, response, next) => {
				const name = new URL(request.url ?? "", "http://localhost").pathname
					.split(`/${LOCALES}/`)
					.at(1);
				if (name === undefined || !catalogs(toolDir).includes(name)) return next();
				response.setHeader("Content-Type", "application/json");
				response.end(packed(toolDir, name));
			});
		},
	};
}
