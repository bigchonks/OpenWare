import { expect, test } from "vitest";
import { find, numbers, openFile, random, readPptx, savePptx } from "./support.ts";
import {
	blankWithChart,
	COLUMNS,
	cached,
	chartOf,
	gridOf,
	makeChartDeck,
	plotSeries,
	SAMPLE,
	savedChart,
	seriesData,
	words,
} from "./support-tables.ts";

test("slides.chart-data.edit", async () => {
	const values = random("slides.chart-data.edit");
	const [series, category, value] = [values.int(1, 3), values.int(1, 4), values.int(11, 99)];
	const tool = await blankWithChart();
	const cell = `${COLUMNS[series]}${category + 1}`;
	await tool.run("chart.set-data", { cells: { [cell]: value } });
	expect(chartOf(tool).series[series - 1]?.values[category - 1]).toBe(value);
	await tool.run("edit.undo");
	expect(chartOf(tool).series[series - 1]?.values[category - 1]).toBe(
		SAMPLE.series[series - 1]?.values[category - 1],
	);
});

test("slides.chart-data.extend", async () => {
	const values = random("slides.chart-data.extend");
	const [name = "", category = ""] = words(values, 2);
	const typed = numbers(1, 4).map(() => values.int(1, 9));
	const tool = await blankWithChart();
	await tool.run("chart.set-data", {
		cells: Object.fromEntries([
			["E1", name],
			...typed.map((value, index) => [`E${index + 2}`, value]),
		]),
	});
	await tool.run("chart.set-data", { cells: { A6: category } });
	const chart = chartOf(tool);
	expect(chart.series.map((series) => series.name)).toEqual([
		...SAMPLE.series.map((series) => series.name),
		name,
	]);
	expect(chart.categories).toEqual([...SAMPLE.categories, category]);
	expect(chart.series[3]?.values).toEqual([...typed, null]);
	expect(chart.series.map((series) => series.values[4] ?? null)).toEqual([null, null, null, null]);
	expect(chart.series[3]?.fill.colour?.theme).toBe("Accent 4");
	const saved = plotSeries(savedChart(await savePptx(tool)))[3];
	expect(cached(find(saved, "c:val")).ref).toBe("Sheet1!$E$2:$E$6");
});

test("slides.chart-data.delete", async () => {
	const values = random("slides.chart-data.delete");
	const [column, row] = [values.int(2, 4), values.int(2, 5)];
	const tool = await blankWithChart();
	await tool.run("chart.data-delete", { column: COLUMNS[column - 1] });
	await tool.run("chart.data-delete", { row });
	const categories = SAMPLE.categories.filter((_, index) => index !== row - 2);
	const series = SAMPLE.series
		.filter((_, index) => index !== column - 2)
		.map((each) => ({
			name: each.name,
			values: each.values.filter((_, index) => index !== row - 2),
		}));
	const chart = chartOf(tool);
	expect(chart.series.map((each) => each.name)).toEqual(series.map((each) => each.name));
	expect(chart.categories).toEqual(categories);
	expect(chart.grid).toEqual(gridOf(categories, series));
});

test("slides.chart-data.switch", async () => {
	const values = random("slides.chart-data.switch");
	const typed = numbers(1, 3).map(() => values.int(11, 99));
	const tool = await blankWithChart();
	await tool.run("chart.set-data", { cells: { B2: typed[0], C2: typed[1], D2: typed[2] } });
	const { grid } = chartOf(tool);
	await tool.run("chart.switch-row-column");
	const chart = chartOf(tool);
	expect(chart.byRow).toBe(true);
	expect(chart.series.map((series) => series.name)).toEqual(SAMPLE.categories);
	expect(chart.categories).toEqual(SAMPLE.series.map((series) => series.name));
	expect(chart.series[0]?.values).toEqual(typed);
	expect(chart.grid).toEqual(grid);
	const saved = plotSeries(savedChart(await savePptx(tool)))[0];
	expect(cached(find(saved, "c:val")).ref).toBe("Sheet1!$B$2:$D$2");
});

test("slides.chart-data.select", async () => {
	const values = random("slides.chart-data.select");
	const removed = values.int(0, 2);
	const kept = SAMPLE.series.filter((_, index) => index !== removed).reverse();
	const tool = await blankWithChart();
	await tool.run("chart.select-data", { series: kept.map((series) => series.name) });
	const chart = chartOf(tool);
	expect(chart.series.map((series) => series.name)).toEqual(kept.map((series) => series.name));
	expect(chart.grid).toEqual(gridOf(SAMPLE.categories, kept));
});

test("slides.chart-data.workbook", async () => {
	const values = random("slides.chart-data.workbook");
	const deck = makeChartDeck(values);
	const value = values.int(100, 999);
	const tool = await openFile(deck.file);
	await tool.run("object.select", { objects: ["Chart 2"] });
	await tool.run("chart.set-data", { cells: { B2: value } });
	const file = await tool.save();
	const pptx = readPptx(file);
	const part = savedChart(pptx, "Chart 2");
	expect(seriesData(plotSeries(part)[0]).values[0]).toBe(value);
	expect(find(part, "c:externalData")).toBeUndefined();
	expect(pptx.paths.filter((path) => path.toLowerCase().endsWith(".xlsx"))).toEqual([]);
	const again = await openFile(file);
	expect(chartOf(again, "Chart 2").grid.B2).toBe(value);
});
