import { describe, expect, it } from "vitest";
import { projectLabel, resultSummary } from "./catalog.ts";

describe("projectLabel", () => {
	it("turns project ids into readable names", () => {
		expect(projectLabel("pdf-toolkit")).toBe("PDF toolkit");
		expect(projectLabel("example")).toBe("Example");
		expect(projectLabel("image-to-svg")).toBe("Image to SVG");
	});
});

describe("resultSummary", () => {
	it("counts results and names the filters", () => {
		expect(resultSummary(2, "")).toBe("2 apps");
		expect(resultSummary(1, " pdf ", "PDF toolkit")).toBe("1 app in PDF toolkit for “pdf”");
		expect(resultSummary(0, "zip")).toBe("No apps for “zip”");
	});

	it("says when the apps are only related to the search", () => {
		expect(resultSummary(2, " audacity ", undefined, true)).toBe("2 apps related to “audacity”");
		expect(resultSummary(1, "sound", "Audio", true)).toBe("1 app in Audio related to “sound”");
		expect(resultSummary(3, " ", undefined, true)).toBe("3 apps");
	});
});
