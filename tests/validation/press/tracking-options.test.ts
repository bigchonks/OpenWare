import { expect, test } from "vitest";
import {
	dialogSettings,
	expectSettings,
	isOn,
	makeDocument,
	makeLine,
	openFile,
	openFixture,
	paragraphAt,
	place,
	random,
	runsBetween,
	saveDocx,
	selectText,
	setting,
	textAt,
	word,
} from "./support.ts";
import { changesOf, comment, makeReview, moveParagraph, openTracked } from "./support-review.ts";

test("press.tracking-options.show", async () => {
	const review = makeReview(random("press.tracking-options.show"));
	const tool = await openFile(review.file);
	await tool.run("tracking.options", { insertionsDeletions: false, reviewingPane: "Vertical" });
	const { markup, reviewingPane } = tool.state();
	expect(textAt(tool, 1)).toBe(review.accepted);
	expect(markup.insertionsDeletions).toBe(false);
	expect(reviewingPane).toMatchObject({ as: "vertical", total: 4 });
});

test("press.tracking-options.formatting", async () => {
	const values = random("press.tracking-options.formatting");
	const line = makeLine(values);
	const { text, start, end } = line.word(1, values.int(2, 6));
	const tool = await openTracked(line.file);
	await tool.run("tracking.advanced-options", { trackFormatting: false });
	await selectText(tool, 1, text);
	await tool.run("text.bold");
	const runs = runsBetween(paragraphAt(tool, 1), start, end);
	expect(runs.every((run) => run.bold)).toBe(true);
	expect(changesOf(tool)).toEqual([]);
	expect(isOn(setting(await saveDocx(tool), "w:doNotTrackFormatting"))).toBe(true);
});

test("press.tracking-options.moves", async () => {
	const report = makeDocument(random("press.tracking-options.moves"));
	const { text } = report.paragraph(5);
	const tool = await openTracked(report.file);
	await tool.run("tracking.advanced-options", { trackMoves: false });
	await moveParagraph(tool);
	expect([textAt(tool, 5), textAt(tool, 10)]).toEqual([text, text]);
	const { changes } = tool.state();
	expect([...new Set(changes.map((change) => change.kind))]).toEqual(["Deleted", "Inserted"]);
	const holding = changes.filter((change) => change.text.includes(text));
	expect(holding.map(({ kind, paragraph }) => [kind, paragraph])).toEqual([
		["Deleted", 5],
		["Inserted", 10],
	]);
});

test("press.tracking-options.user-name", async () => {
	const values = random("press.tracking-options.user-name");
	const line = makeLine(values);
	const [first, last] = [word(values), word(values)];
	const [userName, text] = [`${first} ${last}`, word(values)];
	const typed = `${word(values)} `;
	const tool = await openFile(line.file);
	await tool.run("file.options", { userName });
	await tool.run("tracking.track-changes", { on: true });
	await place(tool, 1);
	await tool.run("text.type", { text: typed });
	await comment(tool, line.word(1, values.int(2, 6)).text, text);
	expect(changesOf(tool)).toEqual([["Inserted", userName, typed]]);
	expect(tool.state().comments).toHaveLength(1);
	expect(tool.state().comments[0]).toMatchObject({
		...{ author: userName, text, initials: `${first.charAt(0)}${last.charAt(0)}` },
	});
});

test("press.tracking-options.settings", async () => {
	const tool = await openFixture("fox.docx");
	await expectSettings(tool, "press.tracking-options");
	expect(await dialogSettings(tool, "tracking.options")).toMatchObject({
		balloons: "Comments and formatting",
		reviewingPane: "Off",
	});
});
