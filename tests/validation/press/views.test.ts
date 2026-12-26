import { expect, test } from "vitest";
import {
	expectCursor,
	makeChapters,
	makeDocument,
	makeLine,
	openFile,
	place,
	random,
	saveDocx,
	setting,
	textAt,
} from "./support.ts";
import { expectDisabled } from "./support-pages.ts";

/** The status bar's buttons of the views that a document is edited in. */
const LAYOUTS = ["Print Layout", "Web Layout"];

test("press.views.switch", async () => {
	const values = random("press.views.switch");
	const tool = await openFile(makeDocument(values).file);
	const offset = values.int(1, 20);
	await place(tool, 5, offset);
	expect(tool.state().view).toBe("print-layout");
	for (const [view, button] of [
		["web-layout", ["Web Layout"]],
		["draft", []],
		["print-layout", ["Print Layout"]],
	] as const) {
		await tool.run(`view.${view}`);
		expect(tool.state().view).toBe(view);
		const pressed = LAYOUTS.filter((name) => tool.state().pressed.includes(name));
		expect(pressed, `the view buttons pressed in ${view}`).toEqual(button);
		expectCursor(tool, 5, offset);
	}
	expect(tool.state().undo).toEqual([]);
});

test("press.views.web-disabled", async () => {
	const tool = await openFile(makeDocument(random("press.views.web-disabled")).file);
	expectDisabled(tool, ["insert.page-number"], false);
	await tool.run("view.web-layout");
	expectDisabled(tool, ["insert.page-number"]);
	await tool.run("view.print-layout");
	expectDisabled(tool, ["insert.page-number"], false);
});

test("press.views.read-mode", async () => {
	const values = random("press.views.read-mode");
	const report = makeDocument(values);
	const offset = values.int(1, 20);
	const tool = await openFile(report.file);
	await tool.run("view.web-layout");
	await place(tool, 3, offset);
	await tool.run("view.read-mode");
	expect(tool.state().view).toBe("read-mode");
	expectDisabled(tool, ["text.type"]);
	await tool.run("text.type", { text: "x" }).catch(() => undefined);
	expect(textAt(tool, 3)).toBe(report.paragraph(3).text);
	await tool.run("view.read-mode", { on: false });
	expect(tool.state().view).toBe("web-layout");
	expectCursor(tool, 3, offset);
});

test("press.views.screens", async () => {
	const values = random("press.views.screens");
	const tool = await openFile(makeChapters(values, values.int(9, 12)).file);
	await tool.run("view.read-mode");
	expect(tool.state().reading?.screen).toBe(1);
	expect(tool.state().reading?.screens).toBeGreaterThanOrEqual(2);
	for (const [to, screen] of [
		["next", 2],
		["previous", 1],
		["previous", 1],
	] as const) {
		await tool.run("view.read-screen", { to });
		expect(tool.state().reading?.screen).toBe(screen);
	}
	await tool.run("view.read-options", { columnWidth: "narrow" });
	await tool.run("view.read-options", { pageColour: "sepia" });
	expect(tool.state().reading).toMatchObject({
		...{ columnWidth: "narrow", pageColour: "sepia", layout: "column" },
	});
	expect(tool.state().document.unsaved).toBe(false);
});

test("press.views.saved", async () => {
	const tool = await openFile(makeLine(random("press.views.saved")).file);
	await tool.run("view.draft");
	const saved = await saveDocx(tool);
	expect(setting(saved, "w:view")?.attributes["w:val"]).toBe("normal");
	const again = await openFile(await tool.save());
	expect(again.state().view).toBe("draft");
	await again.run("file.new");
	expect(again.state().view).toBe("print-layout");
});
