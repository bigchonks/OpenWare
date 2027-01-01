/** Where and how the platform, the release service and the subnet site are hosted on Cloudflare. */
export interface Hosting {
	/**
	 * Ends the name of every Worker, R2 bucket and dataset, such as `testnet` for
	 * `openware-site-testnet`, so that two hostings share one Cloudflare account. Left out, they
	 * have the names in the repository.
	 */
	deployment?: string;
	/** The Cloudflare zone every host below is on. */
	zone: string;
	environments: { name: string; shell_origin: string; tools_origin: string }[];
	/** The host the release service answers on. */
	release_host: string;
	subnet_site: { host: string; coordinator_url: string; repository_url?: string };
	/** Worker routes for the tool origins, such as *.example.com/*. */
	tool_routes: string[];
	/** Hosts under the tool routes that are served elsewhere, so no Worker is routed there. */
	other_hosts: string[];
	/** The S3 bucket for user files, whose access key is in the settings file. */
	user_files: { endpoint: string; region: string; bucket: string };
	/** The accounts Worker's rate limiter (docs/platform.md#hosting). */
	rate_limit: { namespace_id: string; limit: number; period: number };
	password_breach_api?: string;
	/** The name of the Hyperdrive configuration in front of the accounts database. */
	hyperdrive: string;
}

export type Config = Record<string, unknown>;

/** The Workers a deploy uploads, in the order a first deploy needs. */
export const WORKERS = ["releases", "site", "accounts", "tools", "subnet-site"] as const;
export type WorkerName = (typeof WORKERS)[number];

/** The secrets the accounts Worker takes from the settings file. Empty ones are removed. */
export const ACCOUNT_SECRETS = [
	"GOOGLE_CLIENT_ID",
	"GOOGLE_CLIENT_SECRET",
	"EMAIL_ACCOUNT_ID",
	"EMAIL_API_TOKEN",
	"EMAIL_FROM",
] as const;

/** The accounts Worker's secrets for user files, without which it cannot run. */
export const FILE_SECRETS = ["FILES_ACCESS_KEY", "FILES_SECRET_KEY", "FILES_KEY"] as const;

function fail(message: string): never {
	throw new Error(`Hosting file: ${message}`);
}

const isText = (value: unknown): value is string => typeof value === "string" && value !== "";

function host(value: unknown, field: string): string {
	if (!isText(value) || value.includes("/") || value.includes(":")) fail(`${field} must be a host`);
	return value;
}

function onZone(name: string, zone: string, field: string): void {
	if (name !== zone && !name.endsWith(`.${zone}`)) fail(`${field} ${name} is not on ${zone}`);
}

function checkEnvironments(hosting: Hosting, zone: string): void {
	if (!Array.isArray(hosting.environments) || hosting.environments.length === 0)
		fail("environments must list at least one environment");
	for (const environment of hosting.environments) {
		const shell = new URL(environment.shell_origin);
		if (shell.protocol !== "https:" || shell.origin !== environment.shell_origin)
			fail(`${environment.name}: shell_origin must be an https origin`);
		onZone(shell.hostname, zone, "shell_origin");
	}
}

/** Reads and checks a hosting file. Throws when a field is missing or names a host off the zone. */
export function parseHosting(text: string): Hosting {
	const hosting = JSON.parse(text) as Hosting;
	const zone = host(hosting.zone, "zone");
	if (hosting.deployment !== undefined && !/^[a-z][a-z0-9]*$/.test(hosting.deployment))
		fail("deployment must be lowercase letters and digits");
	checkEnvironments(hosting, zone);
	onZone(host(hosting.release_host, "release_host"), zone, "release_host");
	onZone(host(hosting.subnet_site?.host, "subnet_site.host"), zone, "subnet_site.host");
	if (!isText(hosting.subnet_site.coordinator_url)) fail("subnet_site.coordinator_url is missing");
	for (const route of hosting.tool_routes ?? []) onZone(route.split("/")[0] ?? "", zone, "route");
	for (const other of hosting.other_hosts ?? []) onZone(host(other, "other_hosts"), zone, "host");
	if (!isText(hosting.hyperdrive)) fail("hyperdrive is needed");
	const files = hosting.user_files;
	if (!isText(files?.endpoint) || !isText(files.region) || !isText(files.bucket))
		fail("user_files needs endpoint, region and bucket");
	if (new URL(files.endpoint).origin !== files.endpoint || !files.endpoint.startsWith("https://"))
		fail("user_files.endpoint must be an https origin");
	const limit = hosting.rate_limit;
	if (!isText(limit?.namespace_id) || !(limit.limit > 0) || !(limit.period > 0))
		fail("rate_limit needs namespace_id, limit and period");
	return hosting;
}

