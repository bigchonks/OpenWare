import {
	type EnvironmentConfig,
	environmentForShell,
	parseEnvironments,
} from "@openware/platform/environments";
import { GOOGLE_ENDPOINTS, type GoogleEndpoints, type GoogleSettings } from "./google.ts";
import { HttpError } from "./http.ts";
import type { MailSettings } from "./mail.ts";

export interface AccountsConfig {
	/** The WebAuthn relying party: a domain every shell origin is on, such as example.com. */
	rpId: string;
	rpName: string;
	environments: EnvironmentConfig[];
	secureCookies: boolean;
}

export function parseConfig(vars: {
	RP_ID?: unknown;
	RP_NAME?: unknown;
	ENVIRONMENTS?: unknown;
	SECURE_COOKIES?: unknown;
}): AccountsConfig {
	if (typeof vars.RP_ID !== "string" || vars.RP_ID === "") throw new Error("Set RP_ID");
	const environments = parseEnvironments(vars.ENVIRONMENTS);
	for (const environment of environments) {
		const host = new URL(environment.shell_origin).hostname;
		if (host !== vars.RP_ID && !host.endsWith(`.${vars.RP_ID}`))
			throw new Error(`${environment.shell_origin} is not on RP_ID ${vars.RP_ID}`);
	}
	return {
		rpId: vars.RP_ID,
		rpName: typeof vars.RP_NAME === "string" ? vars.RP_NAME : "Openware",
		environments,
		secureCookies: vars.SECURE_COOKIES !== false && vars.SECURE_COOKIES !== "false",
	};
}

const text = (value: unknown) => (typeof value === "string" && value !== "" ? value : undefined);

/** Google sign-in is on once both the client id and its secret are set. */
export function googleSettings(vars: {
	GOOGLE_CLIENT_ID?: unknown;
	GOOGLE_CLIENT_SECRET?: unknown;
	GOOGLE_ENDPOINTS?: unknown;
}): GoogleSettings | undefined {
	const clientId = text(vars.GOOGLE_CLIENT_ID);
	const clientSecret = text(vars.GOOGLE_CLIENT_SECRET);
	if (clientId === undefined || clientSecret === undefined) return undefined;
	const custom = text(vars.GOOGLE_ENDPOINTS);
	const endpoints = custom === undefined ? vars.GOOGLE_ENDPOINTS : JSON.parse(custom);
	return {
		clientId,
		clientSecret,
		endpoints: { ...GOOGLE_ENDPOINTS, ...(endpoints as Partial<GoogleEndpoints> | undefined) },
	};
}

/** Email is on once the Cloudflare account, its API token and the sender are all set. */
export function mailSettings(vars: {
	EMAIL_ACCOUNT_ID?: unknown;
	EMAIL_API_TOKEN?: unknown;
	EMAIL_FROM?: unknown;
	EMAIL_API?: unknown;
}): MailSettings | undefined {
	const accountId = text(vars.EMAIL_ACCOUNT_ID);
	const apiToken = text(vars.EMAIL_API_TOKEN);
	const from = text(vars.EMAIL_FROM);
	if (accountId === undefined || apiToken === undefined || from === undefined) return undefined;
	const api = text(vars.EMAIL_API);
	return { accountId, apiToken, from, ...(api === undefined ? {} : { api }) };
}

/**
 * The shell a request was sent to, which must also be where it comes from. Browsers send Origin on
 * every POST, PUT and DELETE, so a request from anywhere else is refused: a tool origin, another
 * site, or the shell of another environment, whose pages are on the same site as this one's.
 */
export function requestOrigin(config: AccountsConfig, request: Request): EnvironmentConfig {
	const environment = environmentForShell(config.environments, new URL(request.url));
	if (environment === undefined || environment.shell_origin !== request.headers.get("Origin"))
		throw new HttpError(403, "FORBIDDEN", "Unknown origin");
	return environment;
}
