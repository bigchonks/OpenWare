import { existsSync, readFileSync, statSync } from "node:fs";
import { join, resolve, sep } from "node:path";
import { contentType } from "../content-types.ts";

/** Serves a built single-page app: a file when one matches, otherwise index.html. */
export function staticAssets(dir: string): (request: Request) => Promise<Response> {
	return async (request) => {
		const pathname = decodeURIComponent(new URL(request.url).pathname);
		const candidate = resolve(dir, `.${pathname}`);
		const inside = candidate.startsWith(dir + sep);
		const file =
			inside && existsSync(candidate) && statSync(candidate).isFile()
				? candidate
				: join(dir, "index.html");
		return new Response(readFileSync(file), {
			headers: { "Content-Type": contentType(file), "Cache-Control": "no-cache" },
		});
	};
}
