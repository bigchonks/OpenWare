#!/usr/bin/env node
import { createServer } from "node:http";
import { resolve } from "node:path";
import { parseArgs } from "node:util";
import type { EnvironmentConfig } from "../environments.ts";
import { MANIFEST_PATH, type SiteContext, serveSite } from "../site-handler.ts";
import { serveTool } from "../tools-handler.ts";
import { LocalSource } from "./local-source.ts";
import { nodeListener } from "./node-http.ts";
import { staticAssets } from "./static-assets.ts";

// Serves the built shell and every built tool from the working tree, through the same handlers as
// the Workers, without the Cloudflare runtime. The harness uses it inside its offline sandbox.
// --shell-dist serves a shell built elsewhere, so several previews can run side by side.
// --accounts <postgres url> serves the accounts API on the shell origin from that database, which
// it migrates first. Without it, /api/ answers 404 and the shell shows accounts as unavailable.

const ROOT = resolve(import.meta.dirname, "../../../..");

const { values: options } = parseArgs({
	options: {
		"shell-port": { type: "string", default: "4173" },
		"tools-port": { type: "string", default: "4174" },
		fixtures: { type: "boolean", default: process.env.OPENWARE_TEST_TOOLS === "1" },
		"shell-dist": { type: "string" },
		accounts: { type: "string" },
	},
});
const shellPort = Number(options["shell-port"]);
const toolsPort = Number(options["tools-port"]);
const configs: EnvironmentConfig[] = [
	{
		name: "production",
		shell_origin: `http://app.localhost:${shellPort}`,
		tools_origin: `http://{tool}.tools.localhost:${toolsPort}`,
	},
];

const source = new LocalSource(ROOT, options.fixtures);
await source.refresh();
const assets = staticAssets(resolve(options["shell-dist"] ?? resolve(ROOT, "apps/shell/dist")));

const context: SiteContext = { source, configs, assets };
const site = async (request: Request): Promise<Response> => {
	if (new URL(request.url).pathname === MANIFEST_PATH) await source.refresh();
	return serveSite(request, context);
};
if (options.accounts !== undefined) {
	// By path, because @openware/accounts depends on this package. turbo.json lists it as an input.
	const { nodeAccountsApi } = await import("../../../accounts/src/local/node-api.ts");
	context.api = await nodeAccountsApi(options.accounts, configs, site);
}

createServer(nodeListener(site, shellPort)).listen(shellPort, "127.0.0.1");
createServer(nodeListener((request) => serveTool(request, source, configs), toolsPort)).listen(
	toolsPort,
	"127.0.0.1",
	() => console.log(`Shell on http://app.localhost:${shellPort}, tools on port ${toolsPort}`),
);
