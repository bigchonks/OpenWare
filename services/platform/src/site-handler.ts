import { shellHeaders } from "@openware/tool-build/headers";
import {
	type EnvironmentConfig,
	environmentForShell,
	toolOrigin,
	toolsWildcard,
} from "./environments.ts";
import type { ProgressSource } from "./progress.ts";
import {
	type DownloadSystem,
	OPENWARE_APP_ID,
	type Release,
	runsInBrowser,
	TOOL_ID,
	type ToolRelease,
	type VersionChanges,
} from "./release.ts";
import type { ReleaseSource } from "./store.ts";

export const MANIFEST_PATH = "/releases/current.json";
const CATALOG_PATH = "/releases/apps.json";
const PROGRESS_PATH = "/releases/progress.json";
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

/** An app as the catalog lists it: its update feed, and what the Openware app shows beside it. */
export interface CatalogApp extends UpdateFeed {
	description: string;
	project: string;
	/** The file name extensions the app opens when another app hands it a file. Empty when none. */
	opens: string[];
	/**
	 * Where the app opens in a browser. A desktop tool has none. An app with this and downloads is
	 * a browser app whose downloads are its desktop version.
	 */
	open?: string;
}

/**
 * What the Openware app reads to list every app, at /releases/apps.json: the environment's current
 * release without the Openware app itself. Installed copies read this address for as long as they
 * exist, so its fields are only ever added to.
 */
export interface AppCatalog {
	environment: string;
	apps: CatalogApp[];
}

export interface SiteContext {
	source: ReleaseSource;
	configs: EnvironmentConfig[];
	assets: (request: Request) => Promise<Response>;
	/** The accounts service, which answers /api/* on every shell origin. */
	api?: (request: Request) => Promise<Response>;
	/** How far each app is built. Without it the shell shows none. */
	progress?: ProgressSource;
}

function json(status: number, body: unknown): Response {
	return new Response(JSON.stringify(body), {
		status,
		headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
	});
}

async function progress(source: ProgressSource | undefined): Promise<Response> {
	const missing = (status: number) =>
		json(status, { error: { code: "UNAVAILABLE", message: "The progress is not known" } });
	if (source === undefined) return missing(404);
	try {
		const answer = json(200, await source());
		answer.headers.set("Cache-Control", "public, max-age=300");
		return answer;
	} catch {
		return missing(503);
	}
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

function catalogApp(tool: ToolRelease, config: EnvironmentConfig): CatalogApp {
	return {
		...updateFeed(tool, config),
		description: tool.description,
		project: tool.project,
		opens: tool.opens ?? [],
		...(runsInBrowser(tool) ? { open: `${config.shell_origin}/t/${tool.id}` } : {}),
	};
}

async function catalog(source: ReleaseSource, config: EnvironmentConfig): Promise<Response> {
	const [release, disabled] = await Promise.all([
		source.current(config.name),
		source.disabledTools(),
	]);
	const listed = (release?.tools ?? []).filter(
		(tool) => tool.id !== OPENWARE_APP_ID && !disabled.includes(tool.id),
	);
	const body: AppCatalog = {
		environment: config.name,
		apps: listed.map((tool) => catalogApp(tool, config)),
	};
	return json(200, body);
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
 * Whether the answer is, or may be, the shell's page. Only one whose type says it is something
 * else is not: a 304 for the page carries headers the browser copies onto the page it kept.
 */
function isPage(response: Response): boolean {
	return response.headers.get("Content-Type")?.startsWith("text/html") ?? true;
}

/**
 * Vite names every file under /assets/ after a hash of its content, so browsers may keep them for
 * good, also when they ask whether the file changed (304). A missing asset falls back to the
 * shell's HTML, which must not be kept.
 */
function isBuildAsset(url: URL, response: Response): boolean {
	const found = response.ok || response.status === 304;
	return url.pathname.startsWith("/assets/") && found && !isPage(response);
}

function withShellHeaders(
	url: URL,
	response: Response,
	frames: string,
	shellOrigin: string,
): Response {
	const headers = new Headers(response.headers);
	for (const [name, value] of Object.entries(shellHeaders(frames, shellOrigin))) {
		headers.set(name, value);
	}
	if (isBuildAsset(url, response))
		headers.set("Cache-Control", "public, max-age=31536000, immutable");
	return new Response(response.body, { status: response.status, headers });
}

/** What the accounts service answers: its own paths, and those where AI apps come in. */
const ACCOUNTS = /^\/(api\/|mcp(\/|$)|\.well-known\/oauth-)/;

/** The shell site: static files and the runtime release manifest. */
export async function serveSite(request: Request, context: SiteContext): Promise<Response> {
	const url = new URL(request.url);
	if (url.pathname === "/health") return new Response("ok");
	const config = environmentForShell(context.configs, url);
	if (config === undefined) return new Response("Unknown site", { status: 404 });
	if (ACCOUNTS.test(url.pathname))
		return context.api === undefined
			? json(404, { error: { code: "UNAVAILABLE", message: "Accounts are not available" } })
			: context.api(request);
	if (url.pathname === PROGRESS_PATH) return progress(context.progress);
	if (url.pathname === MANIFEST_PATH) return manifest(context.source, config);
	if (url.pathname === CATALOG_PATH) return catalog(context.source, config);
	if (url.pathname.startsWith(FEED_PREFIX)) return feed(context.source, config, url.pathname);
	if (url.pathname === "/robots.txt" && config.name !== "production")
		return new Response("User-agent: *\nDisallow: /\n", {
			headers: { "Content-Type": "text/plain; charset=utf-8" },
		});
	const response = await context.assets(request);
	// Only a page can hold frames, so a script or a stylesheet costs no read of the release.
	const frames = isPage(response) ? await frameSources(context.source, config) : "'none'";
	return withShellHeaders(url, response, frames, config.shell_origin);
}
