import { beforeAll, describe, expect, it } from "vitest";
import { deviceName } from "../src/app-auth.ts";
import { sha256Hex } from "../src/crypto.ts";
import { handleAccounts } from "../src/handler.ts";
import { SESSION_COOKIE } from "../src/http.ts";
import { APP_SESSIONS } from "../src/store.ts";
import { Browser, ORIGIN, STAGING, type TestApi, testApi } from "./api.ts";

let api: TestApi;
let count = 0;

beforeAll(async () => {
	api = await testApi();
});

/** A verifier no other test uses: 64 hex characters, as the Openware app makes them. */
const newVerifier = () => (++count).toString(16).padStart(64, "0");

/** The Openware app: no browser, so no Origin and no cookie. `path` may name another shell whole. */
function app(method: string, path: string, body?: unknown, token?: string) {
	const headers: Record<string, string> = {};
	if (body !== undefined) headers["Content-Type"] = "application/json";
	if (token !== undefined) headers.Authorization = `Bearer ${token}`;
	const init: RequestInit = { method, headers };
	if (body !== undefined) init.body = JSON.stringify(body);
	const url = path.startsWith("http") ? path : `${ORIGIN}${path}`;
	return handleAccounts(new Request(url, init), api.context);
}

async function signedUp(name = "Ada"): Promise<Browser> {
	const browser = new Browser(api);
	expect((await browser.signUp(name)).status).toBe(200);
	return browser;
}

/** The user approves in the browser. Returns the code the browser carries back to the app. */
async function approved(browser: Browser, verifier: string, device = "Ada's PC"): Promise<string> {
	const challenge = await sha256Hex(verifier);
	const response = await browser.request("POST", "/api/auth/app/approve", { challenge, device });
	expect(response.status).toBe(200);
	return (await response.json()).code;
}

/** Signs the Openware app in for the browser's user. Returns the app's token. */
async function appSignedIn(browser: Browser, device = "Ada's PC"): Promise<string> {
	const verifier = newVerifier();
	const exchanged = await app("POST", "/api/auth/app/token", {
		code: await approved(browser, verifier, device),
		verifier,
	});
	expect(exchanged.status).toBe(200);
	return (await exchanged.json()).token;
}

describe("signing the Openware app in", () => {
	it("gives the app a session of its own once the user approved it in the browser", async () => {
		const browser = await signedUp("Ada");
		const verifier = newVerifier();
		const code = await approved(browser, verifier);
		const exchanged = await app("POST", "/api/auth/app/token", { code, verifier });
		expect(exchanged.status).toBe(200);
		const { token, user } = await exchanged.json();
		expect(user).toMatchObject({ displayName: "Ada", plan: "free" });

		const account = await app("GET", "/api/app/account", undefined, token);
		expect(account.status).toBe(200);
		expect(await account.json()).toEqual({ user, email: expect.stringContaining("@") });
		const staging = await app("GET", `${STAGING}/api/app/account`, undefined, token);
		expect(staging.status, "one account service answers every shell").toBe(200);

		const again = await app("POST", "/api/auth/app/token", { code, verifier });
		expect(again.status, "a code works once").toBe(400);
		expect((await again.json()).error.code).toBe("CODE_EXPIRED");
	});

	it("needs the verifier the sign-in was started with, and a wrong one uses the code up", async () => {
		const browser = await signedUp();
		const verifier = newVerifier();
		const code = await approved(browser, verifier);
		for (const wrong of [newVerifier(), "not-hex", verifier.toUpperCase()]) {
			const refused = await app("POST", "/api/auth/app/token", { code, verifier: wrong });
			expect(refused.status, wrong).toBe(400);
		}
		expect((await app("POST", "/api/auth/app/token", { code, verifier })).status).toBe(400);
	});

	it("refuses a code after two minutes", async () => {
		const browser = await signedUp();
		const verifier = newVerifier();
		const code = await approved(browser, verifier);
		await api.sql`UPDATE app_sign_ins SET expires_at = now() - interval '1 second'`;
		expect((await app("POST", "/api/auth/app/token", { code, verifier })).status).toBe(400);
	});

	it("is approved only by a signed-in browser on the shell, for a challenge an app made", async () => {
		const challenge = await sha256Hex(newVerifier());
		const visitor = new Browser(api);
		const signedOut = await visitor.request("POST", "/api/auth/app/approve", {
			challenge,
			device: "PC",
		});
		expect(signedOut.status).toBe(401);

		const browser = await signedUp();
		const elsewhere = await browser.request(
			"POST",
			"/api/auth/app/approve",
			{ challenge, device: "PC" },
			{ Origin: "https://evil.example" },
		);
		expect(elsewhere.status).toBe(403);
		for (const bad of ["", "abc", challenge.toUpperCase(), `${challenge}0`]) {
			const refused = await browser.request("POST", "/api/auth/app/approve", {
				challenge: bad,
				device: "PC",
			});
			expect(refused.status, bad).toBe(400);
		}
		const unnamed = await browser.request("POST", "/api/auth/app/approve", { challenge });
		expect(unnamed.status).toBe(400);
	});

	it("keeps a computer's name to one line of 64 characters", () => {
		expect(deviceName("  Ada's\tPC\n")).toBe("Ada's PC");
		expect(deviceName("a\u0000b‮c")).toBe("a b c");
		expect([...deviceName("é".repeat(80))]).toHaveLength(64);
		expect(deviceName(" \n ")).toBe("Computer");
		expect(() => deviceName(7)).toThrow("Name the device");
	});
});

