#!/usr/bin/env node
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { build, type Plugin } from "vite";
import { catalogPlugin } from "./catalog.ts";

// A native tool's browser page: wasm-bindgen's script for the program, with the page of
// packages/tool-sdk/src/native around it. scripts/native-web.sh compiles the program and runs this.

const PAGE = resolve(import.meta.dirname, "../../tool-sdk/src/native");
/** Characters a page's title would have to escape; a tool's name has none (tool.schema.json). */
const UNSAFE = /[<>&"]/;

function toolName(manifest: string): string {
	const name = /^name:\s*(.+?)\s*$/m.exec(readFileSync(manifest, "utf8"))?.[1];
	const plain = name?.replace(/^(["'])(.*)\1$/, "$2");
	if (plain === undefined || UNSAFE.test(plain)) throw new Error(`${manifest} has no usable name`);
	return plain;
}

/** Gives the page its title and the program's script and WebAssembly. */
function programPlugin(name: string, script: string, wasm: string): Plugin {
	return {
		name: "openware-native-program",
		enforce: "pre",
		resolveId: (id) => {
			if (id === "native-program") return script;
			return id === "native-program-wasm" ? `${wasm}?url` : null;
		},
		transformIndexHtml: (html) => html.replace("%NAME%", name),
	};
}

export async function buildNativePage(
	toolDir: string,
	program: string,
	outDir: string,
): Promise<void> {
	const name = toolName(join(toolDir, "tool.yaml"));
	const generated = mkdtempSync(join(tmpdir(), "openware-native-page-"));
	try {
		const args = ["--target", "web", "--no-typescript", "--out-name", "program"];
		execFileSync("wasm-bindgen", [...args, "--out-dir", generated, program], { stdio: "inherit" });
		const files = ["program.js", "program_bg.wasm"].map((file) => join(generated, file));
		const [script = "", wasm = ""] = files;
		await build({
			root: PAGE,
			base: "./",
			configFile: false,
			logLevel: "warn",
			plugins: [programPlugin(name, script, wasm), catalogPlugin(toolDir)],
			build: {
				outDir,
				emptyOutDir: true,
				target: "es2024",
				assetsInlineLimit: (file) => (file.endsWith(".wasm") ? false : undefined),
			},
		});
		console.log(`Built ${name} for the browser, ${statSync(wasm).size} bytes of WebAssembly`);
	} finally {
		rmSync(generated, { recursive: true, force: true });
	}
}

if (import.meta.main) {
	const [toolDir, program, outDir] = process.argv.slice(2);
	if (toolDir === undefined || program === undefined || outDir === undefined) {
		console.error("usage: native-page.ts TOOL_DIR PROGRAM.wasm OUT_DIR");
		process.exit(2);
	}
	await buildNativePage(resolve(toolDir), resolve(program), resolve(outDir));
}
