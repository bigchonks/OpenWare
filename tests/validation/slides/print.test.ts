import { expect, test } from "vitest";
import {
	dialogSettings,
	makeDeck,
	numbers,
	openFile,
	openFixture,
	problemAfter,
	random,
	selectSlides,
	word,
} from "./support.ts";
import { expectSettings, printed } from "./support-files.ts";
import {
	boxAndCircle,
	changedSpec,
	expectPage,
	expectPageSizes,
	holds,
	phrase,
	remade,
	stem,
} from "./support-review.ts";

/** Paper sizes in points, upright. */
const PAPERS = {
	A3: [841.9, 1190.6],
	A4: [595.3, 841.9],
	A5: [419.5, 595.3],
	Letter: [612, 792],
	Legal: [612, 1008],
} as const;
type Paper = keyof typeof PAPERS;

test("slides.print.all", async () => {
	const values = random("slides.print.all");
	const deck = makeDeck(values);
	const typed = word(values, deck.titles);
	const tool = await openFile(deck.file);
	await tool.run("slide.select", { slide: 3 });
	await tool.run("slide.new");
	await tool.run("text.edit", { object: "Title 1" });
	await tool.run("text.type", { text: typed });
	const { name, pdf } = await printed(tool);
	expect(name).toBe(`${stem(deck)}.pdf`);
	expect(pdf.pages).toHaveLength(4);
	expectPageSizes(pdf, 960, 540);
	expectPage(pdf, 0, [deck.titles[0] ?? "", deck.subtitle]);
	expectPage(pdf, 3, [typed]);
	for (const page of pdf.pages) expect(holds(page, "Click to add")).toBe(false);
	await expect(tool.run("file.new"), "File > New asks Save changes?").rejects.toThrow();
	expect(tool.state().slides).toHaveLength(4);
});

test("slides.print.range", async () => {
	const values = random("slides.print.range");
	const count = values.int(5, 7);
	const deck = makeDeck(values, { slides: count });
	const title = (position: number) => deck.titles[position - 1] ?? "";
	const current = values.int(1, count);
	const tool = await openFile(deck.file);
	await tool.run("slide.select", { slide: current });
	const one = await printed(tool, { range: "current" });
	expect(one.pdf.pages).toHaveLength(1);
	expectPage(one.pdf, 0, [title(current)]);
	const from = values.int(3, count - 1);
	const some = await printed(tool, { range: "custom", slides: `${from}-${count}, 1` });
	const chosen = [1, ...numbers(from, count)];
	expect(some.pdf.pages).toHaveLength(chosen.length);
	for (const [index, position] of chosen.entries()) expectPage(some.pdf, index, [title(position)]);
	const past = `${count + values.int(1, 9)}`;
	const problem = await problemAfter(tool, () => printed(tool, { range: "custom", slides: past }));
	expect(problem).toBe(`Type slide numbers from 1 to ${count}, such as 1, 3 or 5-12.`);
});

test("slides.print.selection", async () => {
	const values = random("slides.print.selection");
	const deck = makeDeck(values, { slides: values.int(3, 5) });
	const positions = numbers(1, deck.titles.length);
	const left = values.pick(positions);
	const chosen = positions.filter((position) => position !== left);
	const tool = await openFile(deck.file);
	await selectSlides(tool, ...chosen);
	const { pdf } = await printed(tool, { range: "selection" });
	expect(pdf.pages).toHaveLength(chosen.length);
	for (const [index, position] of chosen.entries()) {
		expectPage(pdf, index, [deck.titles[position - 1] ?? ""]);
		expect(holds(pdf.pages[index], deck.titles[left - 1] ?? "")).toBe(false);
	}
	expect(tool.state().selection.slides).toEqual(chosen);
});