async function sessionIds(browser: Browser): Promise<string[]> {
	const { sessions } = await browser.json("GET", "/api/app-sessions");
	return sessions.map((session: { id: string }) => session.id);
}

describe("an app's session", () => {
	it("does what a browser's does for the window that the program shows", async () => {
		const browser = await signedUp("Ada");
		const token = await appSignedIn(browser);
		const windowed = (method: string, path: string, body?: unknown) =>
			new Browser(api).request(method, path, body, { Authorization: `Bearer ${token}` });
		const me = await windowed("GET", "/api/me");
		expect(me.headers.getSetCookie()).toEqual([]);
		expect(await me.json()).toMatchObject({ user: { displayName: "Ada" }, credits: { left: 500 } });
		expect((await windowed("GET", "/api/files")).status).toBe(200);
		const id = crypto.randomUUID();
		const saved = { tool: "press", title: "Letter", state: { paragraphs: [] } };
		expect((await windowed("PUT", `/api/work-sessions/${id}`, saved)).status).toBe(201);
		expect((await browser.json("GET", "/api/work-sessions"))[0]).toMatchObject({ id });

		// A page of another site is refused with it as without.
		const foreign = await new Browser(api, "https://evil.example").request(
			"DELETE",
			`/api/work-sessions/${id}`,
			undefined,
			{ Authorization: `Bearer ${token}` },
		);
		expect(foreign.status).toBe(403);

		await browser.request("DELETE", `/api/app-sessions/${(await sessionIds(browser))[0]}`);
		expect((await (await windowed("GET", "/api/me")).json()).user).toBeNull();
		expect((await windowed("GET", "/api/files")).status).toBe(401);
	});

	it("counts only as the program carries it, and a browser's only as a cookie", async () => {
		const browser = await signedUp();
		const token = await appSignedIn(browser);
		const asCookie = await handleAccounts(
			new Request(`${ORIGIN}/api/me`, { headers: { Cookie: `${SESSION_COOKIE}=${token}` } }),
			api.context,
		);
		expect((await asCookie.json()).user).toBeNull();

		const cookieToken = browser.cookie.split("=")[1] ?? "";
		expect(cookieToken).not.toBe("");
		const files = await handleAccounts(
			new Request(`${ORIGIN}/api/files`, { headers: { Authorization: `Bearer ${cookieToken}` } }),
			api.context,
		);
		expect(files.status).toBe(401);
		expect((await app("GET", "/api/app/account", undefined, cookieToken)).status).toBe(401);
		expect((await app("POST", "/api/app/sign-out", undefined, cookieToken)).status).toBe(401);
		expect((await browser.json("GET", "/api/me")).user).not.toBeNull();
	});

	it("ends when the app signs out, and only that one", async () => {
		const browser = await signedUp();
		const laptop = await appSignedIn(browser, "Laptop");
		const desktop = await appSignedIn(browser, "Desktop");
		expect((await app("POST", "/api/app/sign-out", undefined, laptop)).status).toBe(204);
		expect((await app("GET", "/api/app/account", undefined, laptop)).status).toBe(401);
		expect((await app("POST", "/api/app/sign-out", undefined, laptop)).status).toBe(401);
		expect((await app("GET", "/api/app/account", undefined, desktop)).status).toBe(200);
		expect((await browser.json("GET", "/api/me")).user).not.toBeNull();
	});

	it("gets its full length back when the app asks who is signed in", async () => {
		const browser = await signedUp();
		const token = await appSignedIn(browser);
		await api.sql`
			UPDATE sessions SET expires_at = now() + interval '2 days'
			WHERE token_hash = ${await sha256Hex(token)}`;
		expect((await app("GET", "/api/app/account", undefined, token)).status).toBe(200);
		const [row] = await api.sql`
			SELECT expires_at > now() + interval '29 days' AS renewed FROM sessions
			WHERE token_hash = ${await sha256Hex(token)}`;
		expect(row?.renewed).toBe(true);

		await api.sql`
			UPDATE sessions SET expires_at = now() - interval '1 second'
			WHERE token_hash = ${await sha256Hex(token)}`;
		expect((await app("GET", "/api/app/account", undefined, token)).status).toBe(401);
	});

	it("needs a well-formed bearer token", async () => {
		for (const header of ["", "Bearer", "Bearer a b", "Basic abc", `Bearer ${"a".repeat(200)}`]) {
			const response = await handleAccounts(
				new Request(`${ORIGIN}/api/app/account`, { headers: { Authorization: header } }),
				api.context,
			);
			expect(response.status, header).toBe(401);
		}
	});
});

