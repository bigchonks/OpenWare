import { expect, test } from "vitest";
import {
	find,
	makeChapters,
	makeLine,
	openFile,
	paragraphAt,
	placeAtEnd,
	random,
	rangeAt,
	runsBetween,
	saveDocx,
	textAt,
	word,
} from "./support.ts";
import { expectDisabled, fileOf } from "./support-pages.ts";

test("press.focus.focus", async () => {
	const values = random("press.focus.focus");
	const line = makeLine(values);
	const typed = word(values);
	const tool = await openFile(line.file);
	await placeAtEnd(tool, 1);
	expect(tool.state().focusMode).toBe(false);
	await tool.run("view.focus");
	await tool.run("text.type", { text: ` ${typed}` });
	expect(tool.state().focusMode).toBe(true);
	await tool.run("view.focus", { on: false });
	expect(tool.state().focusMode).toBe(false);
	expect(textAt(tool, 1)).toBe(`${line.paragraph(1).text} ${typed}`);
	expect(tool.state().view).toBe("print-layout");
});

test("press.focus.dark", async () => {
	const values = random("press.focus.dark");
	const colour = values.pick(["#FF0000", "#7F1D1D", "#0B3D91", "#14532D"]);
	const [before, text, after] = [word(values), word(values), word(values)];
	const blocks = [{ text: [`${before} `, { text, colour }, ` ${after}.`] }];
	const tool = await openFile(fileOf(values, { blocks }));
	expect(tool.state().darkPages).toBe(false);
	await tool.run("view.switch-modes");
	expect(tool.state().darkPages).toBe(true);
	const saved = await saveDocx(tool);
	const { start, end } = rangeAt(saved, 1, text);
	const shown = [
		...runsBetween(paragraphAt(tool, 1), start, end),
		...runsBetween(paragraphAt(saved, 1), start, end),
	];
	expect(shown.map((run) => run.text).join("")).toBe(text + text);
	expect(new Set(shown.map((run) => run.colour.hex))).toEqual(new Set([colour]));
	expect(find(saved.document, "w:background")).toBeUndefined();
	await tool.run("file.new");
	expect(tool.state().darkPages).toBe(true);
});

test("press.focus.side-to-side", async () => {
	const values = random("press.focus.side-to-side");
	const percent = values.int(110, 200);
	const tool = await openFile(makeChapters(values).file);
	await tool.run("view.zoom", { percent });
	expect(tool.state().pageMovement).toBe("vertical");
	await tool.run("view.page-movement", { movement: "side-to-side" });
	expect(tool.state().pageMovement).toBe("side-to-side");
	expect(["whole-page", "many-pages"]).toContain(tool.state().zoom.fit);
	await tool.run("view.page-movement", { movement: "vertical" });
	expect(tool.state().pageMovement).toBe("vertical");
	expect(tool.state().zoom).toMatchObject({ percent, fit: "none" });
});

test("press.focus.disabled", async () => {
	const tool = await openFile(makeChapters(random("press.focus.disabled")).file);
	await tool.run("view.page-movement", { movement: "side-to-side" });
	await tool.run("view.draft");
	expectDisabled(tool, ["view.page-movement"]);
	await tool.run("view.print-layout");
	expectDisabled(tool, ["view.page-movement"], false);
	expect(tool.state().pageMovement).toBe("side-to-side");
});