test("slides.print.hidden", async () => {
	const made = makeDeck(random("slides.print.hidden"));
	const deck = remade(
		made,
		changedSpec(made, (slide, position) => (position === 2 ? { ...slide, hidden: true } : slide)),
	);
	const [first = "", second = "", third = ""] = deck.titles;
	const tool = await openFile(deck.file);
	await tool.run("slide.select", { slide: 2 });
	const shown = await printed(tool);
	expect(shown.pdf.pages).toHaveLength(2);
	expectPage(shown.pdf, 0, [first]);
	expectPage(shown.pdf, 1, [third]);
	const all = await printed(tool, { hidden: true });
	expect(all.pdf.pages).toHaveLength(3);
	expectPage(all.pdf, 1, [second]);
	const current = await printed(tool, { range: "current" });
	expect(current.pdf.pages).toHaveLength(1);
	expectPage(current.pdf, 0, [second]);
	const spec = changedSpec(made, (slide) => ({ ...slide, hidden: true }));
	await tool.open([remade(made, spec).file]);
	expect(await problemAfter(tool, () => printed(tool))).toBe("There are no slides to print.");
});

test("slides.print.layouts", async () => {
	const deck = makeDeck(random("slides.print.layouts"));
	const [box] = boxAndCircle(deck);
	const [first = "", second = "", third = ""] = deck.titles;
	const tool = await openFile(deck.file);
	const notes = await printed(tool, { what: "notes" });
	expect(notes.pdf.pages).toHaveLength(3);
	expectPageSizes(notes.pdf, 540, 720);
	expectPage(notes.pdf, 1, [second, deck.notes]);
	const handouts = await printed(tool, { what: "handouts", perPage: 2 });
	expect(handouts.pdf.pages).toHaveLength(2);
	expectPageSizes(handouts.pdf, 540, 720);
	expectPage(handouts.pdf, 0, [first, second]);
	expectPage(handouts.pdf, 1, [third]);
	const outline = await printed(tool, { what: "outline" });
	expect(outline.pdf.pages).toHaveLength(1);
	expectPageSizes(outline.pdf, 540, 720);
	expectPage(outline.pdf, 0, [first, deck.points[0] ?? "", third], true);
	expect(holds(outline.pdf.pages[0], box.text)).toBe(false);
});

test("slides.print.paper", async () => {
	const values = random("slides.print.paper");
	const deck = makeDeck(values);
	const [wide, tall] = values.shuffle(Object.keys(PAPERS) as Paper[]);
	if (wide === undefined || tall === undefined) throw new Error("There are two papers");
	const tool = await openFile(deck.file);
	const slides = await printed(tool, { paper: wide });
	expect(slides.pdf.pages).toHaveLength(3);
	expectPageSizes(slides.pdf, PAPERS[wide][1], PAPERS[wide][0]);
	expectPage(slides.pdf, 1, [deck.titles[1] ?? "", ...deck.points]);
	const handouts = await printed(tool, { what: "handouts", paper: tall });
	expect(handouts.pdf.pages).toHaveLength(1);
	expectPageSizes(handouts.pdf, PAPERS[tall][0], PAPERS[tall][1]);
	expectPage(handouts.pdf, 0, deck.titles);
});

test("slides.print.comments", async () => {
	const values = random("slides.print.comments");
	const made = makeDeck(values);
	const author = phrase(values, made.titles);
	const text = phrase(values, [...made.titles, ...author.split(" ")]);
	const deck = remade(made, { ...made.spec, comments: [{ slide: 3, author, text }] });
	const tool = await openFile(deck.file);
	const plain = await printed(tool);
	expect(plain.pdf.pages).toHaveLength(3);
	for (const page of plain.pdf.pages) expect(holds(page, text)).toBe(false);
	const listed = await printed(tool, { comments: true });
	expect(listed.pdf.pages).toHaveLength(4);
	expectPage(listed.pdf, 3, [author, text]);
});

test("slides.print.unavailable", async () => {
	const tool = await openFixture("deck.pptx");
	expect(tool.state().disabled).not.toContain("file.print");
	await tool.run("view.slide-master");
	expect(tool.state().disabled).toContain("file.print");
	await tool.run("master.close");
	await selectSlides(tool, 1, 2, 3);
	await tool.run("slide.delete");
	expect(tool.state().slides).toHaveLength(0);
	expect(await problemAfter(tool, () => printed(tool))).toBe("There are no slides to print.");
});

test("slides.print.settings", async () => {
	const tool = await openFixture("deck.pptx");
	await expectSettings(tool, "slides.print");
	expect(await dialogSettings(tool, "file.print")).toMatchObject({
		range: "all",
		what: "slides",
		colour: "colour",
		paper: "none",
	});
});
