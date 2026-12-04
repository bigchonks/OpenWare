import type { EnvironmentConfig } from "@openware/platform/environments";
import { type AccountsContext, currentToken, type Route, signedIn } from "./context.ts";
import { base64url } from "./crypto.ts";
import {
	GoogleError,
	type GoogleFlow,
	type GoogleProfile,
	type GoogleSettings,
	googleAuthorizationUrl,
	googleProfile,
	newGoogleFlow,
} from "./google.ts";
import { HttpError, json, sessionCookie } from "./http.ts";
import { EmailTakenError, IdentityTakenError, SESSION_SECONDS } from "./store.ts";

const FLOW_COOKIE = "openware_google";
const FLOW_SECONDS = 600;
/** The shell page that ends a sign-in with Google: it closes the window or goes on to `return`. */
const COMPLETE_PATH = "/auth/complete";

/** Why a sign-in with Google ended without one, as the shell's page is told. */
type Failure = "cancelled" | "expired" | "failed" | "unverified" | "taken" | "other" | "signed-out";

/** What the browser keeps while the user is at Google. */
interface Pending extends GoogleFlow {
	/** A window opened for the sign-in, or the page itself. */
	mode: "popup" | "redirect";
	/** Signing in, or connecting Google to the account that is signed in. */
	intent: "sign-in" | "connect";
	/** The shell path to go on to. */
	return: string;
}

function settings(context: AccountsContext): GoogleSettings {
	if (context.google === undefined)
		throw new HttpError(404, "UNAVAILABLE", "Google sign-in is not available");
	return context.google;
}

function flowCookieName(secure: boolean): string {
	return secure ? `__Host-${FLOW_COOKIE}` : FLOW_COOKIE;
}

function flowCookie(value: string | null, secure: boolean): string {
	const attributes = [
		`${flowCookieName(secure)}=${value ?? ""}`,
		secure ? "Path=/" : "Path=/api/auth/google",
		"HttpOnly",
		"SameSite=Lax",
		`Max-Age=${value === null ? 0 : FLOW_SECONDS}`,
	];
	if (secure) attributes.push("Secure");
	return attributes.join("; ");
}

function pendingFlow(request: Request, secure: boolean): Pending | null {
	const name = flowCookieName(secure);
	const value = (request.headers.get("Cookie") ?? "")
		.split(";")
		.map((part) => part.trim())
		.find((part) => part.startsWith(`${name}=`))
		?.slice(name.length + 1);
	if (value === undefined || value === "") return null;
	try {
		const binary = atob(value.replaceAll("-", "+").replaceAll("_", "/"));
		const bytes = Uint8Array.from(binary, (character) => character.charCodeAt(0));
		return JSON.parse(new TextDecoder().decode(bytes)) as Pending;
	} catch {
		return null;
	}
}

/** A path on the shell: anything else, such as an address on another site, becomes the home page. */
function shellPath(value: string | null): string {
	return value !== null && /^\/(?![/\\])/.test(value) && value.length <= 2048 ? value : "/";
}

const redirectUri = (origin: EnvironmentConfig) =>
	`${origin.shell_origin}/api/auth/google/callback`;

/** Sends the browser to Google, with the state of this sign-in in a cookie only this path gets. */
async function start(context: AccountsContext, request: Request, origin: EnvironmentConfig) {
	const google = settings(context);
	const params = new URL(request.url).searchParams;
	const pending: Pending = {
		...newGoogleFlow(),
		mode: params.get("mode") === "popup" ? "popup" : "redirect",
		intent: params.get("intent") === "connect" ? "connect" : "sign-in",
		return: shellPath(params.get("return")),
	};
	const cookie = base64url(new TextEncoder().encode(JSON.stringify(pending)));
	return new Response(null, {
		status: 302,
		headers: {
			Location: await googleAuthorizationUrl(google, pending, redirectUri(origin)),
			"Set-Cookie": flowCookie(cookie, context.config.secureCookies),
			"Cache-Control": "no-store",
		},
	});
}

/**
 * Signs the Google user in: to the account that holds the identity, else to the account with the
 * same verified address, which the identity then joins, else to a new account. Returns the
 * session's token.
 */
