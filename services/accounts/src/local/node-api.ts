import type { EnvironmentConfig } from "@openware/platform/environments";
import { MemoryBucket } from "@openware/platform/testing";
import postgres from "postgres";
import { parseConfig } from "../config.ts";
import type { AccountsContext } from "../context.ts";
import { emailText } from "../email-layout.ts";
import { MASTER_KEY_BYTES, masterKey } from "../file-cipher.ts";
import { handleAccounts } from "../handler.ts";
import { BucketStore } from "../object-store.ts";
import { siteRelease } from "../site-release.ts";
import { AccountStore } from "../store.ts";
import { UserFiles } from "../user-files.ts";
import { migrate } from "./migrate.ts";

/** Where the emails to `?to=` are read, oldest first. Only this server for tests has it. */
const TEST_MAIL = "/api/test/mail";
/** Passwords here guard nothing, so their hashes take little work. */
const QUICK = { N: 1024, r: 8, p: 1 };

type SentEmail = { to: string; subject: string; text: string };
type Handler = (request: Request) => Promise<Response>;

/**
 * The accounts API on Node, for the platform's local server: the Postgres database at `url`,
 * migrated first, cookies for plain HTTP, files kept in memory and usage events dropped. Emails are
 * not sent: the address TEST_MAIL gives the ones to an address, so a test can enter its code. `site`
 * serves the shell's release manifest, as the site Worker does.
 */
export async function nodeAccountsApi(
	url: string,
	environments: EnvironmentConfig[],
	site: Handler,
): Promise<Handler> {
	const config = parseConfig({ ENVIRONMENTS: environments, SECURE_COOKIES: false });
	const sent: SentEmail[] = [];
	const sql = postgres(url, { max: 5, fetch_types: false, onnotice: () => {} });
	await migrate(sql);
	const context: AccountsContext = {
		config,
		store: new AccountStore(sql),
		files: new UserFiles(
			new BucketStore(new MemoryBucket()),
			await masterKey(crypto.getRandomValues(new Uint8Array(MASTER_KEY_BYTES))),
		),
		analytics: { writeDataPoint: () => {} },
		currentRelease: siteRelease(site, config),
		mail: async (email) => {
			sent.push({ to: email.to, subject: email.subject, text: emailText(email) });
		},
		passwordCost: QUICK,
	};
	return async (request) => {
		const url = new URL(request.url);
		if (url.pathname !== TEST_MAIL) return handleAccounts(request, context);
		return Response.json(sent.filter((email) => email.to === url.searchParams.get("to")));
	};
}
