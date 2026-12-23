// A map, not an object: a build file may be named `a.constructor`, and an object has that key.
const TYPES: ReadonlyMap<string, string> = new Map([
	["html", "text/html; charset=utf-8"],
	["js", "text/javascript; charset=utf-8"],
	["mjs", "text/javascript; charset=utf-8"],
	["css", "text/css; charset=utf-8"],
	["json", "application/json"],
	["wasm", "application/wasm"],
	["svg", "image/svg+xml"],
	["png", "image/png"],
	["jpg", "image/jpeg"],
	["webp", "image/webp"],
	["ico", "image/x-icon"],
	["woff2", "font/woff2"],
	["ttf", "font/ttf"],
	["aff", "text/plain; charset=utf-8"],
	["dic", "text/plain; charset=utf-8"],
	["txt", "text/plain; charset=utf-8"],
	["exe", "application/vnd.microsoft.portable-executable"],
	["gz", "application/gzip"],
	["zip", "application/zip"],
]);
const DOWNLOADS = new Set(["exe", "gz", "zip"]);

const extensionOf = (path: string) => path.slice(path.lastIndexOf(".") + 1).toLowerCase();

/** Content type from the file extension. Uploads never choose their own type. */
export function contentType(path: string): string {
	return TYPES.get(extensionOf(path)) ?? "application/octet-stream";
}

/** Whether a build file is one people save and run, such as a desktop app, not part of a page. */
export function isDownload(path: string): boolean {
	return DOWNLOADS.has(extensionOf(path));
}
