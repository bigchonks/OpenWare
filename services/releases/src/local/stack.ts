#!/usr/bin/env node
import { type ChildProcess, spawn, spawnSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { resolve } from "node:path";
import { parseArgs } from "node:util";
import { publishWorkingTree } from "./publisher.ts";
import { renewBundleFolders, writeTokenFile } from "./stack-files.ts";

// The platform and the release service under Cloudflare's local runtime, sharing one local R2 store:
// the platform's site Worker on --site-port (4173) and tools Worker on --tools-port (4174), and the
// release service on --release-port (4176). Local dev never runs cron triggers, so this process fires
// the release service's scheduled handler at the top of every hour, as Cloudflare does.
//   --publish   publish the working tree's builds to staging and production before serving tools
//   --fresh     start from an empty store
//   --environments <file>   a JSON list of environments, replacing the local ones in wrangler.*.jsonc
//   --allowed-origins <list>   comma-separated subnet site origins allowed to call the release API
// The accounts service runs on --accounts-port (4178) with its own store, which --fresh keeps, and a
// Postgres in the Docker container suite-accounts-db (volume suite-accounts-db), started and
// migrated here unless --database names another. --without-accounts leaves both out.
//   --fresh-accounts   empty the accounts store and recreate the database, for throwaway test stacks
//   --rp-id <domain>   the passkey domain when --environments uses other origins
//   --secure-cookies   mark the session cookie Secure, for HTTPS origins

const PACKAGE = resolve(import.meta.dirname, "../..");
const PLATFORM = resolve(PACKAGE, "../platform");
const ACCOUNTS = resolve(PACKAGE, "../accounts");
const LOCAL_DATABASE = "postgres://suite:suite@127.0.0.1:5433/accounts";
const LOCAL_SERVER = "postgres://suite:suite@127.0.0.1:5433/";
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
		"accounts-port": { type: "string", default: "4178" },
		"accounts-state": { type: "string", default: resolve(ACCOUNTS, ".wrangler/state") },
		"without-accounts": { type: "boolean", default: false },
		"fresh-accounts": { type: "boolean", default: false },
		database: { type: "string", default: process.env.SUITE_ACCOUNTS_DATABASE ?? LOCAL_DATABASE },
		"rp-id": { type: "string" },
		"secure-cookies": { type: "boolean", default: false },
	},
});

const children: ChildProcess[] = [];
// Each stack keeps its own registry of running Workers, so service bindings never reach a Worker of
// another stack on this machine through wrangler's shared one.
const registry = resolve(options.state, "registry");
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

