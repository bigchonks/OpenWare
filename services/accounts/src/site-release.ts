import type { Release } from "@suite/platform/release";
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
