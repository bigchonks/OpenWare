import { toolHeaders } from "@openware/tool-build/headers";
import { isBuildPath } from "./build-id.ts";
import { contentType, isDownload } from "./content-types.ts";
import { type EnvironmentConfig, toolForOrigin, toolOrigin } from "./environments.ts";
import { BUILD_ID } from "./release.ts";
import type { ByteRange, ReleaseSource } from "./store.ts";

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

interface BuildFilePath {
	build: string;
	path: string;
}

function splitPath(url: URL): BuildFilePath | null {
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

/** A browser runs the scripts of these types when a tab opens the file as a document. */
const runsAsDocument = (type: string) =>
	type.startsWith("text/html") || type.startsWith("image/svg+xml");

/** A build file never changes, so its build id names its content for good. */
const entityTag = (build: string) => `"${build}"`;

/**
 * Whether an If-None-Match header names the build's file, so the browser's copy of it is current.
 * Build ids hold no comma, so the header's list is split at each one.
 */
function namesBuild(header: string | null, build: string): boolean {
	if (header === null) return false;
	const tag = entityTag(build);
	return header
		.split(",")
		.map((entry) => entry.trim())
		.some((entry) => entry === "*" || entry === tag || entry === `W/${tag}`);
}

/**
 * Headers of a build file, or of the `length` bytes of it that an answer carries. An answer
 * without a body leaves `length` out.
 */
function fileHeaders(
	config: EnvironmentConfig,
	tool: string,
	file: BuildFilePath,
	length?: number,
) {
	const type = contentType(file.path);
	return {
		...toolHeaders(toolOrigin(config, tool), config.shell_origin),
		"Content-Type": type,
		...(length === undefined ? {} : { "Content-Length": String(length) }),
		"Cache-Control": "public, max-age=31536000, immutable",
		"Accept-Ranges": "bytes",
		ETag: entityTag(file.build),
		// What the frame, or the page in it, loaded must not answer a later visit in a tab, which is
		// redirected.
		...(runsAsDocument(type) ? { Vary: "Sec-Fetch-Dest" } : {}),
		...(isDownload(file.path)
			? { "Content-Disposition": `attachment; filename="${file.path.split("/").at(-1)}"` }
			: {}),
	};
}

const RANGE = /^bytes=(\d{0,15})-(\d{0,15})$/;

/**
 * The part of a file of `size` bytes that a Range header asks for. One range is honoured; a list
 * of ranges or anything malformed gets the whole file, as HTTP allows. A range that starts at or
 * past the end cannot be answered.
 */
function rangeOf(header: string, size: number): ByteRange | "whole" | "unsatisfiable" {
	const [, first = "", last = ""] = RANGE.exec(header) ?? [];
	if (first === "" && last === "") return "whole";
	if (first === "") {
		const length = Math.min(Number(last), size);
		return length === 0 ? "unsatisfiable" : { offset: size - length, length };
	}
	const offset = Number(first);
	if (last !== "" && Number(last) < offset) return "whole";
	if (offset >= size) return "unsatisfiable";
	const end = last === "" ? size - 1 : Math.min(Number(last), size - 1);
	return { offset, length: end - offset + 1 };
}

/** The Range header to honour: none when If-Range names another version of the file. */
function rangeAsked(request: Request, build: string): string | null {
	const condition = request.headers.get("If-Range");
	return condition === null || condition === entityTag(build) ? request.headers.get("Range") : null;
}

interface ServedTool {
	config: EnvironmentConfig;
	tool: string;
}

/**
 * Answers a request that gets no file: a HEAD, or one from a browser whose copy is `current`,
 * which is told so (304).
 */
async function serveWithoutFile(
	source: ReleaseSource,
	{ config, tool }: ServedTool,
	file: BuildFilePath,
	current: boolean,
): Promise<Response> {
	const size = await source.buildFileSize(tool, file.build, file.path);
	if (size === null) return notFound();
	return current
		? new Response(null, { status: 304, headers: fileHeaders(config, tool, file) })
		: new Response(null, { headers: fileHeaders(config, tool, file, size) });
}

/**
 * Answers a GET or HEAD for a build file. A browser that asks whether its copy is still current,
 * with If-None-Match, gets no file again. A Range header is answered with that part of the file,
 * so a browser can resume a download that broke off.
 */
async function serveFile(
	request: Request,
	source: ReleaseSource,
	{ config, tool }: ServedTool,
	file: BuildFilePath,
): Promise<Response> {
	const headers = (length: number) => fileHeaders(config, tool, file, length);
	const current = namesBuild(request.headers.get("If-None-Match"), file.build);
	if (request.method === "HEAD" || current)
		return serveWithoutFile(source, { config, tool }, file, current);
	const asked = rangeAsked(request, file.build);
	if (asked !== null) {
		const size = await source.buildFileSize(tool, file.build, file.path);
		if (size === null) return notFound();
		const range = rangeOf(asked, size);
		if (range === "unsatisfiable")
			return new Response(null, {
				status: 416,
				headers: {
					...toolHeaders(toolOrigin(config, tool), config.shell_origin),
					"Accept-Ranges": "bytes",
					"Content-Range": `bytes */${size}`,
				},
			});
		if (range !== "whole") {
			const part = await source.buildFile(tool, file.build, file.path, range);
			const end = range.offset + range.length - 1;
			return part === null
				? notFound()
				: new Response(part.body, {
						status: 206,
						headers: {
							...headers(range.length),
							"Content-Range": `bytes ${range.offset}-${end}/${size}`,
						},
					});
		}
	}
	const whole = await source.buildFile(tool, file.build, file.path);
	return whole === null ? notFound() : new Response(whole.body, { headers: headers(whole.size) });
}

/**
 * Serves https://<tool>.<tools-domain>/<build>/<path> from the tool's stored build. Every build
 * of a served tool stays reachable, so open sessions keep loading their own files after an update.
 */
/**
 * Answers a request to a tool origin. `otherHost` answers a request for a host that is no tool
 * origin of any environment; without it, such a request gets 404.
 */
export async function serveTool(
	request: Request,
	source: ReleaseSource,
	configs: EnvironmentConfig[],
	otherHost?: (request: Request) => Promise<Response>,
): Promise<Response> {
	const url = new URL(request.url);
	const target = toolForOrigin(configs, url);
	if (target === undefined && otherHost !== undefined) return otherHost(request);
	if (url.pathname === "/health") return new Response("ok");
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
	return serveFile(request, source, target, parts);
}
