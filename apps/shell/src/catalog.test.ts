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

	it("names the well-known programs a search named", () => {
		expect(resultSummary(2, "audacity", undefined, ["Audacity"])).toBe(
			"2 apps similar to Audacity",
		);
		expect(resultSummary(0, "gimp krita paint", "Example", ["GIMP", "Krita", "Paint"])).toBe(
			"No apps in Example similar to GIMP and Krita",
		);
		expect(resultSummary(3, " ", undefined, ["Audacity"])).toBe("3 apps");
	});
});
