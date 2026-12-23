import { expect, test } from "vitest";
import {
	cached,
	flag,
	gridOf,
	SAMPLE,
	seriesData,
	valOf,
} from "../../harness/office/chart-read.ts";
import {
	dialogSettings,
	expectSettings,
	find,
	findAll,
	makeLine,
	newDocument,
	objectNamed,
	openFile,
	place,
	random,
	readDocx,
	saveDocx,
	selectObjects,
	textAt,
} from "./support.ts";
import {
	chartOf,
	chartPart,
	expectSize,
	GRAPHIC,
	makeChartDocument,
	newWithChart,
	OBJECT,
	saveChart,
} from "./support-media.ts";

test("press.charts.insert", async () => {
	const values = random("press.charts.insert");
	const line = makeLine(values);
	const { text } = line.paragraph(1);
	const { start } = line.word(1, values.int(2, 7));
	const tool = await openFile(line.file);
	await place(tool, 1, start);
	await tool.run("chart.insert", { type: "Clustered Column" });
	expect(textAt(tool, 1)).toBe(text.slice(0, start) + OBJECT + text.slice(start));
	expect(tool.state().selection.objects).toEqual(["Chart 1"]);
	expect(objectNamed(tool, "Chart 1").kind).toBe("chart");
	expectSize(objectNamed(tool, "Chart 1"), GRAPHIC);
	const chart = chartOf(tool);
	expect(chart.categories).toEqual(SAMPLE.categories);
	expect(chart.series.map((series) => series.name)).toEqual(["Series 1", "Series 2", "Series 3"]);
	expect(chart.series[0]?.values).toEqual([4.3, 2.5, 3.5, 4.5]);
	expect([chart.title, chart.legend, chart.dataOpen]).toEqual(["Chart Title", "bottom", true]);
});

test("press.charts.saved", async () => {
	const docx = await saveDocx(await newWithChart());
	expect(objectNamed(docx, "Chart 1").xml.name).toBe("wp:inline");
	const part = docx.xml(chartPart(docx));
	const bars = find(part, "c:chart/c:plotArea/c:barChart");
	expect(
		["c:barDir", "c:grouping", "c:gapWidth", "c:overlap"].map((name) => valOf(bars, name)),
	).toEqual(["col", "clustered", "219", "-27"]);
	const series = findAll(bars, "c:ser");
	expect(series.map(seriesData)).toEqual(
		SAMPLE.series.map((each) => ({ ...each, categories: SAMPLE.categories })),
	);
	expect(
		series.map((each) => ["c:tx", "c:cat", "c:val"].map((name) => cached(find(each, name)).ref)),
	).toEqual(
		["B", "C", "D"].map((column) => [
			`Sheet1!$${column}$1`,
			"Sheet1!$A$2:$A$5",
			`Sheet1!$${column}$2:$${column}$5`,
		]),
	);
	expect(find(part, "c:externalData"), "c:externalData").toBeUndefined();
});

test("press.charts.pie", async () => {
	const tool = await newDocument();
	await tool.run("chart.insert", { type: "Pie" });
	const part = await saveChart(tool);
	const pie = find(part, "c:chart/c:plotArea/c:pieChart");
	expect(flag(find(pie, "c:varyColors")), "c:varyColors").toBe(true);
	expect(findAll(pie, "c:ser").map(seriesData)).toEqual([
		{
			name: "Sales",
			categories: ["1st Qtr", "2nd Qtr", "3rd Qtr", "4th Qtr"],
			values: [8.2, 3.2, 1.4, 1.2],
		},
	]);
	expect(find(part, "c:chart/c:title"), "c:title").toBeDefined();
	expect(chartOf(tool).title).toBe("Sales");
});

test("press.charts.scatter", async () => {
	const tool = await newDocument();
	await tool.run("chart.insert", { type: "Scatter" });
	const scatter = find(await saveChart(tool), "c:chart/c:plotArea/c:scatterChart");
	const series = findAll(scatter, "c:ser");
	expect(series).toHaveLength(1);
	const [only] = series;
	const { name, categories, values } = seriesData(only);
	expect(name).toBe("Y-Values");
	expect(categories.map(Number), "the x values").toEqual([0.7, 1.8, 2.6]);
	expect(values, "the y values").toEqual([2.7, 3.2, 0.8]);
	const noLines =
		valOf(scatter, "c:scatterStyle") === "marker" ||
		find(only, "c:spPr/a:ln/a:noFill") !== undefined;
	expect(noLines, "drawn without lines").toBe(true);
	expect(valOf(only, "c:marker/c:symbol"), "the marker").not.toBe("none");
});

test("press.charts.opened", async () => {
	const made = makeChartDocument(random("press.charts.opened"));
	const tool = await openFile(made.file);
	await selectObjects(tool, "Chart 1");
	expect(chartOf(tool).grid).toEqual(
		gridOf(made.categories, [{ name: made.series, values: made.values }]),
	);
	const [before, after] = [readDocx(made.file), await saveDocx(tool)].map((docx) => {
		const chart = chartPart(docx);
		return [docx.bytes(chart), docx.bytes(docx.related(chart, "package") ?? "")];
	});
	expect(after?.[0], "the chart part").toEqual(before?.[0]);
	expect(after?.[1], "the workbook").toEqual(before?.[1]);
});

test("press.charts.settings", async () => {
	const tool = await newDocument();
	await expectSettings(tool, "press.charts");
	expect(await dialogSettings(tool, "chart.insert")).toMatchObject({ type: "Clustered Column" });
	expect(tool.state().objects).toEqual([]);
});
