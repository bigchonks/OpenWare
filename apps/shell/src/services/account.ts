import type { Credits } from "@openware/platform/credits";
import type { User } from "@openware/tool-sdk";
import { createMemo, createRoot, createSignal } from "solid-js";
import { ApiError, apiJson, onSignedOut } from "./api.ts";

interface AccountState {
	status: "loading" | "signed-out" | "signed-in" | "unavailable";
	user: User | null;
	storage: { used: number; limit: number } | null;
	/** The credits left for AI features this month. */
	credits: Credits | null;
	/** The account's verified address, once signed in. */
	email: string | null;
	hasPassword: boolean;
	/** The address of the Google account that signs in to this one, if any. */
	google: string | null;
}

/** The ways to sign in that the accounts service is set up for. */
export interface SignInMethods {
	email: boolean;
	google: boolean;
}

interface MeResponse {
	user: User | null;
	methods?: SignInMethods;
	assistant?: boolean;
	live?: boolean;
	agents?: boolean;
	storage?: { used: number; limit: number };
	credits?: Credits;
	email?: string | null;
	hasPassword?: boolean;
	google?: string | null;
}

const SIGNED_OUT: AccountState = {
	status: "signed-out",
	user: null,
	storage: null,
	credits: null,
	email: null,
	hasPassword: false,
	google: null,
};

