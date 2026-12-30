import {
	type EnvironmentConfig,
	environmentForShell,
	parseEnvironments,
} from "@openware/platform/environments";
import { GOOGLE_ENDPOINTS, type GoogleEndpoints, type GoogleSettings } from "./google.ts";
import { HttpError } from "./http.ts";
import type { MailSettings } from "./mail.ts";
import type { S3Settings } from "./object-store.ts";

export interface AccountsConfig {
	environments: EnvironmentConfig[];
	secureCookies: boolean;
}

export function parseConfig(vars: {
	ENVIRONMENTS?: unknown;
	SECURE_COOKIES?: unknown;
}): AccountsConfig {
	return {
		environments: parseEnvironments(vars.ENVIRONMENTS),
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
export function mailSettings(
	vars: {
		EMAIL_ACCOUNT_ID?: unknown;
		EMAIL_API_TOKEN?: unknown;
		EMAIL_FROM?: unknown;
		EMAIL_API?: unknown;
	},
	site: string,
): MailSettings | undefined {
	const accountId = text(vars.EMAIL_ACCOUNT_ID);
	const apiToken = text(vars.EMAIL_API_TOKEN);
	const from = text(vars.EMAIL_FROM);
	if (accountId === undefined || apiToken === undefined || from === undefined) return undefined;
	const api = text(vars.EMAIL_API);
	return { accountId, apiToken, from, site, ...(api === undefined ? {} : { api }) };
}

/**
 * The S3 bucket user files go to and the key they are sealed with. Without a bucket they stay in the
 * local stack's own; a bucket without its access key is a mistake, as is a missing sealing key.
 */
export function fileSettings(vars: {
	FILES_KEY?: unknown;
	FILES_BUCKET?: unknown;
	FILES_ACCESS_KEY?: unknown;
	FILES_SECRET_KEY?: unknown;
}): { key: Uint8Array<ArrayBuffer>; s3?: S3Settings } {
	const encoded = text(vars.FILES_KEY);
	if (encoded === undefined) throw new Error("FILES_KEY is not set");
	const key = Uint8Array.from(atob(encoded), (char) => char.charCodeAt(0));
	if (vars.FILES_BUCKET === undefined) return { key };
	const { endpoint, region, bucket } = (
		typeof vars.FILES_BUCKET === "string" ? JSON.parse(vars.FILES_BUCKET) : vars.FILES_BUCKET
	) as Partial<S3Settings>;
	const s3 = {
		endpoint: text(endpoint),
		region: text(region),
		bucket: text(bucket),
		accessKey: text(vars.FILES_ACCESS_KEY),
		secretKey: text(vars.FILES_SECRET_KEY),
	};
	const missing = Object.entries(s3).find(([, value]) => value === undefined);
	if (missing !== undefined) throw new Error(`The user files' bucket has no ${missing[0]}`);
	return { key, s3: s3 as S3Settings };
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
