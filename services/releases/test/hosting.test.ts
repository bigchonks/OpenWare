import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
	customDomains,
	deploymentConfigs,
	hostedConfigs,
	hyperdriveConfig,
	hyperdriveOrigin,
	parseHosting,
	parseJsonc,
	parseSettings,
	subnetSiteBuild,
	WORKERS,
	type WorkerName,
	workerRoutes,
} from "../src/hosting/hosting.ts";

const ROOT = resolve(import.meta.dirname, "../../..");
const HOSTING_FILE = join(ROOT, "services/releases/hosting/openware.app.json");
const hostingText = readFileSync(HOSTING_FILE, "utf8");
const hosting = parseHosting(hostingText);
const LOCAL: Record<WorkerName, string> = {
	releases: "services/releases/wrangler.jsonc",
	site: "services/platform/wrangler.site.jsonc",
	accounts: "services/accounts/wrangler.jsonc",
	tools: "services/platform/wrangler.tools.jsonc",
	"subnet-site": "apps/subnet-site/wrangler.jsonc",
};
const local = Object.fromEntries(
	WORKERS.map((name) => {
		const path = join(ROOT, LOCAL[name]);
		return [name, parseJsonc(path, readFileSync(path, "utf8"))];
	}),
) as Record<WorkerName, Record<string, unknown>>;

const edited = (change: (value: Record<string, unknown>) => void) => {
	const value = JSON.parse(hostingText);
	change(value);
	return JSON.stringify(value);
};

describe("the settings file", () => {
	it("takes everything after the first = as the value, and one pair of quotes off", () => {
		const settings = parseSettings(
			[
				"# a comment",
				"",
				"EMAIL_FROM=Openware <no-reply@openware.app>",
				'QUOTED="a b"',
				"URL=postgres://u:p@h/db?sslmode=require&x=y",
				"EMPTY=",
				"not a setting",
			].join("\n"),
		);
		expect(settings).toEqual({
			EMAIL_FROM: "Openware <no-reply@openware.app>",
			QUOTED: "a b",
			URL: "postgres://u:p@h/db?sslmode=require&x=y",
			EMPTY: "",
		});
	});
});

describe("wrangler.jsonc", () => {
	it("is read without its comments, keeping // inside strings", () => {
		const text = '// head\n{\n\t"a": "https://x//y", /* note */ "b": [1, 2,], // tail\n}\n';
		expect(parseJsonc("x.jsonc", text)).toEqual({ a: "https://x//y", b: [1, 2] });
		expect(() => parseJsonc("x.jsonc", "{ /* open")).toThrow(/unclosed comment/);
	});
});

describe("the hosting file", () => {
	it("reads the openware.app hosting", () => {
		expect(hosting.environments.map((environment) => environment.name)).toEqual([
			"production",
			"staging",
		]);
	});

	it("refuses hosts off the zone and plain http shells", () => {
		expect(() => parseHosting(edited((h) => (h.release_host = "releases.example.com")))).toThrow(
			/not on openware.app/,
		);
		expect(() =>
			parseHosting(
				edited((h) => {
					const [production] = h.environments as { shell_origin: string }[];
					if (production !== undefined) production.shell_origin = "http://openware.app";
				}),
			),
		).toThrow(/https origin/);
		expect(() => parseHosting(edited((h) => delete h.rate_limit))).toThrow(/rate_limit/);
		expect(() => parseHosting(edited((h) => delete h.user_files))).toThrow(/user_files/);
		const files = { endpoint: "http://s3.example", region: "auto", bucket: "files" };
		expect(() => parseHosting(edited((h) => (h.user_files = files)))).toThrow(/https origin/);
	});
});

describe("hosted Worker configurations", () => {
	const configs = hostedConfigs(hosting, local, "hyperdrive-id");

	it("keep each Worker's code and bindings and set the hosting's origins", () => {
		expect(configs.site).toMatchObject({
			name: "openware-site",
			main: "src/workers/site.ts",
			r2_buckets: local.site.r2_buckets,
			services: [{ binding: "ACCOUNTS", service: "openware-accounts" }],
			vars: {
				ENVIRONMENTS: hosting.environments,
				SPEC_URL: "https://coordinator.openware.app/v1/spec",
			},
			workers_dev: false,
			preview_urls: false,
		});
		expect(configs.tools.vars).toEqual({
			ENVIRONMENTS: hosting.environments,
			OTHER_HOSTS: "origin",
		});
		expect(configs.releases).toMatchObject({
			triggers: { crons: ["0 * * * *"] },
			vars: { ALLOWED_ORIGINS: ["https://subnet.openware.app"] },
		});
		expect(configs["subnet-site"]).toMatchObject({ assets: { directory: "./dist" } });
	});

	it("give the accounts Worker its database, and rate limiter, with no local values", () => {
		expect(configs.accounts.hyperdrive).toEqual([{ binding: "HYPERDRIVE", id: "hyperdrive-id" }]);
		expect(configs.accounts.ratelimits).toEqual([
			{ name: "RATE_LIMIT", namespace_id: "1001", simple: { limit: 300, period: 60 } },
		]);
		expect(configs.accounts.vars).toEqual({
			SECURE_COOKIES: "true",
			ENVIRONMENTS: hosting.environments,
			PASSWORD_BREACH_API: "https://api.pwnedpasswords.com/range",
			FILES_BUCKET: {
				endpoint: "https://s3.hippius.com",
				region: "decentralized",
				bucket: "openware-user-files",
			},
		});
		expect(configs.accounts.r2_buckets).toEqual([
			{ binding: "SETTINGS", bucket_name: "openware-owner-settings" },
		]);
		expect(JSON.stringify(configs)).not.toContain("localhost");
		expect(JSON.stringify(configs)).not.toContain("localConnectionString");
	});

	it("leave out the bindings to the accounts Worker for the very first deploy", () => {
		const first = hostedConfigs(hosting, local, "id", true);
		expect([first.site.services, first.releases.services]).toEqual([[], []]);
	});
});

