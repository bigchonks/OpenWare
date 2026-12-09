import type { Bucket } from "../store.ts";

/** Bindings and settings from wrangler.*.jsonc. */
export interface WorkerEnv {
	RELEASES: Bucket;
	ENVIRONMENTS: unknown;
	/**
	 * "origin": a request for a host that is no tool origin goes on to that host's own origin, as
	 * if no Worker were routed there. Hosted, the tools Worker is routed on a wildcard such as
	 * *.example.com/*, and other names under it may be served elsewhere.
	 */
	OTHER_HOSTS?: string;
	ASSETS?: { fetch(request: Request): Promise<Response> };
	ACCOUNTS?: { fetch(request: Request): Promise<Response> };
}
