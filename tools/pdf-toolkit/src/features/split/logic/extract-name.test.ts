import { describe, expect, it } from "vitest";
import { extractName } from "./extract-name.ts";

describe("extractName", () => {
	it("names the extracted pages after the document", () => {
		expect(extractName("alpha.pdf")).toBe("alpha-pages.pdf");
		expect(extractName("Report.PDF")).toBe("Report-pages.pdf");
	});
});
