import { expect, test } from "vitest";
import {
	expectFrame,
	makeDeck,
	objectNamed,
	openFile,
	openFixture,
	random,
	selectObjects,
	textOf,
} from "./support.ts";
import { boxAndCircle } from "./support-review.ts";

test("slides.format-painter.once", async () => {
	const deck = makeDeck(random("slides.format-painter.once"));
	const [box, circle] = boxAndCircle(deck);
	const tool = await openFile(deck.file);
	await selectObjects(tool, 3, circle.name);
	const title = objectNamed(tool, "Title 1", 3);
	await tool.run("format.painter");
	await tool.run("object.select", { objects: [box.name] });
	const painted = objectNamed(tool, box.name, 3);
	expect(painted.fill.colour?.theme).toBe("Accent 2");
	expectFrame(painted, box);
	expect(textOf(painted)).toBe(box.text);
	expect(tool.state().painter).toBe("off");
	await tool.run("object.select", { objects: ["Title 1"] });
	expect(objectNamed(tool, "Title 1", 3)).toEqual(title);
});

test("slides.format-painter.locked", async () => {
	const deck = makeDeck(random("slides.format-painter.locked"));
	const [box, circle] = boxAndCircle(deck);
	const tool = await openFile(deck.file);
	await selectObjects(tool, 3, circle.name);
	await tool.run("format.painter-locked");
	await tool.run("object.select", { objects: [box.name] });
	await tool.run("object.select", { objects: ["Title 1"] });
	await tool.run("select.none");
	for (const name of [box.name, "Title 1"]) {
		expect(objectNamed(tool, name, 3).fill.colour?.theme, name).toBe("Accent 2");
	}
	expect(tool.state().painter).toBe("off");
});

test("slides.format-painter.keys", async () => {
	const deck = makeDeck(random("slides.format-painter.keys"));
	const [box, circle] = boxAndCircle(deck);
	const tool = await openFile(deck.file);
	await selectObjects(tool, 3, circle.name);
	await tool.run("format.copy-formatting");
	await tool.run("object.select", { objects: [box.name] });
	await tool.run("format.paste-formatting");
	expect(objectNamed(tool, box.name, 3).fill.colour?.theme).toBe("Accent 2");
	await tool.run("object.select", { objects: ["Title 1"] });
	await tool.run("format.copy-formatting");
	await tool.run("object.select", { objects: [circle.name] });
	await tool.run("format.paste-formatting");
	const painted = objectNamed(tool, circle.name, 3);
	expect(painted.fill.kind).toBe("none");
	expect(painted.line.kind).toBe("none");
});

test("slides.format-painter.text", async () => {
	const deck = makeDeck(random("slides.format-painter.text"));
	const [box] = boxAndCircle(deck);
	const first = (deck.titles[0] ?? "").split(" ")[0] ?? "";
	const tool = await openFile(deck.file);
	await tool.run("slide.select", { slide: 1 });
	await tool.run("text.edit", { object: "Title 1" });
	await tool.run("text.select", { start: 0, end: first.length });
	const shape = objectNamed(tool, box.name, 3);
	await tool.run("format.painter");
	await tool.run("slide.select", { slide: 3 });
	await tool.run("text.select", { object: box.name, start: 0, end: box.text.length });
	const painted = objectNamed(tool, box.name, 3);
	const runs = painted.text?.paragraphs.flatMap((paragraph) => paragraph.runs) ?? [];
	expect(runs.map((run) => run.text).join("")).toBe(box.text);
	expect(runs.map((run) => run.size)).toEqual(runs.map(() => 60));
	expect(painted.fill).toEqual(shape.fill);
	expect(painted.line).toEqual(shape.line);
});

test("slides.format-painter.disabled", async () => {
	const tool = await openFixture("deck.pptx");
	await tool.run("slide.select", { slide: 3 });
	expect(tool.state().disabled).toEqual(
		expect.arrayContaining([
			"format.painter",
			"format.painter-locked",
			"format.copy-formatting",
			"format.paste-formatting",
		]),
	);
});
