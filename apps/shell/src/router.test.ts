import { beforeAll, describe, expect, it, vi } from "vitest";
import { parseRoute, redirectFor, router, titleFor } from "./router.ts";

describe("parseRoute", () => {
	it.each([
		["/", { name: "home" }],
		["/apps", { name: "catalog" }],
		["/apps/", { name: "catalog" }],
		["/apps/pdf-toolkit", { name: "app", id: "pdf-toolkit" }],
		["/tools/pdf-toolkit", { name: "app", id: "pdf-toolkit" }],
		["/t/example", { name: "workspace", id: "example" }],
		["/t/pdf-toolkit/", { name: "workspace", id: "pdf-toolkit" }],
		["/files", { name: "files" }],
		["/settings/", { name: "settings" }],
		["/about", { name: "about" }],
		["/privacy", { name: "privacy" }],
		["/account", { name: "account" }],
		["/account/app", { name: "app-sign-in" }],
		["/account/app/", { name: "app-sign-in" }],
		["/account/app/done", { name: "app-sign-in-end", outcome: "done" }],
		["/account/app/cancelled", { name: "app-sign-in-end", outcome: "cancelled" }],
		["/account/app/failed", { name: "app-sign-in-end", outcome: "failed" }],
		["/account/app/return", { name: "app-sign-in-end", outcome: "return" }],
		["/account/app/other", { name: "not-found" }],
		["/account/other", { name: "not-found" }],
		["/t/Bad", { name: "not-found" }],
		["/t/a/b", { name: "not-found" }],
		["/apps/a/b", { name: "not-found" }],
		["/tools", { name: "not-found" }],
		["/other", { name: "not-found" }],
	])("parses %s", (path, route) => {
		expect(parseRoute(path)).toEqual(route);
	});
});

describe("redirectFor", () => {
	it("moves old tool pages to the app details page", () => {
		expect(redirectFor("/tools/pdf-toolkit")).toBe("/apps/pdf-toolkit");
		expect(redirectFor("/tools/pdf-toolkit/")).toBe("/apps/pdf-toolkit");
	});

	it("leaves every other address alone", () => {
		for (const path of ["/", "/apps/example", "/t/example", "/tools", "/tools/Bad"]) {
			expect(redirectFor(path)).toBeUndefined();
		}
	});
});

describe("titleFor", () => {
	it.each([
		[{ name: "home" } as const, undefined, "Openware"],
		[{ name: "catalog" } as const, undefined, "Apps · Openware"],
		[{ name: "app", id: "example" } as const, "Example", "Example · Openware"],
		[{ name: "app", id: "gone" } as const, undefined, "Page not found · Openware"],
		[{ name: "workspace", id: "example" } as const, "Example", "Example"],
		[{ name: "files" } as const, undefined, "Files · Openware"],
		[{ name: "not-found" } as const, undefined, "Page not found · Openware"],
		[{ name: "app-sign-in" } as const, undefined, "Sign in to the Openware app · Openware"],
		[{ name: "app-sign-in" } as const, "PDF Toolkit", "Sign in to PDF Toolkit · Openware"],
		[
			{ name: "app-sign-in-end", outcome: "failed" } as const,
			undefined,
			"Sign in to the Openware app · Openware",
		],
		[
			{ name: "app-sign-in-end", outcome: "failed" } as const,
			"PDF Toolkit",
			"Sign in to PDF Toolkit · Openware",
		],
		[{ name: "app-sign-in-end", outcome: "return" } as const, undefined, "Sign in · Openware"],
		[
			{ name: "app-sign-in-end", outcome: "return" } as const,
			"PDF Toolkit",
			"Sign in to PDF Toolkit · Openware",
		],
	])("titles %o", (route, appName, title) => {
		expect(titleFor(route, appName)).toBe(title);
	});
});

describe("router", () => {
	beforeAll(() => {
		vi.spyOn(window, "scrollTo").mockImplementation(() => undefined);
	});

	it("keeps the query string out of the route and readable as parameters", () => {
		router.navigate("/apps?q=pdf");
		expect(router.path()).toBe("/apps");
		expect(router.route()).toEqual({ name: "catalog" });
		expect(router.param("q")).toBe("pdf");
	});

	it("changes a parameter in place", () => {
		router.navigate("/apps");
		const entries = history.length;
		router.setParam("q", "note");
		expect(location.search).toBe("?q=note");
		expect(router.param("q")).toBe("note");
		router.setParam("q", "");
		expect(location.search).toBe("");
		expect(router.param("q")).toBeNull();
		expect(history.length).toBe(entries);
	});

	it("replaces an old tool address with its app page", () => {
		router.navigate("/tools/example");
		expect(location.pathname).toBe("/apps/example");
		expect(router.route()).toEqual({ name: "app", id: "example" });
	});
});
