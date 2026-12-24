import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { gzipSync } from "node:zlib";
import { build, normalizePath, type Plugin } from "vite";
import { catalogPath } from "./catalog.ts";

// Writes agent.mjs into a tool's build: the tool's headless session, the description of its
// commands and its command line and MCP server (src/agent) as one file that Node runs, so a
// script or an AI agent uses the tool without a browser (docs/agents.md).

export const AGENT_FILE = "agent.mjs";

const REPO_ROOT = resolve(import.meta.dirname, "../../..");

/** One of the tool build's aliases, such as a crate's. */
export interface Alias {
	find: string;
	replacement: string;
}

const TYPESETTING = normalizePath(join(REPO_ROOT, "packages/typesetting/src/"));
const FILE_URL = /new URL\(\s*"([^"]+)"\s*,\s*import\.meta\.url\s*,?\s*\)/g;

/** Puts the fonts and dictionaries of @openware/typesetting inside agent.mjs, which has no files
 * beside it. Its readFile unpacks them. */
function inlineTypesettingPlugin(): Plugin {
	return {
		name: "openware-inline-typesetting",
		transform(code, id) {
			if (!normalizePath(id).startsWith(TYPESETTING)) return null;
			const inlined = code.replace(FILE_URL, (_, file: string) => {
				const data = gzipSync(readFileSync(join(dirname(id), file))).toString("base64");
				return `new URL("data:application/gzip;base64,${data}")`;
			});
			return inlined === code ? null : { code: inlined, map: null };
		},
	};
}

/** The module agent.mjs is built from. */
function entry(toolDir: string, catalog: string): string {
	const path = (file: string) => JSON.stringify(normalizePath(file));
	return `import { createSession } from ${path(join(toolDir, "src/headless.ts"))};
import catalog from ${path(catalog)};
import { main } from ${path(join(import.meta.dirname, "agent/stdio.ts"))};
const version = ${JSON.stringify(process.env.OPENWARE_VERSION ?? "0.0.0-dev")};
await main({ name: ${JSON.stringify(basename(toolDir))}, version, catalog, createSession }, process.argv.slice(2));
`;
}

/** Builds agent.mjs into `outDir`. Returns false for a tool with no headless session or no
 * description of its commands, which has nothing to offer an agent yet. */
export async function buildAgent(
	toolDir: string,
	outDir: string,
	alias: Alias[],
): Promise<boolean> {
	const catalog = catalogPath(toolDir);
	if (!existsSync(join(toolDir, "src/headless.ts")) || !existsSync(catalog)) return false;
	// The bundler takes its entry from a file, which is written where installed packages are.
	const folder = join(toolDir, "node_modules/.openware");
	const file = join(folder, "agent-entry.ts");
	mkdirSync(folder, { recursive: true });
	writeFileSync(file, entry(toolDir, catalog));
	await build({
		configFile: false,
		root: toolDir,
		logLevel: "warn",
		plugins: [inlineTypesettingPlugin()],
		resolve: { alias },
		// Everything the session imports goes into the one file: nothing is installed beside it.
		ssr: { noExternal: true },
		build: {
			ssr: file,
			outDir,
			emptyOutDir: false,
			target: "node22",
			minify: true,
			rolldownOptions: { output: { entryFileNames: AGENT_FILE, codeSplitting: false } },
		},
	});
	return true;
}

/** Builds agent.mjs once the tool's own build has been written. */
export function agentPlugin(toolDir: string, outDir: string, alias: Alias[]): Plugin {
	return {
		name: "openware-agent",
		apply: "build",
		async closeBundle() {
			await buildAgent(toolDir, outDir, alias);
		},
	};
}