function worker(
	config: string,
	port: number,
	extra: string[],
	setup: { state?: string; env?: Record<string, string> } = {},
): void {
	const args = ["dev", "-c", config, "--port", String(port), "--ip", options.ip];
	args.push("--inspector-port", String(port + 5000));
	args.push("--persist-to", setup.state ?? options.state, ...extra);
	const child = spawn(WRANGLER, args, {
		cwd: PACKAGE,
		stdio: "inherit",
		env: {
			...process.env,
			WRANGLER_SEND_METRICS: "false",
			WRANGLER_REGISTRY_PATH: registry,
			CLOUDFLARE_DEV_REGISTRY_PATH: registry,
			...setup.env,
		},
	});
	child.on("exit", () => stop(1));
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

function run(command: string, args: string[], env: Record<string, string> = {}): boolean {
	const result = spawnSync(command, args, { stdio: "pipe", env: { ...process.env, ...env } });
	return result.status === 0;
}

async function retry(step: () => boolean): Promise<boolean> {
	for (let attempt = 0; attempt < 120; attempt++) {
		if (step()) return true;
		await new Promise((resolve) => setTimeout(resolve, 500));
	}
	return false;
}

function startLocalServer(): void {
	if (run("docker", ["start", "suite-accounts-db"])) return;
	const created = run("docker", [
		"run",
		"--detach",
		"--name",
		"suite-accounts-db",
		"--restart",
		"unless-stopped",
		"--publish",
		"127.0.0.1:5433:5432",
		"--volume",
		"suite-accounts-db:/var/lib/postgresql/data",
		"--env",
		"POSTGRES_USER=suite",
		"--env",
		"POSTGRES_PASSWORD=suite",
		"--env",
		"POSTGRES_DB=accounts",
		"postgres:17-alpine",
	]);
	if (!created) throw new Error("Could not start the suite-accounts-db container");
}

/**
 * Starts the local Postgres container if needed and creates the database when it is new, then
 * applies migrations. Databases on another server are only migrated. With --fresh-accounts, a
 * database in the local container is dropped first.
 */
async function prepareDatabase(): Promise<void> {
	const local = options.database.startsWith(LOCAL_SERVER);
	const name = options.database.slice(LOCAL_SERVER.length);
	if (local) startLocalServer();
	if (options["fresh-accounts"]) {
		if (!local) throw new Error("--fresh-accounts only recreates databases in suite-accounts-db");
		const drop = ["exec", "suite-accounts-db", "dropdb", "-U", "suite", "--if-exists", "--force"];
		if (!(await retry(() => run("docker", [...drop, name])))) {
			throw new Error(`Could not drop ${options.database}`);
		}
	}
	const migrate = resolve(ACCOUNTS, "src/local/run-migrations.ts");
	const migrated = await retry(() => {
		if (local) run("docker", ["exec", "suite-accounts-db", "createdb", "-U", "suite", name]);
		return run("node", [migrate], { DATABASE_URL: options.database });
	});
	if (!migrated) throw new Error(`Could not migrate ${options.database}`);
}

function accountsVars(): string[] {
	const vars = [...environments];
	if (options["rp-id"] !== undefined) vars.push("--var", `RP_ID:${options["rp-id"]}`);
	vars.push("--var", `SECURE_COOKIES:${options["secure-cookies"]}`);
	return vars;
}

function scheduleNextTick(): void {
	const hour = 3_600_000;
	const next = Math.ceil((Date.now() + 1) / hour) * hour;
	setTimeout(async () => {
		renewBundleFolders([PACKAGE, PLATFORM, ACCOUNTS], new Date());
		await fetch(`${releaseUrl}/cdn-cgi/local/scheduled?time=${next}`).catch(() => undefined);
		scheduleNextTick();
	}, next - Date.now());
}

let secrets: string | undefined;

function stop(code = 0): void {
	for (const child of children) child.kill("SIGTERM");
	if (secrets !== undefined) rmSync(secrets, { force: true });
	process.exit(code);
}
process.on("SIGINT", () => stop());
process.on("SIGTERM", () => stop());

// Empties the directory rather than removing it, so it can be a mount point.
function empty(directory: string): void {
	if (!existsSync(directory)) return;
	for (const entry of readdirSync(directory)) {
		rmSync(resolve(directory, entry), { recursive: true, force: true });
	}
}

if (options.fresh) empty(options.state);
if (options["fresh-accounts"]) empty(options["accounts-state"]);
// Entries left by a stack that did not shut down cleanly point at ports nothing listens on.
rmSync(registry, { recursive: true, force: true });
// A command line can be read by every user of the machine, so the release service gets its token
// from a file only this user can read.
secrets = writeTokenFile(options.state, options.token);
// The runtimes share one SQLite-backed store, so the others start once the first has created it.
worker("wrangler.jsonc", releasePort, ["--env-file", secrets, ...allowedOrigins]);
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
if (!options["without-accounts"]) {
	await prepareDatabase();
	const accountsPort = Number(options["accounts-port"]);
	worker(resolve(ACCOUNTS, "wrangler.jsonc"), accountsPort, accountsVars(), {
		state: options["accounts-state"],
		env: { CLOUDFLARE_HYPERDRIVE_LOCAL_CONNECTION_STRING_HYPERDRIVE: options.database },
	});
	await ready(accountsPort);
}
worker(resolve(PLATFORM, "wrangler.site.jsonc"), sitePort, environments);
await ready(sitePort);
worker(resolve(PLATFORM, "wrangler.tools.jsonc"), toolsPort, environments);
scheduleNextTick();
