import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { gzipSync } from "node:zlib";

const COUNTED = /\.(js|mjs|css|wasm|html)$/;

function files(dir: string): string[] {
	return readdirSync(dir).flatMap((name) => {
		const path = join(dir, name);
		return statSync(path).isDirectory() ? files(path) : [path];
	});
}

/** The file a build holds for agents (agent-build.ts), which no browser downloads. */
const FOR_AGENTS = "agent.mjs";

/** Gzip size in bytes of the JavaScript, CSS, HTML and WebAssembly a browser loads from a build
 * directory. */
export function bundleSize(dir: string): number {
	return files(dir)
		.filter((path) => COUNTED.test(path) && path !== join(dir, FOR_AGENTS))
		.reduce((sum, path) => sum + gzipSync(readFileSync(path), { level: 9 }).byteLength, 0);
}

export function checkBudget(dir: string, budgetKb: number): string | null {
	const sizeKb = bundleSize(dir) / 1024;
	if (sizeKb <= budgetKb) return null;
	return `Bundle is ${sizeKb.toFixed(1)} KB gzip, over the project budget of ${budgetKb} KB`;
}
