import { expect, test } from "vitest";
import {
	fillOf,
	flag,
	plotSeries,
	SAMPLE,
	seriesColour,
	seriesData,
	titleFills,
	valOf,
} from "../../harness/office/chart-read.ts";
import {
	descendants,
	find,
	findAll,
	numberAt,
	objectNamed,
	random,
	type XmlElement,
} from "./support.ts";
import { expectSize, GRAPHIC, newWithChart, saveChart } from "./support-media.ts";

/** The text of an element's a:t runs, joined. */
const runText = (element: XmlElement | undefined) =>
	descendants(element, "a:t")
		.map((text) => text.text)
		.join("");

/** A new clustered column chart's series as a chart part saves them. */
const SAVED = SAMPLE.series.map((each) => ({ ...each, categories: SAMPLE.categories }));

/** A chart's data, title and legend, which a chart style leaves alone. */
const kept = (part: XmlElement) => ({
	series: plotSeries(part).map(seriesData),
	title: runText(find(part, "c:chart/c:title")),
	legend: valOf(part, "c:chart/c:legend/c:legendPos"),
});

test("press.chart-design.elements", async () => {
	const tool = await newWithChart();
	await tool
		.run("chart.add-element", { element: "Lines", option: "Drop Lines" })
		.catch(() => undefined);
	await tool.run("chart.add-element", { element: "Legend", option: "Right" });
	await tool.run("chart.add-element", { element: "Chart Title", option: "None" });
	await tool.run("chart.add-element", { element: "Data Labels", option: "Outside End" });
	const chart = find(await saveChart(tool), "c:chart");
	expect(valOf(chart, "c:legend/c:legendPos")).toBe("r");
	expect(flag(find(chart, "c:autoTitleDeleted")), "c:autoTitleDeleted").toBe(true);
	expect(find(chart, "c:title"), "c:title").toBeUndefined();
	const bars = find(chart, "c:plotArea/c:barChart");
	const labels = findAll(bars, "c:ser").map((series) => {
		const shown = find(series, "c:dLbls") ?? find(bars, "c:dLbls");
		return [valOf(shown, "c:dLblPos"), flag(find(shown, "c:showVal"))];
	});
	expect(labels, "each series' data labels").toEqual(Array(3).fill(["outEnd", true]));
	expect(descendants(chart, "c:dropLines"), "c:dropLines").toEqual([]);
});

test("press.chart-design.axes", async () => {
	const tool = await newWithChart();
	for (const args of [
		{ element: "Gridlines", option: "Primary Major Horizontal", on: false },
		{ element: "Axis Titles", option: "Primary Vertical", on: true },
		{ element: "Axes", option: "Primary Horizontal", on: false },
	]) {
		await tool.run("chart.add-element", args);
	}
	const plot = find(await saveChart(tool), "c:chart/c:plotArea");
	expect(find(plot, "c:valAx/c:majorGridlines"), "c:majorGridlines").toBeUndefined();
	expect(runText(find(plot, "c:valAx/c:title"))).toBe("Axis Title");
	expect(flag(find(plot, "c:catAx/c:delete")), "the category axis' c:delete").toBe(true);
});

test("press.chart-design.analysis", async () => {
	const chosen = random("press.chart-design.analysis").int(1, 3);
	const tool = await newWithChart();
	const trendline = { element: "Trendline", option: "Linear" };
	await expect(tool.run("chart.add-element", trendline)).rejects.toThrow(
		"Add a trendline based on which series?",
	);
	expect(descendants(await saveChart(tool), "c:trendline"), "c:trendline").toEqual([]);
	await tool.run("chart.add-element", { ...trendline, series: `Series ${chosen}` });
	await tool.run("chart.add-element", { element: "Error Bars", option: "Standard Error" });
	const series = plotSeries(await saveChart(tool));
	expect(
		series.map((each) =>
			findAll(each, "c:trendline").map((line) => valOf(line, "c:trendlineType")),
		),
		"each series' trendlines",
	).toEqual([1, 2, 3].map((number) => (number === chosen ? ["linear"] : [])));
	expect(
		series.map((each) => [
			...new Set(findAll(each, "c:errBars").map((bars) => valOf(bars, "c:errValType"))),
		]),
		"each series' error bars",
	).toEqual(Array(3).fill(["stdErr"]));
});

test("press.chart-design.type", async () => {
	const tool = await newWithChart();
	await tool.run("chart.change-type", { type: "Line with Markers" });
	const part = await saveChart(tool);
	const plot = find(part, "c:chart/c:plotArea");
	expect(find(plot, "c:barChart"), "c:barChart").toBeUndefined();
	const line = find(plot, "c:lineChart");
	const series = findAll(line, "c:ser");
	expect(series.map(seriesData)).toEqual(SAVED);
	expect(flag(find(line, "c:marker")) ?? true, "markers on the chart group").toBe(true);
	expect(series.map((each) => valOf(each, "c:marker/c:symbol"))).not.toContain("none");
	expect(find(part, "c:chart/c:title"), "c:title").toBeDefined();
	expect(find(part, "c:chart/c:legend"), "c:legend").toBeDefined();
	expectSize(objectNamed(tool, "Chart 1"), GRAPHIC);
});

test("press.chart-design.layout", async () => {
	const accent = random("press.chart-design.layout").int(1, 6);
	const tool = await newWithChart();
	await tool.run("chart.quick-layout", { layout: "Layout 5" });
	await tool.run("chart.colours", { palette: `Monochromatic Palette ${accent}` });
	const part = await saveChart(tool);
	const chart = find(part, "c:chart");
	expect(find(chart, "c:title"), "c:title").toBeDefined();
	expect(flag(find(chart, "c:plotArea/c:dTable/c:showKeys")), "c:showKeys").toBe(true);
	expect(find(chart, "c:plotArea/c:valAx/c:title"), "the value axis' title").toBeDefined();
	expect(find(chart, "c:legend"), "c:legend").toBeUndefined();
	const colours = plotSeries(part).map(seriesColour);
	expect(colours.map((colour) => colour.value)).toEqual(Array(3).fill(`accent${accent}`));
	expect(new Set(colours.map((colour) => colour.mods.join(" "))).size, "different shades").toBe(3);
});

test("press.chart-design.styles", async () => {
	const tool = await newWithChart();
	const inserted = kept(await saveChart(tool));
	const area = (part: XmlElement) => find(part, "c:spPr");
	await tool.run("chart.style", { style: "Style 6" });
	const dark = await saveChart(tool);
	expect(["solid tx1", "solid dk1"]).toContain(fillOf(area(dark)));
	expect(fillOf(find(area(dark), "a:ln")) ?? "none", "the chart area's outline").toBe("none");
	const fills = titleFills(find(dark, "c:chart/c:title"));
	expect(fills.length, "the title's runs").toBeGreaterThan(0);
	for (const fill of fills) expect(["solid bg1", "solid lt1"]).toContain(fill);
	expect(kept(dark)).toEqual(inserted);
	await tool.run("chart.style", { style: "Style 1" });
	const light = await saveChart(tool);
	expect(["solid bg1", "solid lt1"]).toContain(fillOf(area(light)));
	expect(numberAt(find(area(light), "a:ln"), "w"), "the outline's w").toBe(9525);
	expect(kept(light)).toEqual(inserted);
});
