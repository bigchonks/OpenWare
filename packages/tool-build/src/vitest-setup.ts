import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

// wasm-bindgen loads its .wasm with fetch(). Under Vitest the URL is either file: or the jsdom
// origin (http://localhost:3000), and neither is served, so both are read from disk instead.
const nativeFetch = globalThis.fetch;
const JSDOM_ORIGIN = "http://localhost:3000";

function localPath(url: string): string | null {
	if (url.startsWith("file:")) return fileURLToPath(url);
	if (!url.startsWith(`${JSDOM_ORIGIN}/`)) return null;
	const pathname = decodeURIComponent(new URL(url).pathname);
	return pathname.startsWith("/@fs/") ? pathname.slice(4) : join(process.cwd(), pathname);
}

globalThis.fetch = async (input, init) => {
	const url = input instanceof Request ? input.url : String(input);
	const path = localPath(url);
	if (path === null) return nativeFetch(input, init);
	const type = path.endsWith(".wasm") ? "application/wasm" : "application/octet-stream";
	return new Response(await readFile(path), { headers: { "Content-Type": type } });
};
