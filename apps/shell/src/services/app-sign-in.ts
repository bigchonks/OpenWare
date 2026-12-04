import { releases } from "../releases.ts";
import { apiJson } from "./api.ts";
import { isToolId } from "./desktop-window.ts";

/**
 * What the Openware app asks for when it opens /account/app in the browser, or the desktop window of
 * a browser app, which names its app.
 */
export interface AppSignInRequest {
	/** The SHA-256 of a secret only the app holds, as hex. */
	challenge: string;
	/** Where the app listens on this computer for the answer. */
	port: number;
	/** The app's own mark for this sign-in, handed back as it came. */
	state: string;
	/** The computer's name, as the app gave it. */
	device: string;
	/** The app whose desktop window asks. The Openware app names none. */
	app?: string;
}

/** What a sign-in at /account/app signs in, as a sentence names it at its start and inside it. */
export interface SignInTarget {
	atStart: string;
	inText: string;
}

const OPENWARE_APP: SignInTarget = { atStart: "The Openware app", inText: "the Openware app" };
const SOME_APP: SignInTarget = {
	atStart: "An Openware desktop app",
	inText: "an Openware desktop app",
};

/** The Openware app, or the app of the current release whose desktop window asks, by its name. */
export function signInTarget(app: string | null | undefined): SignInTarget {
	if (!isToolId(app)) return OPENWARE_APP;
	const name = releases.tools().find((tool) => tool.id === app)?.name;
	return name === undefined ? SOME_APP : { atStart: name, inText: name };
}

/** How a sign-in of the Openware app ended, as the page the app sends the browser to shows it. */
export type AppSignInOutcome = "done" | "cancelled" | "failed" | "return";

/** A computer on which the Openware app is signed in to the account. */
export interface AppSession {
	id: string;
	device: string;
	createdAt: string;
}

const CHALLENGE = /^[0-9a-f]{64}$/;
const STATE = /^[0-9a-f]{32}$/;
const PORT = /^[1-9][0-9]{3,4}$/;
const DEVICE_LENGTH = 64;
const controlCharacter = (text: string) =>
	[...text].some((character) => character < " " || character === "\u007f");

/** The request in a query string. Null when a part is missing or is not what the app sends. */
export function parseAppSignIn(search: string): AppSignInRequest | null {
	const params = new URLSearchParams(search);
	const challenge = params.get("challenge") ?? "";
	const state = params.get("state") ?? "";
	const port = params.get("port") ?? "";
	const device = (params.get("device") ?? "").trim();
	const app = params.get("app");
	const valid =
		(app === null || isToolId(app)) &&
		CHALLENGE.test(challenge) &&
		STATE.test(state) &&
		PORT.test(port) &&
		Number(port) >= 1024 &&
		Number(port) <= 65535 &&
		device !== "" &&
		device.length <= DEVICE_LENGTH &&
		!controlCharacter(device);
	if (!valid) return null;
	return { challenge, port: Number(port), state, device, ...(app === null ? {} : { app }) };
}

/** The address of the app's listener on this computer, with the page's answer for it. */
export function appAddress(
	request: AppSignInRequest,
	answer: { code: string } | { error: "cancelled" },
): string {
	const params = new URLSearchParams({ ...answer, state: request.state });
	return `http://127.0.0.1:${request.port}/?${params}`;
}

export const appSignIn = {
	/** Sends the browser to another address. A test puts its own function here. */
	leave(address: string): void {
		window.location.assign(address);
	},
	/** Lets the app that made the request sign in to this account. Returns the code for the app. */
	async approve(request: AppSignInRequest): Promise<string> {
		const body = {
			challenge: request.challenge,
			device: request.device,
			...(request.app === undefined ? {} : { app: request.app }),
		};
		return (await apiJson<{ code: string }>("POST", "/auth/app/approve", body)).code;
	},
	async sessions(): Promise<AppSession[]> {
		return (await apiJson<{ sessions: AppSession[] }>("GET", "/app-sessions")).sessions;
	},
	async signOut(id: string): Promise<void> {
		await apiJson("DELETE", `/app-sessions/${encodeURIComponent(id)}`);
	},
};