/**
 * Reads a settings file of KEY=VALUE lines. A value is everything after the first `=`, with one
 * pair of surrounding quotes taken off, so it may hold spaces and `<`, as `Name <a@b.c>` does.
 */
export function parseSettings(text: string): Record<string, string> {
	const settings: Record<string, string> = {};
	for (const raw of text.split("\n")) {
		const line = raw.trim();
		const equals = line.indexOf("=");
		if (line === "" || line.startsWith("#") || equals < 1) continue;
		let value = line.slice(equals + 1).trim();
		if (value.length >= 2 && value[0] === value.at(-1) && (value[0] === '"' || value[0] === "'"))
			value = value.slice(1, -1);
		settings[line.slice(0, equals).trim()] = value;
	}
	return settings;
}

/** Reads a wrangler.jsonc: JSON with // and /* comments and trailing commas. */
export function parseJsonc(path: string, text: string): Config {
	let json = "";
	let i = 0;
	while (i < text.length) {
		const next = tokenEnd(path, text, i);
		if (text[i] === '"') json += text.slice(i, next);
		else if (text.startsWith("//", i)) json += "\n";
		else if (!text.startsWith("/*", i)) json += text[i];
		i = next;
	}
	try {
		return JSON.parse(json.replace(/,(\s*[}\]])/g, "$1")) as Config;
	} catch (error) {
		throw new Error(`${path}: ${(error as Error).message}`);
	}
}

/** The index just past the string, comment or single character that starts at `start`. */
function tokenEnd(path: string, text: string, start: number): number {
	if (text[start] === '"') {
		let i = start + 1;
		while (i < text.length && text[i] !== '"') i += text[i] === "\\" ? 2 : 1;
		return i + 1;
	}
	if (text.startsWith("//", start)) {
		const end = text.indexOf("\n", start);
		return end === -1 ? text.length : end + 1;
	}
	if (text.startsWith("/*", start)) {
		const end = text.indexOf("*/", start + 2);
		if (end === -1) throw new Error(`${path}: unclosed comment`);
		return end + 2;
	}
	return start + 1;
}

/** The parts of a Neon or any Postgres URL that a Hyperdrive configuration's origin takes. */
export function hyperdriveOrigin(url: string) {
	const parsed = new URL(url);
	if (parsed.protocol !== "postgres:" && parsed.protocol !== "postgresql:")
		throw new Error("The database URL must start with postgres:// or postgresql://");
	return {
		scheme: "postgres",
		host: parsed.hostname,
		port: Number(parsed.port || "5432"),
		database: decodeURIComponent(parsed.pathname.slice(1)),
		user: decodeURIComponent(parsed.username),
		password: decodeURIComponent(parsed.password),
	};
}

/**
 * The Hyperdrive configuration in front of the accounts database. Its query cache is off: it would
 * answer with credits, files and sign-in links up to a minute old, and saves do not refresh it.
 */
export const hyperdriveConfig = (name: string, url: string) => ({
	name,
	origin: hyperdriveOrigin(url),
	caching: { disabled: true },
});

/** The R2 buckets a Worker's configuration binds. */
export const buckets = (config: Config) =>
	(config.r2_buckets ?? []) as { binding: string; bucket_name: string }[];

