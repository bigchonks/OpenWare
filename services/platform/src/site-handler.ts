import { shellHeaders } from "@suite/tool-build/headers";
import { type AdminContext, handleAdmin, json } from "./admin.ts";
import {
	type EnvironmentConfig,
	environmentForShell,
	toolOrigin,
	toolsWildcard,
} from "./environments.ts";
import type { Release } from "./release.ts";
import type { ReleaseSource } from "./store.ts";

export const MANIFEST_PATH = "/releases/current.json";

/** What the shell reads at runtime: the environment's current release and where its tools live. */
export interface ShellManifest {
	environment: string;
	tools_origin: string;
	release: Release | null;
}

export interface SiteContext {
	source: ReleaseSource;
	configs: EnvironmentConfig[];
	assets: (request: Request) => Promise<Response>;
	admin?: AdminContext;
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

/** Tool origins the shell may frame: the wildcard, or each tool in the current release. */
async function frameSources(source: ReleaseSource, config: EnvironmentConfig): Promise<string> {
	const wildcard = toolsWildcard(config);
	if (wildcard !== null) return wildcard;
	const tools = (await source.current(config.name))?.tools ?? [];
	return tools.map((tool) => toolOrigin(config, tool.id)).join(" ") || "'none'";
}

async function withShellHeaders(response: Response, frames: string): Promise<Response> {
	const headers = new Headers(response.headers);
	for (const [name, value] of Object.entries(shellHeaders(frames))) {
		headers.set(name, value);
	}
	return new Response(response.body, { status: response.status, headers });
}

/** The shell site: static files, the runtime manifest, and the admin API. */
export async function serveSite(request: Request, context: SiteContext): Promise<Response> {
	const url = new URL(request.url);
	if (url.pathname === "/health") return new Response("ok");
	if (url.pathname.startsWith("/admin/") && context.admin !== undefined)
		return handleAdmin(context.admin, request);
	const config = environmentForShell(context.configs, url);
	if (config === undefined) return new Response("Unknown site", { status: 404 });
	if (url.pathname === MANIFEST_PATH) return manifest(context.source, config);
	const frames = await frameSources(context.source, config);
	return withShellHeaders(await context.assets(request), frames);
}
