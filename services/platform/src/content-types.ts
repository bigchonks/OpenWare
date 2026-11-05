const TYPES: Record<string, string> = {
	html: "text/html; charset=utf-8",
	js: "text/javascript; charset=utf-8",
	mjs: "text/javascript; charset=utf-8",
	css: "text/css; charset=utf-8",
	json: "application/json",
	wasm: "application/wasm",
	svg: "image/svg+xml",
	png: "image/png",
	jpg: "image/jpeg",
	webp: "image/webp",
	ico: "image/x-icon",
	woff2: "font/woff2",
	txt: "text/plain; charset=utf-8",
};

/** Content type from the file extension. Uploads never choose their own type. */
export function contentType(path: string): string {
	const extension = path.slice(path.lastIndexOf(".") + 1).toLowerCase();
	return TYPES[extension] ?? "application/octet-stream";
}
