import type { Release } from "@openware/platform/release";
import type { AccountsConfig } from "./config.ts";

/**
 * What an environment serves now, as the site tells the shell, without turned-off tools. `site`
 * answers requests to the site, such as the site Worker's service binding.
 */
export function siteRelease(site: (request: Request) => Promise<Response>, config: AccountsConfig) {
	return async (name: string): Promise<Release | null> => {
		const environment = config.environments.find((entry) => entry.name === name);
		if (environment === undefined) return null;
		const response = await site(new Request(`${environment.shell_origin}/releases/current.json`));
		if (!response.ok) return null;
		return ((await response.json()) as { release: Release | null }).release;
	};
}

type Lookup = (name: string) => Promise<Release | null>;

/** The releases `remembered` keeps, by environment name. */
export type ReleaseCache = Map<string, { release: Release; fetchedAt: number }>;

export const RELEASE_CACHE_MS = 10_000;

/**
 * Answers from `cache` while an environment's release is under RELEASE_CACHE_MS old, so a burst of
 * usage events costs one lookup. The cache outlives a request and holds only finished lookups: a
 * Worker request cannot wait for another request's fetch. A missing release is asked for again.
 */
export function remembered(lookup: Lookup, cache: ReleaseCache, now = Date.now): Lookup {
	return async (name) => {
		const known = cache.get(name);
		if (known !== undefined && now() - known.fetchedAt < RELEASE_CACHE_MS) return known.release;
		const release = await lookup(name);
		if (release === null) cache.delete(name);
		else cache.set(name, { release, fetchedAt: now() });
		return release;
	};
}
