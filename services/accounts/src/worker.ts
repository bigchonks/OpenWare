import postgres from "postgres";
import { HubObject } from "./agents/hub-object.ts";
import { durableHubs, type HubNamespace } from "./agents/hubs.ts";
import { fileSettings, googleSettings, mailSettings, parseConfig } from "./config.ts";
import type { Analytics } from "./context.ts";
import { masterKey } from "./file-cipher.ts";
import { handleAccounts } from "./handler.ts";
import { LiveDocument, type ObjectState } from "./live/live-document.ts";
import { durableRooms, type RoomNamespace } from "./live/rooms.ts";
import { cloudflareMailer } from "./mail.ts";
import { type Bucket, BucketStore, S3Store } from "./object-store.ts";
import {
	handleConfig,
	isConfigPath,
	type OwnerConfig,
	ownerConfig,
	type SettingsBucket,
} from "./owner-config.ts";
import { breached } from "./password.ts";
import { type ReleaseCache, remembered, siteRelease } from "./site-release.ts";
import { AccountStore } from "./store.ts";
import { UserFiles } from "./user-files.ts";

/** Bindings and settings from wrangler.jsonc. */
interface Env {
	HYPERDRIVE: { connectionString: string };
	/** What the owner sets while the service runs. */
	SETTINGS: SettingsBucket;
	/** The local stack's user files. The hosted service has FILES_BUCKET and its key instead. */
	FILES?: Bucket;
	FILES_BUCKET?: unknown;
	FILES_ACCESS_KEY?: string;
	FILES_SECRET_KEY?: string;
	/** What user files are sealed with: 32 random bytes in base64. A lost key loses every file. */
	FILES_KEY?: string;
	SITE: { fetch(request: Request): Promise<Response> };
	ANALYTICS?: Analytics;
	/** The live rooms of documents that several people have open. */
	ROOMS: RoomNamespace;
	/** The hubs where people's AI apps meet their open pages. */
	HUBS: HubNamespace;
	/** A Workers rate limiter. The local stack has none: all its requests come from one address. */
	RATE_LIMIT?: { limit(options: { key: string }): Promise<{ success: boolean }> };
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
let owner: OwnerConfig | undefined;
let files: Promise<UserFiles> | undefined;

async function userFiles(env: Env): Promise<UserFiles> {
	const { key, s3 } = fileSettings(env);
	if (s3 === undefined && env.FILES === undefined) throw new Error("User files have no bucket");
	const store = s3 === undefined ? new BucketStore(env.FILES as Bucket) : new S3Store(s3);
	return new UserFiles(store, await masterKey(key));
}

const openFiles = (env: Env) => {
	files ??= userFiles(env);
	return files;
};

/** The class that wrangler.jsonc binds to ROOMS. */
export class LiveRoom extends LiveDocument {
	constructor(state: ObjectState, env: Env) {
		super(state, env.HYPERDRIVE.connectionString, () => openFiles(env));
	}
}

/** The class that wrangler.jsonc binds to HUBS. */
export class AgentHub extends HubObject {}

export default {
	async fetch(request: Request, env: Env, context: { waitUntil(promise: Promise<unknown>): void }) {
		const { pathname } = new URL(request.url);
		if (pathname === "/health") return new Response("ok");
		owner ??= ownerConfig(env.SETTINGS);
		if (isConfigPath(pathname)) return handleConfig(owner, request);
		const config = parseConfig(env);
		const kept = await openFiles(env);
		const sql = postgres(env.HYPERDRIVE.connectionString, { max: 5, fetch_types: false });
		const limiter = env.RATE_LIMIT;
		const google = googleSettings(env);
		const mail = mailSettings(env, config.environments[0]?.shell_origin ?? "");
		const breachApi = env.PASSWORD_BREACH_API;
		const work: Promise<unknown>[] = [];
		try {
			return await handleAccounts(request, {
				config,
				store: new AccountStore(sql),
				files: kept,
				analytics: env.ANALYTICS ?? noAnalytics,
				owner,
				rooms: durableRooms(env.ROOMS),
				hubs: durableHubs(env.HUBS),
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
