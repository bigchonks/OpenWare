import { describe, expect, it } from "vitest";
import { pageFileName } from "./page-file-name.ts";

describe("pageFileName", () => {
	it("names a page after the document and its position", () => {
		expect(pageFileName("alpha.pdf", 1)).toBe("alpha-1.pdf");
		expect(pageFileName("Report.PDF", 12)).toBe("Report-12.pdf");
		expect(pageFileName("notes", 3)).toBe("notes-3.pdf");
	});
});
