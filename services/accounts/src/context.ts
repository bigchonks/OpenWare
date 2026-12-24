import type { EnvironmentConfig } from "@openware/platform/environments";
import type { Release } from "@openware/platform/release";
import type { AccountsConfig } from "./config.ts";
import type { GoogleSettings } from "./google.ts";
import { HttpError, json, sessionCookie, sessionToken } from "./http.ts";
import type { Mailer } from "./mail.ts";
import type { OwnerConfig } from "./owner-config.ts";
import type { PasswordCost } from "./password.ts";
import { type AccountStore, SESSION_SECONDS, type User } from "./store.ts";

/** The R2 calls user files need. */
export interface FileBucket {
	get(key: string): Promise<{ body: ReadableStream } | null>;
	/** Stores bytes, or a stream whose length R2 knows, and answers the size it stored. */
	put(key: string, value: Uint8Array<ArrayBuffer> | ReadableStream): Promise<{ size: number }>;
	delete(key: string): Promise<unknown>;
}

/** A Workers Analytics Engine dataset. */
export interface Analytics {
	writeDataPoint(point: { indexes?: string[]; blobs?: string[]; doubles?: number[] }): void;
}

export interface AccountsContext {
	config: AccountsConfig;
	store: AccountStore;
	files: FileBucket;
	analytics: Analytics;
	currentRelease: (environment: EnvironmentConfig["name"]) => Promise<Release | null>;
	/**
	 * Counts a request under `key` and answers whether that key is still within its rate limit.
	 * Left out, nothing is limited.
	 */
	limit?: (key: string) => Promise<boolean>;
	/** Sends email. Left out, nothing that needs an email address is offered. */
	mail?: Mailer;
	/** Google sign-in. Left out, it is not offered. */
	google?: GoogleSettings;
	/** Whether a password is on a list of breached ones. Left out, none is. */
	breached?: (password: string) => Promise<boolean>;
	/** What the owner sets. Left out, there is no assistant, and credits are the usual ones. */
	owner?: OwnerConfig;
	/** Keeps the Worker running until work that outlives the answer is done. */
	waitUntil?: (work: Promise<unknown>) => void;
	/** The work a password hash takes. Left out, PASSWORD_COST: tests hash with less. */
	passwordCost?: PasswordCost;
}

export async function limited(context: AccountsContext, key: string): Promise<void> {
	if (context.limit !== undefined && !(await context.limit(key)))
		throw new HttpError(429, "RATE_LIMITED", "Too many requests. Try again in a minute");
}

export function publicUser(user: User) {
	return { id: user.id, displayName: user.displayName, plan: user.plan };
}

/** The token of the Openware app's session, which the program sends itself. No browser holds one. */
export function bearer(request: Request): string | null {
	const match = /^Bearer ([A-Za-z0-9_-]{1,128})$/.exec(request.headers.get("Authorization") ?? "");
	return match?.[1] ?? null;
}

/** The session token the request carries, if any: a browser's cookie, or the Openware app's own. */
export function currentToken(context: AccountsContext, request: Request): string | undefined {
	return sessionToken(request, context.config.secureCookies) ?? bearer(request) ?? undefined;
}

/** Who the request is from. Each kind of session counts only as it is carried. */
export async function currentUser(
	context: AccountsContext,
	request: Request,
): Promise<User | null> {
	const cookie = sessionToken(request, context.config.secureCookies);
	if (cookie !== null) return context.store.sessionUser(cookie);
	const held = bearer(request);
	return held === null ? null : context.store.appSessionUser(held);
}

export async function signedIn(context: AccountsContext, request: Request): Promise<User> {
	const user = await currentUser(context, request);
	if (user === null) throw new HttpError(401, "SIGNED_OUT", "Sign in first");
	return user;
}

/** The answer that hands a new session's token to the browser. */
export function sessionStarted(context: AccountsContext, token: string, body: unknown): Response {
	return json(200, body, {
		"Set-Cookie": sessionCookie(token, SESSION_SECONDS, context.config.secureCookies),
	});
}

export type Route = (
	context: AccountsContext,
	request: Request,
	origin: EnvironmentConfig,
	id: string,
) => Promise<Response>;
