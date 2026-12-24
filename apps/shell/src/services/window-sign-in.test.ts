import { afterEach, beforeEach, describe, expect, it, type MockInstance, vi } from "vitest";

const ADA = { id: "u", displayName: "Ada", plan: "free" };
const HEX_256 = /^[0-9a-f]{64}$/;
const SITE = "https://openware.example";

/** What the window's program says about itself, as far as signing in needs it. */
const said = (site: string | null) => ({
	app: "viewer",
	name: "Viewer",
	version: "0.1.0",
	site,
	channel: "stable",
	channels: ["stable"],
	updates: { supported: false, state: "idle", checked: false },
});

/** The accounts service as far as a desktop window asks it. */
function stubApi() {
	const service = {
		signedIn: false,
		/** The website the window belongs to, which its program names. */
		site: SITE as string | null,
		/** What the next exchange answers, in place of a session. */
		refusal: null as (() => Response | Promise<Response>) | null,
		exchanged: [] as { code: string; verifier: string }[],
	};
	vi.stubGlobal(
		"fetch",
		vi.fn(async (url: string, init: RequestInit) => {
			if (url.startsWith("/window/sign-in")) return new Response(null, { status: 204 });
			if (url === "/window/state") return Response.json(said(service.site));
			if (url === "/api/me") return Response.json({ user: service.signedIn ? ADA : null });
			if (url !== "/api/auth/app/session") return new Response("", { status: 404 });
			service.exchanged.push(JSON.parse(String(init.body)));
			const refusal = service.refusal;
			service.refusal = null;
			if (refusal !== null) return refusal();
			service.signedIn = true;
			return Response.json({ user: ADA });
		}),
	);
	return service;
}

