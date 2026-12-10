import { describe, expect, it } from "vitest";
import { pageFileName } from "./page-file-name.ts";

describe("pageFileName", () => {
	it("names the page after the document and its position", () => {
		expect(pageFileName("alpha.pdf", 2)).toBe("alpha-2.pdf");
		expect(pageFileName("notes", 1)).toBe("notes-1.pdf");
	});
});
