import { expect, test } from "vitest";
import {
	isOn,
	newDocument,
	openFile,
	type Press,
	place,
	problemAfter,
	random,
	readDocx,
	selectText,
	setting,
	word,
} from "./support.ts";
import { capital, flagged, misspelling, realLine, replaceAll } from "./support-review.ts";

const dictionary = (tool: Press, args: Record<string, unknown> = {}): Promise<unknown> =>
	tool.run("review.custom-dictionary", args);

/** A line open with one of its words changed to a misspelt one, as fox to recieve. */
async function openMisspelt(label: string) {
	const values = random(label);
	const line = realLine(values);
	const { wrong } = misspelling(values);
	const tool = await openFile(line.file);
	await replaceAll(tool, line.fox, wrong);
	return { tool, line, wrong };
}

test("press.custom-dictionary.add", async () => {
	const { tool, line, wrong } = await openMisspelt("press.custom-dictionary.add");
	expect(flagged(tool)).toEqual([wrong]);
	await selectText(tool, 1, wrong);
	await tool.run("review.add-to-dictionary");
	expect(flagged(tool)).toEqual([]);
	await tool.run("file.new", { unsaved: "discard" });
	await tool.open([line.file]);
	await replaceAll(tool, line.fox, capital(wrong));
	expect(flagged(tool)).toEqual([]);
	expect(await dictionary(tool)).toEqual([wrong]);
});

test("press.custom-dictionary.edit", async () => {
	const { tool, wrong } = await openMisspelt("press.custom-dictionary.edit");
	expect(await dictionary(tool, { add: wrong })).toEqual([wrong]);
	expect(flagged(tool)).toEqual([]);
	expect(await dictionary(tool, { delete: wrong })).toEqual([]);
	expect(flagged(tool)).toEqual([wrong]);
});

test("press.custom-dictionary.problems", async () => {
	const values = random("press.custom-dictionary.problems");
	const [one, two] = [word(values).toLowerCase(), word(values).toLowerCase()];
	const added = `${word(values).toLowerCase()}ly`;
	const tool = await newDocument();
	expect(await problemAfter(tool, () => dictionary(tool, { add: `${one} ${two}` }))).toBe(
		"A dictionary word cannot be empty or hold a space.",
	);
	await dictionary(tool, { add: added });
	expect(await problemAfter(tool, () => dictionary(tool, { add: added }))).toBe(
		`${added} is already in the dictionary.`,
	);
	expect(await dictionary(tool)).toEqual([added]);
});

test("press.custom-dictionary.hide", async () => {
	const { tool, wrong } = await openMisspelt("press.custom-dictionary.hide");
	await tool.run("review.hide-spelling", { on: true });
	expect(flagged(tool)).toEqual([]);
	const saved = await tool.save();
	expect(isOn(setting(readDocx(saved), "w:hideSpellingErrors"))).toBe(true);
	const again = await openFile(saved);
	expect(flagged(again)).toEqual([]);
	expect(await again.run("review.spelling")).toMatchObject({ word: wrong, paragraph: 1 });
	expect(again.state().selection.text).toBe(wrong);
});

test("press.custom-dictionary.recheck", async () => {
	const { tool, line, wrong } = await openMisspelt("press.custom-dictionary.recheck");
	await place(tool, 1, line.text.indexOf(line.fox) + 1);
	await tool.run("review.ignore-all-spelling");
	await expect(tool.run("review.recheck-spelling")).rejects.toThrow(
		"This resets the spelling checker so that it checks the words you chose to ignore again. Do you want to continue?",
	);
	expect(flagged(tool)).toEqual([]);
	await tool.run("review.recheck-spelling", { confirm: true });
	expect(tool.state().misspellings).toMatchObject([{ kind: "misspelt", word: wrong }]);
});
