#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import { readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { CloudflareApi } from "./cloudflare.ts";
import {
	ACCOUNT_SECRETS,
	buckets,
	type Config,
	customDomains,
	deploymentConfigs,
	FILE_SECRETS,
	type Hosting,
	hostedConfigs,
	hyperdriveConfig,
	parseHosting,
	parseJsonc,
	parseSettings,
	subnetSiteBuild,
	WORKERS,
	type WorkerName,
	workerRoutes,
} from "./hosting.ts";

// Deploys the platform's Workers, the release service and the subnet site to Cloudflare, as a
// hosting file describes (docs/platform.md#hosting). Every step checks what is there first, so
// running it again only changes what differs.
//   --hosting <file>             the hosting file, such as services/releases/hosting/openware.app.json
//   --settings <file>            KEY=VALUE lines: CLOUDFLARE_API_TOKEN, NEON_DATABASE_URL and the
//                                accounts Worker's secrets. Nothing prints a value.
//   --release-token-file <file>  the release service's ADMIN_TOKEN
//   --signing-key-file <pem>     sets the release service's UPDATE_SIGNING_KEY, the Ed25519 key that
//                                signs every download, from this file. Give it once: the key then
//                                lives only in Cloudflare, which never hands it back
//   --only <worker>              deploy only this Worker (releases, site, accounts, tools,
//                                subnet-site); repeatable
//   --skip-build                 deploy the shell and subnet site builds already in dist/

const ROOT = resolve(import.meta.dirname, "../../../..");
const WRANGLER = resolve(import.meta.dirname, "../../node_modules/.bin/wrangler");
const LOCAL_CONFIGS: Record<WorkerName, string> = {
	releases: "services/releases/wrangler.jsonc",
	site: "services/platform/wrangler.site.jsonc",
	accounts: "services/accounts/wrangler.jsonc",
	tools: "services/platform/wrangler.tools.jsonc",
	"subnet-site": "apps/subnet-site/wrangler.jsonc",
};

const { values: options } = parseArgs({
	options: {
		hosting: { type: "string" },
		settings: { type: "string" },
		"release-token-file": { type: "string" },
		"signing-key-file": { type: "string" },
		only: { type: "string", multiple: true },
		"skip-build": { type: "boolean", default: false },
	},
});
if (!options.hosting || !options.settings || !options["release-token-file"]) {
	console.error("usage: deploy.ts --hosting <file> --settings <file> --release-token-file <file>");
	process.exit(2);
}
const only = new Set(options.only ?? WORKERS);
for (const name of only)
	if (!(WORKERS as readonly string[]).includes(name)) throw new Error(`Unknown Worker ${name}`);

const hosting = parseHosting(readFileSync(options.hosting, "utf8"));
const settings = parseSettings(readFileSync(options.settings, "utf8"));
const releaseToken = readFileSync(options["release-token-file"], "utf8").trim();
const required = (name: string) => {
	const value = settings[name];
	if (value === undefined || value === "")
		throw new Error(`${name} is empty in ${options.settings}`);
	return value;
};
const token = required("CLOUDFLARE_API_TOKEN");
const api = new CloudflareApi(token);
const zone = await api.zone(hosting.zone);
const account = `/accounts/${zone.account}`;
const local = deploymentConfigs(
	hosting,
	Object.fromEntries(
		WORKERS.map((name) => {
			const path = join(ROOT, LOCAL_CONFIGS[name]);
			return [name, parseJsonc(path, readFileSync(path, "utf8"))];
		}),
	) as Record<WorkerName, Config>,
);

function run(command: string, args: string[], env: Record<string, string> = {}, cwd = ROOT) {
	const result = spawnSync(command, args, {
		cwd,
		stdio: "inherit",
		env: { ...process.env, ...env },
	});
	if (result.status !== 0) throw new Error(`${command} ${args.slice(0, 2).join(" ")} failed`);
}

