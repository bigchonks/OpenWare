import { expect, test } from "vitest";
import {
	blocksIn,
	expectSelected,
	makeDocument,
	openFile,
	openFixture,
	random,
	word,
} from "./support.ts";
import { search } from "./support-files.ts";

test("press.search.run", async () => {
	const report = makeDocument(random("press.search.run"));
	const tool = await openFile(report.file);
	expect(await search(tool, "sel all")).toContainEqual({
		...{ name: "Select All", menu: "Edit > Select", shortcut: "Ctrl+A", enabled: true },
	});
	await tool.run("help.search-run", { name: "Select All" });
	const { selection } = tool.state();
	expectSelected(tool, { paragraph: 1, start: 0, to: 11, end: report.paragraph(11).text.length });
	await tool.run("text.place", { paragraph: 1 });
	await tool.run("select.all");
	expect(selection).toEqual(tool.state().selection);
});

test("press.search.comments", async () => {
	const tool = await openFixture("report.docx");
	const results = await search(tool, "comment");
	expect(results).toContainEqual({
		...{ name: "Comment", menu: "Insert", shortcut: "Ctrl+Alt+M", enabled: true },
	});
	const review = results.filter((result) => result.menu.startsWith("Review"));
	expect(review.find((result) => result.name === "Delete Comment")?.enabled).toBe(false);
});

test("press.search.disabled", async () => {
	const report = makeDocument(random("press.search.disabled"));
	const tool = await openFile(report.file);
	expect(await search(tool, "undo")).toContainEqual(
		expect.objectContaining({ name: "Undo", menu: "Edit", enabled: false }),
	);
	const before = blocksIn(tool);
	await tool.run("help.search-run", { name: "Undo", menu: "Edit" }).catch(() => undefined);
	expect(blocksIn(tool)).toEqual(before);
});

test("press.search.none", async () => {
	const values = random("press.search.none");
	const tool = await openFixture("report.docx");
	expect(await search(tool, `zzz${word(values).toLowerCase()}`)).toEqual([]);
});
