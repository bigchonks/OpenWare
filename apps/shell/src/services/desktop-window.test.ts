import { afterEach, describe, expect, it, vi } from "vitest";
import {
	desktopWindow,
	inOpenwareApp,
	isToolId,
	programWindow,
	readDesktopWindow,
	staysInWindow,
	windowHeaders,
	windowPath,
} from "./desktop-window.ts";

afterEach(() => {
	vi.unstubAllGlobals();
	vi.restoreAllMocks();
});

describe("the mark of a desktop window", () => {
	it("is read when it names an app as the platform names apps", () => {
		expect(readDesktopWindow({ app: "pdf-toolkit", version: "0.1.3", token: "ab12" })).toEqual({
			app: "pdf-toolkit",
			version: "0.1.3",
			token: "ab12",
		});
		expect(readDesktopWindow({ app: "a" })).toEqual({ app: "a", version: "", token: "" });
	});

	it.each([
		["a number", 7],
		["text with a space", "ab 12"],
		["text with a line end", "ab\n12"],
		["a very long text", "a".repeat(201)],
	])("keeps no token that is %s, which a header could not carry", (_what, token) => {
		expect(readDesktopWindow({ app: "a", token })?.token).toBe("");
	});

	it.each([
		["nothing", undefined],
		["null", null],
		["a text", "pdf-toolkit"],
		["no app", { version: "0.1.3" }],
		["an app in capitals", { app: "PDF" }],
		["an app with a path", { app: "../account" }],
		["an app that ends in a hyphen", { app: "pdf-" }],
		["an app with a long id", { app: "a".repeat(41) }],
		["an app that is a number", { app: 7 }],
	])("is not read from %s", (_what, mark) => {
		expect(readDesktopWindow(mark)).toBeNull();
	});

	it("is found on the page, and a browser has none", () => {
		expect(desktopWindow()).toBeNull();
		vi.stubGlobal("openwareWindow", Object.freeze({ app: "viewer", version: "0.1.0" }));
		expect(desktopWindow()).toEqual({ app: "viewer", version: "0.1.0", token: "" });
	});

	it("shows the whole site in the Openware app", () => {
		expect(inOpenwareApp()).toBe(false);
		vi.stubGlobal("openwareWindow", { app: "openware", version: "0.5.1", token: "t0" });
		expect(inOpenwareApp()).toBe(true);
		expect(desktopWindow()).toBeNull();
		expect(programWindow()?.version).toBe("0.5.1");
		expect(windowHeaders()).toEqual({ "X-Openware-Window": "t0" });
	});

	it("gives its token to every request to the program, and a browser sends none", () => {
		expect(windowHeaders()).toEqual({});
		vi.stubGlobal("openwareWindow", Object.freeze({ app: "viewer", version: "0.1.0" }));
		expect(windowHeaders()).toEqual({});
		vi.stubGlobal("openwareWindow", Object.freeze({ app: "viewer", token: "c0ffee" }));
		expect(windowHeaders()).toEqual({ "X-Openware-Window": "c0ffee" });
	});
});

it("knows an app's id from other text", () => {
	for (const id of ["a", "pdf-toolkit", "audio2", "a".repeat(40)]) expect(isToolId(id)).toBe(true);
	for (const other of [null, undefined, "", "A", "9a", "a--b", "a_b", "a/b", "a".repeat(41)])
		expect(isToolId(other)).toBe(false);
});

it("keeps a desktop window to its one app", () => {
	const shown = { app: "viewer", version: "", token: "" };
	expect(windowPath(shown)).toBe("/t/viewer");
	for (const path of ["/t/viewer", "/t/viewer/"]) expect(staysInWindow(shown, path)).toBe(true);
	for (const path of ["/", "/t/viewer2", "/t/other", "/apps/viewer", "/account", "/t/viewer/x"])
		expect(staysInWindow(shown, path)).toBe(false);
});
