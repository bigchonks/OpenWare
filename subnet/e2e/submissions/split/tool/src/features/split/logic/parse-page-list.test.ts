import { describe, expect, it } from "vitest";
import { parsePageList } from "./parse-page-list.ts";

describe("parsePageList", () => {
	it("reads single pages and ranges", () => {
		expect(parsePageList("1,3", 3)).toEqual([0, 2]);
		expect(parsePageList(" 2 - 3 ", 3)).toEqual([1, 2]);
		expect(parsePageList("1-2,3", 3)).toEqual([0, 1, 2]);
	});

	it("rejects pages outside the document and text that is not a list", () => {
		expect(parsePageList("5", 3)).toBeNull();
		expect(parsePageList("0", 3)).toBeNull();
		expect(parsePageList("3-1", 3)).toBeNull();
		expect(parsePageList("one", 3)).toBeNull();
		expect(parsePageList("", 3)).toBeNull();
	});
});