async function sha256(text: string): Promise<string> {
	const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
	return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

const handOver = (detail: unknown) =>
	window.dispatchEvent(new CustomEvent("openware-window-sign-in", { detail }));

describe("signing a desktop window in", () => {
	let service: ReturnType<typeof stubApi>;
	let opened: MockInstance<typeof window.open>;

	beforeEach(() => {
		vi.stubGlobal(
			"openwareWindow",
			Object.freeze({ app: "viewer", version: "0.1.0", token: "t0" }),
		);
		service = stubApi();
		opened = vi.spyOn(window, "open").mockReturnValue(null);
	});
	afterEach(() => {
		vi.unstubAllGlobals();
		vi.restoreAllMocks();
	});

	/** Fresh copies of the modules, with a sign-in started and its address in the browser. */
	async function start() {
		vi.resetModules();
		const modules = await fresh();
		const ended = modules.windowSignIn.start();
		await vi.waitFor(() => expect(opened).toHaveBeenCalledTimes(1));
		return { ...modules, ended };
	}
	/** Fresh copies of the modules, once the program has said which website the window is of. */
	async function fresh() {
		vi.resetModules();
		const [{ windowSignIn }, { modalState }, { account }, { program }] = await Promise.all([
			import("./window-sign-in.ts"),
			import("./modal.ts"),
			import("./account.ts"),
			import("./window-program.ts"),
		]);
		await vi.waitFor(() => expect(program.loaded()).toBe(true));
		return { windowSignIn, modalState, account };
	}
	const asked = (call = 0) => new URL(String(opened.mock.calls[call]?.[0]));

	it("asks the program to open the website's sign-in page for this app, with a challenge", async () => {
		const { modalState, windowSignIn } = await start();
		const address = asked();
		expect(`${address.origin}${address.pathname}`).toBe(`${SITE}/account/app`);
		expect([...address.searchParams.keys()]).toEqual(["challenge", "app"]);
		expect(address.searchParams.get("app")).toBe("viewer");
		expect(address.searchParams.get("challenge")).toMatch(HEX_256);
		expect(modalState.current()).toEqual({ kind: "window-sign-in" });
		expect(windowSignIn.status()).toEqual({ step: "waiting" });
		modalState.cancel();
	});

	it("signs nobody in, and opens nothing, in a build that belongs to no website", async () => {
		service.site = null;
		const { windowSignIn, modalState } = await fresh();
		expect(await windowSignIn.start()).toBe(false);
		expect(opened).not.toHaveBeenCalled();
		expect(modalState.current()).toBeUndefined();
	});

	it("trades the code and its secret for a session, and closes", async () => {
		const { modalState, account, ended } = await start();
		handOver({ code: "w.one-time" });
		expect(await ended).toBe(true);
		expect(modalState.current()).toBeUndefined();
		expect(account.state().user).toEqual(ADA);
		const [sent] = service.exchanged;
		expect(sent?.code).toBe("w.one-time");
		expect(sent?.verifier).toMatch(HEX_256);
		// The browser carried only the hash of the secret the page kept.
		expect(await sha256(sent?.verifier ?? "")).toBe(asked().searchParams.get("challenge"));
		expect(opened.mock.calls.flat().join(" ")).not.toContain(sent?.verifier);
	});

	it("leaves the whole sign-in to the Openware app, which keeps the session itself", async () => {
		vi.stubGlobal("openwareWindow", { app: "openware", version: "0.5.1", token: "t0" });
		const { windowSignIn, modalState, account } = await fresh();
		const asked = () => vi.mocked(fetch).mock.calls.map(([url]) => String(url));
		const ended = windowSignIn.start();
		await vi.waitFor(() => expect(asked()).toContain("/window/sign-in"));
		windowSignIn.again();
		expect(asked()).toContain("/window/sign-in/again");
		service.signedIn = true;
		handOver({ done: true });
		expect(await ended).toBe(true);
		expect(modalState.current()).toBeUndefined();
		expect(account.state().user).toEqual(ADA);
		expect(service.exchanged).toEqual([]);
		expect(opened).not.toHaveBeenCalled();
	});

	it("closes without a word when the person cancelled in the browser", async () => {
		const { modalState, ended } = await start();
		handOver({ error: "cancelled" });
		expect(await ended).toBe(false);
		expect(modalState.current()).toBeUndefined();
		expect(service.exchanged).toEqual([]);
	});

	it("stops on Cancel, and an answer that comes later signs nobody in", async () => {
		const { modalState, account, ended } = await start();
		modalState.cancel();
		expect(await ended).toBe(false);
		handOver({ code: "w.late" });
		await new Promise((resolve) => setTimeout(resolve, 20));
		expect(service.exchanged).toEqual([]);
		expect(account.state().status).not.toBe("signed-in");
	});

	it.each([
		["timeout", "The sign-in took too long. Try again."],
		["failed", "The sign-in did not come back from your browser. Try again."],
	])(
		"says so when the program reports %s, and starts again with a new secret",
		async (error, text) => {
			const { windowSignIn, modalState, ended } = await start();
			handOver({ error });
			expect(windowSignIn.status()).toEqual({ step: "failed", message: text });
			expect(modalState.current()).toEqual({ kind: "window-sign-in" });
			// An answer to the sign-in that failed is worth nothing.
			handOver({ code: "w.stale" });
			expect(service.exchanged).toEqual([]);

			windowSignIn.again();
			await vi.waitFor(() => expect(opened).toHaveBeenCalledTimes(2));
			expect(windowSignIn.status()).toEqual({ step: "waiting" });
			expect(asked(1).searchParams.get("challenge")).not.toBe(
				asked(0).searchParams.get("challenge"),
			);
			handOver({ code: "w.second" });
			expect(await ended).toBe(true);
			expect(await sha256(service.exchanged[0]?.verifier ?? "")).toBe(
				asked(1).searchParams.get("challenge"),
			);
		},
	);

	it("says that a code no longer works, and a second try signs in", async () => {
		const { windowSignIn, ended } = await start();
		service.refusal = () =>
			Response.json(
				{
					error: { code: "CODE_EXPIRED", message: "That sign-in no longer works. Start it again" },
				},
				{ status: 400 },
			);
		handOver({ code: "w.old" });
		await vi.waitFor(() =>
			expect(windowSignIn.status()).toEqual({
				step: "failed",
				message: "That sign-in no longer works. Try again.",
			}),
		);
		windowSignIn.again();
		await vi.waitFor(() => expect(opened).toHaveBeenCalledTimes(2));
		handOver({ code: "w.new" });
		expect(await ended).toBe(true);
		expect(service.exchanged.map((sent) => sent.code)).toEqual(["w.old", "w.new"]);
	});

	it("says that Openware could not be reached", async () => {
		const { windowSignIn, modalState } = await start();
		service.refusal = () => Promise.reject(new TypeError("offline"));
		handOver({ code: "w.one-time" });
		await vi.waitFor(() =>
			expect(windowSignIn.status()).toEqual({
				step: "failed",
				message: "Openware could not be reached. Check your connection and try again.",
			}),
		);
		modalState.cancel();
	});

	it("opens the browser again for the sign-in that waits, with the same challenge", async () => {
		const { windowSignIn, ended } = await start();
		windowSignIn.again();
		expect(opened).toHaveBeenCalledTimes(2);
		expect(asked(1).href).toBe(asked(0).href);
		handOver({ code: "w.one-time" });
		expect(await ended).toBe(true);
	});

	it("takes one answer: a second code while the first is traded is dropped", async () => {
		const { ended } = await start();
		handOver({ code: "w.first" });
		handOver({ code: "w.second" });
		expect(await ended).toBe(true);
		expect(service.exchanged.map((sent) => sent.code)).toEqual(["w.first"]);
	});

	it.each([
		["nothing", undefined],
		["a text", "w.code"],
		["an empty code", { code: "" }],
		["a code that is no text", { code: 7 }],
		["a very long code", { code: "x".repeat(513) }],
		["an error it does not know", { error: "other" }],
	])("ignores an answer that is %s", async (_what, detail) => {
		const { windowSignIn, modalState } = await start();
		handOver(detail);
		await new Promise((resolve) => setTimeout(resolve, 20));
		expect(windowSignIn.status()).toEqual({ step: "waiting" });
		expect(service.exchanged).toEqual([]);
		modalState.cancel();
	});

	it("asks for the account again when a connection may be back", async () => {
		const { account } = await fresh();
		const { watchConnection } = await import("./window-sign-in.ts");
		const down = () =>
			Response.json({ error: { code: "UNAVAILABLE", message: "No connection" } }, { status: 503 });
		const fetched = vi.mocked(fetch);
		const service = fetched.getMockImplementation();
		fetched.mockImplementation(async () => down());
		await account.refresh();
		expect(account.state().status).toBe("unavailable");
		const stop = watchConnection();
		const before = fetched.mock.calls.length;
		window.dispatchEvent(new Event("focus"));
		expect(fetched.mock.calls.length).toBe(before + 1);
		await account.sync();
		expect(account.state().status).toBe("unavailable");

		if (service !== undefined) fetched.mockImplementation(service);
		window.dispatchEvent(new Event("online"));
		await vi.waitFor(() => expect(account.state().status).toBe("signed-out"));
		// An account that answered is left alone.
		const asked = fetched.mock.calls.length;
		window.dispatchEvent(new Event("focus"));
		window.dispatchEvent(new Event("online"));
		expect(fetched.mock.calls.length).toBe(asked);

		fetched.mockImplementation(async () => down());
		await account.refresh();
		stop();
		const stopped = fetched.mock.calls.length;
		window.dispatchEvent(new Event("online"));
		expect(fetched.mock.calls.length).toBe(stopped);
	});

	it("replaces the sign-in dialog wherever the shell asks somebody to sign in", async () => {
		const { modalState } = await fresh();
		const [{ openSignIn }, { toastState }] = await Promise.all([
			import("./sign-in.ts"),
			import("./toasts.ts"),
		]);
		const signedIn = openSignIn("sign-up");
		await vi.waitFor(() => expect(opened).toHaveBeenCalledTimes(1));
		expect(modalState.current()?.kind).toBe("window-sign-in");
		handOver({ code: "w.one-time" });
		expect(await signedIn).toBe(true);
		expect(toastState.toasts().at(-1)?.message).toBe("Signed in as Ada");
	});
});

it("a browser signs in with the dialog, and the window's way does nothing there", async () => {
	stubApi();
	const opened = vi.spyOn(window, "open").mockReturnValue(null);
	vi.resetModules();
	const [{ windowSignIn }, { openSignIn }, { modalState }] = await Promise.all([
		import("./window-sign-in.ts"),
		import("./sign-in.ts"),
		import("./modal.ts"),
	]);
	expect(await windowSignIn.start()).toBe(false);
	const { watchConnection } = await import("./window-sign-in.ts");
	const listened = vi.spyOn(window, "addEventListener");
	watchConnection()();
	expect(listened).not.toHaveBeenCalled();
	const answer = openSignIn();
	await vi.waitFor(() => expect(modalState.current()?.kind).toBe("sign-in"));
	modalState.cancel();
	expect(await answer).toBe(false);
	expect(opened).not.toHaveBeenCalled();
	vi.unstubAllGlobals();
	vi.restoreAllMocks();
});
