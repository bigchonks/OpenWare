import { expect, test } from "vitest";
import { makeDeck, openFile, random } from "./support.ts";
import {
	boxAndCircle,
	changedSpec,
	expectPage,
	expectPageSizes,
	exportedPdf,
	holds,
	phrase,
	remade,
	stem,
} from "./support-review.ts";

test("slides.export-pdf.slides", async () => {
	const deck = makeDeck(random("slides.export-pdf.slides"));
	const [box] = boxAndCircle(deck);
	const [first = "", second = "", third = ""] = deck.titles;
	const tool = await openFile(deck.file);
	const { name, pdf } = await exportedPdf(tool);
	expect(name).toBe(`${stem(deck)}.pdf`);
	expect(pdf.pages).toHaveLength(3);
	expectPageSizes(pdf, 960, 540);
	expectPage(pdf, 0, [first, deck.subtitle]);
	expectPage(pdf, 1, [second, ...deck.points]);
	expectPage(pdf, 2, [third, box.text]);
	for (const page of pdf.pages) expect(holds(page, "Click to add")).toBe(false);
});

test("slides.export-pdf.range", async () => {
	const values = random("slides.export-pdf.range");
	const count = values.int(4, 6);
	const deck = makeDeck(values, { slides: count });
	const current = values.int(1, count);
	const from = values.int(1, count - 1);
	const to = values.int(from + 1, count);
	const tool = await openFile(deck.file);
	await tool.run("slide.select", { slide: current });
	const one = await exportedPdf(tool, { range: "current" });
	expect(one.pdf.pages).toHaveLength(1);
	expectPage(one.pdf, 0, [deck.titles[current - 1] ?? ""]);
	const some = await exportedPdf(tool, { range: "slides", from, to });
	expect(some.pdf.pages).toHaveLength(to - from + 1);
	for (let index = 0; index <= to - from; index++) {
		expectPage(some.pdf, index, [deck.titles[from - 1 + index] ?? ""]);
	}
});

test("slides.export-pdf.hidden", async () => {
	const made = makeDeck(random("slides.export-pdf.hidden"));
	const deck = remade(
		made,
		changedSpec(made, (slide, position) => (position === 2 ? { ...slide, hidden: true } : slide)),
	);
	const [first = "", second = "", third = ""] = deck.titles;
	const tool = await openFile(deck.file);
	const shown = await exportedPdf(tool);
	expect(shown.pdf.pages).toHaveLength(2);
	expectPage(shown.pdf, 0, [first]);
	expectPage(shown.pdf, 1, [third]);
	const all = await exportedPdf(tool, { hidden: true });
	expect(all.pdf.pages).toHaveLength(3);
	expectPage(all.pdf, 0, [first]);
	expectPage(all.pdf, 1, [second]);
	expectPage(all.pdf, 2, [third]);
});

test("slides.export-pdf.notes-outline", async () => {
	const deck = makeDeck(random("slides.export-pdf.notes-outline"));
	const [box] = boxAndCircle(deck);
	const [first = "", second = "", third = ""] = deck.titles;
	const tool = await openFile(deck.file);
	const notes = await exportedPdf(tool, { what: "notes" });
	expect(notes.pdf.pages).toHaveLength(3);
	expectPageSizes(notes.pdf, 540, 720);
	expectPage(notes.pdf, 1, [second, deck.notes]);
	const outline = await exportedPdf(tool, { what: "outline" });
	expect(outline.pdf.pages).toHaveLength(1);
	expectPageSizes(outline.pdf, 540, 720);
	expectPage(outline.pdf, 0, [first, deck.subtitle, second, ...deck.points, third], true);
	expect(holds(outline.pdf.pages[0], box.text)).toBe(false);
});

test("slides.export-pdf.handouts", async () => {
	const deck = makeDeck(random("slides.export-pdf.handouts"));
	const [first = "", second = "", third = ""] = deck.titles;
	const tool = await openFile(deck.file);
	const two = await exportedPdf(tool, { what: "handouts", perPage: 2 });
	expect(two.pdf.pages).toHaveLength(2);
	expectPageSizes(two.pdf, 540, 720);
	expectPage(two.pdf, 0, [first, second]);
	expectPage(two.pdf, 1, [third]);
	const six = await exportedPdf(tool, { what: "handouts" });
	expect(six.pdf.pages).toHaveLength(1);
	expectPage(six.pdf, 0, [first, second, third]);
});

test("slides.export-pdf.comments", async () => {
	const values = random("slides.export-pdf.comments");
	const made = makeDeck(values);
	const author = phrase(values, made.titles);
	const comment = {
		slide: 3,
		author,
		text: phrase(values, [...made.titles, ...author.split(" ")]),
	};
	const deck = remade(made, { ...made.spec, comments: [comment] });
	const tool = await openFile(deck.file);
	const plain = await exportedPdf(tool);
	expect(plain.pdf.pages).toHaveLength(3);
	for (const page of plain.pdf.pages) expect(holds(page, comment.text)).toBe(false);
	const listed = await exportedPdf(tool, { comments: true });
	expect(listed.pdf.pages).toHaveLength(4);
	expectPage(listed.pdf, 3, [comment.author, comment.text]);
});
