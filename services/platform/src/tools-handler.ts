import { toolHeaders } from "@suite/tool-build/headers";
import { isBuildPath } from "./build-id.ts";
import { contentType, isDownload } from "./content-types.ts";
import { type EnvironmentConfig, toolForOrigin, toolOrigin } from "./environments.ts";
import { BUILD_ID } from "./release.ts";
import type { ReleaseSource } from "./store.ts";

const notFound = () =>
	new Response("Not found", { status: 404, headers: { "Content-Type": "text/plain" } });

/** Whether the environment serves the tool at all: listed in its current release and not turned off. */
async function serves(source: ReleaseSource, config: EnvironmentConfig, tool: string) {
	const [release, disabled] = await Promise.all([
		source.current(config.name),
		source.disabledTools(),
	]);
	return !disabled.includes(tool) && (release?.tools.some((entry) => entry.id === tool) ?? false);
}

function splitPath(url: URL): { build: string; path: string } | null {
	let pathname: string;
	try {
		pathname = decodeURIComponent(url.pathname);
	} catch {
		return null;
	}
	const [, build = "", ...rest] = pathname.split("/");
	const path =
		rest.length === 0 || rest.at(-1) === "" ? [...rest.filter(Boolean), "index.html"] : rest;
	return BUILD_ID.test(build) ? { build, path: path.join("/") } : null;
}

function fileHeaders(config: EnvironmentConfig, tool: string, path: string, size: number) {
	const type = contentType(path);
	return {
		...toolHeaders(toolOrigin(config, tool), config.shell_origin),
		"Content-Type": type,
		"Content-Length": String(size),
		"Cache-Control": "public, max-age=31536000, immutable",
		// The page the frame loaded must not answer a later visit in a tab, which is redirected.
		...(type.startsWith("text/html") ? { Vary: "Sec-Fetch-Dest" } : {}),
		...(isDownload(path)
			? { "Content-Disposition": `attachment; filename="${path.split("/").at(-1)}"` }
			: {}),
	};
}

/**
 * Serves https://<tool>.<tools-domain>/<build>/<path> from the tool's stored build. Every build
 * of a served tool stays reachable, so open sessions keep loading their own files after an update.
 */
export async function serveTool(
	request: Request,
	source: ReleaseSource,
	configs: EnvironmentConfig[],
): Promise<Response> {
	const url = new URL(request.url);
	if (url.pathname === "/health") return new Response("ok");
	const target = toolForOrigin(configs, url);
	const parts = splitPath(url);
	if (target === undefined) return notFound();
	// A tool runs inside the shell, so its bare origin, or any page of it opened in a tab, sends
	// people to the tool's page there. Tool code then never runs with its origin at the top level.
	// A download is saved, never shown, so a link to it is answered with the file.
	const download = parts !== null && isDownload(parts.path);
	const opened =
		url.pathname === "/" || (!download && request.headers.get("Sec-Fetch-Dest") === "document");
	if (opened && (await serves(source, target.config, target.tool)))
		return Response.redirect(`${target.config.shell_origin}/t/${target.tool}`, 302);
	if (parts === null || !isBuildPath(parts.path)) return notFound();
	if (request.method !== "GET" && request.method !== "HEAD") return notFound();
	if (!(await serves(source, target.config, target.tool))) return notFound();
	const file = await source.buildFile(target.tool, parts.build, parts.path);
	if (file === null) return notFound();
	const headers = fileHeaders(target.config, target.tool, parts.path, file.size);
	return new Response(request.method === "HEAD" ? null : file.body, { headers });
}
