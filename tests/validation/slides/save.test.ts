import { expect, test } from "vitest";
import {
	dialogSettings,
	expectFrame,
	find,
	makeDeck,
	newPresentation,
	objectNamed,
	openFile,
	type Pptx,
	random,
	readPptx,
	savePptx,
	shapeNamed,
	slideAt,
	slideNames,
	word,
	writePptx,
} from "./support.ts";

const CONTENT_TYPE = "application/vnd.openxmlformats-officedocument.presentationml";

/** The text of each saved slide's Title 1, in order. */
const savedTitles = (pptx: Pptx) =>
	pptx.slides.map((slide) => shapeNamed(slide, "Title 1").text?.text);

test("slides.save.round-trip", async () => {
	const values = random("slides.save.round-trip");
	const deck = makeDeck(values);
	const [box] = deck.shapes;
	if (box === undefined) throw new Error("The deck has a shape");
	const typed = word(values, deck.titles);
	const tool = await openFile(deck.file);
	await tool.run("slide.select", { slide: 3 });
	await tool.run("slide.new");
	await tool.run("text.edit", { object: "Title 1" });
	await tool.run("text.type", { text: typed });
	const saved = await tool.save();
	expect(saved.name).toBe(deck.file.name);
	await tool.run("file.new");
	await tool.open([saved]);
	expect(slideNames(tool)).toEqual([...deck.titles, typed]);
	expect(slideAt(tool, 4).layout).toBe("Title Only");
	expect(slideAt(tool, 2).notes).toBe(deck.notes);
	const shape = objectNamed(tool, box.name, 3);
	expectFrame(shape, box);
	expect(shape.fill.kind).toBe("solid");
	expect(shape.fill.colour?.theme).toBe("Accent 1");
});

test("slides.save.ooxml", async () => {
	const deck = makeDeck(random("slides.save.ooxml"));
	const [box] = deck.shapes;
	if (box === undefined) throw new Error("The deck has a shape");
	const tool = await openFile(deck.file);
	const pptx = await savePptx(tool);
	const size = find(pptx.xml(pptx.main), "p:sldSz")?.attributes;
	expect([size?.cx, size?.cy]).toEqual(["12192000", "6858000"]);
	expect(savedTitles(pptx)).toEqual(deck.titles);
	const slide = pptx.slides[2];
	if (slide === undefined) throw new Error("The saved file has no slide 3");
	const shape = shapeNamed(slide, box.name);
	const emu = (points: number) => String(Math.round(points * 12_700));
	const off = find(shape.xml, "p:spPr/a:xfrm/a:off")?.attributes;
	const ext = find(shape.xml, "p:spPr/a:xfrm/a:ext")?.attributes;
	expect([off?.x, off?.y]).toEqual([emu(box.left), emu(box.top)]);
	expect([ext?.cx, ext?.cy]).toEqual([emu(box.width), emu(box.height)]);
	expect(shape.fill?.kind).toBe("solid");
	expect(shape.fill?.colour).toMatchObject({ kind: "scheme", value: "accent1" });
});

test("slides.save.saved", async () => {
	const values = random("slides.save.saved");
	const deck = makeDeck(values, { slides: values.int(3, 5) });
	const count = deck.titles.length;
	const tool = await openFile(deck.file);
	await tool.run("slide.select", { slide: values.int(1, count) });
	await tool.run("slide.new");
	const pptx = await savePptx(tool);
	expect(pptx.slides).toHaveLength(count + 1);
	await tool.run("file.new");
	expect(tool.state().slides).toHaveLength(1);
});

test("slides.save.types", async () => {
	const values = random("slides.save.types");
	const deck = makeDeck(values);
	const base = deck.file.name.replace(/\.pptx$/, "");
	const talk = word(values, [base, ...deck.titles]).toLowerCase();
	const tool = await openFile(deck.file);
	const template = await tool.save({ format: "potx" });
	expect(template.name).toBe(`${base}.potx`);
	expect(readPptx(template).mainType).toBe(`${CONTENT_TYPE}.template.main+xml`);
	expect(readPptx(template).slides).toHaveLength(3);
	const show = await tool.save({ format: "ppsx", name: talk });
	expect(show.name).toBe(`${talk}.ppsx`);
	expect(readPptx(show).mainType).toBe(`${CONTENT_TYPE}.slideshow.main+xml`);
	expect(readPptx(show).slides).toHaveLength(3);
	expect(tool.state().presentation.name).toBe(`${talk}.ppsx`);
});

test("slides.save.name", async () => {
	const values = random("slides.save.name");
	const first = word(values);
	const title = `${first} ${word(values, [first]).toLowerCase()}`;
	const tool = await newPresentation();
	await tool.run("text.edit", { object: "Title 1" });
	await tool.run("text.type", { text: title });
	// Save As's dialog, which the save command's Save button closes.
	const dialog = await dialogSettings(tool, "save");
	expect(dialog.name, "File name").toBe(title);
	expect(dialog.format, "Save as type").toBe("pptx");
	const saved = await tool.save({ format: "pptx", name: title });
	expect(saved.name).toBe(`${title}.pptx`);
});

test("slides.save.unknown-parts", async () => {
	const values = random("slides.save.unknown-parts");
	const deck = makeDeck(values);
	const [title = ""] = deck.titles;
	const typed = word(values, deck.titles);
	const customXml = `<data>${word(values, [typed]).toLowerCase()}</data>`;
	const file = {
		name: `${word(values, [typed]).toLowerCase()}.pptx`,
		bytes: writePptx({ ...deck.spec, customXml }),
	};
	const tool = await openFile(file);
	await tool.run("text.select", { object: "Title 1", start: 0, end: title.length });
	await tool.run("text.type", { text: typed });
	const pptx = await savePptx(tool);
	expect(savedTitles(pptx)[0]).toBe(typed);
	expect(pptx.text("customXml/item1.xml")).toBe(customXml);
});
