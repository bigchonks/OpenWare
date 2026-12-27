import { expect, it } from "vitest";
import { appName, criterionName, featureName, featureOfCriterion } from "./names.ts";

it.each([
	["press.crop", "Crop"],
	["press.click-and-type", "Click and type"],
	["press.export-pdf", "Export PDF"],
	["pdf.n-up", "N-up"],
	["slides.three-d", "3D"],
	["slides.smartart-convert", "SmartArt convert"],
])("titles the feature %s as %s", (id, title) => {
	expect(featureName(id)).toBe(title);
});

it("titles a criterion within its feature", () => {
	expect(criterionName("pdf.workspace", "pdf.workspace.select-all")).toBe("Select all");
	expect(featureOfCriterion("pdf.workspace.select-all")).toBe("pdf.workspace");
});

it("names an app by its manifest, or by its ID when the coordinator gives no name", () => {
	const project = { name: "Press", emission_share: 0, paused: false, features: [], bugs: [] };
	expect(appName("press", project)).toBe("Press");
	expect(appName("pdf-toolkit", undefined)).toBe("PDF toolkit");
});
