import type { User } from "@suite/tool-sdk";
import { createRoot, createSignal } from "solid-js";
import { ApiError, apiJson } from "./api.ts";

interface AccountState {
	status: "loading" | "signed-out" | "signed-in" | "unavailable";
	user: User | null;
	storage: { used: number; limit: number } | null;
	recoveryCodesLeft: number;
}

export interface PasskeyInfo {
	id: string;
	createdAt: number;
	lastUsedAt: number | null;
}

interface MeResponse {
	user: User | null;
	storage?: { used: number; limit: number };
	recoveryCodesLeft?: number;
}

const SIGNED_OUT: AccountState = {
	status: "signed-out",
	user: null,
	storage: null,
	recoveryCodesLeft: 0,
};

const [state, setState] = createRoot(() =>
	createSignal<AccountState>({ ...SIGNED_OUT, status: "loading" }),
);

let firstCheck: Promise<void> | undefined;
let inFlight: Promise<void> | undefined;
// Checks are numbered as they start. The state holds the answer of check `applied`, and a change
// to the account counts as newer than every check started before it.
let started = 0;
let applied = 0;

/** Makes the checks already on their way out of date: the account changed after they asked. */
function supersede(): void {
	started += 1;
	applied = started;
	inFlight = undefined;
}

function answerOf(me: MeResponse): AccountState {
	if (me.user === null) return SIGNED_OUT;
	return {
		status: "signed-in",
		user: me.user,
		storage: me.storage ?? null,
		recoveryCodesLeft: me.recoveryCodesLeft ?? 0,
	};
}

function failureOf(error: unknown): AccountState {
	const answered = error instanceof ApiError && error.status !== 0 && error.status < 500;
	return answered && error.code !== "UNAVAILABLE"
		? SIGNED_OUT
		: { ...SIGNED_OUT, status: "unavailable" };
}

/** Asks who is signed in. An answer that arrives after a newer one, or after a change, is dropped. */
async function check(): Promise<void> {
	started += 1;
	const number = started;
	const next = await apiJson<MeResponse>("GET", "/me").then(answerOf, failureOf);
	if (number < applied) return;
	applied = number;
	setState(next);
}

/** Checks the account again, as after anything that may have changed it. */
function refresh(): Promise<void> {
	const checking = check().finally(() => {
		if (inFlight === checking) inFlight = undefined;
	});
	inFlight = checking;
	firstCheck ??= checking;
	return checking;
}

/** Brings the state up to date for a page that opens, sharing a check that is already on its way. */
function sync(): Promise<void> {
	return inFlight ?? refresh();
}

/** The signed-in user, once the page's first account check has answered. */
async function currentUser(): Promise<User | null> {
	await (firstCheck ?? refresh());
	// A change to the account drops the first check's answer; the check that followed has it.
	if (state().status === "loading") await inFlight;
	return state().user;
}

export const UPDATED_MESSAGE = "Suite has been updated. Reload the page and try again.";

/** A deploy removes the previous build's chunks, so a tab opened before it cannot load them. */
function loadWebAuthn() {
	return import("@simplewebauthn/browser").catch(() => {
		throw new Error(UPDATED_MESSAGE);
	});
}

/**
 * Asks the server for a passkey challenge while the WebAuthn helpers load, so only the passkey
 * flows download them.
 */
async function startPasskey(path: string, body: unknown = {}) {
	const [started, webauthn] = await Promise.all([
		apiJson<{ challengeId: string; options: never }>("POST", path, body),
		loadWebAuthn(),
	]);
	return { started, webauthn };
}

/** Creates an account with a new passkey. Returns the recovery codes to show once. */
async function signUp(displayName: string): Promise<string[]> {
	const { started, webauthn } = await startPasskey("/auth/register/options", { displayName });
	const response = await webauthn.startRegistration({ optionsJSON: started.options });
	const done = await apiJson<{ recoveryCodes: string[] }>("POST", "/auth/register/verify", {
		challengeId: started.challengeId,
		response,
	});
	supersede();
	await refresh();
	return done.recoveryCodes;
}

async function signIn(): Promise<void> {
	const { started, webauthn } = await startPasskey("/auth/login/options");
	const response = await webauthn.startAuthentication({ optionsJSON: started.options });
	await apiJson("POST", "/auth/login/verify", { challengeId: started.challengeId, response });
	supersede();
	await refresh();
}

async function recover(code: string): Promise<void> {
	await apiJson("POST", "/auth/recover", { code });
	supersede();
	await refresh();
}

async function signOut(): Promise<void> {
	await apiJson("POST", "/auth/logout", {});
	supersede();
	setState(SIGNED_OUT);
}

async function addPasskey(): Promise<void> {
	const { started, webauthn } = await startPasskey("/passkeys/options");
	const response = await webauthn.startRegistration({ optionsJSON: started.options });
	await apiJson("POST", "/passkeys/verify", { challengeId: started.challengeId, response });
}

const passkeys = () => apiJson<PasskeyInfo[]>("GET", "/passkeys");

async function removePasskey(id: string): Promise<void> {
	await apiJson("DELETE", `/passkeys/${encodeURIComponent(id)}`);
}

async function newRecoveryCodes(): Promise<string[]> {
	const done = await apiJson<{ recoveryCodes: string[] }>("POST", "/recovery-codes", {});
	supersede();
	await refresh();
	return done.recoveryCodes;
}

export const account = {
	state,
	refresh,
	sync,
	currentUser,
	signUp,
	signIn,
	recover,
	signOut,
	addPasskey,
	passkeys,
	removePasskey,
	newRecoveryCodes,
};
