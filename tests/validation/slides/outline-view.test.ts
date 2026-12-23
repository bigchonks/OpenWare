import { expect, test } from "vitest";
import {
	type MadeDeck,
	makeDeck,
	objectNamed,
	objectNames,
	openFile,
	paragraphsOf,
	random,
	type Slides,
	savePptx,
	shapeNamed,
	slideAt,
	textOf,
	word,
} from "./support.ts";
import { savedSlide } from "./support-design.ts";

/** The Outline as [title, [text, level] of each body line, collapsed] for each slide. */
function outlineOf(tool: Slides): [string, [string, number][], boolean][] {
	return tool
		.state()
		.outline.map((slide) => [
			slide.title,
			slide.body.map((line): [string, number] => [line.text, line.level]),
			slide.collapsed,
		]);
}

/** What the Outline shows for a made deck: each title, slide 1's subtitle and slide 2's points at level 1. */
function fullOutline(deck: MadeDeck): [string, [string, number][], boolean][] {
	const [first = "", second = "", third = ""] = deck.titles;
	return [
		[first, [[deck.subtitle, 1]], false],
		[second, deck.points.map((point): [string, number] => [point, 1]), false],
		[third, [], false],
	];
}

/** Opens the made deck in Outline View with the text cursor at `at` in slide `position`'s `object`. */
async function outlineAt(deck: MadeDeck, position: number, object: string, at: number) {
	const tool = await openFile(deck.file);
	await tool.run("view.outline");
	await tool.run("slide.select", { slide: position });
	await tool.run("text.edit", { object, at });
	return tool;
}

/** An offset inside the point at `index` of slide 2's content placeholder, its paragraphs joined by "\n". */
function inPoint(deck: MadeDeck, index: number, values: ReturnType<typeof random>): number {
	const start = deck.points.slice(0, index).reduce((sum, point) => sum + point.length + 1, 0);
	return start + values.int(0, deck.points[index]?.length ?? 0);
}

test("slides.outline-view.lines", async () => {
	const deck = makeDeck(random("slides.outline-view.lines"));
	const tool = await openFile(deck.file);
	await tool.run("view.outline");
	expect(outlineOf(tool)).toEqual(fullOutline(deck));
	expect(tool.state().status).toBe("Outline");
});

test("slides.outline-view.new-slide", async () => {
	const values = random("slides.outline-view.new-slide");
	const deck = makeDeck(values);
	const typed = word(values, deck.titles);
	const tool = await outlineAt(deck, 3, "Title 1", deck.titles[2]?.length ?? 0);
	await tool.run("text.type", { text: `\n${typed}` });
	expect(tool.state().slides).toHaveLength(4);
	expect(slideAt(tool, 4).layout).toBe("Title Only");
	expect(textOf(objectNamed(tool, "Title 1", 4))).toBe(typed);
	expect(textOf(objectNamed(tool, "Title 1", 3))).toBe(deck.titles[2]);
	expect(objectNames(slideAt(tool, 3))).toEqual([
		"Title 1",
		...deck.shapes.map((shape) => shape.name),
	]);
});

test("slides.outline-view.promote", async () => {
	const values = random("slides.outline-view.promote");
	const deck = makeDeck(values);
	const [results, plans, questions] = deck.points;
	const tool = await outlineAt(deck, 2, "Content Placeholder 2", inPoint(deck, 1, values));
	await tool.run("paragraph.outline-promote");
	expect(tool.state().slides).toHaveLength(4);
	const promoted = slideAt(tool, 3);
	expect(promoted.layout).toBe("Title and Content");
	expect(textOf(objectNamed(tool, "Title 1", 3))).toBe(plans);
	const body = promoted.objects.find((object) => object.placeholder === "obj");
	expect(body && paragraphsOf(body)).toEqual([questions]);
	expect(body?.text?.paragraphs.map((paragraph) => paragraph.level)).toEqual([1]);
	expect(paragraphsOf(objectNamed(tool, "Content Placeholder 2", 2))).toEqual([results]);
	expect(textOf(objectNamed(tool, "Title 1", 4))).toBe(deck.titles[2]);
});

test("slides.outline-view.demote-title", async () => {
	const values = random("slides.outline-view.demote-title");
	const deck = makeDeck(values);
	const title = deck.titles[2] ?? "";
	const tool = await outlineAt(deck, 3, "Title 1", values.int(0, title.length));
	await tool.run("paragraph.outline-demote", { confirm: false }).catch(() => undefined);
	expect(tool.state().slides).toHaveLength(3);
	await tool.run("paragraph.outline-demote", { confirm: true });
	expect(tool.state().slides).toHaveLength(2);
	const content = objectNamed(tool, "Content Placeholder 2", 2);
	expect(paragraphsOf(content)).toEqual([...deck.points, title]);
	expect(content.text?.paragraphs.map((paragraph) => paragraph.level)).toEqual([1, 1, 1, 1]);
	const names = tool.state().slides.flatMap((slide) => objectNames(slide));
	for (const shape of deck.shapes) expect(names).not.toContain(shape.name);
});

test("slides.outline-view.move", async () => {
	const values = random("slides.outline-view.move");
	const deck = makeDeck(values);
	const [results = "", plans = "", questions = ""] = deck.points;
	const tool = await outlineAt(deck, 2, "Content Placeholder 2", inPoint(deck, 2, values));
	await tool.run("paragraph.outline-move-up");
	const moved = [results, questions, plans];
	expect(tool.state().outline[1]?.body.map((line) => line.text)).toEqual(moved);
	const pptx = await savePptx(tool);
	const saved = shapeNamed(savedSlide(pptx, 2), "Content Placeholder 2");
	expect(saved.text?.paragraphs.map((paragraph) => paragraph.text)).toEqual(moved);
});

test("slides.outline-view.collapse", async () => {
	const values = random("slides.outline-view.collapse");
	const deck = makeDeck(values);
	const title = deck.titles[1] ?? "";
	const tool = await outlineAt(deck, 2, "Title 1", values.int(0, title.length));
	await tool.run("view.outline-collapse");
	expect(outlineOf(tool)[1]).toEqual([title, [], true]);
	expect(paragraphsOf(objectNamed(tool, "Content Placeholder 2", 2))).toEqual(deck.points);
	await tool.run("view.outline-expand-all");
	expect(outlineOf(tool)).toEqual(fullOutline(deck));
});
