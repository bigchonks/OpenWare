import { afterEach, beforeEach, describe, expect, it, type MockInstance, vi } from "vitest";
import { outsideAddress, readProgramState } from "./window-program.ts";

const UPDATE = {
	version: "0.0.32",
	size: 15_000_000,
	installable: true,
	page: "https://openware.example/apps/viewer",
	changes: [{ version: "0.0.32", date: "2026-11-28T10:00:00Z", added: ["Zoom"], fixed: [] }],
};

function said(updates: Record<string, unknown> = {}, extra: Record<string, unknown> = {}) {
	return {
		app: "viewer",
		name: "Viewer",
		version: "0.0.31",
		site: "https://openware.example",
		channel: "stable",
		channels: ["stable", "preview"],
		updates: {
			supported: true,
			automatic: false,
			ready: null,
			state: "idle",
			checked: false,
			available: null,
			progress: null,
			problem: null,
			...updates,
		},
		...extra,
	};
}

describe("what the program says", () => {
	it("is read as it is said", () => {
		expect(readProgramState(said())).toEqual(said());
		const busy = said({
			state: "installing",
			checked: true,
			available: UPDATE,
			progress: { received: 5, total: 10 },
		});
		expect(readProgramState(busy)).toEqual(busy);
		const ready = said({ automatic: true, ready: "0.0.32" });
		expect(readProgramState(ready)).toEqual(ready);
	});

	it.each([
		["nothing", undefined],
		["a text", "viewer"],
		["no app", { updates: {} }],
		["no updates", { app: "viewer" }],
	])("is not read from %s", (_what, value) => {
		expect(readProgramState(value)).toBeNull();
	});

	it("names a website only by an http or https origin", () => {
		const site = (value: unknown) => readProgramState(said({}, { site: value }))?.site;
		expect(site("https://openware.example/")).toBe("https://openware.example");
		expect(site("http://127.0.0.1:4173")).toBe("http://127.0.0.1:4173");
		expect(site("https://openware.example/some/page?x=1")).toBe("https://openware.example");
		for (const other of [
			null,
			undefined,
			"",
			"openware.example",
			"javascript:alert(1)",
			"file:///x",
		])
			expect(site(other)).toBeNull();
	});

	it("reads what it does not know as nothing", () => {
		const read = readProgramState(
			said({
				state: "sleeping",
				supported: "yes",
				available: { ...UPDATE, page: "javascript:alert(1)", size: -4, installable: 1 },
				progress: { received: "many" },
				problem: "",
			}),
		);
		expect(read?.updates).toEqual({
			supported: false,
			automatic: false,
			ready: null,
			state: "idle",
			checked: false,
			available: { ...UPDATE, page: null, size: 0, installable: false },
			progress: { received: 0, total: 0 },
			problem: null,
		});
		expect(readProgramState(said({ available: { size: 3 } }))?.updates.available).toBeNull();
	});
});

describe("an address outside the window", () => {
	it("is a page of the website for a path, and itself for a web address", () => {
		const site = "https://openware.example";
		expect(outsideAddress("/account?tab=security#methods", site)).toBe(
			"https://openware.example/account?tab=security#methods",
		);
		expect(outsideAddress("https://example.com/help", site)).toBe("https://example.com/help");
		expect(outsideAddress("https://example.com/help", null)).toBe("https://example.com/help");
	});

	it.each([
		["a path without a website", "/account", null],
		["a script", "javascript:alert(1)", "https://openware.example"],
		["a file", "file:///etc/passwd", "https://openware.example"],
		[
			"an address of the window's own page",
			"openware://localhost/account",
			"https://openware.example",
		],
		["an address without a scheme", "//example.com/x", "https://openware.example"],
		["a relative path", "account", "https://openware.example"],
	])("is nowhere for %s", (_what, address, site) => {
		expect(outsideAddress(address, site)).toBeNull();
	});
});

