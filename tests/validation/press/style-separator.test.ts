import { expect, test } from "vitest";
import {
	isOn,
	makeDocument,
	openFile,
	paragraphAt,
	paragraphsIn,
	place,
	problemAfter,
	random,
	saveDocx,
	stylesIn,
	textsIn,
} from "./support.ts";
import { withParagraphs } from "./support-styles.ts";

const PROBLEM = "There is no paragraph to run into.";
const runningIn = (paragraphs: readonly { readonly runsIn: boolean }[]) =>
	paragraphs.flatMap((paragraph, index) => (paragraph.runsIn ? [index + 1] : []));

test("press.style-separator.join", async () => {
	const report = makeDocument(random("press.style-separator.join"));
	const tool = await openFile(report.file);
	await place(tool, 4);
	await tool.run("style.separator");
	expect(runningIn(paragraphsIn(tool))).toEqual([4]);
	expect(textsIn(tool)).toEqual(report.paragraphs.map((paragraph) => paragraph.text));
	expect(stylesIn(tool)).toEqual(report.paragraphs.map((paragraph) => paragraph.style));
	const { properties } = paragraphAt(await saveDocx(tool), 4).mark;
	expect(isOn(properties["w:vanish"]), "w:vanish").toBe(true);
	expect(isOn(properties["w:specVanish"]), "w:specVanish").toBe(true);
});

test("press.style-separator.again", async () => {
	const report = makeDocument(random("press.style-separator.again"));
	const { style, text } = report.paragraph(4);
	const mark = "<w:rPr><w:vanish/><w:specVanish/></w:rPr>";
	const tool = await openFile(withParagraphs(report, { 4: { style, text, properties: [mark] } }));
	expect(runningIn(paragraphsIn(tool))).toEqual([4]);
	await place(tool, 4);
	await tool.run("style.separator");
	expect(runningIn(paragraphsIn(tool))).toEqual([]);
	expect(stylesIn(tool)).toEqual(report.paragraphs.map((paragraph) => paragraph.style));
	const { properties } = paragraphAt(await saveDocx(tool), 4).mark;
	expect(isOn(properties["w:vanish"]), "w:vanish").toBe(false);
	expect(isOn(properties["w:specVanish"]), "w:specVanish").toBe(false);
});

test("press.style-separator.problem", async () => {
	const report = makeDocument(random("press.style-separator.problem"));
	const tool = await openFile(report.file);
	for (const number of [11, 10]) {
		await place(tool, number);
		expect(await problemAfter(tool, () => tool.run("style.separator"))).toBe(PROBLEM);
	}
	expect(runningIn(paragraphsIn(tool))).toEqual([]);
	expect(textsIn(tool)).toEqual(report.paragraphs.map((paragraph) => paragraph.text));
});
