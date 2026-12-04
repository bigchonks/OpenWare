import { base64url, randomBytes } from "./crypto.ts";

export interface GoogleEndpoints {
	issuer: string;
	authorization: string;
	token: string;
	keys: string;
}

export interface GoogleSettings {
	clientId: string;
	clientSecret: string;
	endpoints: GoogleEndpoints;
}

export const GOOGLE_ENDPOINTS: GoogleEndpoints = {
	issuer: "https://accounts.google.com",
	authorization: "https://accounts.google.com/o/oauth2/v2/auth",
	token: "https://oauth2.googleapis.com/token",
	keys: "https://www.googleapis.com/oauth2/v3/certs",
};

/** What one sign-in keeps in the browser between the redirect to Google and the way back. */
export interface GoogleFlow {
	state: string;
	nonce: string;
	verifier: string;
}

export interface GoogleProfile {
	subject: string;
	/** The address, lower-cased, when Google has verified it. */
	email: string | null;
	name: string | null;
}

/** Why a sign-in with Google did not complete; the log has the reason. */
export class GoogleError extends Error {}

export function newGoogleFlow(): GoogleFlow {
	return {
		state: base64url(randomBytes(24)),
		nonce: base64url(randomBytes(24)),
		verifier: base64url(randomBytes(32)),
	};
}

async function sha256(text: string): Promise<Uint8Array> {
	return new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)));
}

/** The address at Google that asks the user to sign in and sends them back to `redirectUri`. */
export async function googleAuthorizationUrl(
	settings: GoogleSettings,
	flow: GoogleFlow,
	redirectUri: string,
): Promise<string> {
	const url = new URL(settings.endpoints.authorization);
	url.search = new URLSearchParams({
		client_id: settings.clientId,
		redirect_uri: redirectUri,
		response_type: "code",
		scope: "openid email profile",
		state: flow.state,
		nonce: flow.nonce,
		code_challenge: base64url(await sha256(flow.verifier)),
		code_challenge_method: "S256",
		prompt: "select_account",
	}).toString();
	return url.toString();
}

function decode(part: string | undefined): Uint8Array<ArrayBuffer> {
	const binary = atob((part ?? "").replaceAll("-", "+").replaceAll("_", "/"));
	return Uint8Array.from(binary, (character) => character.charCodeAt(0));
}

function parse(part: string | undefined): Record<string, unknown> {
	const value: unknown = JSON.parse(new TextDecoder().decode(decode(part)));
	if (typeof value !== "object" || value === null) throw new GoogleError("Not a JSON object");
	return value as Record<string, unknown>;
}

interface Key extends JsonWebKey {
	kid?: string;
}

const KEYS_SECONDS = 3600;
const keyCache = new Map<string, { keys: Key[]; until: number }>();

async function signingKeys(address: string, refresh: boolean): Promise<Key[]> {
	const cached = keyCache.get(address);
	if (!refresh && cached !== undefined && cached.until > Date.now()) return cached.keys;
	const response = await fetch(address, { signal: AbortSignal.timeout(10_000) });
	if (!response.ok) throw new GoogleError(`The signing keys answered ${response.status}`);
	const { keys } = (await response.json()) as { keys?: Key[] };
	if (!Array.isArray(keys)) throw new GoogleError("The signing keys are not a list");
	keyCache.set(address, { keys, until: Date.now() + KEYS_SECONDS * 1000 });
	return keys;
}

/** The key a token names. Google replaces its keys, so an unknown name is looked up afresh once. */
async function signingKey(address: string, id: unknown): Promise<Key> {
	for (const refresh of [false, true]) {
		const key = (await signingKeys(address, refresh)).find((candidate) => candidate.kid === id);
		if (key !== undefined) return key;
	}
	throw new GoogleError("The token names an unknown signing key");
}

/** The claims of an ID token whose signature, issuer, audience, expiry and nonce all hold. */
async function verifiedClaims(
	settings: GoogleSettings,
	token: string,
	nonce: string,
): Promise<Record<string, unknown>> {
	const [head, body, signature] = token.split(".");
	const header = parse(head);
	if (header.alg !== "RS256") throw new GoogleError(`Unexpected algorithm ${String(header.alg)}`);
	const algorithm = { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" };
	const key = await crypto.subtle.importKey(
		"jwk",
		{ ...(await signingKey(settings.endpoints.keys, header.kid)), alg: "RS256" },
		algorithm,
		false,
		["verify"],
	);
	const signed = new TextEncoder().encode(`${head}.${body}`);
	if (!(await crypto.subtle.verify(algorithm, key, decode(signature), signed)))
		throw new GoogleError("The token's signature does not hold");
	const claims = parse(body);
	const { issuer } = settings.endpoints;
	if (claims.iss !== issuer && claims.iss !== issuer.replace(/^https:\/\//, ""))
		throw new GoogleError(`Unexpected issuer ${String(claims.iss)}`);
	if (claims.aud !== settings.clientId) throw new GoogleError("The token is for another client");
	if (typeof claims.exp !== "number" || claims.exp * 1000 < Date.now())
		throw new GoogleError("The token expired");
	if (claims.nonce !== nonce) throw new GoogleError("The token belongs to another sign-in");
	return claims;
}

/** Trades the code Google sent back for the profile of the user who signed in there. */
export async function googleProfile(
	settings: GoogleSettings,
	flow: GoogleFlow,
	code: string,
	redirectUri: string,
): Promise<GoogleProfile> {
	const response = await fetch(settings.endpoints.token, {
		method: "POST",
		headers: { "Content-Type": "application/x-www-form-urlencoded" },
		body: new URLSearchParams({
			grant_type: "authorization_code",
			code,
			redirect_uri: redirectUri,
			client_id: settings.clientId,
			client_secret: settings.clientSecret,
			code_verifier: flow.verifier,
		}),
		signal: AbortSignal.timeout(10_000),
	});
	if (!response.ok)
		throw new GoogleError(
			`The token request answered ${response.status}: ${await response.text()}`,
		);
	const { id_token: token } = (await response.json()) as { id_token?: unknown };
	if (typeof token !== "string") throw new GoogleError("The answer holds no ID token");
	const claims = await verifiedClaims(settings, token, flow.nonce);
	if (typeof claims.sub !== "string" || claims.sub === "" || claims.sub.length > 255)
		throw new GoogleError("The token names no user");
	const verified = claims.email_verified === true || claims.email_verified === "true";
	const email = typeof claims.email === "string" && verified ? claims.email.toLowerCase() : null;
	const name = typeof claims.name === "string" ? claims.name.trim().slice(0, 64) : "";
	return { subject: claims.sub, email, name: name === "" ? null : name };
}
