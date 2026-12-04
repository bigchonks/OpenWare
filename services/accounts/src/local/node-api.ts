import type { EnvironmentConfig } from "@openware/platform/environments";
import { MemoryBucket } from "@openware/platform/testing";
import postgres from "postgres";
import { parseConfig } from "../config.ts";
import type { AccountsContext } from "../context.ts";
import { handleAccounts } from "../handler.ts";
import { siteRelease } from "../site-release.ts";
import { AccountStore } from "../store.ts";
import { migrate } from "./migrate.ts";

type Handler = (request: Request) => Promise<Response>;

/**
 * The accounts API on Node, for the platform's local server: the Postgres database at `url`,
 * migrated first, passkeys for the first shell's host, cookies for plain HTTP, files kept in memory
 * and usage events dropped. `site` serves the shell's release manifest, as the site Worker does.
 */
export async function nodeAccountsApi(
	url: string,
	environments: EnvironmentConfig[],
	site: Handler,
): Promise<Handler> {
	const [first] = environments;
	if (first === undefined) throw new Error("No environments to serve accounts on");
	const config = parseConfig({
		RP_ID: new URL(first.shell_origin).hostname,
		ENVIRONMENTS: environments,
		SECURE_COOKIES: false,
	});
	const sql = postgres(url, { max: 5, fetch_types: false, onnotice: () => {} });
	await migrate(sql);
	const context: AccountsContext = {
		config,
		store: new AccountStore(sql),
		files: new MemoryBucket(),
		analytics: { writeDataPoint: () => {} },
		currentRelease: siteRelease(site, config),
	};
	return (request) => handleAccounts(request, context);
}
