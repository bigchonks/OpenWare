import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

afterEach(() => {
	vi.unstubAllGlobals();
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

	it("drop a check that asked before the user signed in with a password", async () => {
		const account = await freshAccount();
		const slow = account.refresh();
		const signingIn = account.signInWithPassword("ada@example.com", "secret");
		expect(calls.map((call) => call.path)).toEqual(["/api/me", "/api/auth/password/login"]);
		calls[1]?.answer(new Response(null, { status: 204 }));
		await vi.waitFor(() => expect(calls).toHaveLength(3));
		calls[2]?.answer(signedIn());
		await signingIn;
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

		const changing = account.requestEmail("new@example.com");
		calls[1]?.answer(
			Response.json({ error: { code: "SIGNED_OUT", message: "Sign in first" } }, { status: 401 }),
		);
		await expect(changing).rejects.toMatchObject({ code: "SIGNED_OUT" });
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
		const signingIn = account.signInWithPassword("ada@example.com", "secret");
		const user = account.currentUser();
		calls[1]?.answer(new Response(null, { status: 204 }));
		await vi.waitFor(() => expect(calls).toHaveLength(3));
		calls[0]?.answer(signedOut());
		await first;
		calls[2]?.answer(signedIn());
		await signingIn;
		expect(await user).toEqual(ADA);
	});

	it("say who is signed in anew only when that changed", async () => {
		const account = await freshAccount();
		const check = async (answer: Response) => {
			const done = account.refresh();
			calls.at(-1)?.answer(answer);
			await done;
			return account.who();
		};
		const ada = await check(signedIn());
		expect(ada).toEqual({ status: "signed-in", id: ADA.id });
		expect(await check(signedIn())).toBe(ada);
		const other = Response.json({ user: { ...ADA, id: "other" } });
		expect(await check(other)).toEqual({ status: "signed-in", id: "other" });
		expect(await check(signedOut())).toEqual({ status: "signed-out", id: undefined });
	});

	it("show the credits an answer left without asking again", async () => {
		const account = await freshAccount();
		const first = account.sync();
		const credits = { limit: 500, left: 500, renewsAt: 0 };
		calls[0]?.answer(Response.json({ user: ADA, credits }));
		await first;
		expect(account.state().credits).toEqual(credits);
		account.setCredits({ ...credits, left: 480 });
		expect(account.state()).toMatchObject({ status: "signed-in", credits: { left: 480 } });
		expect(calls).toHaveLength(1);
	});
});
