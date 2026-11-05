import { existsSync, readFileSync, statSync } from "node:fs";
import { join, resolve, sep } from "node:path";
import { contentType } from "../content-types.ts";

const isFile = (path: string) => existsSync(path) && statSync(path).isFile();
const isDirectory = (path: string) => existsSync(path) && statSync(path).isDirectory();

/**
 * Serves a built single-page app as Workers static assets do: a file when one matches, a
 * directory's index.html (adding the trailing slash first), otherwise the app's index.html.
 */
export function staticAssets(dir: string): (request: Request) => Promise<Response> {
	return async (request) => {
		const url = new URL(request.url);
		const pathname = decodeURIComponent(url.pathname);
		const candidate = resolve(dir, `.${pathname}`);
		const inside = candidate === dir || candidate.startsWith(dir + sep);
		if (
			inside &&
			candidate !== dir &&
			isDirectory(candidate) &&
			isFile(join(candidate, "index.html"))
		) {
			if (!pathname.endsWith("/")) return Response.redirect(new URL(`${url.pathname}/`, url), 307);
			return file(join(candidate, "index.html"));
		}
		return file(inside && isFile(candidate) ? candidate : join(dir, "index.html"));
	};
}

function file(path: string): Response {
	return new Response(readFileSync(path), {
		headers: { "Content-Type": contentType(path), "Cache-Control": "no-cache" },
	});
}
