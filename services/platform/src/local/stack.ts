#!/usr/bin/env node
import { type ChildProcess, spawn } from "node:child_process";
import { existsSync, readdirSync, rmSync } from "node:fs";
import { resolve } from "node:path";
import { parseArgs } from "node:util";
import { publishWorkingTree } from "./publisher.ts";

// The platform under Cloudflare's local runtime: the site Worker on 4173 and the tools Worker on
// 4174, sharing one local R2 store. Local dev never runs cron triggers, so this process fires the
// site Worker's scheduled handler at the top of every hour, as Cloudflare does.
//   --publish   publish the working tree's builds to staging and production before serving tools
//   --fresh     start from an empty store

const PACKAGE = resolve(import.meta.dirname, "../..");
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
	},
});

const children: ChildProcess[] = [];

function worker(config: string, port: number, inspector: number, extra: string[] = []): void {
	const args = ["dev", "-c", config, "--port", String(port), "--ip", options.ip];
	args.push("--inspector-port", String(inspector), "--persist-to", options.state, ...extra);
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
		await fetch(`http://127.0.0.1:4173/cdn-cgi/local/scheduled?time=${next}`).catch(
			() => undefined,
		);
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
worker("wrangler.site.jsonc", 4173, 9331, ["--var", `ADMIN_TOKEN:${options.token}`]);
await ready(4173);
if (options.publish) {
	const api = "http://127.0.0.1:4173";
	const published = await publishWorkingTree({ ...options, root: ROOT, api, promote: true });
	console.log(`Published ${published.join(", ")}`);
}
// The runtimes share one SQLite-backed store, so the second starts once the first has created it.
worker("wrangler.tools.jsonc", 4174, 9332);
scheduleNextTick();
