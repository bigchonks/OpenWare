import { describe, expect, it } from "vitest";
import { documentLabel } from "./document-label.ts";

describe("documentLabel", () => {
	it("names the document and counts its pages and the selected ones", () => {
		expect(documentLabel("alpha.pdf", 3, 0)).toBe("alpha.pdf, 3 pages");
		expect(documentLabel("gamma.pdf", 1, 0)).toBe("gamma.pdf, 1 page");
		expect(documentLabel("alpha.pdf", 3, 2)).toBe("alpha.pdf, 3 pages, 2 selected");
	});
});
