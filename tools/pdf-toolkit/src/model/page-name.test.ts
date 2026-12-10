import { describe, expect, it } from "vitest";
import { pageName, pageSource } from "./page-name.ts";

describe("pageName", () => {
	it("names the file and the page number", () => {
		expect(pageName({ file: "alpha.pdf", number: 2 })).toBe("alpha.pdf page 2");
	});

	it("adds copy to the name of a duplicate", () => {
		expect(pageName({ file: "alpha.pdf", number: 2, copy: true })).toBe("alpha.pdf page 2 copy");
	});

	it("numbers inserted blank pages", () => {
		expect(pageName({ file: "Blank page", number: 1, blank: 3 })).toBe("Blank page 3");
	});
});

describe("pageSource", () => {
	it("gives the file a page came from, or that it is blank", () => {
		expect(pageSource({ file: "alpha.pdf", number: 2 })).toBe("alpha.pdf");
		expect(pageSource({ file: "", number: 1, blank: 1 })).toBe("Blank page");
	});
});