async function signIn(
	context: AccountsContext,
	profile: GoogleProfile & { email: string },
	replaces: string | undefined,
): Promise<string> {
	const { store } = context;
	const identity = { provider: "google" as const, subject: profile.subject, email: profile.email };
	const known = await store.identityUser("google", profile.subject);
	if (known !== null) return store.createSession(known.id, replaces);
	const join = async (userId: string) => {
		await store.linkIdentity(userId, identity);
		return store.createSession(userId, replaces);
	};
	const owner = await store.userByEmail(profile.email);
	if (owner !== null) return join(owner.id);
	const displayName = profile.name ?? profile.email.split("@")[0]?.slice(0, 64) ?? "Openware user";
	try {
		return (await store.createIdentityAccount({ ...identity, displayName }, replaces)).token;
	} catch (error) {
		// An account took the address since the lookup: the identity joins it.
		const taker = error instanceof EmailTakenError ? await store.userByEmail(profile.email) : null;
		if (taker === null) throw error;
		return join(taker.id);
	}
}

/** Connects the Google user to the account that is signed in. */
async function connect(
	context: AccountsContext,
	request: Request,
	profile: GoogleProfile & { email: string },
): Promise<Failure | null> {
	const token = currentToken(context, request);
	const user = token === undefined ? null : await context.store.sessionUser(token);
	if (user === null) return "signed-out";
	const holder = await context.store.identityUser("google", profile.subject);
	if (holder !== null) return holder.id === user.id ? null : "taken";
	try {
		await context.store.linkIdentity(user.id, {
			provider: "google",
			subject: profile.subject,
			email: profile.email,
		});
		return null;
	} catch (error) {
		if (error instanceof IdentityTakenError) return "other";
		throw error;
	}
}

/** Google sends the browser back here. The answer always goes on to the shell's closing page. */
async function callback(context: AccountsContext, request: Request, origin: EnvironmentConfig) {
	const google = settings(context);
	const secure = context.config.secureCookies;
	const params = new URL(request.url).searchParams;
	const pending = pendingFlow(request, secure);
	const headers = new Headers({ "Cache-Control": "no-store" });
	headers.append("Set-Cookie", flowCookie(null, secure));
	const finish = (failure: Failure | null) => {
		const target = new URL(COMPLETE_PATH, origin.shell_origin);
		target.searchParams.set("mode", pending?.mode ?? "redirect");
		target.searchParams.set("intent", pending?.intent ?? "sign-in");
		target.searchParams.set("return", pending?.return ?? "/");
		if (failure !== null) target.searchParams.set("error", failure);
		headers.set("Location", target.toString());
		return new Response(null, { status: 302, headers });
	};
	if (pending === null || params.get("state") !== pending.state) return finish("expired");
	const code = params.get("code");
	if (code === null)
		return finish(params.get("error") === "access_denied" ? "cancelled" : "failed");
	try {
		const profile = await googleProfile(google, pending, code, redirectUri(origin));
		const { email } = profile;
		if (email === null) return finish("unverified");
		if (pending.intent === "connect")
			return finish(await connect(context, request, { ...profile, email }));
		const token = await signIn(context, { ...profile, email }, currentToken(context, request));
		headers.append("Set-Cookie", sessionCookie(token, SESSION_SECONDS, secure));
		return finish(null);
	} catch (error) {
		if (error instanceof IdentityTakenError) return finish("other");
		if (error instanceof GoogleError) console.warn("Google sign-in refused:", error.message);
		else console.error(error);
		return finish("failed");
	}
}

async function disconnect(context: AccountsContext, request: Request): Promise<Response> {
	const user = await signedIn(context, request);
	if (await context.store.deleteIdentity(user.id, "google")) return json(204, null);
	if ((await context.store.identityEmail(user.id, "google")) === null)
		throw new HttpError(404, "NOT_FOUND", "Google is not connected");
	throw new HttpError(409, "CONFLICT", "Add a password or a passkey before disconnecting Google");
}

export const GOOGLE_ROUTES: Record<string, Route> = {
	"GET /api/auth/google/start": start,
	"GET /api/auth/google/callback": callback,
	"DELETE /api/account/google": disconnect,
};
