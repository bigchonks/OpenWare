import { expect, test } from "vitest";
import {
	type MadeChapters,
	makeChapters,
	openFile,
	type Press,
	random,
	saveDocx,
	stylesIn,
} from "../validation/press/support.ts";

// Work on a long document, for the time each command takes (docs/harness.md#speed). A test checks
// just enough to know that the command did its work: the validation tests check the rest.

const CHAPTERS = 60;

async function book(name: string): Promise<{ tool: Press; made: MadeChapters }> {
	const made = makeChapters(random(name), CHAPTERS);
	return { tool: await openFile(made.file), made };
}

test("speed: open and save", async () => {
	const { tool } = await book("speed.open");
	expect(stylesIn(await saveDocx(tool))).toHaveLength(4 * CHAPTERS);
});

test("speed: save as PDF", async () => {
	const { tool } = await book("speed.pdf");
	expect((await tool.save({ format: "pdf" })).bytes.length).toBeGreaterThan(0);
});

test("speed: edit.replace-all", async () => {
	const { tool, made } = await book("speed.replace");
	const args = { findWhat: made.shared, replaceWith: `${made.shared}s` };
	expect(await tool.run("edit.replace-all", args)).toBe(CHAPTERS);
});

test("speed: text.type", async () => {
	const { tool } = await book("speed.type");
	for (const letter of "Typing in a long document") await tool.run("text.type", { text: letter });
	expect(stylesIn(tool)).toHaveLength(4 * CHAPTERS);
});

for (const command of ["text.bold", "paragraph.justify", "paragraph.increase-indent"]) {
	test(`speed: ${command}`, async () => {
		const { tool } = await book(`speed.${command}`);
		await tool.run("select.all");
		await tool.run(command);
		await tool.run("edit.undo");
		expect(stylesIn(tool)).toHaveLength(4 * CHAPTERS);
	});
}

test("speed: reference.contents", async () => {
	const { tool } = await book("speed.contents");
	await tool.run("reference.contents", { design: "Automatic Table 1" });
	expect(stylesIn(tool).length).toBeGreaterThan(4 * CHAPTERS);
});

test("speed: review.spelling", async () => {
	const { tool } = await book("speed.spelling");
	await tool.run("review.spelling");
});
