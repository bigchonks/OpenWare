import {
	type AccountsContext,
	currentToken,
	publicUser,
	type Route,
	sessionStarted,
	signedIn,
} from "./context.ts";
import { sha256Hex } from "./crypto.ts";
import { HttpError, json, readJson, stringField } from "./http.ts";

// Sign-in for the Openware app (D61). The app opens the browser on the shell, where the signed-in
// user approves it; the shell sends the browser back to the app, on this computer, with a code;
// the app exchanges the code for a session of its own. The app proves it started the sign-in with
// a verifier whose SHA-256, the challenge, was approved with it, so the code alone is worth
// nothing. An app's session reads the account and signs itself out, and does nothing else.
// The desktop window of a browser app signs in the same way (D62), named by `app` when the user
// approves, and ends with a browser's session in the window.

const HEX_256 = /^[0-9a-f]{64}$/;
const TOOL_ID = /^[a-z][a-z0-9]*(-[a-z0-9]+)*$/;
const DEVICE_LENGTH = 64;

const signedOut = () => new HttpError(401, "SIGNED_OUT", "Sign in first");

/** A computer's name as accounts keep it: one line, without control characters. */
export function deviceName(value: unknown): string {
	if (typeof value !== "string") throw new HttpError(400, "INVALID_REQUEST", "Name the device");
	const name = value
		.replaceAll(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu, " ")
		.replaceAll(/\s+/g, " ")
		.trim();
	return [...name].slice(0, DEVICE_LENGTH).join("").trim() || "Computer";
}

function bearer(request: Request): string | null {
	const match = /^Bearer ([A-Za-z0-9_-]{1,128})$/.exec(request.headers.get("Authorization") ?? "");
	return match?.[1] ?? null;
}

async function approve(context: AccountsContext, request: Request): Promise<Response> {
	const user = await signedIn(context, request);
	const body = await readJson(request);
	const challenge = stringField(body, "challenge", 64);
	if (!HEX_256.test(challenge))
		throw new HttpError(400, "INVALID_REQUEST", "That is not a sign-in the Openware app started");
	const app = body.app;
	if (app !== undefined && (typeof app !== "string" || app.length > 40 || !TOOL_ID.test(app)))
		throw new HttpError(400, "INVALID_REQUEST", "That is not an app");
	const device = deviceName(body.device);
	const code = await context.store.createAppSignIn(user.id, challenge, device, app !== undefined);
	return json(200, { code });
}

/**
 * A desktop window of a browser app is a browser: it trades its code for a session cookie, from
 * the shell's own page, so the request carries the shell's Origin as every sign-in does.
 */
async function windowSession(context: AccountsContext, request: Request): Promise<Response> {
	const body = await readJson(request);
	const code = stringField(body, "code", 128);
	const verifier = stringField(body, "verifier", 64);
	const session = HEX_256.test(verifier)
		? await context.store.redeemWindowSignIn(
				code,
				await sha256Hex(verifier),
				currentToken(context, request),
			)
		: null;
	if (session === null)
		throw new HttpError(400, "CODE_EXPIRED", "That sign-in no longer works. Start it again");
	return sessionStarted(context, session.token, { user: publicUser(session.user) });
}

async function token(context: AccountsContext, request: Request): Promise<Response> {
	const body = await readJson(request);
	const code = stringField(body, "code", 128);
	const verifier = stringField(body, "verifier", 64);
	const session = HEX_256.test(verifier)
		? await context.store.redeemAppSignIn(code, await sha256Hex(verifier))
		: null;
	if (session === null)
		throw new HttpError(400, "CODE_EXPIRED", "That sign-in no longer works. Start it again");
	return json(200, { token: session.token, user: publicUser(session.user) });
}

async function account(context: AccountsContext, request: Request): Promise<Response> {
	const held = bearer(request);
	const user = held === null ? null : await context.store.appSessionUser(held);
	if (held === null || user === null) throw signedOut();
	// The app asks who is signed in whenever it opens, so this is where its session renews.
	await context.store.renewSession(held);
	return json(200, { user: publicUser(user), email: user.email });
}

async function signOut(context: AccountsContext, request: Request): Promise<Response> {
	const held = bearer(request);
	if (held === null || (await context.store.appSessionUser(held)) === null) throw signedOut();
	await context.store.deleteSession(held);
	return json(204, null);
}

async function list(context: AccountsContext, request: Request): Promise<Response> {
	const user = await signedIn(context, request);
	return json(200, { sessions: await context.store.appSessions(user.id) });
}

async function end(context: AccountsContext, request: Request, id: string): Promise<Response> {
	const user = await signedIn(context, request);
	if (!(await context.store.deleteAppSession(user.id, id)))
		throw new HttpError(404, "NOT_FOUND", "The Openware app is not signed in there");
	return json(204, null);
}

export const APP_ROUTES: Record<string, Route> = {
	"POST /api/auth/app/approve": (c, r) => approve(c, r),
	"POST /api/auth/app/token": (c, r) => token(c, r),
	"POST /api/auth/app/session": (c, r) => windowSession(c, r),
	"GET /api/app/account": (c, r) => account(c, r),
	"POST /api/app/sign-out": (c, r) => signOut(c, r),
	"GET /api/app-sessions": (c, r) => list(c, r),
	"DELETE /api/app-sessions/:id": (c, r, _o, id) => end(c, r, id),
};

/**
 * The requests the Openware app sends itself. It is no browser: it sends no Origin and holds no
 * cookie, and these routes read none, so another site's page gains nothing by sending them.
 */
export const FROM_THE_APP = new Set(["POST /api/auth/app/token", "POST /api/app/sign-out"]);
