import { describe, expect, it } from "vitest";
import { movePages } from "./move-pages.ts";

const list = ["a", "b", "c"].map((id) => ({ id }));
const ids = (pages: { id: string }[]) => pages.map((page) => page.id).join("");

describe("movePages", () => {
	it("puts a page before the target", () => {
		expect(ids(movePages(list, new Set(["c"]), "a", false))).toBe("cab");
	});

	it("moves several pages after the target, keeping their order", () => {
		expect(ids(movePages(list, new Set(["a", "b"]), "c", true))).toBe("cab");
	});

	it("leaves the order when the target moves too", () => {
		expect(ids(movePages(list, new Set(["a", "b"]), "a", true))).toBe("abc");
	});
});
