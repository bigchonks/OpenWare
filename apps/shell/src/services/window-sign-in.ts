import { createRoot, createSignal } from "solid-js";
import { account } from "./account.ts";
import { ApiError } from "./api.ts";
import {
	type DesktopWindow,
	desktopWindow,
	inOpenwareApp,
	programWindow,
} from "./desktop-window.ts";
import { modalState } from "./modal.ts";
import { askProgram, program } from "./window-program.ts";

/**
 * Signing in from a desktop window. The window cannot sign in itself: Google refuses a window
 * that is no browser. So the page makes a secret, asks the
 * program to open the website's /account/app page in the system browser, and waits for the
 * program to hand over the code the browser came back with. The page then trades the code and
 * the secret for a session, through the program. The secret never leaves the page. The Openware
 * app makes and keeps its session itself, and only tells the page how the sign-in ended.
 */
export const SIGN_IN_EVENT = "openware-window-sign-in";

const MOST_CODE = 512;

export type WindowSignInStatus =
	| { step: "waiting" }
	| { step: "finishing" }
	| { step: "failed"; message: string };

interface Secrets {
	verifier: string;
	challenge: string;
}

const MESSAGES = {
	timeout: "The sign-in took too long. Try again.",
	failed: "The sign-in did not come back from your browser. Try again.",
	expired: "That sign-in no longer works. Try again.",
	offline: "Openware could not be reached. Check your connection and try again.",
};

const hex = (bytes: Uint8Array) =>
	[...bytes].map((byte) => byte.toString(16).padStart(2, "0")).join("");

/** A secret of 32 random bytes as hex, and the SHA-256 of that text, which the browser carries. */
export async function makeSecrets(): Promise<Secrets> {
	const verifier = hex(crypto.getRandomValues(new Uint8Array(32)));
	const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier));
	return { verifier, challenge: hex(new Uint8Array(digest)) };
}

/**
 * The address on the website `site` that the program completes with its port, state and device,
 * and opens in the browser.
 */
export function signInAddress(site: string, shown: DesktopWindow, challenge: string): string {
	return `${site}/account/app?${new URLSearchParams({ challenge, app: shown.app })}`;
}

type Answer = { code: string } | { done: true } | { error: "cancelled" | "timeout" | "failed" };

/** What the program handed over, when it is one of the answers it gives. */
export function readAnswer(detail: unknown): Answer | null {
	if (typeof detail !== "object" || detail === null) return null;
	const { code, done, error } = detail as { code?: unknown; done?: unknown; error?: unknown };
	if (done === true) return { done };
	if (typeof code === "string" && code !== "" && code.length <= MOST_CODE) return { code };
	if (error === "cancelled" || error === "timeout" || error === "failed") return { error };
	return null;
}

function failureText(failure: unknown): string {
	if (!(failure instanceof ApiError)) return MESSAGES.offline;
	if (failure.code === "CODE_EXPIRED") return MESSAGES.expired;
	if (failure.status === 0 || failure.code === "UNAVAILABLE") return MESSAGES.offline;
	return failure.message;
}

// Secrets made ahead, so a press opens the browser at once: an engine may refuse a window that
// is asked for after a wait.
let spare: Secrets | null = null;

function stock(): void {
	if (spare !== null) return;
	void makeSecrets().then(
		(made) => {
			spare ??= made;
		},
		() => {},
	);
}

/**
 * Ends a sign-in that went well in the browser: trades its code for a session, unless the program
 * made one itself. Answers why that failed, or null when it did not.
 */
async function finished(
	answer: { code: string } | { done: true },
	verifier: string,
): Promise<string | null> {
	try {
		if ("done" in answer) await account.sessionChanged();
		else await account.signInWithAppCode(answer.code, verifier);
		return null;
	} catch (failure) {
		return failureText(failure);
	}
}

