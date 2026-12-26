import { expect, test } from "vitest";
import { withPart } from "../../harness/damage.ts";
import {
	makeDeck,
	numbers,
	objectNamed,
	openFile,
	paragraphsOf,
	problemAfter,
	random,
	selectObjects,
	word,
	writePptx,
} from "./support.ts";

test("slides.selection.slides", async () => {
	const values = random("slides.selection.slides");
	const deck = makeDeck(values, { slides: values.int(4, 7) });
	const count = deck.titles.length;
	const first = values.int(1, count - 2);
	const ranged = values.int(first + 1, count - 1);
	const added = values.int(ranged + 1, count);
	const tool = await openFile(deck.file);
	await tool.run("slide.select", { slide: first });
	await tool.run("slide.select", { slide: added, mode: "toggle" });
	expect(tool.state().selection.slides).toEqual([first, added]);
	expect(tool.state().current).toBe(added);
	await tool.run("slide.select", { slide: ranged, mode: "range" });
	expect(tool.state().selection.slides).toEqual(numbers(ranged, added));
	expect(tool.state().current).toBe(ranged);
	expect(tool.state().status).toBe(`Slide ${ranged} of ${count}`);
});

test("slides.selection.keys", async () => {
	const values = random("slides.selection.keys");
	const deck = makeDeck(values, { slides: values.int(4, 7) });
	const count = deck.titles.length;
	const start = values.int(1, count - 2);
	const tool = await openFile(deck.file);
	await tool.run("slide.select", { slide: start });
	await tool.run("slide.select-all");
	expect(tool.state().selection.slides).toEqual(numbers(1, count));
	expect(tool.state().current).toBe(start);
	await tool.run("slide.next");
	await tool.run("slide.next");
	await tool.run("slide.previous");
	expect(tool.state().selection.slides).toEqual([start + 1]);
	expect(tool.state().current).toBe(start + 1);
});

test("slides.selection.objects", async () => {
	const values = random("slides.selection.objects");
	const deck = makeDeck(values, { shapes: values.int(2, 4) });
	const [one, other] = values.shuffle(deck.shapes.map((shape) => shape.name));
	const names = deck.shapes.map((shape) => shape.name);
	const inOrder = (...picked: string[]) => names.filter((name) => picked.includes(name));
	const missing = word(values, [...names, ...deck.titles]);
	const tool = await openFile(deck.file);
	await selectObjects(tool, 3, one ?? "");
	expect(tool.state().selection.objects).toEqual([one]);
	await tool.run("object.select", { objects: [other], mode: "toggle" });
	expect(tool.state().selection.objects).toEqual(inOrder(one ?? "", other ?? ""));
	await tool.run("object.select", { objects: [one], mode: "toggle" });
	expect(tool.state().selection.objects).toEqual([other]);
	const problem = await problemAfter(tool, () => tool.run("object.select", { objects: [missing] }));
	expect(problem).toContain(missing);
	expect(tool.state().selection.objects).toEqual([other]);
	await tool.run("select.none");
	expect(tool.state().selection.objects).toEqual([]);
});

test("slides.selection.all", async () => {
	const values = random("slides.selection.all");
	const deck = makeDeck(values, { shapes: values.int(2, 4) });
	const names = ["Title 1", ...deck.shapes.map((shape) => shape.name)];
	const [last, beforeLast] = [names.at(-1) ?? "", names.at(-2) ?? ""];
	const tool = await openFile(deck.file);
	await selectObjects(tool, 3, beforeLast);
	await tool.run("select.next");
	expect(tool.state().selection.objects).toEqual([last]);
	await tool.run("select.next");
	expect(tool.state().selection.objects).toEqual(["Title 1"]);
	await tool.run("select.previous");
	expect(tool.state().selection.objects).toEqual([last]);
	await tool.run("select.all");
	expect(tool.state().selection.objects).toEqual(names);
});

test("slides.selection.area", async () => {
	const values = random("slides.selection.area");
	const deck = makeDeck(values);
	const [inside, partly] = deck.shapes;
	if (inside === undefined || partly === undefined) throw new Error("The deck has two shapes");
	// From above the title's bottom edge, round the first shape, to the middle of the second.
	const left = inside.left - values.int(2, 30);
	const top = values.int(110, 125);
	const right = partly.left + partly.width / 2;
	const bottom = Math.min(
		535,
		Math.max(inside.top + inside.height, partly.top) + values.int(2, 10),
	);
	const tool = await openFile(deck.file);
	await tool.run("slide.select", { slide: 3 });
	await tool.run("select.area", { left, top, width: right - left, height: bottom - top });
	expect(tool.state().selection.objects).toEqual([inside.name]);
	// Turned a quarter, it fills 450,150 to 550,350 pt, inside the rectangle as its unturned frame is.
	const turned = { name: inside.name, left: 400, top: 200, width: 200, height: 100 };
	const bytes = withPart(
		writePptx({ slides: [{ layout: "Blank", shapes: [turned] }] }),
		"ppt/slides/slide1.xml",
		(part) =>
			Buffer.from(part).toString().replace("<p:spPr><a:xfrm>", '<p:spPr><a:xfrm rot="5400000">'),
	);
	await tool.open([{ name: deck.file.name, bytes }]);
	await tool.run("select.area", { left: 380, top: 130, width: 240, height: 240 });
	expect(tool.state().selection.objects).toEqual([turned.name]);
});

test("slides.selection.text", async () => {
	const values = random("slides.selection.text");
	const deck = makeDeck(values);
	const box = deck.shapes[0];
	if (box === undefined) throw new Error("The deck has a shape");
	const [typed, next, replaced] = [
		word(values).toLowerCase(),
		word(values).toLowerCase(),
		word(values),
	];
	const tool = await openFile(deck.file);
	await selectObjects(tool, 3, box.name);
	await tool.run("text.edit");
	await tool.run("text.type", { text: ` ${typed}` });
	await tool.run("text.type", { text: `\n${next}` });
	await tool.run("text.select", { start: 0, end: box.text.length });
	await tool.run("text.type", { text: replaced });
	expect(paragraphsOf(objectNamed(tool, box.name))).toEqual([`${replaced} ${typed}`, next]);
	await tool.run("select.none");
	const { selection } = tool.state();
	expect(selection.objects).toEqual([box.name]);
	expect(selection.editing).toBeNull();
});