describe("the program of a desktop window", () => {
	let fetched: MockInstance<typeof fetch>;
	let answers: unknown[];

	beforeEach(() => {
		answers = [];
		fetched = vi.fn(async () => {
			const next = answers.length > 1 ? answers.shift() : answers[0];
			if (next === undefined) return new Response("gone", { status: 502 });
			return Response.json(next);
		});
		vi.stubGlobal("fetch", fetched);
		vi.spyOn(window, "open").mockReturnValue(null);
	});
	afterEach(() => {
		vi.useRealTimers();
		vi.unstubAllGlobals();
		vi.restoreAllMocks();
		history.replaceState(null, "", "/");
	});

	async function fresh(mark: unknown = { app: "viewer", version: "0.0.31", token: "c0ffee" }) {
		if (mark !== null) vi.stubGlobal("openwareWindow", Object.freeze(mark));
		vi.resetModules();
		const module = await import("./window-program.ts");
		await vi.waitFor(() => expect(module.program.loaded() || mark === null).toBe(true));
		return module;
	}

	const calls = () =>
		fetched.mock.calls.map(([address, init]) => [
			(init as RequestInit).method,
			address,
			new Headers((init as RequestInit).headers).get("X-Openware-Window"),
			(init as RequestInit).body ?? null,
		]);

	it("is not asked in a browser", async () => {
		const { program, openOutside } = await fresh(null);
		expect(fetched).not.toHaveBeenCalled();
		expect(program.state()).toBeNull();
		expect(program.site()).toBeNull();
		expect(openOutside("/account")).toBe(false);
	});

	it("is asked for its state at start, with the window's token", async () => {
		answers = [said()];
		const { program } = await fresh();
		expect(calls()).toEqual([["GET", "/window/state", "c0ffee", null]]);
		expect(program.state()?.version).toBe("0.0.31");
		expect(program.site()).toBe("https://openware.example");
	});

	it("is asked again when it says its state changed", async () => {
		answers = [said(), said({ checked: true, available: UPDATE })];
		const { program, STATE_EVENT } = await fresh();
		expect(program.state()?.updates.available).toBeNull();
		window.dispatchEvent(new Event(STATE_EVENT));
		await vi.waitFor(() => expect(program.state()?.updates.available?.version).toBe("0.0.32"));
	});

	it("checks for updates and takes the answer as the state", async () => {
		answers = [said(), said({ checked: true })];
		const { program } = await fresh();
		expect(await program.check()).toBe(true);
		expect(calls().at(-1)).toEqual(["POST", "/window/updates/check", "c0ffee", null]);
		expect(program.state()?.updates.checked).toBe(true);
		expect(program.failure()).toBeNull();
	});

	it("rereads the state while an update installs, and stops when the program is idle", async () => {
		answers = [said({ available: UPDATE })];
		const { program, POLL_MS } = await fresh();
		vi.useFakeTimers();
		const installing = { state: "installing", available: UPDATE };
		answers = [
			said({ ...installing, progress: { received: 0, total: 10 } }),
			said({ ...installing, progress: { received: 6, total: 10 } }),
			said({ available: UPDATE, problem: "The download could not be saved." }),
		];
		expect(await program.install()).toBe(true);
		expect(calls().at(-1)).toEqual(["POST", "/window/updates/install", "c0ffee", null]);
		expect(program.state()?.updates.progress).toEqual({ received: 0, total: 10 });
		await vi.advanceTimersByTimeAsync(POLL_MS);
		expect(program.state()?.updates.progress).toEqual({ received: 6, total: 10 });
		await vi.advanceTimersByTimeAsync(POLL_MS);
		expect(program.state()?.updates.problem).toBe("The download could not be saved.");
		const asked = fetched.mock.calls.length;
		await vi.advanceTimersByTimeAsync(POLL_MS * 4);
		expect(fetched.mock.calls.length).toBe(asked);
	});

	it("says when the program gave no answer, and keeps what it knew", async () => {
		answers = [said()];
		const { program } = await fresh();
		answers = [];
		expect(await program.check()).toBe(false);
		expect(program.failure()).toBe("The app did not answer. Try again.");
		expect(program.state()?.version).toBe("0.0.31");
		answers = [said({ checked: true })];
		expect(await program.check()).toBe(true);
		expect(program.failure()).toBeNull();
	});

	it("follows another channel and loads the page again", async () => {
		answers = [said()];
		const { program } = await fresh();
		const reload = vi.fn();
		vi.stubGlobal("location", { ...location, href: location.href, reload });
		answers = [said({}, { channel: "preview", site: "https://staging.openware.example" })];
		await program.follow("preview");
		expect(calls().at(-1)).toEqual([
			"POST",
			"/window/channel",
			"c0ffee",
			JSON.stringify({ channel: "preview" }),
		]);
		expect(program.site()).toBe("https://staging.openware.example");
		expect(reload).toHaveBeenCalledOnce();
		answers = [];
		await program.follow("stable");
		expect(reload).toHaveBeenCalledOnce();
	});

	it("opens pages of its website in the browser, and nothing without a website", async () => {
		answers = [said()];
		const { openOutside, windowHref } = await fresh();
		history.replaceState(null, "", "/t/viewer");
		expect(openOutside("/apps/viewer")).toBe(true);
		expect(openOutside("https://example.com/help")).toBe(true);
		expect(openOutside("javascript:alert(1)")).toBe(false);
		expect(vi.mocked(window.open).mock.calls).toEqual([
			["https://openware.example/apps/viewer"],
			["https://example.com/help"],
		]);
		expect(windowHref("/t/viewer")).toBe("/t/viewer");
		expect(windowHref("/account?tab=security")).toBe(
			"https://openware.example/account?tab=security",
		);
		expect(windowHref("https://example.com/help")).toBe("https://example.com/help");

		answers = [said({}, { site: null })];
		const alone = await fresh();
		vi.mocked(window.open).mockClear();
		expect(alone.openOutside("/apps/viewer")).toBe(false);
		expect(window.open).not.toHaveBeenCalled();
		expect(alone.windowHref("/account")).toBe("/account");
	});

	it("leaves a link as it is in a browser", async () => {
		const { windowHref } = await fresh(null);
		expect(windowHref("/account")).toBe("/account");
	});
});
