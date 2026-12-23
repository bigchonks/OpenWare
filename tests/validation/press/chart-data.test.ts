import { expect, test } from "vitest";
import {
	COLUMNS,
	cached,
	gridOf,
	plotSeries,
	SAMPLE,
	seriesData,
} from "../../harness/office/chart-read.ts";
import {
	find,
	objectNames,
	openFile,
	problemAfter,
	random,
	readDocx,
	selectObjects,
} from "./support.ts";
import {
	chartOf,
	chartPart,
	kinds,
	makeChartDocument,
	newWithChart,
	saveChart,
	words,
} from "./support-media.ts";

const names = (series: readonly { readonly name: string }[]) => series.map((each) => each.name);

test("press.chart-data.edit", async () => {
	const values = random("press.chart-data.edit");
	const [series, category, value] = [values.int(1, 3), values.int(1, 4), values.int(10, 99)];
	const wrong = `${values.int(1, 9)}Z`;
	const tool = await newWithChart();
	const shown = () => chartOf(tool).series[series - 1]?.values[category - 1];
	await tool.run("chart.set-data", { cells: { [`${COLUMNS[series]}${category + 1}`]: value } });
	expect(shown()).toBe(value);
	const problem = await problemAfter(tool, () =>
		tool.run("chart.set-data", { cells: { [wrong]: 5 } }),
	);
	expect(problem).toBe(`${wrong} is not a cell.`);
	await tool.run("edit.undo");
	expect(objectNames(tool)).toEqual(["Chart 1"]);
	expect(shown()).toBe(SAMPLE.series[series - 1]?.values[category - 1]);
});

test("press.chart-data.extend", async () => {
	const values = random("press.chart-data.extend");
	const [name = "", category = ""] = words(values, 2);
	const typed = [2, 3, 4, 5].map((row) => [`E${row}`, values.int(1, 9)] as const);
	const tool = await newWithChart();
	await tool.run("chart.set-data", { cells: { E1: name, ...Object.fromEntries(typed) } });
	await tool.run("chart.set-data", { cells: { A6: category } });
	const chart = chartOf(tool);
	expect(names(chart.series)).toEqual([...names(SAMPLE.series), name]);
	expect(chart.categories).toEqual([...SAMPLE.categories, category]);
	expect(chart.series[3]?.values).toEqual([...typed.map(([, value]) => value), null]);
	expect(chart.series.map((series) => series.values[4])).toEqual([null, null, null, null]);
	expect(chart.series[3]?.fill.colour?.theme).toBe("Accent 4");
	const saved = plotSeries(await saveChart(tool))[3];
	expect(cached(find(saved, "c:val")).ref).toBe("Sheet1!$E$2:$E$6");
});

test("press.chart-data.delete", async () => {
	const values = random("press.chart-data.delete");
	const [column, row] = [values.int(2, 4), values.int(2, 5)];
	const without = <Item>(items: readonly Item[], at: number) =>
		items.filter((_, index) => index !== at);
	const tool = await newWithChart();
	await tool.run("chart.data-delete", { column: COLUMNS[column - 1] });
	await tool.run("chart.data-delete", { row });
	const categories = without(SAMPLE.categories, row - 2);
	const series = without(SAMPLE.series, column - 2).map((each) => ({
		name: each.name,
		values: without<number>(each.values, row - 2),
	}));
	const deleted = chartOf(tool);
	expect(names(deleted.series)).toEqual(names(series));
	expect(deleted.categories).toEqual(categories);
	expect(deleted.grid).toEqual(gridOf(categories, series));
	await tool.run("chart.data-insert", { row: 3 });
	const [first, ...rest] = categories;
	const inserted = chartOf(tool);
	expect(inserted.categories).toEqual([first, "", ...rest]);
	expect([inserted.grid.A2, inserted.grid.A4]).toEqual([first, rest[0]]);
});

test("press.chart-data.switch", async () => {
	const tool = await newWithChart();
	const typed = random("press.chart-data.switch").int(11, 99);
	await tool.run("chart.set-data", { cells: { B2: typed } });
	const { grid } = chartOf(tool);
	await tool.run("chart.switch-row-column");
	const chart = chartOf(tool);
	expect(names(chart.series)).toEqual(SAMPLE.categories);
	expect(chart.categories).toEqual(names(SAMPLE.series));
	expect(chart.series[0]?.values).toEqual([typed, 2.4, 2]);
	expect(chart.grid).toEqual(grid);
	const saved = plotSeries(await saveChart(tool))[0];
	expect(cached(find(saved, "c:val")).ref).toBe("Sheet1!$B$2:$D$2");
});

test("press.chart-data.select", async () => {
	const removed = random("press.chart-data.select").int(0, 2);
	const kept = SAMPLE.series.filter((_, index) => index !== removed).reverse();
	const tool = await newWithChart();
	await tool.run("chart.select-data", { series: names(kept) });
	expect(names(chartOf(tool).series)).toEqual(names(kept));
	expect(chartOf(tool).grid).toEqual(gridOf(SAMPLE.categories, kept));
	const problem = await problemAfter(tool, () => tool.run("chart.select-data", { series: [] }));
	expect(problem).toBe("A chart needs at least one series.");
	expect(names(chartOf(tool).series)).toEqual(names(kept));
});

test("press.chart-data.workbook", async () => {
	const values = random("press.chart-data.workbook");
	const made = makeChartDocument(values);
	const value = values.int(100, 999);
	const tool = await openFile(made.file);
	await selectObjects(tool, "Chart 1");
	await tool.run("chart.set-data", { cells: { B2: value } });
	const file = await tool.save();
	const docx = readDocx(file);
	const part = docx.xml(chartPart(docx));
	expect(seriesData(plotSeries(part)[0]).values[0]).toBe(value);
	expect(find(part, "c:externalData"), "c:externalData").toBeUndefined();
	expect(docx.paths.filter((path) => path.toLowerCase().endsWith(".xlsx"))).toEqual([]);
	const again = await openFile(file);
	expect(kinds(again)).toEqual(["chart"]);
	expect(chartOf(again).grid.B2).toBe(value);
});
