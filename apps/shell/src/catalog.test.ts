import { describe, expect, it } from "vitest";
import { categoriesOf, matchesSearch, projectLabel, resultSummary } from "./catalog.ts";
import type { ShellTool } from "./releases.ts";

const tool = (id: string, name: string, project: string, description = ""): ShellTool => ({
	id,
	name,
	description,
	project,
	capabilities: [],
	telemetryEvents: [],
	build: "0".repeat(32),
	commit: "0".repeat(40),
	frameSrc: "",
	downloads: [],
	version: null,
	changes: [],
});

describe("projectLabel", () => {
	it("turns project ids into readable names", () => {
		expect(projectLabel("pdf-toolkit")).toBe("PDF toolkit");
		expect(projectLabel("example")).toBe("Example");
		expect(projectLabel("image-to-svg")).toBe("Image to SVG");
	});
});

describe("categoriesOf", () => {
	it("names one-tool projects after the tool and sorts by name", () => {
		const tools = [
			tool("merge", "Merge", "pdf-toolkit"),
			tool("split", "Split", "pdf-toolkit"),
			tool("example", "Example tool", "example"),
		];
		expect(categoriesOf(tools)).toEqual([
			{ id: "example", label: "Example tool" },
			{ id: "pdf-toolkit", label: "PDF toolkit" },
		]);
	});
});

describe("matchesSearch", () => {
	const merge = tool("merge", "Merge", "pdf-toolkit", "Joins documents into one");
	it("needs every word somewhere in the name, description or project", () => {
		expect(matchesSearch(merge, "")).toBe(true);
		expect(matchesSearch(merge, "pdf  JOINS")).toBe(true);
		expect(matchesSearch(merge, "pdf split")).toBe(false);
	});
});

describe("resultSummary", () => {
	it("counts results and names the filters", () => {
		expect(resultSummary(2, "")).toBe("2 apps");
		expect(resultSummary(1, " pdf ", "PDF toolkit")).toBe("1 app in PDF toolkit for “pdf”");
		expect(resultSummary(0, "zip")).toBe("No apps for “zip”");
	});
});
