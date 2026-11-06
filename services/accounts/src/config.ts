import { type EnvironmentConfig, parseEnvironments } from "@suite/platform/environments";
import { HttpError } from "./http.ts";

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
		rpName: typeof vars.RP_NAME === "string" ? vars.RP_NAME : "Suite",
		environments,
		secureCookies: vars.SECURE_COOKIES !== false && vars.SECURE_COOKIES !== "false",
	};
}

/**
 * The shell origin a request comes from. Browsers send Origin on every POST, PUT and DELETE, so
 * a request from anywhere else, such as a tool origin or another site, is refused.
 */
export function requestOrigin(config: AccountsConfig, request: Request): EnvironmentConfig {
	const origin = request.headers.get("Origin");
	const environment = config.environments.find((entry) => entry.shell_origin === origin);
	if (environment === undefined) throw new HttpError(403, "FORBIDDEN", "Unknown origin");
	return environment;
}
