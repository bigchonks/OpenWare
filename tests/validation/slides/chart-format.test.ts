import { expect, test } from "vitest";
import { otherSizes, titleFormats } from "../../harness/office/chart-read.ts";
import { dialogSettings, find, findAll, random, savePptx } from "./support.ts";
import {
	blankWithChart,
	fillOf,
	flag,
	numberOf,
	pruned,
	savedChart,
	valOf,
} from "./support-tables.ts";

const LEGEND_FILL = "c:chart/c:legend/c:spPr";

test("slides.chart-format.fill", async () => {
	const accent = random("slides.chart-format.fill").int(1, 6);
	const tool = await blankWithChart();
	await tool.run("chart.select-element", { element: "Legend" });
	const before = savedChart(await savePptx(tool));
	await tool.run("shape.fill", { colour: `Accent ${accent}` });
	const filled = savedChart(await savePptx(tool));
	expect(fillOf(find(filled, LEGEND_FILL))).toBe(`solid accent${accent}`);
	expect(pruned(filled, LEGEND_FILL), "the rest of the chart part").toEqual(
		pruned(before, LEGEND_FILL),
	);
	await tool.run("chart.reset-to-match-style");
	const reset = savedChart(await savePptx(tool));
	expect([null, "none"]).toContain(fillOf(find(reset, LEGEND_FILL)));
});

test("slides.chart-format.legend", async () => {
	const values = random("slides.chart-format.legend");
	const [position, saved] = values.pick([
		["top", "t"],
		["left", "l"],
		["right", "r"],
		["top-right", "tr"],
	] as const);
	const tool = await blankWithChart();
	await tool.run("chart.select-element", { element: "Legend" });
	expect(await dialogSettings(tool, "chart.legend-options")).toMatchObject({
		position: "bottom",
		noOverlap: true,
	});
	await tool.run("chart.legend-options", { position });
	await tool.run("chart.legend-options", { noOverlap: false });
	const legend = find(savedChart(await savePptx(tool)), "c:chart/c:legend");
	expect(valOf(legend, "c:legendPos")).toBe(saved);
	expect(flag(find(legend, "c:overlay"))).toBe(true);
});

test("slides.chart-format.axis", async () => {
	const values = random("slides.chart-format.axis");
	const [minimum, maximum, major] = [values.int(0, 3), values.int(8, 20), values.int(1, 4)];
	const tool = await blankWithChart();
	await tool.run("chart.select-element", { element: "Vertical (Value) Axis" });
	await tool.run("chart.axis-options", { minimum, maximum, major });
	const bounds = async () => {
		const axis = find(savedChart(await savePptx(tool)), "c:chart/c:plotArea/c:valAx");
		return ["c:scaling/c:min", "c:scaling/c:max", "c:majorUnit"].map((path) =>
			numberOf(axis, path),
		);
	};
	expect(await bounds()).toEqual([minimum, maximum, major]);
	await tool.run("chart.axis-options", { maximum: "auto" });
	expect(await bounds()).toEqual([minimum, undefined, major]);
});

test("slides.chart-format.series", async () => {
	const values = random("slides.chart-format.series");
	const chosen = values.int(1, 3);
	const [overlap, gapWidth] = [values.int(-100, 100), values.int(0, 500)];
	const tool = await blankWithChart();
	await tool.run("chart.select-element", { element: `Series "Series ${chosen}"` });
	expect(await dialogSettings(tool, "chart.series-options")).toMatchObject({
		overlap: -27,
		gapWidth: 219,
	});
	await tool.run("chart.series-options", { overlap, gapWidth });
	const bars = find(savedChart(await savePptx(tool)), "c:chart/c:plotArea/c:barChart");
	expect([numberOf(bars, "c:overlap"), numberOf(bars, "c:gapWidth")]).toEqual([overlap, gapWidth]);
	expect(findAll(bars, "c:ser")).toHaveLength(3);
});

test("slides.chart-format.title", async () => {
	const size = random("slides.chart-format.title").int(20, 40);
	const tool = await blankWithChart();
	const before = savedChart(await savePptx(tool));
	await tool.run("chart.select-element", { element: "Chart Title" });
	await tool.run("text.font-size", { size });
	await tool.run("text.bold");
	const after = savedChart(await savePptx(tool));
	const formats = titleFormats(find(after, "c:chart/c:title"));
	expect(formats.length, "the title's text").toBeGreaterThan(0);
	expect(formats).toEqual(formats.map(() => ({ size: String(size * 100), bold: true })));
	expect(otherSizes(after)).toEqual(otherSizes(before));
});