async function ensureBuckets(): Promise<void> {
	const wanted = new Set(
		Object.values(hostedConfigs(hosting, local, "unused"))
			.flatMap(buckets)
			.map((bucket) => bucket.bucket_name),
	);
	const existing = await api.call<{ buckets: { name: string }[] }>("GET", `${account}/r2/buckets`);
	for (const name of wanted) {
		if (existing.buckets.some((bucket) => bucket.name === name)) continue;
		await api.call("POST", `${account}/r2/buckets`, { name });
		console.log(`R2 bucket ${name} created`);
	}
}

async function ensureHyperdrive(): Promise<string> {
	const body = hyperdriveConfig(hosting.hyperdrive, required("NEON_DATABASE_URL"));
	const configs = await api.call<{ id: string; name: string }[]>(
		"GET",
		`${account}/hyperdrive/configs`,
	);
	const found = configs.find((config) => config.name === hosting.hyperdrive);
	if (found !== undefined) {
		await api.call("PUT", `${account}/hyperdrive/configs/${found.id}`, body);
		return found.id;
	}
	const created = await api.call<{ id: string }>("POST", `${account}/hyperdrive/configs`, body);
	console.log(`Hyperdrive ${hosting.hyperdrive} created`);
	return created.id;
}

async function existingWorkers(): Promise<Set<string>> {
	const scripts = await api.call<{ id: string }[]>("GET", `${account}/workers/scripts`);
	return new Set(scripts.map((script) => script.id));
}

function deploy(name: WorkerName, config: Config): void {
	const path = join(ROOT, dirname(LOCAL_CONFIGS[name]), `wrangler.${name}.hosted.json`);
	writeFileSync(path, `${JSON.stringify(config, null, "\t")}\n`);
	try {
		run(WRANGLER, ["deploy", "-c", path], {
			CLOUDFLARE_API_TOKEN: token,
			CLOUDFLARE_ACCOUNT_ID: zone.account,
		});
	} finally {
		rmSync(path, { force: true });
	}
}

async function putSecrets(script: string, secrets: Record<string, string>): Promise<void> {
	const path = `${account}/workers/scripts/${script}/secrets`;
	const existing = new Set((await api.call<{ name: string }[]>("GET", path)).map((s) => s.name));
	for (const [name, text] of Object.entries(secrets)) {
		if (text !== "") await api.call("PUT", path, { name, text, type: "secret_text" });
		else if (existing.has(name)) await api.call("DELETE", `${path}/${name}`);
	}
}

/**
 * Puts each host on its Worker as a custom domain. Cloudflare refuses a host that has a DNS record
 * of its own, such as a CNAME to a tunnel that served it before, so that record is removed first.
 */
async function setDomains(names: Record<WorkerName, string>): Promise<void> {
	const attached = await api.call<{ hostname: string; service: string }[]>(
		"GET",
		`${account}/workers/domains?zone_id=${zone.id}`,
	);
	for (const { hostname, worker } of customDomains(hosting)) {
		if (!only.has(worker)) continue;
		if (!attached.some((d) => d.hostname === hostname && d.service === names[worker])) {
			await removeRecords(hostname);
			await api.call("PUT", `${account}/workers/domains`, {
				environment: "production",
				hostname,
				service: names[worker],
				zone_id: zone.id,
			});
		}
		console.log(`${hostname} -> ${names[worker]}`);
	}
}

async function removeRecords(hostname: string): Promise<void> {
	const path = `/zones/${zone.id}/dns_records`;
	const records = await api.call<{ id: string; type: string; content: string }[]>(
		"GET",
		`${path}?name=${encodeURIComponent(hostname)}`,
	);
	for (const record of records.filter((r) => ["A", "AAAA", "CNAME"].includes(r.type))) {
		await api.call("DELETE", `${path}/${record.id}`);
		console.log(`removed ${record.type} ${hostname} -> ${record.content}`);
	}
}