describe("the testnet's hosting", () => {
	const testnet = parseHosting(
		readFileSync(join(ROOT, "services/releases/hosting/testnet.json"), "utf8"),
	);
	const configs = hostedConfigs(testnet, deploymentConfigs(testnet, local), "testnet-id");

	it("gives every Worker, bucket and dataset a name of its own", () => {
		expect(WORKERS.map((name) => configs[name].name)).toEqual([
			"openware-releases-testnet",
			"openware-site-testnet",
			"openware-accounts-testnet",
			"openware-tools-testnet",
			"openware-subnet-site-testnet",
		]);
		expect(configs.site.services).toEqual([
			{ binding: "ACCOUNTS", service: "openware-accounts-testnet" },
		]);
		expect(configs.accounts.services).toEqual([
			{ binding: "SITE", service: "openware-site-testnet" },
		]);
		expect(configs.accounts.analytics_engine_datasets).toEqual([
			{ binding: "ANALYTICS", dataset: "openware_usage_testnet" },
		]);
		const kept = ["releases", "site", "tools"] as const;
		for (const name of kept)
			expect(configs[name].r2_buckets).toEqual([
				{ binding: "RELEASES", bucket_name: "openware-releases-testnet" },
			]);
	});

	it("shares no name, host or route with openware.app's", () => {
		const everything = (from: typeof hosting) => {
			const all = hostedConfigs(from, deploymentConfigs(from, local), from.hyperdrive);
			return [
				...WORKERS.flatMap((name) => [String(all[name].name)]),
				...Object.values(all).flatMap((config) =>
					((config.r2_buckets ?? []) as { bucket_name: string }[]).map((b) => b.bucket_name),
				),
				from.hyperdrive,
				from.user_files.bucket,
				from.rate_limit.namespace_id,
				from.subnet_site.coordinator_url,
				...customDomains(from).map((domain) => domain.hostname),
				...workerRoutes(from).map((route) => route.pattern),
				...from.environments.map((environment) => environment.tools_origin),
			];
		};
		const taken = new Set(everything(hosting));
		expect(everything(testnet).filter((name) => taken.has(name))).toEqual([]);
	});

	it("routes its own tool origins, which the wider route would otherwise take", () => {
		for (const { tools_origin } of testnet.environments) {
			const host = new URL(tools_origin.replace("{tool}", "slides")).hostname;
			const ends = testnet.tool_routes.map((route) => route.slice(1, -2));
			expect(ends.filter((end) => host.endsWith(end))).toHaveLength(1);
		}
	});

	it("is refused with an ending Cloudflare does not take", () => {
		expect(() => parseHosting(edited((h) => (h.deployment = "Test net")))).toThrow(/deployment/);
	});
});

describe("names and routes", () => {
	it("put each shell, the release service and the subnet site on its own custom domain", () => {
		expect(customDomains(hosting)).toEqual([
			{ hostname: "openware.app", worker: "site" },
			{ hostname: "staging.openware.app", worker: "site" },
			{ hostname: "releases.openware.app", worker: "releases" },
			{ hostname: "subnet.openware.app", worker: "subnet-site" },
		]);
	});

	it("route the tool wildcard to the tools Worker and the other hosts to no Worker", () => {
		const routes = workerRoutes(hosting);
		expect(routes[0]).toEqual({ pattern: "*.openware.app/*", worker: "tools" });
		expect(routes).toContainEqual({ pattern: "coordinator.openware.app/*", worker: null });
		expect(routes).toContainEqual({ pattern: "sim.openware.app/*", worker: null });
	});

	it("build the subnet site against the public coordinator and release service", () => {
		expect(subnetSiteBuild(hosting)).toEqual({
			VITE_COORDINATOR_URL: "https://coordinator.openware.app",
			VITE_RELEASE_URL: "https://releases.openware.app",
			VITE_REPOSITORY_URL: "https://github.com/bigchonks/OpenWare",
		});
	});
});

describe("the Hyperdrive origin", () => {
	it("is read from the database URL, with encoded characters decoded", () => {
		expect(
			hyperdriveOrigin("postgresql://owner:p%40ss@ep-x.neon.tech/neondb?sslmode=require"),
		).toEqual({
			scheme: "postgres",
			host: "ep-x.neon.tech",
			port: 5432,
			database: "neondb",
			user: "owner",
			password: "p@ss",
		});
		expect(() => hyperdriveOrigin("mysql://a@b/c")).toThrow(/postgres/);
	});

	it("is read without a cache, which would answer with old credits and files", () => {
		const url = "postgres://owner:secret@ep-x.neon.tech/neondb";
		expect(hyperdriveConfig("openware", url)).toEqual({
			name: "openware",
			origin: hyperdriveOrigin(url),
			caching: { disabled: true },
		});
	});
});
