import { pdfSummary } from "@openware/e2e/documents";
import { expect, test } from "vitest";
import {
	expectNear,
	makeDeck,
	newPresentation,
	numbers,
	openFile,
	random,
	readPptx,
	shapeNamed,
	TOLERANCE,
	word,
} from "./support.ts";
import { pageHolds, sendTo } from "./support-files.ts";

// A headless session has no platform to ask which app takes the file, so each test names the app,
// as the spec's file.send-to allows.

test("slides.send-to.pptx", async () => {
	const values = random("slides.send-to.pptx");
	const deck = makeDeck(values);
	const app = `${word(values, deck.titles).toLowerCase()}-viewer`;
	const tool = await openFile(deck.file);
	const sent = await sendTo(tool, app, "pptx");
	expect(sent.app).toBe(app);
	expect(sent.name).toBe(deck.file.name);
	expect(sent.count).toBe(3);
	const pptx = readPptx(sent.bytes);
	expect(pptx.slides.map((slide) => shapeNamed(slide, "Title 1").text?.text)).toEqual(deck.titles);
});

test("slides.send-to.pdf", async () => {
	const values = random("slides.send-to.pdf");
	const deck = makeDeck(values);
	const app = `${word(values, deck.titles).toLowerCase()}-toolkit`;
	const tool = await openFile(deck.file);
	const sent = await sendTo(tool, app, "pdf");
	expect(sent.app).toBe(app);
	expect(sent.name).toBe(deck.file.name.replace(/\.pptx$/, ".pdf"));
	expect(sent.count).toBe(3);
	const { pages } = await pdfSummary(sent.bytes);
	expect(pages).toHaveLength(3);
	for (const page of pages) {
		expectNear(page.width, 960, TOLERANCE.length, "page width");
		expectNear(page.height, 540, TOLERANCE.length, "page height");
	}
	for (const text of [deck.titles[1] ?? "", ...deck.points]) {
		expect(pageHolds(pages[1] ?? { text: "" }, text), `page 2 holds ${text}`).toBe(true);
	}
});

test("slides.send-to.hidden", async () => {
	const values = random("slides.send-to.hidden");
	const deck = makeDeck(values);
	const hidden = values.int(1, 3);
	const shown = numbers(1, 3).filter((position) => position !== hidden);
	const [pdfApp, deckApp] = [
		`${word(values, deck.titles).toLowerCase()}-toolkit`,
		`${word(values, deck.titles).toLowerCase()}-viewer`,
	];
	const tool = await openFile(deck.file);
	await tool.run("slide.select", { slide: hidden });
	await tool.run("slide.hide", { on: true });
	const pdf = await sendTo(tool, pdfApp, "pdf");
	expect([pdf.app, pdf.name]).toEqual([pdfApp, deck.file.name.replace(/\.pptx$/, ".pdf")]);
	const { pages } = await pdfSummary(pdf.bytes);
	expect(pages).toHaveLength(2);
	shown.forEach((position, index) => {
		const title = deck.titles[position - 1] ?? "";
		expect(pageHolds(pages[index] ?? { text: "" }, title), `page ${index + 1} holds ${title}`).toBe(
			true,
		);
	});
	const presentation = await sendTo(tool, deckApp, "pptx");
	expect([presentation.app, presentation.name]).toEqual([deckApp, deck.file.name]);
	const pptx = readPptx(presentation.bytes);
	expect(pptx.slides.map((slide) => slide.hidden)).toEqual(
		numbers(1, 3).map((position) => position === hidden),
	);
});

test("slides.send-to.unsaved", async () => {
	const values = random("slides.send-to.unsaved");
	const added = values.int(1, 3);
	const app = `${word(values).toLowerCase()}-viewer`;
	const tool = await newPresentation();
	for (let slide = 0; slide < added; slide++) await tool.run("slide.new");
	const sent = await sendTo(tool, app, "pptx");
	expect(sent.app).toBe(app);
	expect(sent.name).toBe("Presentation1.pptx");
	expect(readPptx(sent.bytes).slides).toHaveLength(added + 1);
	await expect(tool.run("file.new"), "File > New asks Save changes?").rejects.toThrow();
	expect(tool.state().slides).toHaveLength(added + 1);
});
