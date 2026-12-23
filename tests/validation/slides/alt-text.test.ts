import { expect, test } from "vitest";
import {
	descendants,
	fixture,
	makeDeck,
	objectNamed,
	openFile,
	random,
	savePptx,
	selectObjects,
	shapeNamed,
} from "./support.ts";
import {
	boxAndCircle,
	checkAccessibility,
	elementNamed,
	exported,
	orderedDeck,
	pdfStructure,
	phrase,
} from "./support-review.ts";

test("slides.alt-text.describe", async () => {
	const values = random("slides.alt-text.describe");
	const deck = orderedDeck(values);
	const [, circle] = boxAndCircle(deck);
	const description = phrase(values, deck.titles);
	const tool = await openFile(deck.file);
	await selectObjects(tool, 3, circle.name);
	await tool.run("review.alt-text-pane", { on: true });
	await tool.run("object.alt-text", { text: description });
	const slide = (await savePptx(tool)).slides[2];
	if (slide === undefined) throw new Error("The saved presentation has no slide 3");
	const properties = descendants(shapeNamed(slide, circle.name).xml, "p:cNvPr")[0];
	expect(properties?.attributes.descr).toBe(description);
	expect(await checkAccessibility(tool)).toEqual([]);
});

test("slides.alt-text.decorative", async () => {
	const deck = orderedDeck(random("slides.alt-text.decorative"));
	const [, circle] = boxAndCircle(deck);
	const tool = await openFile(deck.file);
	await selectObjects(tool, 3, circle.name);
	await tool.run("review.alt-text-pane", { on: true });
	await tool.run("object.decorative", { on: true });
	expect(tool.state().disabled).toContain("object.alt-text");
	const slide = (await savePptx(tool)).slides[2];
	if (slide === undefined) throw new Error("The saved presentation has no slide 3");
	const properties = descendants(shapeNamed(slide, circle.name).xml, "p:cNvPr")[0];
	const decorative = properties === undefined ? undefined : elementNamed(properties, "decorative");
	expect(decorative?.attributes.val, "adec:decorative's val").toMatch(/^(1|true)$/);
	expect(await checkAccessibility(tool)).toEqual([]);
});

test("slides.alt-text.picture", async () => {
	const deck = makeDeck(random("slides.alt-text.picture"));
	const [, circle] = boxAndCircle(deck);
	const tool = await openFile(deck.file);
	await tool.run("slide.select", { slide: 1 });
	await tool.run("insert.pictures", { files: [fixture("photo.png")] });
	const [name] = tool.state().selection.objects;
	await tool.run("review.alt-text-pane", { on: true });
	const picture = objectNamed(tool, name ?? "", 1);
	expect(picture.kind).toBe("picture");
	expect(picture.altText).toBe("");
	expect(picture.decorative).toBe(false);
	const missing = (await checkAccessibility(tool)).filter(
		(issue) => issue.kind === "Missing alternative text",
	);
	expect(missing).toEqual(
		expect.arrayContaining([
			{ kind: "Missing alternative text", severity: "Error", slide: 1, object: picture.name },
			{ kind: "Missing alternative text", severity: "Error", slide: 3, object: circle.name },
		]),
	);
});

test("slides.alt-text.pdf", async () => {
	const values = random("slides.alt-text.pdf");
	const deck = makeDeck(values);
	const [, circle] = boxAndCircle(deck);
	const description = phrase(values, deck.titles);
	const tool = await openFile(deck.file);
	await selectObjects(tool, 3, circle.name);
	await tool.run("object.alt-text", { text: description });
	const structure = pdfStructure((await exported(tool, { format: "pdf" })).bytes);
	expect(structure.tagged, "the PDF is tagged").toBe(true);
	expect(structure.figures).toContain(description);
});

test("slides.alt-text.several", async () => {
	const deck = makeDeck(random("slides.alt-text.several"));
	const [box, circle] = boxAndCircle(deck);
	const tool = await openFile(deck.file);
	await selectObjects(tool, 3, box.name, circle.name);
	await tool.run("review.alt-text-pane", { on: true });
	expect(tool.state().taskPane).toBe("Alt Text");
	expect(tool.state().disabled).toEqual(
		expect.arrayContaining(["object.alt-text", "object.decorative"]),
	);
});
