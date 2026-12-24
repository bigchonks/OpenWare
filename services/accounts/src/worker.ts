import postgres from "postgres";
import { AssistantConfig, handleConfig } from "./assistant-config.ts";
import { googleSettings, mailSettings, parseConfig } from "./config.ts";
import type { Analytics, FileBucket } from "./context.ts";
import { handleAccounts } from "./handler.ts";
import { cloudflareMailer } from "./mail.ts";
import { breached } from "./password.ts";
import { type ReleaseCache, remembered, siteRelease } from "./site-release.ts";
import { AccountStore } from "./store.ts";

/** Bindings and settings from wrangler.jsonc. */
interface Env {
	HYPERDRIVE: { connectionString: string };
	FILES: FileBucket;
	SITE: { fetch(request: Request): Promise<Response> };
	ANALYTICS?: Analytics;
	/** A Workers rate limiter. The local stack has none: all its requests come from one address. */
	RATE_LIMIT?: { limit(options: { key: string }): Promise<{ success: boolean }> };
	RP_ID: string;
	RP_NAME?: string;
	ENVIRONMENTS: unknown;
	SECURE_COOKIES?: string | boolean;
	/** Google sign-in: an OAuth client's id and secret. Without both, it is not offered. */
	GOOGLE_CLIENT_ID?: string;
	GOOGLE_CLIENT_SECRET?: string;
	/** Other addresses for Google's endpoints, for tests. */
	GOOGLE_ENDPOINTS?: unknown;
	/** Cloudflare Email Sending. Without all three, nothing that needs an email is offered. */
	EMAIL_ACCOUNT_ID?: string;
	EMAIL_API_TOKEN?: string;
	EMAIL_FROM?: string;
	/** Another address for the email API, for tests. */
	EMAIL_API?: string;
	/** A breached-password list in the Pwned Passwords range format. Without it, none is asked. */
	PASSWORD_BREACH_API?: string;
}

const noAnalytics: Analytics = { writeDataPoint: () => {} };
const releases: ReleaseCache = new Map();
let assistant: AssistantConfig | undefined;

export default {
	async fetch(request: Request, env: Env, context: { waitUntil(promise: Promise<unknown>): void }) {
		const { pathname } = new URL(request.url);
		if (pathname === "/health") return new Response("ok");
		assistant ??= new AssistantConfig(env.FILES);
		if (pathname === "/internal/assistant") return handleConfig(assistant, request);
		const config = parseConfig(env);
		const sql = postgres(env.HYPERDRIVE.connectionString, { max: 5, fetch_types: false });
		const limiter = env.RATE_LIMIT;
		const google = googleSettings(env);
		const mail = mailSettings(env);
		const breachApi = env.PASSWORD_BREACH_API;
		const work: Promise<unknown>[] = [];
		try {
			return await handleAccounts(request, {
				config,
				store: new AccountStore(sql),
				files: env.FILES,
				analytics: env.ANALYTICS ?? noAnalytics,
				assistant,
				waitUntil: (started) => work.push(started),
				currentRelease: remembered(
					siteRelease((site) => env.SITE.fetch(site), config),
					releases,
				),
				...(limiter === undefined
					? {}
					: { limit: async (key: string) => (await limiter.limit({ key })).success }),
				...(google === undefined ? {} : { google }),
				...(mail === undefined ? {} : { mail: cloudflareMailer(mail) }),
				...(breachApi === undefined || breachApi === ""
					? {}
					: { breached: (password: string) => breached(breachApi, password) }),
			});
		} finally {
			// An answer that is still streaming records its cost once it ends.
			context.waitUntil(Promise.allSettled(work).then(() => sql.end()));
		}
	},
};
