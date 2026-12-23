import { expect, test } from "vitest";
import {
	dialogSettings,
	expectFrame,
	find,
	findAll,
	objectNamed,
	openFile,
	openFixture,
	type Pptx,
	random,
	readPptx,
	savePptx,
	slideAt,
} from "./support.ts";
import {
	cached,
	chartOf,
	chartPart,
	flag,
	gridOf,
	makeChartDeck,
	SAMPLE,
	savedChart,
	seriesData,
	valOf,
} from "./support-tables.ts";

/** The chart part of Chart 2 and the embedded workbook it relates to, by path. */
const chartFiles = (pptx: Pptx) => {
	const chart = chartPart(pptx, "Chart 2");
	const workbook = pptx.relationships(chart).find((each) => each.type.endsWith("/package"));
	return { chart, workbook: workbook?.target ?? "" };
};

test("slides.charts.insert", async () => {
	const tool = await openFixture("blank.pptx");
	await tool.run("chart.insert", { type: "Clustered Column" });
	const object = objectNamed(tool, "Chart 1", 1);
	expect(object.kind).toBe("chart");
	expectFrame(object, { left: 160, top: 90, width: 640, height: 360 });
	const chart = chartOf(tool);
	expect(chart.type).toBe("Clustered Column");
	expect(chart.series.map((series) => series.name)).toEqual(["Series 1", "Series 2", "Series 3"]);
	expect(chart.categories).toEqual(SAMPLE.categories);
	expect(chart.series[0]?.values).toEqual([4.3, 2.5, 3.5, 4.5]);
	expect(chart.title).toBe("Chart Title");
	expect(chart.legend).toBe("bottom");
	expect(chart.dataOpen).toBe(true);
});

test("slides.charts.saved", async () => {
	const tool = await openFixture("blank.pptx");
	await tool.run("chart.insert", { type: "Clustered Column" });
	const part = savedChart(await savePptx(tool));
	const bars = find(part, "c:chart/c:plotArea/c:barChart");
	expect(
		["c:barDir", "c:grouping", "c:gapWidth", "c:overlap"].map((name) => valOf(bars, name)),
	).toEqual(["col", "clustered", "219", "-27"]);
	const series = findAll(bars, "c:ser");
	expect(
		series.map((each) => {
			const values = cached(find(each, "c:val"));
			return {
				name: cached(find(each, "c:tx")),
				categories: cached(find(each, "c:cat")),
				values: { ref: values.ref, points: values.points.map(Number) },
			};
		}),
	).toEqual(
		SAMPLE.series.map((each, index) => {
			const column = "BCD"[index] ?? "";
			return {
				name: { ref: `Sheet1!$${column}$1`, points: [each.name] },
				categories: { ref: "Sheet1!$A$2:$A$5", points: SAMPLE.categories },
				values: { ref: `Sheet1!$${column}$2:$${column}$5`, points: each.values },
			};
		}),
	);
	expect(find(part, "c:externalData")).toBeUndefined();
});

test("slides.charts.pie", async () => {
	const tool = await openFixture("blank.pptx");
	await tool.run("chart.insert", { type: "Pie" });
	const part = savedChart(await savePptx(tool));
	const pie = find(part, "c:chart/c:plotArea/c:pieChart");
	expect(flag(find(pie, "c:varyColors"))).toBe(true);
	expect(findAll(pie, "c:ser").map(seriesData)).toEqual([
		{
			name: "Sales",
			categories: ["1st Qtr", "2nd Qtr", "3rd Qtr", "4th Qtr"],
			values: [8.2, 3.2, 1.4, 1.2],
		},
	]);
	expect(find(part, "c:chart/c:title")).toBeDefined();
	expect(chartOf(tool).title).toBe("Sales");
});

test("slides.charts.scatter", async () => {
	const tool = await openFixture("blank.pptx");
	await tool.run("chart.insert", { type: "Scatter" });
	const scatter = find(savedChart(await savePptx(tool)), "c:chart/c:plotArea/c:scatterChart");
	const series = findAll(scatter, "c:ser");
	expect(series).toHaveLength(1);
	const [only] = series;
	expect(seriesData(only).name).toBe("Y-Values");
	expect(cached(find(only, "c:xVal")).points.map(Number)).toEqual([0.7, 1.8, 2.6]);
	expect(seriesData(only).values).toEqual([2.7, 3.2, 0.8]);
	const noLines =
		valOf(scatter, "c:scatterStyle") === "marker" ||
		find(only, "c:spPr/a:ln/a:noFill") !== undefined;
	expect(noLines, "drawn without lines").toBe(true);
	expect(valOf(only, "c:marker/c:symbol"), "drawn with markers").not.toBe("none");
});

test("slides.charts.opened", async () => {
	const deck = makeChartDeck(random("slides.charts.opened"));
	const tool = await openFile(deck.file);
	await tool.run("object.select", { objects: ["Chart 2"] });
	expect(chartOf(tool, "Chart 2").grid).toEqual(
		gridOf(deck.categories, [{ name: deck.series, values: deck.values }]),
	);
	const [before, after] = [readPptx(deck.file.bytes), await savePptx(tool)];
	const [was, is] = [chartFiles(before), chartFiles(after)];
	expect(after.bytes(is.chart)).toEqual(before.bytes(was.chart));
	expect(after.bytes(is.workbook)).toEqual(before.bytes(was.workbook));
});

test("slides.charts.settings", async () => {
	const values = random("slides.charts.settings");
	const type = values.pick([
		"Stacked Column",
		"3-D Clustered Column",
		"Line with Markers",
		"Pie",
		"Doughnut",
		"Clustered Bar",
		"Area",
		"Scatter",
		"Bubble",
		"Radar",
		"Clustered Column - Line",
	]);
	const tool = await openFixture("blank.pptx");
	expect(await dialogSettings(tool, "chart.insert")).toMatchObject({ type: "Clustered Column" });
	expect(await dialogSettings(tool, "chart.insert", { type })).toMatchObject({ type });
	expect(slideAt(tool, 1).objects.filter((object) => object.kind === "chart")).toEqual([]);
});
