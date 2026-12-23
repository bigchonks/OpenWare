import { expect, test } from "vitest";
import {
	cellAt,
	expectSelected,
	openFile,
	type Press,
	paragraphsIn,
	place,
	random,
	textAt,
	textOf,
} from "./support.ts";
import {
	capital,
	flagged,
	misspelling,
	type RealReport,
	realLine,
	realReport,
	replaceAll,
	suggestionsAt,
} from "./support-review.ts";

test("press.spelling.typing", async () => {
	const values = random("press.spelling.typing");
	const line = realLine(values);
	const { wrong } = misspelling(values);
	const old = values.pick([line.brown, line.fox, line.lazy]);
	const tool = await openFile(line.file);
	expect(tool.state().misspellings).toEqual([]);
	await replaceAll(tool, old, wrong);
	const start = line.text.indexOf(old);
	expect(tool.state().misspellings).toHaveLength(1);
	expect(tool.state().misspellings[0]).toMatchObject({
		...{ kind: "misspelt", word: wrong, in: null, paragraph: 1 },
		...{ start, end: start + wrong.length },
	});
});

test("press.spelling.suggestion", async () => {
	const values = random("press.spelling.suggestion");
	const line = realLine(values);
	const { wrong, right } = misspelling(values);
	const old = values.pick([line.brown, line.fox, line.lazy]);
	const tool = await openFile(line.file);
	await replaceAll(tool, old, wrong);
	expect(await suggestionsAt(tool, wrong)).toContain(right);
	await tool.run("review.change-spelling", { to: right });
	expect(textAt(tool, 1)).toBe(line.with(old, right));
	expect(tool.state().misspellings).toEqual([]);
});

/** The report with the place that stands twice changed to `wrong`, and the cursor at the start. */
async function openMisspelt(report: RealReport, wrong: string): Promise<Press> {
	const tool = await openFile(report.file);
	await replaceAll(tool, report.twice, wrong);
	await place(tool, 1);
	return tool;
}

const cellText = (tool: Press, report: RealReport): string =>
	cellAt(tool, { table: 1, row: report.row, column: 1 })
		.blocks.map((block) => (block.kind === "paragraph" ? textOf(block) : ""))
		.join("\n");

test("press.spelling.pane", async () => {
	const values = random("press.spelling.pane");
	const report = realReport(values);
	const pair = misspelling(values);
	const [wrong, right] = [capital(pair.wrong), capital(pair.right)];
	const tool = await openMisspelt(report, wrong);
	const found = await tool.run("review.spelling");
	expect(found).toMatchObject({ kind: "misspelt", word: wrong, paragraph: report.paragraph });
	expectSelected(tool, { paragraph: report.paragraph, start: 0, end: wrong.length });
	await tool.run("review.ignore-spelling");
	const cell = { table: 1, row: report.row, column: 1 };
	expectSelected(tool, { in: cell, paragraph: 1, start: 0, end: wrong.length });
	await tool.run("review.change-spelling", { to: right });
	expect(cellText(tool, report)).toBe(right);
	expect(textAt(tool, report.paragraph)).toBe(wrong);
	expect(tool.state().misspellings).toEqual([]);
	expect(await tool.run("review.spelling")).toBeNull();
});

test("press.spelling.all", async () => {
	const values = random("press.spelling.all");
	const report = realReport(values);
	const pair = misspelling(values);
	const [wrong, right] = [capital(pair.wrong), capital(pair.right)];
	const tool = await openMisspelt(report, wrong);
	const both = () => [textAt(tool, report.paragraph), cellText(tool, report)];
	await tool.run("review.spelling");
	expect(await tool.run("review.change-all-spelling", { to: right })).toBe(2);
	expect(both()).toEqual([right, right]);
	await tool.run("edit.undo");
	expect(both()).toEqual([wrong, wrong]);
	expect(flagged(tool)).toEqual([wrong, wrong]);
	await tool.run("review.spelling");
	await tool.run("review.ignore-all-spelling");
	expect(both()).toEqual([wrong, wrong]);
	expect(tool.state().misspellings).toEqual([]);
});

test("press.spelling.repeated", async () => {
	const line = realLine(random("press.spelling.repeated"));
	const tool = await openFile(line.file);
	await replaceAll(tool, line.brown, line.quick);
	await place(tool, 1);
	const start = "The ".length + line.quick.length + 1;
	const range = { paragraph: 1, start, end: start + line.quick.length };
	const found = await tool.run("review.next-misspelling");
	expect(found).toMatchObject({ kind: "repeated", word: line.quick, ...range });
	expectSelected(tool, range);
	await tool.run("review.delete-repeated-word");
	expect(paragraphsIn(tool).map(textOf)).toEqual([line.with(`${line.brown} `, "")]);
	expect(tool.state().misspellings).toEqual([]);
});

test("press.spelling.ignored", async () => {
	const values = random("press.spelling.ignored");
	const line = realLine(values);
	const { wrong, right } = misspelling(values);
	const tool = await openFile(line.file);
	const ignored = [
		`${wrong}${values.int(2, 9)}`,
		`www.${wrong}.com`,
		misspelling(values).wrong.toUpperCase(),
	];
	let old = line.fox;
	for (const next of ignored) {
		await replaceAll(tool, old, next);
		expect(textAt(tool, 1)).toBe(line.with(line.fox, next));
		expect(flagged(tool), next).toEqual([]);
		old = next;
	}
	await replaceAll(tool, line.lazy, wrong);
	expect(flagged(tool)).toEqual([wrong]);
	expect(await suggestionsAt(tool, wrong)).toContain(right);
});
