import { expect, test } from "vitest";
import type { Slide } from "../../../packages/tool-sdk/src/headless/index.ts";
import {
	descendants,
	makeDeck,
	numbers,
	objectNamed,
	openFile,
	type PptxShape,
	random,
	savePptx,
	selectObjects,
	shapeNamed,
	slideAt,
	textOf,
	word,
} from "./support.ts";
import { expectSettings } from "./support-files.ts";

const MONTHS = [
	"January",
	"February",
	"March",
	"April",
	"May",
	"June",
	"July",
	"August",
	"September",
	"October",
	"November",
	"December",
];

/** The text of each of a slide's placeholders of `type` (dt, ftr or sldNum), as the slide shows them. */
const placeholderTexts = (slide: Slide, type: string) =>
	slide.objects.filter((object) => object.placeholder === type).map(textOf);

/** Whether a saved shape holds a field of `type`, such as slidenum, or of a type starting with it. */
const holdsField = (shape: PptxShape, type: string) =>
	descendants(shape.xml, "a:fld").some((field) => field.attributes.type?.startsWith(type));

/** Today's date in English (United Kingdom)'s short format, the first in its list, such as 17/12/2026. */
const today = () =>
	new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "2-digit", year: "numeric" }).format(
		new Date(),
	);

test("slides.header-footer.all", async () => {
	const values = random("slides.header-footer.all");
	const deck = makeDeck(values, { slides: values.int(3, 5) });
	const footerText = `${word(values, deck.titles)} ${word(values, deck.titles)}`;
	const tool = await openFile(deck.file);
	await tool.run("insert.header-footer", {
		slideNumber: true,
		footer: true,
		footerText,
		notOnTitle: true,
		apply: "all",
	});
	const slides = tool.state().slides;
	expect(placeholderTexts(slideAt(tool, 1), "ftr"), "slide 1's footer").toEqual([]);
	expect(placeholderTexts(slideAt(tool, 1), "sldNum"), "slide 1's number").toEqual([]);
	for (const position of numbers(2, slides.length)) {
		const slide = slideAt(tool, position);
		expect(placeholderTexts(slide, "ftr"), `slide ${position}'s footer`).toEqual([footerText]);
		expect(placeholderTexts(slide, "sldNum"), `slide ${position}'s number`).toEqual([
			String(position),
		]);
	}
});

test("slides.header-footer.selected", async () => {
	const values = random("slides.header-footer.selected");
	const deck = makeDeck(values, { slides: values.int(3, 5) });
	const count = deck.titles.length;
	const position = values.int(1, count);
	const tool = await openFile(deck.file);
	await tool.run("slide.select", { slide: position });
	await tool.run("insert.header-footer", { slideNumber: true, apply: "selected" });
	expect(
		tool.state().slides.map((slide) => placeholderTexts(slide, "sldNum")),
		"each slide's number",
	).toEqual(numbers(1, count).map((each) => (each === position ? [String(position)] : [])));
	const pptx = await savePptx(tool);
	const number = pptx.slides[position - 1]?.shapes.filter(
		(shape) => shape.placeholder?.type === "sldNum",
	);
	expect(number).toHaveLength(1);
	for (const shape of number ?? []) expect(holdsField(shape, "slidenum")).toBe(true);
});

test("slides.header-footer.fixed-notes", async () => {
	const values = random("slides.header-footer.fixed-notes");
	const deck = makeDeck(values, { slides: values.int(3, 5) });
	const fixedDate = `${values.int(1, 28)} ${values.pick(MONTHS)} ${values.int(2027, 2040)}`;
	const headerText = word(values, deck.titles);
	const tool = await openFile(deck.file);
	await tool.run("insert.header-footer", {
		dateTime: true,
		update: "fixed",
		fixedDate,
		apply: "all",
	});
	await tool.run("insert.header-footer-notes", { header: true, headerText });
	tool.state().slides.forEach((slide, index) => {
		const position = index + 1;
		expect(placeholderTexts(slide, "dt"), `slide ${position}'s date`).toEqual([fixedDate]);
		expect(slide.notesHeaderFooter.header, `notes page ${position}'s header`).toBe(headerText);
		expect(slide.notesHeaderFooter.pageNumber, `notes page ${position}'s number`).toBe(
			String(position),
		);
	});
});

test("slides.header-footer.date-text", async () => {
	const deck = makeDeck(random("slides.header-footer.date-text"));
	const [box] = deck.shapes;
	if (box === undefined) throw new Error("The deck has a shape");
	const language = "English (United Kingdom)";
	const tool = await openFile(deck.file);
	await selectObjects(tool, 3, box.name);
	await tool.run("text.edit");
	const days = [today()];
	await tool.run("insert.date-time", { format: 1, language });
	await tool.run("insert.date-time", { format: 1, language, update: true });
	days.push(today());
	const shown = textOf(objectNamed(tool, box.name, 3));
	const day = days.find((each) => shown === `${box.text}${each}${each}`);
	expect(day, `Box reads ${shown}, not ${box.text} and today's date twice`).toBeDefined();
	const pptx = await savePptx(tool);
	const slide = pptx.slides[2];
	if (slide === undefined) throw new Error("The saved file has no slide 3");
	const runs = shapeNamed(slide, box.name).text?.paragraphs.flatMap((each) => each.runs) ?? [];
	const field = runs.at(-1);
	expect(field?.kind, "the second date's run").toBe("field");
	expect(field?.xml.attributes.type, "the field's type").toMatch(/^datetime/);
	expect(field?.text).toBe(day);
	const before = runs.slice(0, -1);
	expect(before.map((run) => run.kind).filter((kind) => kind === "field")).toEqual([]);
	expect(before.map((run) => run.text).join("")).toBe(`${box.text}${day}`);
});

test("slides.header-footer.number-field", async () => {
	const values = random("slides.header-footer.number-field");
	const deck = makeDeck(values, { slides: values.int(3, 5) });
	const position = values.int(2, deck.titles.length);
	const title = deck.titles[position - 1];
	const tool = await openFile(deck.file);
	await tool.run("slide.select", { slide: position });
	await tool.run("text.edit", { object: "Title 1" });
	await tool.run("insert.slide-number");
	expect(textOf(objectNamed(tool, "Title 1", position))).toBe(`${title}${position}`);
	await tool.run("slide.select", { slide: position });
	await tool.run("slide.move-to-start");
	expect(textOf(objectNamed(tool, "Title 1", 1))).toBe(`${title}1`);
	const pptx = await savePptx(tool);
	const slide = pptx.slides[0];
	if (slide === undefined) throw new Error("The saved file has no slides");
	expect(holdsField(shapeNamed(slide, "Title 1"), "slidenum")).toBe(true);
});

test("slides.header-footer.settings", async () => {
	const deck = makeDeck(random("slides.header-footer.settings"));
	const [box] = deck.shapes;
	if (box === undefined) throw new Error("The deck has a shape");
	const tool = await openFile(deck.file);
	await selectObjects(tool, 3, box.name);
	await tool.run("text.edit");
	await expectSettings(tool, "slides.header-footer");
});
