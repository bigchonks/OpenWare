#!/usr/bin/env node
import { type ChildProcess, spawn } from "node:child_process";
import { existsSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { resolve } from "node:path";
import { parseArgs } from "node:util";
import { publishWorkingTree } from "./publisher.ts";

// The platform and the release service under Cloudflare's local runtime, sharing one local R2 store:
// the platform's site Worker on --site-port (4173) and tools Worker on --tools-port (4174), and the
// release service on --release-port (4176). Local dev never runs cron triggers, so this process fires
// the release service's scheduled handler at the top of every hour, as Cloudflare does.
//   --publish   publish the working tree's builds to staging and production before serving tools
//   --fresh     start from an empty store
//   --environments <file>   a JSON list of environments, replacing the local ones in wrangler.*.jsonc
//   --allowed-origins <list>   comma-separated subnet site origins allowed to call the release API

const PACKAGE = resolve(import.meta.dirname, "../..");
const PLATFORM = resolve(PACKAGE, "../platform");
const ROOT = resolve(PACKAGE, "../..");
const WRANGLER = resolve(PACKAGE, "node_modules/.bin/wrangler");

const { values: options } = parseArgs({
	options: {
		state: { type: "string", default: resolve(PACKAGE, ".wrangler/state") },
		ip: { type: "string", default: "127.0.0.1" },
		token: { type: "string", default: process.env.SUITE_RELEASE_TOKEN ?? "local-admin" },
		publish: { type: "boolean", default: false },
		fresh: { type: "boolean", default: false },
		fixtures: { type: "boolean", default: process.env.SUITE_TEST_TOOLS === "1" },
		environments: { type: "string" },
		"allowed-origins": { type: "string" },
		"site-port": { type: "string", default: "4173" },
		"tools-port": { type: "string", default: "4174" },
		"release-port": { type: "string", default: "4176" },
	},
});

const children: ChildProcess[] = [];
const sitePort = Number(options["site-port"]);
const toolsPort = Number(options["tools-port"]);
const releasePort = Number(options["release-port"]);
const releaseUrl = `http://127.0.0.1:${releasePort}`;
const environments =
	options.environments === undefined
		? []
		: [
				"--var",
				`ENVIRONMENTS:${JSON.stringify(JSON.parse(readFileSync(options.environments, "utf8")))}`,
			];
const allowedOrigins =
	options["allowed-origins"] === undefined
		? []
		: ["--var", `ALLOWED_ORIGINS:${JSON.stringify(options["allowed-origins"].split(","))}`];

function worker(config: string, port: number, extra: string[]): void {
	const args = ["dev", "-c", config, "--port", String(port), "--ip", options.ip];
	args.push("--inspector-port", String(port + 5000), "--persist-to", options.state, ...extra);
	const child = spawn(WRANGLER, args, {
		cwd: PACKAGE,
		stdio: "inherit",
		env: { ...process.env, WRANGLER_SEND_METRICS: "false" },
	});
	child.on("exit", stop);
	children.push(child);
}

async function ready(port: number): Promise<void> {
	for (let attempt = 0; attempt < 600; attempt++) {
		const ok = await fetch(`http://127.0.0.1:${port}/health`).then(
			(response) => response.ok,
			() => false,
		);
		if (ok) return;
		await new Promise((resolve) => setTimeout(resolve, 100));
	}
	throw new Error(`The Worker on port ${port} did not start`);
}

function scheduleNextTick(): void {
	const hour = 3_600_000;
	const next = Math.ceil((Date.now() + 1) / hour) * hour;
	setTimeout(async () => {
		await fetch(`${releaseUrl}/cdn-cgi/local/scheduled?time=${next}`).catch(() => undefined);
		scheduleNextTick();
	}, next - Date.now());
}

function stop(): void {
	for (const child of children) child.kill("SIGTERM");
	process.exit(0);
}
process.on("SIGINT", stop);
process.on("SIGTERM", stop);

// Empties the directory rather than removing it, so it can be a mount point.
if (options.fresh && existsSync(options.state)) {
	for (const entry of readdirSync(options.state)) {
		rmSync(resolve(options.state, entry), { recursive: true, force: true });
	}
}
// The runtimes share one SQLite-backed store, so the others start once the first has created it.
worker("wrangler.jsonc", releasePort, ["--var", `ADMIN_TOKEN:${options.token}`, ...allowedOrigins]);
await ready(releasePort);
if (options.publish) {
	const published = await publishWorkingTree({
		...options,
		root: ROOT,
		api: releaseUrl,
		promote: true,
	});
	console.log(`Published ${published.join(", ")}`);
}
worker(resolve(PLATFORM, "wrangler.site.jsonc"), sitePort, environments);
await ready(sitePort);
worker(resolve(PLATFORM, "wrangler.tools.jsonc"), toolsPort, environments);
scheduleNextTick();