describe("the account's list of app sessions", () => {
	it("names each computer, newest first, and signs one out", async () => {
		const browser = await signedUp();
		const laptop = await appSignedIn(browser, "Laptop");
		await api.sql`
			UPDATE sessions SET created_at = now() - interval '1 hour'
			WHERE token_hash = ${await sha256Hex(laptop)}`;
		const desktop = await appSignedIn(browser, "Desktop");
		const { sessions } = await browser.json("GET", "/api/app-sessions");
		expect(sessions.map((session: { device: string }) => session.device)).toEqual([
			"Desktop",
			"Laptop",
		]);
		expect(Object.keys(sessions[0]).sort()).toEqual(["createdAt", "device", "id"]);
		expect(Number.isNaN(Date.parse(sessions[0].createdAt))).toBe(false);

		const stranger = await signedUp("Eve");
		expect((await stranger.json("GET", "/api/app-sessions")).sessions).toEqual([]);
		const theirs = await stranger.request("DELETE", `/api/app-sessions/${sessions[0].id}`);
		expect(theirs.status, "another account's session").toBe(404);
		expect((await browser.request("DELETE", "/api/app-sessions/not-an-id")).status).toBe(404);

		expect((await browser.request("DELETE", `/api/app-sessions/${sessions[0].id}`)).status).toBe(
			204,
		);
		expect((await app("GET", "/api/app/account", undefined, desktop)).status).toBe(401);
		expect((await app("GET", "/api/app/account", undefined, laptop)).status).toBe(200);
		expect((await browser.json("GET", "/api/app-sessions")).sessions).toHaveLength(1);
	});

	it("keeps the newest sessions of an account and ends the oldest beyond them", async () => {
		const browser = await signedUp();
		const first = await appSignedIn(browser, "First");
		await api.sql`
			UPDATE sessions SET created_at = now() - interval '1 day'
			WHERE token_hash = ${await sha256Hex(first)}`;
		for (let index = 0; index < APP_SESSIONS; index++) await appSignedIn(browser, `PC ${index}`);
		const { sessions } = await browser.json("GET", "/api/app-sessions");
		expect(sessions).toHaveLength(APP_SESSIONS);
		expect((await app("GET", "/api/app/account", undefined, first)).status).toBe(401);
		expect((await browser.json("GET", "/api/me")).user).not.toBeNull();
	});

	it("ends with the account's other sessions when the password changes", async () => {
		const browser = new Browser(api);
		const email = `app-${++count}@example.com`;
		expect((await browser.signUpWithEmail(email, "correct horse battery")).status).toBe(200);
		const token = await appSignedIn(browser);
		const changed = await browser.request("PUT", "/api/account/password", {
			current: "correct horse battery",
			password: "another horse battery",
		});
		expect(changed.status).toBe(204);
		expect((await app("GET", "/api/app/account", undefined, token)).status).toBe(401);
	});
});

