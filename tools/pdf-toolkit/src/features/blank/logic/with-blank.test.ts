import { describe, expect, it } from "vitest";
import { withBlank } from "./with-blank.ts";

describe("withBlank", () => {
	it("puts the blank page right after the chosen page", () => {
		const pages = [{ id: "a" }, { id: "b" }];
		expect(withBlank(pages, "a", { id: "x" }).map((page) => page.id)).toEqual(["a", "x", "b"]);
	});
});