const [state, setState] = createRoot(() =>
	createSignal<AccountState>({ ...SIGNED_OUT, status: "loading" }),
);
/** Who is signed in. It changes with that alone, while `state` is new after every check. */
const who = createRoot(() =>
	createMemo(() => ({ status: state().status, id: state().user?.id }), undefined, {
		equals: (a, b) => a.status === b.status && a.id === b.id,
	}),
);
const [methods, setMethods] = createRoot(() =>
	createSignal<SignInMethods>({ email: false, google: false }),
);
/** Whether the owner has switched the assistant on; undefined until the service has said. */
const [assistantOn, setAssistantOn] = createRoot(() => createSignal<boolean | undefined>());
/** Whether people can work on a document together here. */
const [liveOn, setLiveOn] = createRoot(() => createSignal(false));
/** Whether people can let their own AI apps in here. */
const [agentsOn, setAgentsOn] = createRoot(() => createSignal(false));
/** Why the last sign-in with Google ended without one, for the page that started it. */
const [googleFailure, setGoogleFailure] = createRoot(() =>
	createSignal<{ message: string } | null>(null),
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

const CHANGED_KEY = "openware.account.changed";
const GOOGLE_FAILED_KEY = "openware.account.google-failed";

/**
 * Tells the shell's other tabs that this one signed in or out. They hear it as a storage event,
 * which a tab never gets for its own writes. The value is only a time.
 */
function announce(): void {
	try {
		localStorage.setItem(CHANGED_KEY, String(Date.now()));
	} catch {
		// Storage can be turned off; the other tabs then find out on their next request.
	}
}

function answerOf(me: MeResponse): AccountState {
	if (me.methods !== undefined) setMethods(me.methods);
	setAssistantOn(me.assistant ?? false);
	setLiveOn(me.live ?? false);
	setAgentsOn(me.agents ?? false);
	if (me.user === null) return SIGNED_OUT;
	return {
		status: "signed-in",
		user: me.user,
		storage: me.storage ?? null,
		credits: me.credits ?? null,
		email: me.email ?? null,
		hasPassword: me.hasPassword ?? false,
		google: me.google ?? null,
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

if (typeof window !== "undefined") {
	window.addEventListener("storage", (event) => {
		if (event.key === GOOGLE_FAILED_KEY && event.newValue !== null)
			setGoogleFailure({ message: event.newValue.replace(/^\d+ /, "") });
		if (event.key !== CHANGED_KEY) return;
		supersede();
		void refresh();
	});
}

// A session that ended elsewhere, or ran out, shows as signed out as soon as a request finds out.
onSignedOut(() => {
	if (state().status !== "signed-in") return;
	supersede();
	setState(SIGNED_OUT);
});

/** Shows the account that a sign-in or sign-up just started a session for, in every tab. */
async function sessionChanged(): Promise<void> {
	supersede();
	announce();
	await refresh();
}

/**
 * Signs a desktop window in with the code its sign-in in the browser gave it, and the secret the
 * window made for that sign-in.
 */
async function signInWithAppCode(code: string, verifier: string): Promise<void> {
	await apiJson("POST", "/auth/app/session", { code, verifier });
	await sessionChanged();
}

interface CodeSent {
	codeId: string;
}

/** Starts a sign-up with an address and a password. Returns the id of the code that was emailed. */
async function signUpWithEmail(details: {
	displayName: string;
	email: string;
	password: string;
}): Promise<string> {
	return (await apiJson<CodeSent>("POST", "/auth/email/sign-up", details)).codeId;
}

/** Creates the account a sign-up waits for, with the code from the email. */
async function verifySignUp(codeId: string, code: string): Promise<void> {
	await apiJson("POST", "/auth/email/verify", { codeId, code });
	await sessionChanged();
}

async function signInWithPassword(email: string, password: string): Promise<void> {
	await apiJson("POST", "/auth/password/login", { email, password });
	await sessionChanged();
}

/** Emails a code that sets a new password. Returns the code's id. */
async function requestPasswordReset(email: string): Promise<string> {
	return (await apiJson<CodeSent>("POST", "/auth/password/reset", { email })).codeId;
}

async function resetPassword(codeId: string, code: string, password: string): Promise<void> {
	await apiJson("POST", "/auth/password/reset/verify", { codeId, code, password });
	await sessionChanged();
}

/** Sets the account's password. An account that has one gives it as `current`. */
async function setPassword(password: string, current?: string): Promise<void> {
	await apiJson(
		"PUT",
		"/account/password",
		current === undefined ? { password } : { password, current },
	);
	supersede();
	await refresh();
}

/** Emails a code to the address the account wants. An account with a password gives it. */
async function requestEmail(email: string, password?: string): Promise<string> {
	const body = password === undefined ? { email } : { email, password };
	return (await apiJson<CodeSent>("POST", "/account/email", body)).codeId;
}

async function verifyEmail(codeId: string, code: string): Promise<void> {
	await apiJson("POST", "/account/email/verify", { codeId, code });
	supersede();
	await refresh();
}

/**
 * Starts a sign-in with Google in a window of its own, so this page and an open app stay as they
 * are. The window ends on the shell's /auth/complete page, which tells this one how it went
 * through storage: nothing else connects the two once the window has been to Google. A browser
 * that opens no window sends this page to Google instead, and back to where it was.
 */
function startGoogle(intent: "sign-in" | "connect" = "sign-in"): void {
	setGoogleFailure(null);
	const query = new URLSearchParams({ intent, return: `${location.pathname}${location.search}` });
	const address = (mode: string) => `/api/auth/google/start?${query}&mode=${mode}`;
	const left = Math.max(0, window.screenX + (window.outerWidth - 500) / 2);
	const top = Math.max(0, window.screenY + (window.outerHeight - 680) / 2);
	const opened = window.open(
		address("popup"),
		"openware-google",
		`popup,width=500,height=680,left=${left},top=${top}`,
	);
	if (opened === null) location.assign(address("redirect"));
}

/**
 * Ends a sign-in with Google, on the page its window lands on: tells the other tabs that the
 * account changed, or why it did not.
 */
function finishGoogle(failure: string | null): void {
	if (failure === null) {
		announce();
		return;
	}
	try {
		localStorage.setItem(GOOGLE_FAILED_KEY, `${Date.now()} ${failure}`);
	} catch {
		// Without storage the page that started the sign-in shows nothing; the user can try again.
	}
}

async function disconnectGoogle(): Promise<void> {
	await apiJson("DELETE", "/account/google");
	supersede();
	await refresh();
}

async function signOut(): Promise<void> {
	await apiJson("POST", "/auth/logout", {});
	supersede();
	announce();
	setState(SIGNED_OUT);
}

/** Deletes the account, confirmed with its password, or with its address when it has none. */
async function deleteAccount(confirm: { password: string } | { email: string }): Promise<void> {
	await apiJson("DELETE", "/account", confirm);
	supersede();
	announce();
	setState(SIGNED_OUT);
}

/** Shows the credits an AI feature left, without asking the service again. */
function setCredits(credits: Credits): void {
	setState((now) => (now.status === "signed-in" ? { ...now, credits } : now));
}

export const account = {
	state,
	who,
	methods,
	assistantOn,
	liveOn,
	agentsOn,
	googleFailure,
	refresh,
	sync,
	currentUser,
	sessionChanged,
	signInWithAppCode,
	signUpWithEmail,
	verifySignUp,
	signInWithPassword,
	requestPasswordReset,
	resetPassword,
	setPassword,
	requestEmail,
	verifyEmail,
	startGoogle,
	finishGoogle,
	disconnectGoogle,
	signOut,
	deleteAccount,
	setCredits,
};
