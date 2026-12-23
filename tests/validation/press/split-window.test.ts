import { expect, test } from "vitest";
import {
	expectCursor,
	makeChapters,
	makeDocument,
	makeLine,
	openFile,
	place,
	random,
	textAt,
	word,
} from "./support.ts";

test("press.split-window.split", async () => {
	const values = random("press.split-window.split");
	const book = makeChapters(values, values.int(4, 7));
	const page = values.int(3, book.count);
	const tool = await openFile(book.file);
	await place(tool, 1);
	await tool.run("view.split");
	await tool.run("view.activate-pane", { pane: "lower" });
	await tool.run("view.scroll", { page });
	expect(tool.state().panes).toMatchObject([
		{ share: 50, active: false, page: 1 },
		{ share: 50, active: true, page },
	]);
	expectCursor(tool, 1, 0);
	await tool.run("view.split");
	expect(tool.state().panes).toMatchObject([{ page }]);
});

test("press.split-window.edit", async () => {
	const values = random("press.split-window.edit");
	const line = makeLine(values);
	const { text } = line.paragraph(1);
	const typed = `${word(values)} `;
	const tool = await openFile(line.file);
	await tool.run("view.split");
	await tool.run("view.activate-pane", { pane: "lower" });
	await place(tool, 1);
	await tool.run("text.type", { text: typed });
	expect(textAt(tool, 1)).toBe(typed + text);
	expect(tool.state().panes).toHaveLength(2);
	expect(tool.state().undo).toHaveLength(1);
	await tool.run("edit.undo");
	expect(textAt(tool, 1)).toBe(text);
});

test("press.split-window.own-view", async () => {
	const values = random("press.split-window.own-view");
	const percent = values.int(50, 90);
	const tool = await openFile(makeDocument(values).file);
	await tool.run("view.split");
	await tool.run("view.activate-pane", { pane: "lower" });
	await tool.run("view.draft");
	await tool.run("view.zoom", { percent });
	expect(tool.state().panes).toMatchObject([
		{ view: "print-layout", zoom: { percent: 100 }, active: false },
		{ view: "draft", zoom: { percent }, active: true },
	]);
});

test("press.split-window.focus", async () => {
	const tool = await openFile(makeDocument(random("press.split-window.focus")).file);
	await tool.run("view.navigation-pane", { on: true });
	await tool.run("view.split");
	await tool.run("view.activate-pane", { pane: "upper" });
	expect(tool.state().focusedPart).toBe("document");
	const read: string[] = [];
	for (let press = 1; press <= 6; press++) {
		await tool.run("view.next-pane");
		read.push(tool.state().focusedPart);
	}
	expect(read).toEqual([
		...["lower-pane", "status-bar", "menu-bar", "toolbar-row", "navigation-pane", "document"],
	]);
	await tool.run("view.previous-pane");
	expect(tool.state().focusedPart).toBe("navigation-pane");
});
