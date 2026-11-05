import { handleAdmin } from "./admin.ts";
import { scheduledPromotion } from "./operations.ts";
import { ReleaseStore, type WritableBucket } from "./store.ts";

/** Bindings and settings from wrangler.jsonc. ADMIN_TOKEN is a secret. */
interface Env {
	RELEASES: WritableBucket;
	ADMIN_TOKEN?: string;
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
	headers.set("Access-Control-Allow-Methods", "GET, POST, PUT, OPTIONS");
	headers.set("Access-Control-Allow-Headers", "Authorization, Content-Type");
	headers.set("Access-Control-Max-Age", "600");
	headers.append("Vary", "Origin");
	return new Response(response.body, { status: response.status, headers });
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
		const response = await handleAdmin(
			{ store, token: env.ADMIN_TOKEN, now: () => new Date() },
			request,
		);
		return cors && origin !== null ? withCors(response, origin) : response;
	},
	async scheduled(controller: { scheduledTime: number }, env: Env): Promise<void> {
		const store = new ReleaseStore(env.RELEASES);
		await scheduledPromotion(store, new Date(controller.scheduledTime), new Date());
	},
};