async function setRoutes(names: Record<WorkerName, string>): Promise<void> {
	const path = `/zones/${zone.id}/workers/routes`;
	const routes = await api.call<{ id: string; pattern: string; script?: string }[]>("GET", path);
	for (const { pattern, worker } of workerRoutes(hosting)) {
		if (worker !== null && !only.has(worker)) continue;
		const script = worker === null ? undefined : names[worker];
		const found = routes.find((route) => route.pattern === pattern);
		if (found === undefined) await api.call("POST", path, { pattern, script });
		else if (found.script !== script)
			await api.call("PUT", `${path}/${found.id}`, { pattern, script });
		console.log(`route ${pattern} -> ${script ?? "no Worker"}`);
	}
}

async function check(hosting: Hosting): Promise<void> {
	for (const environment of hosting.environments) {
		const response = await fetch(`${environment.shell_origin}/api/me`, {
			headers: { Origin: environment.shell_origin },
		});
		const body = response.ok ? ((await response.json()) as { methods?: unknown }) : {};
		console.log(
			`${environment.shell_origin}/api/me: ${response.status} ${JSON.stringify(body.methods ?? null)}`,
		);
	}
	for (const url of [
		`https://${hosting.release_host}/health`,
		`https://${hosting.subnet_site.host}/`,
	]) {
		console.log(`${url}: ${(await fetch(url)).status}`);
	}
}

if (!options["skip-build"]) {
	if (only.has("site")) run("pnpm", ["exec", "turbo", "run", "build", "--filter=@openware/shell"]);
	if (only.has("subnet-site"))
		run("pnpm", ["--filter", "@openware/subnet-site", "build"], subnetSiteBuild(hosting));
}
const accountSecrets = (): Record<string, string> => ({
	...Object.fromEntries(ACCOUNT_SECRETS.map((name) => [name, settings[name] ?? ""])),
	...Object.fromEntries(FILE_SECRETS.map((name) => [name, required(name)])),
});
// Missing file secrets end the deploy here, before anything has changed.
if (only.has("accounts")) accountSecrets();
await ensureBuckets();
const hyperdriveId = only.has("accounts") ? await ensureHyperdrive() : "unused";
if (only.has("accounts"))
	run("node", ["services/accounts/src/local/run-migrations.ts"], {
		DATABASE_URL: required("NEON_DATABASE_URL"),
	});

const names = Object.fromEntries(WORKERS.map((name) => [name, String(local[name].name)])) as Record<
	WorkerName,
	string
>;
const before = await existingWorkers();
// The accounts Worker and these two name each other, so on the first deploy they go up without it.
const unbound =
	only.has("accounts") && !before.has(names.accounts)
		? hostedConfigs(hosting, local, hyperdriveId, true)
		: undefined;
const binding: WorkerName[] = ["releases", "site"];
const configs = hostedConfigs(hosting, local, hyperdriveId);
// A Worker that runs already gets its secrets first, so the new code never runs without them.
if (only.has("accounts") && before.has(names.accounts))
	await putSecrets(names.accounts, accountSecrets());
for (const name of WORKERS) {
	if (!only.has(name)) continue;
	if (unbound !== undefined && binding.includes(name)) {
		deploy(name, unbound[name]);
		continue;
	}
	deploy(name, configs[name]);
	if (name !== "accounts" || unbound === undefined) continue;
	for (const bound of binding.filter((other) => only.has(other))) deploy(bound, configs[bound]);
}
if (only.has("releases")) {
	const keyFile = options["signing-key-file"];
	const signing =
		keyFile === undefined ? {} : { UPDATE_SIGNING_KEY: readFileSync(keyFile, "utf8") };
	await putSecrets(names.releases, { ADMIN_TOKEN: releaseToken, ...signing });
}
if (only.has("accounts") && !before.has(names.accounts))
	await putSecrets(names.accounts, accountSecrets());
await setDomains(names);
await setRoutes(names);
await check(hosting);
