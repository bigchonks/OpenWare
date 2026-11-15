import { shellHeaders } from "@suite/tool-build/headers";
import {
	type EnvironmentConfig,
	environmentForShell,
	toolOrigin,
	toolsWildcard,
} from "./environments.ts";
import {
	type DownloadSystem,
	type Release,
	TOOL_ID,
	type ToolRelease,
	type VersionChanges,
} from "./release.ts";
import type { ReleaseSource } from "./store.ts";

export const MANIFEST_PATH = "/releases/current.json";
const FEED_PREFIX = "/releases/apps/";

/** What the shell reads at runtime: the environment's current release and where its tools live. */
export interface ShellManifest {
	environment: string;
	tools_origin: string;
	release: Release | null;
}

export interface FeedDownload {
	os: DownloadSystem;
	arch: string;
	url: string;
	size: number;
	sha256: string;
	signature?: string;
}

/**
 * What a desktop app reads to find its updates, at /releases/apps/<tool>.json: the tool's entry in
 * the environment's current release, with absolute addresses.
 */
export interface UpdateFeed {
	id: string;
	name: string;
	version: string | null;
	/** The tool's page in the shell. */
	page: string;
	changes: VersionChanges[];
	downloads: FeedDownload[];
}

export interface SiteContext {
	source: ReleaseSource;
	configs: EnvironmentConfig[];
	assets: (request: Request) => Promise<Response>;
	/** The accounts service, which answers /api/* on every shell origin. */
	api?: (request: Request) => Promise<Response>;
}

function json(status: number, body: unknown): Response {
	return new Response(JSON.stringify(body), {
		status,
		headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
	});
}

async function manifest(source: ReleaseSource, config: EnvironmentConfig): Promise<Response> {
	const [release, disabled] = await Promise.all([
		source.current(config.name),
		source.disabledTools(),
	]);
	const body: ShellManifest = {
		environment: config.name,
		tools_origin: config.tools_origin,
		release:
			release === null
				? null
				: { ...release, tools: release.tools.filter((tool) => !disabled.includes(tool.id)) },
	};
	return json(200, body);
}

function updateFeed(tool: ToolRelease, config: EnvironmentConfig): UpdateFeed {
	const base = `${toolOrigin(config, tool.id)}/${tool.build}/`;
	return {
		id: tool.id,
		name: tool.name,
		version: tool.version ?? null,
		page: `${config.shell_origin}/apps/${tool.id}`,
		changes: tool.changes ?? [],
		downloads: (tool.downloads ?? []).map(({ file, ...download }) => ({
			...download,
			url: `${base}${file}`,
		})),
	};
}

async function feed(
	source: ReleaseSource,
	config: EnvironmentConfig,
	path: string,
): Promise<Response> {
	const id = path.endsWith(".json") ? path.slice(FEED_PREFIX.length, -".json".length) : "";
	const [release, disabled] = TOOL_ID.test(id)
		? await Promise.all([source.current(config.name), source.disabledTools()])
		: [null, []];
	const tool = disabled.includes(id) ? undefined : release?.tools.find((entry) => entry.id === id);
	return tool === undefined
		? json(404, { error: "Unknown app" })
		: json(200, updateFeed(tool, config));
}

/** Tool origins the shell may frame: the wildcard, or each tool in the current release. */
async function frameSources(source: ReleaseSource, config: EnvironmentConfig): Promise<string> {
	const wildcard = toolsWildcard(config);
	if (wildcard !== null) return wildcard;
	const tools = (await source.current(config.name))?.tools ?? [];
	return tools.map((tool) => toolOrigin(config, tool.id)).join(" ") || "'none'";
}

/**
 * Vite names every file under /assets/ after a hash of its content, so browsers may keep them for
 * good. A missing asset falls back to the shell's HTML, which must not be kept.
 */
function isBuildAsset(url: URL, response: Response): boolean {
	const type = response.headers.get("Content-Type") ?? "";
	return url.pathname.startsWith("/assets/") && response.ok && !type.startsWith("text/html");
}

function withShellHeaders(url: URL, response: Response, frames: string): Response {
	const headers = new Headers(response.headers);
	for (const [name, value] of Object.entries(shellHeaders(frames))) {
		headers.set(name, value);
	}
	if (isBuildAsset(url, response))
		headers.set("Cache-Control", "public, max-age=31536000, immutable");
	return new Response(response.body, { status: response.status, headers });
}

/** The shell site: static files and the runtime release manifest. */
export async function serveSite(request: Request, context: SiteContext): Promise<Response> {
	const url = new URL(request.url);
	if (url.pathname === "/health") return new Response("ok");
	const config = environmentForShell(context.configs, url);
	if (config === undefined) return new Response("Unknown site", { status: 404 });
	if (url.pathname.startsWith("/api/"))
		return context.api === undefined
			? json(404, { error: { code: "UNAVAILABLE", message: "Accounts are not available" } })
			: context.api(request);
	if (url.pathname === MANIFEST_PATH) return manifest(context.source, config);
	if (url.pathname.startsWith(FEED_PREFIX)) return feed(context.source, config, url.pathname);
	if (url.pathname === "/robots.txt" && config.name !== "production")
		return new Response("User-agent: *\nDisallow: /\n", {
			headers: { "Content-Type": "text/plain; charset=utf-8" },
		});
	const frames = await frameSources(context.source, config);
	return withShellHeaders(url, await context.assets(request), frames);
}
