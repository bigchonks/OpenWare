import { expect, test } from "vitest";
import type { Random } from "../../harness/seed.ts";
import {
	find,
	makeShapes,
	objectNamed,
	openFile,
	random,
	saveDocx,
	selectObjects,
	shapes,
	word,
	writeDocx,
} from "./support.ts";
import {
	arranged,
	elementsNamed,
	expectDisabled,
	expectEnabled,
	flagged,
	pdfFigures,
	pictured,
} from "./support-arrange.ts";

/** A description of three made-up words. */
function description(values: Random): string {
	return `${word(values)} ${word(values).toLowerCase()} ${word(values).toLowerCase()}`;
}

test("press.alt-text.describe", async () => {
	const values = random("press.alt-text.describe");
	const text = description(values);
	const tool = await openFile(pictured(values).file);
	await selectObjects(tool, "Picture 1");
	await tool.run("review.alt-text-pane");
	expect(tool.state().taskPane).toBe("Alt Text");
	await tool.run("object.alt-text", { text });
	const saved = objectNamed(await saveDocx(tool), "Picture 1");
	expect(find(saved.xml, "wp:docPr")?.attributes.descr).toBe(text);
	await tool.run("object.alt-text", { text: "" });
	expect(objectNamed(await saveDocx(tool), "Picture 1").altText).toBe("");
});

test("press.alt-text.decorative", async () => {
	const values = random("press.alt-text.decorative");
	const text = description(values);
	const tool = await openFile(arranged(values).file);
	const savedProperties = async () =>
		find(objectNamed(await saveDocx(tool), "Oval 2").xml, "wp:docPr");
	await selectObjects(tool, "Oval 2");
	await tool.run("object.alt-text", { text });
	await tool.run("object.decorative", { on: true });
	expectDisabled(tool, "object.alt-text");
	const mark = elementsNamed(await savedProperties(), "decorative")[0];
	expect(flagged(mark, "val"), "adec:decorative with val 1").toBe(true);
	await tool.run("object.decorative", { on: false });
	expectEnabled(tool, "object.alt-text");
	expect((await savedProperties())?.attributes.descr).toBe(text);
});

test("press.alt-text.pdf", async () => {
	const values = random("press.alt-text.pdf");
	const text = description(values);
	const made = makeShapes(values);
	// Without Text Box 3, whose tag the spec leaves open, so Oval 2 alone is a Figure.
	const pair = made.objects.filter((object) => object.name !== "Text Box 3");
	const file = { name: made.file.name, bytes: writeDocx(shapes(made.paragraph(1).text, pair)) };
	const tool = await openFile(file);
	await selectObjects(tool, "Oval 2");
	await tool.run("object.alt-text", { text });
	await selectObjects(tool, "Rectangle 1");
	await tool.run("object.decorative", { on: true });
	const { tagged, figures } = pdfFigures((await tool.save({ format: "pdf" })).bytes);
	expect(tagged, "the PDF is tagged").toBe(true);
	expect(figures).toEqual([text]);
});

test("press.alt-text.several", async () => {
	const values = random("press.alt-text.several");
	const text = description(values);
	const tool = await openFile(arranged(values).file);
	await selectObjects(tool, "Rectangle 1", "Oval 2");
	await tool.run("review.alt-text-pane", { on: true });
	expectDisabled(tool, "object.alt-text", "object.decorative");
	await tool.run("arrange.group");
	await tool.run("object.alt-text", { text });
	const docx = await saveDocx(tool);
	expect(objectNamed(docx, "Group 4").altText).toBe(text);
	expect(objectNamed(docx, "Rectangle 1").altText).toBe("");
	expect(objectNamed(docx, "Oval 2").altText).toBe("");
});