/** The Workers' configurations with the hosting's own Worker, bucket and dataset names. */
export function deploymentConfigs(
	hosting: Hosting,
	local: Record<WorkerName, Config>,
): Record<WorkerName, Config> {
	if (hosting.deployment === undefined) return local;
	const ending = `-${hosting.deployment}`;
	const renamed = (config: Config, list: string, field: string, end = ending): Config => {
		const entries = config[list] as Config[] | undefined;
		if (entries === undefined) return {};
		return { [list]: entries.map((entry) => ({ ...entry, [field]: `${entry[field]}${end}` })) };
	};
	return Object.fromEntries(
		WORKERS.map((name) => [
			name,
			{
				...local[name],
				name: `${local[name].name}${ending}`,
				...renamed(local[name], "r2_buckets", "bucket_name"),
				...renamed(local[name], "services", "service"),
				...renamed(local[name], "analytics_engine_datasets", "dataset", `_${hosting.deployment}`),
			} as Config,
		]),
	) as Record<WorkerName, Config>;
}

const hosted = { workers_dev: false, preview_urls: false };

/**
 * The hosted wrangler configuration of each Worker, from the local one in the repository: the
 * same code and bindings, with the hosting's origins and the Hyperdrive id. Routes and custom
 * domains are set by the deploy through Cloudflare's API, so none are written here.
 * `withoutAccounts` leaves the bindings to the accounts Worker out, for the very first deploy, when the accounts Worker it names does not exist yet.
 */
export function hostedConfigs(
	hosting: Hosting,
	local: Record<WorkerName, Config>,
	hyperdriveId: string,
	withoutAccounts = false,
): Record<WorkerName, Config> {
	const environments = hosting.environments;
	const spec = `${hosting.subnet_site.coordinator_url}/v1/spec`;
	const site = {
		...local.site,
		...hosted,
		vars: { ENVIRONMENTS: environments, SPEC_URL: spec },
	};
	const accountsVars: Record<string, unknown> = {
		SECURE_COOKIES: "true",
		ENVIRONMENTS: environments,
		FILES_BUCKET: hosting.user_files,
	};
	if (isText(hosting.password_breach_api))
		accountsVars.PASSWORD_BREACH_API = hosting.password_breach_api;
	return {
		releases: {
			...local.releases,
			...hosted,
			...(withoutAccounts ? { services: [] } : {}),
			vars: { ALLOWED_ORIGINS: [`https://${hosting.subnet_site.host}`] },
		},
		site: withoutAccounts ? { ...site, services: [] } : site,
		accounts: {
			...local.accounts,
			...hosted,
			r2_buckets: buckets(local.accounts).filter(({ binding }) => binding !== "FILES"),
			hyperdrive: [{ binding: "HYPERDRIVE", id: hyperdriveId }],
			ratelimits: [
				{
					name: "RATE_LIMIT",
					namespace_id: hosting.rate_limit.namespace_id,
					simple: { limit: hosting.rate_limit.limit, period: hosting.rate_limit.period },
				},
			],
			vars: accountsVars,
		},
		tools: {
			...local.tools,
			...hosted,
			vars: { ENVIRONMENTS: environments, OTHER_HOSTS: "origin" },
		},
		"subnet-site": { ...local["subnet-site"], ...hosted },
	};
}

/** The custom domains: each shell origin's host, the release service's and the subnet site's. */
export function customDomains(hosting: Hosting): { hostname: string; worker: WorkerName }[] {
	return [
		...hosting.environments.map((environment) => ({
			hostname: new URL(environment.shell_origin).hostname,
			worker: "site" as const,
		})),
		{ hostname: hosting.release_host, worker: "releases" },
		{ hostname: hosting.subnet_site.host, worker: "subnet-site" },
	];
}

/** Worker routes: the tool routes to the tools Worker, and each other host to no Worker. */
export function workerRoutes(hosting: Hosting): { pattern: string; worker: WorkerName | null }[] {
	return [
		...hosting.tool_routes.map((pattern) => ({ pattern, worker: "tools" as const })),
		...hosting.other_hosts.map((other) => ({ pattern: `${other}/*`, worker: null })),
	];
}

/** The settings a subnet site build reads (apps/subnet-site/README.md). */
export function subnetSiteBuild(hosting: Hosting): Record<string, string> {
	const build: Record<string, string> = {
		VITE_COORDINATOR_URL: hosting.subnet_site.coordinator_url,
		VITE_RELEASE_URL: `https://${hosting.release_host}`,
	};
	if (isText(hosting.subnet_site.repository_url))
		build.VITE_REPOSITORY_URL = hosting.subnet_site.repository_url;
	return build;
}
