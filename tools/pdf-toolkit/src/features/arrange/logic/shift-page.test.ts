import { describe, expect, it } from "vitest";
import { shiftPage } from "./shift-page.ts";

const list = ["a", "b", "c"].map((id) => ({ id }));
const ids = (pages: { id: string }[]) => pages.map((page) => page.id).join("");

describe("shiftPage", () => {
	it("moves a page one place", () => {
		expect(ids(shiftPage(list, "a", 1))).toBe("bac");
	});

	it("stops at the ends", () => {
		expect(ids(shiftPage(list, "c", 1))).toBe("abc");
	});
});
