import { expect, test } from "vitest";
import {
	fillOf,
	flag,
	numberOf,
	otherSizes,
	pruned,
	titleFormats,
	valOf,
} from "../../harness/office/chart-read.ts";
import { find, findAll, type Press, problemAfter, random } from "./support.ts";
import { newWithChart, saveChart } from "./support-media.ts";

const LEGEND_FILL = "c:chart/c:legend/c:spPr";

/** A new chart with one of its elements selected. */
async function newWithElement(element: string): Promise<Press> {
	const tool = await newWithChart();
	await tool.run("chart.select-element", { element });
	return tool;
}

test("press.chart-format.fill", async () => {
	const accent = random("press.chart-format.fill").int(1, 6);
	const tool = await newWithElement("Legend");
	const before = await saveChart(tool);
	await tool.run("shape.fill", { colour: `Accent ${accent}` });
	const filled = await saveChart(tool);
	expect(fillOf(find(filled, LEGEND_FILL))).toBe(`solid accent${accent}`);
	expect(pruned(filled, LEGEND_FILL), "the rest of the chart part").toEqual(
		pruned(before, LEGEND_FILL),
	);
	await tool.run("chart.reset-to-match-style");
	const reset = fillOf(find(await saveChart(tool), LEGEND_FILL));
	expect(reset ?? "none", "the legend's own fill").toBe("none");
});

test("press.chart-format.legend", async () => {
	const [position, saved] = random("press.chart-format.legend").pick([
		["top", "t"],
		["left", "l"],
		["right", "r"],
		["top-right", "tr"],
	] as const);
	const tool = await newWithElement("Legend");
	await tool.run("chart.legend-options", { position });
	await tool.run("chart.legend-options", { noOverlap: false });
	const legend = find(await saveChart(tool), "c:chart/c:legend");
	expect(valOf(legend, "c:legendPos")).toBe(saved);
	expect(flag(find(legend, "c:overlay")), "c:overlay").toBe(true);
});

test("press.chart-format.axis", async () => {
	const values = random("press.chart-format.axis");
	const [minimum, maximum, major] = [values.int(0, 3), values.int(8, 20), values.int(1, 4)];
	const tool = await newWithElement("Vertical (Value) Axis");
	const bounds = async () => {
		const axis = find(await saveChart(tool), "c:chart/c:plotArea/c:valAx");
		return ["c:scaling/c:min", "c:scaling/c:max", "c:majorUnit"].map((path) =>
			numberOf(axis, path),
		);
	};
	await tool.run("chart.axis-options", { minimum, maximum, major });
	expect(await bounds()).toEqual([minimum, maximum, major]);
	const above = maximum + values.int(1, 10);
	const problem = await problemAfter(tool, () =>
		tool.run("chart.axis-options", { minimum: above }),
	);
	expect(problem).toBe("Minimum must be less than Maximum.");
	await tool.run("chart.axis-options", { maximum: "auto" });
	expect(await bounds()).toEqual([minimum, undefined, major]);
});

test("press.chart-format.series", async () => {
	const values = random("press.chart-format.series");
	const [overlap, gapWidth] = [values.int(-100, 100), values.int(0, 500)];
	const tool = await newWithElement(`Series "Series ${values.int(1, 3)}"`);
	await tool.run("chart.series-options", { overlap, gapWidth });
	const bars = find(await saveChart(tool), "c:chart/c:plotArea/c:barChart");
	expect([numberOf(bars, "c:overlap"), numberOf(bars, "c:gapWidth")]).toEqual([overlap, gapWidth]);
	expect(findAll(bars, "c:ser")).toHaveLength(3);
});

test("press.chart-format.title", async () => {
	const size = random("press.chart-format.title").int(20, 40);
	const tool = await newWithChart();
	const before = await saveChart(tool);
	await tool.run("chart.select-element", { element: "Chart Title" });
	await tool.run("text.font-size", { size });
	await tool.run("text.bold", { on: true });
	const after = await saveChart(tool);
	const formats = titleFormats(find(after, "c:chart/c:title"));
	expect(formats.length, "the title's runs").toBeGreaterThan(0);
	expect(formats).toEqual(formats.map(() => ({ size: String(size * 100), bold: true })));
	expect(otherSizes(after), "the axes' and the legend's sizes").toEqual(otherSizes(before));
});

test("press.chart-format.missing", async () => {
	const tool = await newWithChart();
	await tool.run("chart.add-element", { element: "Legend", option: "None" });
	const problem = await problemAfter(tool, () =>
		tool.run("chart.select-element", { element: "Legend" }),
	);
	expect(problem).toBe("The chart has no Legend.");
	const { selection, disabled } = tool.state();
	expect([selection.objects, selection.chartElement]).toEqual([["Chart 1"], null]);
	expect(disabled).toContain("chart.legend-options");
});
