import postgres from "postgres";
import { parseConfig } from "./config.ts";
import { type Analytics, type FileBucket, handleAccounts } from "./handler.ts";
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
}

const noAnalytics: Analytics = { writeDataPoint: () => {} };
const releases: ReleaseCache = new Map();

export default {
	async fetch(request: Request, env: Env, context: { waitUntil(promise: Promise<unknown>): void }) {
		if (new URL(request.url).pathname === "/health") return new Response("ok");
		const config = parseConfig(env);
		const sql = postgres(env.HYPERDRIVE.connectionString, { max: 5, fetch_types: false });
		const limiter = env.RATE_LIMIT;
		try {
			return await handleAccounts(request, {
				config,
				store: new AccountStore(sql),
				files: env.FILES,
				analytics: env.ANALYTICS ?? noAnalytics,
				currentRelease: remembered(
					siteRelease((site) => env.SITE.fetch(site), config),
					releases,
				),
				...(limiter === undefined
					? {}
					: { limit: async (key: string) => (await limiter.limit({ key })).success }),
			});
		} finally {
			context.waitUntil(sql.end());
		}
	},
};
