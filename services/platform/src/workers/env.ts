import type { Bucket } from "../store.ts";

/** Bindings and settings from wrangler.*.jsonc. ADMIN_TOKEN is a secret. */
export interface WorkerEnv {
	RELEASES: Bucket;
	ENVIRONMENTS: unknown;
	ADMIN_TOKEN?: string;
	ASSETS?: { fetch(request: Request): Promise<Response> };
}
