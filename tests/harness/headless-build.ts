import { existsSync, mkdtempSync, realpathSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

// A browser tool as Node loads it in one step. Every validation test file starts the tool in a
// process of its own, and loading it from its thousand source files took most of a run. So a run
// builds the tool's headless module once, with headless-child.ts, which hosts it, and each process
// loads that. Nothing of the tool runs while it is built. When it cannot be built, the processes
// load the sources, and the tests decide as they would have.

/** The folder of the build, for the test files' processes. Not set when the sources are to load. */
export const BUILT = "OPENWARE_BUILT";
/** The built headless-child.ts and the tool's module, in that folder. */
export const CHILD_FILE = "child.mjs";
export const TOOL_FILE = "tool.mjs";

/** Set to load the tool from its sources, without a build. */
export const FROM_SOURCES = "OPENWARE_FROM_SOURCES";

const ROOT = fileURLToPath(new URL("../..", import.meta.url));

/** The parts of Vite's build used here. Vite comes with Vitest, not with this package. */
interface Vite {
	build(config: Record<string, unknown>): Promise<unknown>;
}

async function vite(): Promise<Vite> {
	const vitest = createRequire(import.meta.url).resolve("vitest/package.json");
	const entry = createRequire(vitest).resolve("vite");
	return (await import(pathToFileURL(entry).href)) as Vite;
}

/** Gives each module the address of its own source, which files beside it are found by. */
const ownAddress = {
	name: "openware-own-address",
	enforce: "pre",
	transform(code: string, id: string): string | undefined {
		if (!code.includes("import.meta.url")) return undefined;
		const address = JSON.stringify(pathToFileURL(id.split("?")[0] as string).href);
		return code.replaceAll("import.meta.url", address);
	},
};

/** Builds the tool in tools/`tool` into `folder`. */
export async function buildHeadless(tool: string, folder: string, root = ROOT): Promise<void> {
	const { build } = await vite();
	await build({
		root,
		configFile: false,
		envFile: false,
		publicDir: false,
		logLevel: "silent",
		plugins: [ownAddress],
		ssr: { noExternal: true, target: "node" },
		build: {
			ssr: true,
			outDir: folder,
			emptyOutDir: true,
			minify: false,
			target: "esnext",
			rollupOptions: {
				input: {
					child: join(root, "tests/harness/headless-child.ts"),
					tool: join(root, "tools", tool, "src/headless.ts"),
				},
				output: { entryFileNames: "[name].mjs", chunkFileNames: "[name]-[hash].mjs" },
			},
		},
	});
}

/** The folder the build goes to and stays in, for the runs after this one. Not set when each run
 * makes its own. The harness sets it, for runs on one tree that nothing changes in between. */
const KEPT = "OPENWARE_BUILT_IN";

/** Vitest's global setup: runs once, before the first test file. */
export default async function setup(): Promise<(() => void) | undefined> {
	const tool = process.env.OPENWARE_TOOL;
	if (process.env.OPENWARE_HEADLESS || process.env[FROM_SOURCES] || !tool) return undefined;
	const kept = process.env[KEPT];
	const folder = kept ?? realpathSync(mkdtempSync(join(tmpdir(), "openware-built-")));
	try {
		if (kept === undefined || !existsSync(join(kept, TOOL_FILE))) await buildHeadless(tool, folder);
		if (existsSync(join(folder, TOOL_FILE))) process.env[BUILT] = realpathSync(folder);
	} catch (error) {
		console.error(`The tool loads from its sources, as it could not be built: ${error}`);
	}
	return () => {
		delete process.env[BUILT];
		if (kept === undefined) rmSync(folder, { recursive: true, force: true });
	};
}
