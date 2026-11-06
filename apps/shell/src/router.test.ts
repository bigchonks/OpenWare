import { beforeAll, describe, expect, it, vi } from "vitest";
import { parseRoute, redirectFor, router, titleFor } from "./router.ts";

describe("parseRoute", () => {
	it.each([
		["/", { name: "landing" }],
		["/apps", { name: "catalog" }],
		["/apps/", { name: "catalog" }],
		["/apps/pdf-toolkit", { name: "app", id: "pdf-toolkit" }],
		["/tools/pdf-toolkit", { name: "app", id: "pdf-toolkit" }],
		["/t/example", { name: "workspace", id: "example" }],
		["/t/pdf-toolkit/", { name: "workspace", id: "pdf-toolkit" }],
		["/files", { name: "files" }],
		["/settings/", { name: "settings" }],
		["/account", { name: "account" }],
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
		[{ name: "landing" } as const, undefined, "Suite"],
		[{ name: "catalog" } as const, undefined, "Apps · Suite"],
		[{ name: "app", id: "example" } as const, "Example", "Example · Suite"],
		[{ name: "app", id: "gone" } as const, undefined, "Page not found · Suite"],
		[{ name: "workspace", id: "example" } as const, "Example", "Example"],
		[{ name: "files" } as const, undefined, "Files · Suite"],
		[{ name: "not-found" } as const, undefined, "Page not found · Suite"],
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
