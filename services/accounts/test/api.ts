import { SoftAuthenticator } from "@openware/e2e/passkeys";
import type { Release } from "@openware/platform/release";
import { MemoryBucket } from "@openware/platform/testing";
import type { Sql } from "postgres";
import { vi } from "vitest";
import { AssistantConfig } from "../src/assistant-config.ts";
import { googleSettings, mailSettings, parseConfig } from "../src/config.ts";
import type { AccountsContext } from "../src/context.ts";
import type { GoogleSettings } from "../src/google.ts";
import { handleAccounts } from "../src/handler.ts";
import { SESSION_COOKIE } from "../src/http.ts";
import { IdentityFixtures } from "../src/local/identity-fixtures.ts";
import { cloudflareMailer, type MailSettings } from "../src/mail.ts";
import { breached } from "../src/password.ts";
import { AccountStore } from "../src/store.ts";
import { freshDatabase } from "./database.ts";

export const ORIGIN = "http://app.localhost:4173";
export const STAGING = "http://staging.app.localhost:4173";
export const RP_ID = "app.localhost";
const FIXTURES = "http://fixtures.test";

export interface TestApi {
	context: AccountsContext;
	files: MemoryBucket;
	events: { indexes?: string[]; blobs?: string[]; doubles?: number[] }[];
	releases: Map<string, Release>;
	sql: Sql;
	/** The keys the rate limiter was asked about, and those it answers are over their limit. */
	limits: { asked: string[]; refused: Set<string> };
	/** Stand-ins for Google, the email API and the breached-password list, reached through fetch. */
	fixtures: IdentityFixtures;
}

export async function testApi(): Promise<TestApi> {
	const files = new MemoryBucket();
	const events: TestApi["events"] = [];
	const releases = new Map<string, Release>();
	const limits: TestApi["limits"] = { asked: [], refused: new Set() };
	const sql = await freshDatabase();
	const fixtures = new IdentityFixtures(FIXTURES);
	vi.stubGlobal("fetch", (input: RequestInfo | URL, init?: RequestInit) =>
		fixtures.handle(new Request(input, init)),
	);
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
		mail: cloudflareMailer(mailSettings(fixtures.vars) as MailSettings),
		google: googleSettings(fixtures.vars) as GoogleSettings,
		breached: (password) => breached(fixtures.vars.PASSWORD_BREACH_API, password),
		assistant: new AssistantConfig(files),
		passwordCost: { N: 1024, r: 8, p: 1 },
	};
	return { context, files, events, releases, sql, limits, fixtures };
}

/** A browser on the shell's origin: it keeps the session cookie and sends Origin. */
export class Browser {
	cookie = "";
	/** The cookie of a sign-in with Google that is under way. */
	private flow = "";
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
		const cookies = [this.cookie, this.flow].filter(Boolean).join("; ");
		const init: RequestInit = {
			method,
			headers: {
				Cookie: cookies,
				...(method === "GET" ? {} : { Origin: this.origin }),
				...headers,
			},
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
		for (const setCookie of response.headers.getSetCookie()) {
			const value = setCookie.split(";")[0] ?? "";
			const kept = value.endsWith("=") ? "" : value;
			if (value.startsWith(`${SESSION_COOKIE}=`)) this.cookie = kept;
			else this.flow = kept;
		}
		return response;
	}

	async json(method: string, path: string, body?: unknown) {
		return (await this.request(method, path, body)).json();
	}

	/** The code in the newest email to an address. */
	code(email: string): string {
		const text = this.api.fixtures.mailbox(email).at(-1)?.text ?? "";
		return /\b(\d{6})\b/.exec(text)?.[1] ?? "";
	}

	/** Signs up with an address and a password, entering the emailed code. */
	async signUpWithEmail(email: string, password: string, displayName = "Ada") {
		const { codeId } = await this.json("POST", "/api/auth/email/sign-up", {
			displayName,
			email,
			password,
		});
		return this.request("POST", "/api/auth/email/verify", { codeId, code: this.code(email) });
	}

	signInWithPassword(email: string, password: string) {
		return this.request("POST", "/api/auth/password/login", { email, password });
	}

	/**
	 * Goes through a sign-in with Google as the user with this address, or presses Cancel there.
	 * Returns the address of the shell page the browser ends on.
	 */
	async google(
		email: string | null,
		options: { name?: string; intent?: "sign-in" | "connect"; mode?: "popup" | "redirect" } = {},
	): Promise<URL> {
		const query = new URLSearchParams({ return: "/files?tab=cloud" });
		if (options.intent !== undefined) query.set("intent", options.intent);
		if (options.mode !== undefined) query.set("mode", options.mode);
		const started = await this.request("GET", `/api/auth/google/start?${query}`);
		const consent = new URL(started.headers.get("Location") ?? "");
		consent.pathname = "/google/approve";
		if (email === null) consent.searchParams.set("deny", "1");
		else consent.searchParams.set("email", email);
		if (options.name !== undefined) consent.searchParams.set("name", options.name);
		const approved = await this.api.fixtures.handle(new Request(consent));
		const back = new URL(approved.headers.get("Location") ?? "");
		const done = await this.request("GET", `${back.pathname}${back.search}`);
		return new URL(done.headers.get("Location") ?? "");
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
