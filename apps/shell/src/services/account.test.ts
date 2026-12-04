import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@simplewebauthn/browser", () => {
	throw new TypeError("Failed to fetch dynamically imported module");
});

afterEach(() => {
	vi.unstubAllGlobals();
});

it("asks for a reload when the passkey helpers of an older build cannot load", async () => {
	vi.stubGlobal(
		"fetch",
		vi.fn(async () => new Response(JSON.stringify({ challengeId: "c1", options: {} }))),
	);
	const { account, UPDATED_MESSAGE } = await import("./account.ts");
	await expect(account.signIn()).rejects.toThrow(UPDATED_MESSAGE);
});

const ADA = { id: "u", displayName: "Ada", plan: "free" };
const signedIn = () => Response.json({ user: ADA, storage: { used: 1, limit: 2 } });
const signedOut = () => Response.json({ user: null });

/** Answers each request when the test says so, in whatever order it likes. */
function stubApi() {
	const calls: { path: string; answer: (response: Response) => void }[] = [];
	vi.stubGlobal(
		"fetch",
		vi.fn((url: string) => {
			const { promise, resolve } = Promise.withResolvers<Response>();
			calls.push({ path: url, answer: resolve });
			return promise;
		}),
	);
	return calls;
}

/** A fresh copy of the module, since the account state lives for the whole page. */
async function freshAccount() {
	vi.resetModules();
	return (await import("./account.ts")).account;
}

describe("account checks", () => {
	let calls: ReturnType<typeof stubApi>;
	beforeEach(() => {
		calls = stubApi();
	});
	afterEach(() => {
		vi.unstubAllGlobals();
	});

	it("share one request between pages that open together, and ask again afterwards", async () => {
		const account = await freshAccount();
		const first = account.sync();
		const second = account.sync();
		expect(calls).toHaveLength(1);
		calls[0]?.answer(signedIn());
		await Promise.all([first, second]);
		expect(account.state().status).toBe("signed-in");

		const later = account.sync();
		expect(calls).toHaveLength(2);
		calls[1]?.answer(signedOut());
		await later;
		expect(account.state().status).toBe("signed-out");
	});

	it("always ask again on refresh, even while a check is on its way", async () => {
		const account = await freshAccount();
		const first = account.sync();
		const second = account.refresh();
		expect(calls).toHaveLength(2);
		calls[0]?.answer(signedOut());
		calls[1]?.answer(signedIn());
		await Promise.all([first, second]);
		expect(account.state().status).toBe("signed-in");
	});

	it("keep the newer answer when an older check answers last", async () => {
		const account = await freshAccount();
		const older = account.refresh();
		const newer = account.refresh();
		calls[1]?.answer(signedIn());
		await newer;
		expect(account.state().status).toBe("signed-in");
		calls[0]?.answer(signedOut());
		await older;
		expect(account.state()).toMatchObject({ status: "signed-in", user: ADA });
	});

	it("drop a check that asked before the user signed in with a recovery code", async () => {
		const account = await freshAccount();
		const slow = account.refresh();
		const recovering = account.recover("code");
		expect(calls.map((call) => call.path)).toEqual(["/api/me", "/api/auth/recover"]);
		calls[1]?.answer(new Response(null, { status: 204 }));
		await vi.waitFor(() => expect(calls).toHaveLength(3));
		calls[2]?.answer(signedIn());
		await recovering;
		calls[0]?.answer(signedOut());
		await slow;
		expect(account.state().status).toBe("signed-in");
	});

	it("drop a check that asked before the user signed out", async () => {
		const account = await freshAccount();
		const first = account.refresh();
		calls[0]?.answer(signedIn());
		await first;
		const slow = account.refresh();
		const leaving = account.signOut();
		calls[2]?.answer(new Response(null, { status: 204 }));
		await leaving;
		calls[1]?.answer(signedIn());
		await slow;
		expect(account.state()).toMatchObject({ status: "signed-out", user: null });
	});

	it("ask again when another tab signs in or out", async () => {
		const account = await freshAccount();
		const first = account.sync();
		calls[0]?.answer(signedOut());
		await first;
		const asked = calls.length;

		window.dispatchEvent(new StorageEvent("storage", { key: "openware.account.changed" }));
		expect(calls.length).toBeGreaterThan(asked);
		// Copies of the module that earlier tests loaded hear the event too.
		for (const call of calls.slice(asked)) call.answer(signedIn());
		await vi.waitFor(() => expect(account.state().status).toBe("signed-in"));

		window.dispatchEvent(new StorageEvent("storage", { key: "another.key" }));
		expect(calls.filter((call) => call.path === "/api/me")).toHaveLength(calls.length);
		expect(account.state().status).toBe("signed-in");
	});

	it("show signed out as soon as a request finds that the session ended", async () => {
		const account = await freshAccount();
		const first = account.sync();
		calls[0]?.answer(signedIn());
		await first;

		const passkeys = account.passkeys();
		calls[1]?.answer(
			Response.json({ error: { code: "SIGNED_OUT", message: "Sign in first" } }, { status: 401 }),
		);
		await expect(passkeys).rejects.toMatchObject({ code: "SIGNED_OUT" });
		expect(account.state()).toMatchObject({ status: "signed-out", user: null });
	});

	it("tell the other tabs when this one signs out", async () => {
		const account = await freshAccount();
		localStorage.removeItem("openware.account.changed");
		const leaving = account.signOut();
		calls[0]?.answer(new Response(null, { status: 204 }));
		await leaving;
		expect(Number(localStorage.getItem("openware.account.changed"))).toBeGreaterThan(0);
	});

	it("tell an app who is signed in from the check that followed a change", async () => {
		const account = await freshAccount();
		const first = account.sync();
		const recovering = account.recover("code");
		const user = account.currentUser();
		calls[1]?.answer(new Response(null, { status: 204 }));
		await vi.waitFor(() => expect(calls).toHaveLength(3));
		calls[0]?.answer(signedOut());
		await first;
		calls[2]?.answer(signedIn());
		await recovering;
		expect(await user).toEqual(ADA);
	});
});