/** Runs `work` while `onAnswer` hears how the program says the sign-in ended. */
async function listening<T>(
	onAnswer: (event: Event) => Promise<void>,
	work: () => Promise<T>,
): Promise<T> {
	const listener = (event: Event) => void onAnswer(event);
	window.addEventListener(SIGN_IN_EVENT, listener);
	try {
		return await work();
	} finally {
		window.removeEventListener(SIGN_IN_EVENT, listener);
	}
}

/** Tells the Openware app's program something that needs no answer. */
const tell = (path: string): void => void askProgram("POST", path).catch(() => {});

export const windowSignIn = createRoot(() => {
	const [status, setStatus] = createSignal<WindowSignInStatus>({ step: "waiting" });
	const request = { kind: "window-sign-in" } as const;
	const fail = (message: string) => setStatus({ step: "failed", message });
	let shown: DesktopWindow | null = null;
	let secrets: Secrets | null = null;
	let running = false;

	function ask(): void {
		const site = program.site();
		if (inOpenwareApp()) tell("/sign-in/again");
		else if (shown !== null && secrets !== null && site !== null)
			window.open(signInAddress(site, shown, secrets.challenge));
	}

	function open(made: Secrets): void {
		// A sign-in that was closed meanwhile opens no browser.
		if (!modalState.pending(request)) return;
		secrets = made;
		ask();
		stock();
	}

	/**
	 * Starts a sign-in with secrets of its own, so an answer to an earlier one is worth nothing.
	 * With secrets in stock the browser opens before this returns, inside the press that asked.
	 */
	function begin(): void {
		secrets = null;
		setStatus({ step: "waiting" });
		if (inOpenwareApp()) {
			askProgram("POST", "/sign-in").catch(() => fail(MESSAGES.failed));
			return;
		}
		const ready = spare;
		spare = null;
		if (ready !== null) open(ready);
		else makeSecrets().then(open, () => fail(MESSAGES.failed));
	}

	async function onAnswer(event: Event): Promise<void> {
		const answer = readAnswer((event as CustomEvent<unknown>).detail);
		const held = secrets;
		// An answer counts only while the dialog is still asked for and waits for one.
		if (answer === null || status().step !== "waiting" || !modalState.pending(request)) return;
		if ("error" in answer) {
			if (answer.error === "cancelled") modalState.cancel(request);
			else fail(MESSAGES[answer.error]);
			return;
		}
		if ("code" in answer && held === null) return;
		setStatus({ step: "finishing" });
		const problem = await finished(answer, held?.verifier ?? "");
		if (problem === null) modalState.close(true, request);
		else if (secrets === held) fail(problem);
	}

	if (desktopWindow() !== null) stock();

	return {
		status,
		request,
		/**
		 * Signs the desktop window in through the system browser, with a dialog over the app while
		 * the browser is away. Answers whether somebody is signed in afterwards.
		 */
		async start(): Promise<boolean> {
			shown = programWindow();
			// A window that belongs to no website has no account to sign in to.
			if (shown === null || program.site() === null || running)
				return account.state().status === "signed-in";
			running = true;
			const answered = modalState.open(request);
			try {
				return await listening(onAnswer, () => {
					begin();
					return answered;
				});
			} finally {
				if (inOpenwareApp()) tell("/sign-in/cancel");
				secrets = null;
				running = false;
			}
		},
		/** Opens the browser again for the sign-in that waits, or starts a new one after a failure. */
		again(): void {
			if (status().step === "waiting") ask();
			else if (status().step === "failed") begin();
		},
	};
});

/**
 * A desktop window runs without a connection, and its account lives on the website. An account
 * that could not be asked for is asked for again when a connection may be back: the system says
 * so, or the person returns to the window. Returns what stops the watch. A browser has none.
 */
export function watchConnection(): () => void {
	if (programWindow() === null) return () => {};
	const again = () => {
		if (account.state().status === "unavailable") void account.sync();
	};
	window.addEventListener("online", again);
	window.addEventListener("focus", again);
	return () => {
		window.removeEventListener("online", again);
		window.removeEventListener("focus", again);
	};
}
