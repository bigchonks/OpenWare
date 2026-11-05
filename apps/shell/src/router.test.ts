import { describe, expect, it } from "vitest";
import { parseRoute } from "./router.ts";

describe("parseRoute", () => {
	it.each([
		["/", { name: "home" }],
		["/t/example", { name: "tool", id: "example" }],
		["/t/pdf-toolkit/", { name: "tool", id: "pdf-toolkit" }],
		["/tools/pdf-toolkit", { name: "about", id: "pdf-toolkit" }],
		["/files", { name: "files" }],
		["/settings", { name: "settings" }],
		["/t/Bad", { name: "not-found" }],
		["/t/a/b", { name: "not-found" }],
		["/other", { name: "not-found" }],
	])("parses %s", (path, route) => {
		expect(parseRoute(path)).toEqual(route);
	});
});
