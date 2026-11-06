import postgres from "postgres";
import { parseConfig } from "./config.ts";
import { type Analytics, type FileBucket, handleAccounts } from "./handler.ts";
import { siteRelease } from "./site-release.ts";
import { AccountStore } from "./store.ts";

/** Bindings and settings from wrangler.jsonc. */
interface Env {
	HYPERDRIVE: { connectionString: string };
	FILES: FileBucket;
	SITE: { fetch(request: Request): Promise<Response> };
	ANALYTICS?: Analytics;
	RP_ID: string;
	RP_NAME?: string;
	ENVIRONMENTS: unknown;
	SECURE_COOKIES?: string | boolean;
}

const noAnalytics: Analytics = { writeDataPoint: () => {} };

export default {
	async fetch(request: Request, env: Env, context: { waitUntil(promise: Promise<unknown>): void }) {
		if (new URL(request.url).pathname === "/health") return new Response("ok");
		const config = parseConfig(env);
		const sql = postgres(env.HYPERDRIVE.connectionString, { max: 5, fetch_types: false });
		try {
			return await handleAccounts(request, {
				config,
				store: new AccountStore(sql),
				files: env.FILES,
				analytics: env.ANALYTICS ?? noAnalytics,
				currentRelease: siteRelease((site) => env.SITE.fetch(site), config),
			});
		} finally {
			context.waitUntil(sql.end());
		}
	},
};
