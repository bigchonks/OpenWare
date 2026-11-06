import type { Bucket } from "../store.ts";

/** Bindings and settings from wrangler.*.jsonc. */
export interface WorkerEnv {
	RELEASES: Bucket;
	ENVIRONMENTS: unknown;
	ASSETS?: { fetch(request: Request): Promise<Response> };
	ACCOUNTS?: { fetch(request: Request): Promise<Response> };
}