/** The user approves the desktop window of the app `id`. Returns the code for the window. */
async function approvedWindow(browser: Browser, verifier: string, id = "pdf-toolkit") {
	const response = await browser.request("POST", "/api/auth/app/approve", {
		challenge: await sha256Hex(verifier),
		device: "Ada's PC",
		app: id,
	});
	expect(response.status).toBe(200);
	return (await response.json()).code as string;
}

describe("signing a desktop window in", () => {
	it("gives the window a browser's session once the user approved it in their browser", async () => {
		const browser = await signedUp("Ada");
		const verifier = newVerifier();
		const code = await approvedWindow(browser, verifier);
		const desktop = new Browser(api);
		const started = await desktop.request("POST", "/api/auth/app/session", { code, verifier });
		expect(started.status).toBe(200);
		expect((await started.json()).user.displayName).toBe("Ada");
		expect(desktop.cookie).toContain(SESSION_COOKIE);
		expect((await desktop.json("GET", "/api/me")).user.displayName).toBe("Ada");
		expect((await desktop.request("GET", "/api/files")).status).toBe(200);

		const again = await new Browser(api).request("POST", "/api/auth/app/session", {
			code,
			verifier,
		});
		expect(again.status).toBe(400);
		expect((await again.json()).error.code).toBe("CODE_EXPIRED");
		// A window is a browser, so it is not among the computers the Openware app is signed in on.
		expect((await browser.json("GET", "/api/app-sessions")).sessions).toHaveLength(0);
	});

	it("keeps a window's code from the Openware app and the Openware app's code from a window", async () => {
		const browser = await signedUp();
		const verifier = newVerifier();
		const forWindow = await approvedWindow(browser, verifier);
		const asApp = await app("POST", "/api/auth/app/token", { code: forWindow, verifier });
		expect(asApp.status).toBe(400);
		const desktop = new Browser(api);
		const late = await desktop.request("POST", "/api/auth/app/session", {
			code: forWindow,
			verifier,
		});
		expect(late.status, "the refused try used the code up").toBe(400);

		const other = newVerifier();
		const forApp = await approved(browser, other);
		const asWindow = await desktop.request("POST", "/api/auth/app/session", {
			code: forApp,
			verifier: other,
		});
		expect(asWindow.status).toBe(400);
		expect(desktop.cookie).toBe("");
	});

	it("refuses another verifier, another site's page and a name that is no app", async () => {
		const browser = await signedUp();
		const verifier = newVerifier();
		const wrong = await new Browser(api).request("POST", "/api/auth/app/session", {
			code: await approvedWindow(browser, verifier),
			verifier: newVerifier(),
		});
		expect(wrong.status).toBe(400);

		const next = newVerifier();
		const code = await approvedWindow(browser, next);
		const foreign = await new Browser(api).request(
			"POST",
			"/api/auth/app/session",
			{ code, verifier: next },
			{ Origin: "https://elsewhere.example" },
		);
		expect(foreign.status).toBe(403);
		expect((await app("POST", "/api/auth/app/session", { code, verifier: next })).status).toBe(403);

		for (const name of ["", "PDF Toolkit", "../x", "a".repeat(41), 7]) {
			const refused = await browser.request("POST", "/api/auth/app/approve", {
				challenge: await sha256Hex(newVerifier()),
				device: "Ada's PC",
				app: name,
			});
			expect(refused.status, String(name)).toBe(400);
		}
	});

	it("replaces the session the window held before", async () => {
		const ada = await signedUp("Ada");
		const grace = await signedUp("Grace");
		const desktop = new Browser(api);
		for (const [browser, name] of [
			[ada, "Ada"],
			[grace, "Grace"],
		] as const) {
			const verifier = newVerifier();
			const code = await approvedWindow(browser, verifier);
			const held = desktop.cookie;
			const started = await desktop.request("POST", "/api/auth/app/session", { code, verifier });
			expect(started.status).toBe(200);
			expect((await desktop.json("GET", "/api/me")).user.displayName).toBe(name);
			if (held !== "") {
				const old = new Browser(api);
				old.cookie = held;
				expect((await old.json("GET", "/api/me")).user).toBeNull();
			}
		}
	});
});
