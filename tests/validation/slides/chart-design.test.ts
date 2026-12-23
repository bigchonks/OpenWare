import { expect, test } from "vitest";
import { seriesColour } from "../../harness/office/chart-read.ts";
import {
	descendants,
	dialogSettings,
	find,
	findAll,
	numbers,
	type Pptx,
	random,
	savePptx,
	type XmlElement,
} from "./support.ts";
import {
	blankWithChart,
	chartOf,
	chartPart,
	flag,
	plotSeries,
	SAMPLE,
	savedChart,
	seriesData,
	valOf,
} from "./support-tables.ts";

/** The text of an element's a:t runs, joined. */
const runText = (element: XmlElement | undefined) =>
	descendants(element, "a:t")
		.map((text) => text.text)
		.join("");

const chartText = (pptx: Pptx) => pptx.text(chartPart(pptx));

test("slides.chart-design.elements", async () => {
	const tool = await blankWithChart();
	const disabled = [
		{ element: "Lines", option: "Drop Lines" },
		{ element: "Lines", option: "High-Low Lines" },
		{ element: "Up/Down Bars", option: "Up/Down Bars" },
	];
	for (const args of disabled) await tool.run("chart.add-element", args).catch(() => undefined);
	await tool.run("chart.add-element", { element: "Legend", option: "Right" });
	await tool.run("chart.add-element", { element: "Chart Title", option: "None" });
	await tool.run("chart.add-element", { element: "Data Labels", option: "Outside End" });
	const chart = find(savedChart(await savePptx(tool)), "c:chart");
	expect(valOf(chart, "c:legend/c:legendPos")).toBe("r");
	expect(flag(find(chart, "c:autoTitleDeleted"))).toBe(true);
	expect(find(chart, "c:title")).toBeUndefined();
	const bars = find(chart, "c:plotArea/c:barChart");
	const labels = findAll(bars, "c:ser").map((series) => {
		const shown = find(series, "c:dLbls") ?? find(bars, "c:dLbls");
		return [valOf(shown, "c:dLblPos"), flag(find(shown, "c:showVal"))];
	});
	expect(labels).toEqual(Array(3).fill(["outEnd", true]));
	const lines = ["c:dropLines", "c:hiLowLines", "c:upDownBars"].flatMap((name) =>
		descendants(find(chart, "c:plotArea"), name),
	);
	expect(lines, "Lines and Up/Down Bars, disabled for a column chart").toHaveLength(0);
});

test("slides.chart-design.axes", async () => {
	const tool = await blankWithChart();
	await tool.run("chart.add-element", {
		element: "Gridlines",
		option: "Primary Major Horizontal",
		on: false,
	});
	await tool.run("chart.add-element", {
		element: "Axis Titles",
		option: "Primary Vertical",
		on: true,
	});
	await tool.run("chart.add-element", { element: "Axes", option: "Primary Horizontal", on: false });
	const plot = find(savedChart(await savePptx(tool)), "c:chart/c:plotArea");
	const value = find(plot, "c:valAx");
	expect(find(value, "c:majorGridlines")).toBeUndefined();
	expect(runText(find(value, "c:title"))).toBe("Axis Title");
	expect(flag(find(plot, "c:catAx/c:delete"))).toBe(true);
});

test("slides.chart-design.analysis", async () => {
	const chosen = random("slides.chart-design.analysis").int(1, 3);
	const tool = await blankWithChart();
	await expect(
		tool.run("chart.add-element", { element: "Trendline", option: "Linear" }),
	).rejects.toThrow();
	await tool.run("chart.add-element", {
		element: "Trendline",
		option: "Linear",
		series: `Series ${chosen}`,
	});
	await tool.run("chart.add-element", { element: "Error Bars", option: "Standard Error" });
	const series = plotSeries(savedChart(await savePptx(tool)));
	expect(
		series.map((each) =>
			findAll(each, "c:trendline").map((line) => valOf(line, "c:trendlineType")),
		),
	).toEqual(numbers(1, 3).map((index) => (index === chosen ? ["linear"] : [])));
	expect(
		series.map((each) => [
			...new Set(findAll(each, "c:errBars").map((bars) => valOf(bars, "c:errValType"))),
		]),
	).toEqual(Array(3).fill(["stdErr"]));
});

test("slides.chart-design.colours", async () => {
	const tool = await blankWithChart();
	const first = plotSeries(savedChart(await savePptx(tool))).map(seriesColour);
	expect(first.map((colour) => colour.value)).toEqual(["accent1", "accent2", "accent3"]);
	await tool.run("chart.colours", { palette: "Monochromatic Palette 1" });
	const second = plotSeries(savedChart(await savePptx(tool))).map(seriesColour);
	expect(second.map((colour) => colour.value)).toEqual(["accent1", "accent1", "accent1"]);
	expect(new Set(second.map((colour) => colour.mods.join(" "))).size).toBe(3);
});

test("slides.chart-design.type", async () => {
	const tool = await blankWithChart();
	expect(await dialogSettings(tool, "chart.change-type")).toMatchObject({
		type: "Clustered Column",
	});
	await tool.run("chart.change-type", { type: "Line with Markers" });
	const part = savedChart(await savePptx(tool));
	const plot = find(part, "c:chart/c:plotArea");
	expect(find(plot, "c:barChart")).toBeUndefined();
	const line = find(plot, "c:lineChart");
	expect(line).toBeDefined();
	const series = findAll(line, "c:ser");
	expect(series.map(seriesData)).toEqual(
		SAMPLE.series.map((each) => ({ ...each, categories: SAMPLE.categories })),
	);
	expect(flag(find(line, "c:marker")) ?? true, "markers on the chart group").toBe(true);
	expect(series.map((each) => valOf(each, "c:marker/c:symbol"))).not.toContain("none");
	expect(find(part, "c:chart/c:title")).toBeDefined();
	expect(find(part, "c:chart/c:legend")).toBeDefined();
});

test("slides.chart-design.styles", async () => {
	const tool = await blankWithChart();
	const chart = chartOf(tool);
	expect(chart.styles).toEqual(numbers(1, 14).map((style) => `Style ${style}`));
	expect(chart.layouts).toEqual(numbers(1, 11).map((layout) => `Layout ${layout}`));
	const first = chartText(await savePptx(tool));
	await tool.run("chart.style", { style: "Style 8" });
	expect(chartText(await savePptx(tool)), "Style 8's look").not.toBe(first);
	await tool.run("chart.style", { style: "Style 1" });
	expect(chartText(await savePptx(tool))).toBe(first);
});
