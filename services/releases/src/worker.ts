import { handleAdmin } from "./admin.ts";
import { scheduledPromotion } from "./operations.ts";
import { UpdateSigner } from "./signing.ts";
import { ReleaseStore, type WritableBucket } from "./store.ts";

/** Bindings and settings from wrangler.jsonc. ADMIN_TOKEN and UPDATE_SIGNING_KEY are secrets. */
interface Env {
	RELEASES: WritableBucket;
	/** The accounts Worker, which keeps the assistant's settings and the credits of each plan. */
	ACCOUNTS?: { fetch(request: Request): Promise<Response> };
	ADMIN_TOKEN?: string;
	/** The Ed25519 private key, as PEM, that signs every download. Without it nothing is signed. */
	UPDATE_SIGNING_KEY?: string;
	/** Origins of the subnet site, which may call this API from a browser. */
	ALLOWED_ORIGINS?: unknown;
}

function allowedOrigins(setting: unknown): string[] {
	const parsed: unknown = typeof setting === "string" ? JSON.parse(setting) : setting;
	return Array.isArray(parsed) ? parsed.filter((origin) => typeof origin === "string") : [];
}

function withCors(response: Response, origin: string): Response {
	const headers = new Headers(response.headers);
	headers.set("Access-Control-Allow-Origin", origin);
	headers.set("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS");
	headers.set("Access-Control-Allow-Headers", "Authorization, Content-Type");
	headers.set("Access-Control-Max-Age", "600");
	headers.append("Vary", "Origin");
	return new Response(response.body, { status: response.status, headers });
}

let signer: { pem: string; made: Promise<UpdateSigner> } | undefined;

/** The signer for the key now set, made once for each key. */
function signerFor(pem: string | undefined): Promise<UpdateSigner | undefined> {
	if (pem === undefined || pem === "") return Promise.resolve(undefined);
	if (signer?.pem !== pem) signer = { pem, made: UpdateSigner.fromPem(pem) };
	return signer.made;
}

export default {
	async fetch(request: Request, env: Env): Promise<Response> {
		if (new URL(request.url).pathname === "/health") return new Response("ok");
		const origin = request.headers.get("Origin");
		const cors = origin !== null && allowedOrigins(env.ALLOWED_ORIGINS).includes(origin);
		if (request.method === "OPTIONS")
			return cors && origin !== null
				? withCors(new Response(null, { status: 204 }), origin)
				: new Response(null, { status: 403 });
		const store = new ReleaseStore(env.RELEASES);
		const accounts = env.ACCOUNTS;
		const response = await handleAdmin(
			{
				store,
				token: env.ADMIN_TOKEN,
				now: () => new Date(),
				signer: () => signerFor(env.UPDATE_SIGNING_KEY),
				...(accounts === undefined ? {} : { accounts: (sent: Request) => accounts.fetch(sent) }),
			},
			request,
		);
		return cors && origin !== null ? withCors(response, origin) : response;
	},
	async scheduled(controller: { scheduledTime: number }, env: Env): Promise<void> {
		const store = new ReleaseStore(env.RELEASES);
		await scheduledPromotion(store, new Date(controller.scheduledTime), new Date());
	},
};
