import { SoftAuthenticator } from "@suite/e2e/passkeys";
import type { Release } from "@suite/platform/release";
import { MemoryBucket } from "@suite/platform/testing";
import type { Sql } from "postgres";
import { parseConfig } from "../src/config.ts";
import { type AccountsContext, handleAccounts } from "../src/handler.ts";
import { AccountStore } from "../src/store.ts";
import { freshDatabase } from "./database.ts";

export const ORIGIN = "http://app.localhost:4173";
export const STAGING = "http://staging.app.localhost:4173";
export const RP_ID = "app.localhost";

export interface TestApi {
	context: AccountsContext;
	files: MemoryBucket;
	events: { indexes?: string[]; blobs?: string[]; doubles?: number[] }[];
	releases: Map<string, Release>;
	sql: Sql;
	/** The keys the rate limiter was asked about, and those it answers are over their limit. */
	limits: { asked: string[]; refused: Set<string> };
}

export async function testApi(): Promise<TestApi> {
	const files = new MemoryBucket();
	const events: TestApi["events"] = [];
	const releases = new Map<string, Release>();
	const limits: TestApi["limits"] = { asked: [], refused: new Set() };
	const sql = await freshDatabase();
	const config = parseConfig({
		RP_ID,
		ENVIRONMENTS: [
			{
				name: "production",
				shell_origin: ORIGIN,
				tools_origin: "http://{tool}.tools.localhost:4174",
			},
			{
				name: "staging",
				shell_origin: STAGING,
				tools_origin: "http://{tool}.staging-tools.localhost:4174",
			},
		],
		SECURE_COOKIES: false,
	});
	const context: AccountsContext = {
		config,
		store: new AccountStore(sql),
		files,
		analytics: { writeDataPoint: (point) => events.push(point) },
		currentRelease: async (environment) => releases.get(environment) ?? null,
		limit: async (key) => {
			limits.asked.push(key);
			return !limits.refused.has(key);
		},
	};
	return { context, files, events, releases, sql, limits };
}

/** A browser on the shell's origin: it keeps the session cookie and sends Origin. */
export class Browser {
	cookie = "";
	readonly authenticator: SoftAuthenticator;
	private readonly api: TestApi;
	readonly origin: string;

	constructor(api: TestApi, origin = ORIGIN) {
		this.api = api;
		this.origin = origin;
		this.authenticator = new SoftAuthenticator(RP_ID, origin);
	}

	async request(
		method: string,
		path: string,
		body?: unknown,
		headers: Record<string, string> = {},
	) {
		const init: RequestInit = {
			method,
			headers: { Origin: this.origin, Cookie: this.cookie, ...headers },
		};
		if (body instanceof Uint8Array) init.body = body as Uint8Array<ArrayBuffer>;
		else if (body !== undefined) {
			init.body = JSON.stringify(body);
			(init.headers as Record<string, string>)["Content-Type"] = "application/json";
		}
		const response = await handleAccounts(
			new Request(`${this.origin}${path}`, init),
			this.api.context,
		);
		const setCookie = response.headers.get("Set-Cookie");
		if (setCookie !== null) {
			const value = setCookie.split(";")[0] ?? "";
			this.cookie = value.endsWith("=") ? "" : value;
		}
		return response;
	}

	async signUp(displayName = "Ada") {
		const started = await (
			await this.request("POST", "/api/auth/register/options", { displayName })
		).json();
		const response = await this.authenticator.create(started.options);
		return this.request("POST", "/api/auth/register/verify", {
			challengeId: started.challengeId,
			response,
		});
	}

	async signIn() {
		const started = await (await this.request("POST", "/api/auth/login/options", {})).json();
		const response = await this.authenticator.get(started.options);
		return this.request("POST", "/api/auth/login/verify", {
			challengeId: started.challengeId,
			response,
		});
	}
}
