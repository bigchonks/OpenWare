import { expect, test } from "vitest";
import {
	expectNear,
	find,
	type MadeDeck,
	makeDeck,
	objectNamed,
	openFile,
	openFixture,
	random,
	readPptx,
	type Slides,
	selectObjects,
	shapeNamed,
	TOLERANCE,
	word,
} from "./support.ts";
import { defaultFill, draw } from "./support-arrange.ts";

/** A deck like deck.pptx with two to four shapes on slide 3, each filled with its own accent, and one after the first to make the default, Circle's stand-in. */
function accentDeck(id: string) {
	const values = random(id);
	const deck: MadeDeck = makeDeck(values, { shapes: values.int(2, 4) });
	const chosen = values.int(1, deck.shapes.length - 1);
	const shape = deck.shapes[chosen];
	if (shape === undefined) throw new Error("The deck has the shape");
	return { values, deck, shape, accent: `Accent ${chosen + 1}` };
}

/** Clicks the slide with Rectangle chosen, somewhere drawn from `values`, and returns the new object's name. */
function clickRectangle(tool: Slides, values: ReturnType<typeof random>): Promise<string> {
	return draw(tool, "Rectangle", [values.int(20, 860), values.int(20, 440)]);
}

test("slides.default-shape.shape", async () => {
	const { values, deck, shape, accent } = accentDeck("slides.default-shape.shape");
	const tool = await openFile(deck.file);
	await selectObjects(tool, 3, shape.name);
	await tool.run("shape.set-default");
	const drawn = await clickRectangle(tool, values);
	expect(objectNamed(tool, drawn).fill.colour?.theme).toBe(accent);
	expect(objectNamed(tool, deck.shapes[0]?.name ?? "").fill.colour?.theme).toBe("Accent 1");
});

test("slides.default-shape.saved", async () => {
	const { values, deck, shape, accent } = accentDeck("slides.default-shape.saved");
	const tool = await openFile(deck.file);
	await selectObjects(tool, 3, shape.name);
	await tool.run("shape.set-default");
	const file = await tool.save();
	const pptx = readPptx(file);
	const master = pptx.masters[(pptx.slides[2]?.master ?? 1) - 1];
	const definition = find(master?.theme.xml, "a:objectDefaults/a:spDef");
	expect(definition, "the theme's a:objectDefaults/a:spDef").toBeDefined();
	const fill = defaultFill(definition);
	expect([fill?.kind, fill?.value]).toEqual(["scheme", accent.replace("Accent ", "accent")]);
	const reopened = await openFile(file);
	await reopened.run("slide.select", { slide: 3 });
	const drawn = await clickRectangle(reopened, values);
	expect(objectNamed(reopened, drawn).fill.colour?.theme).toBe(accent);
});

test("slides.default-shape.text-box", async () => {
	const values = random("slides.default-shape.text-box");
	const accent = `Accent ${values.int(2, 6)}`;
	const [first, second] = [word(values), word(values)];
	const tool = await openFixture("blank.pptx");
	const box = await draw(tool, "Text Box", [values.int(20, 400), values.int(20, 150)]);
	await tool.run("text.edit", { object: box });
	await tool.run("text.type", { text: first });
	await tool.run("select.none");
	await tool.run("shape.fill", { colour: accent });
	await tool.run("shape.set-default-text-box");
	const next = await draw(tool, "Text Box", [values.int(20, 400), values.int(250, 350)]);
	await tool.run("text.edit", { object: next });
	await tool.run("text.type", { text: second });
	const rectangle = await draw(tool, "Rectangle", [values.int(500, 800), values.int(20, 400)]);
	expect(objectNamed(tool, next).fill.colour?.theme).toBe(accent);
	expect(objectNamed(tool, rectangle).fill.colour?.theme).toBe("Accent 1");
});

test("slides.default-shape.line", async () => {
	const values = random("slides.default-shape.line");
	const width = values.pick([1.5, 2.25, 3, 4.5, 6]);
	const [x, length] = [values.int(20, 300), values.int(100, 400)];
	const tool = await openFixture("blank.pptx");
	await draw(tool, "Line", [x, 100], [x + length, 100]);
	await tool.run("shape.line", { width });
	await tool.run("shape.set-default");
	const line = await draw(tool, "Line", [x, 200], [x + length, 200]);
	const rectangle = await draw(tool, "Rectangle", [values.int(20, 800), values.int(250, 450)]);
	const reference = await openFixture("blank.pptx");
	const before = await draw(reference, "Rectangle", [values.int(20, 800), values.int(250, 450)]);
	expect(objectNamed(tool, rectangle).line).toEqual(objectNamed(reference, before).line);
	const slide = readPptx(await tool.save()).slides[0];
	if (slide === undefined) throw new Error("The saved presentation has no slide");
	const saved = shapeNamed(slide, line).line?.width ?? undefined;
	expectNear(saved, width, TOLERANCE.length, "the new line's a:ln w in points");
});
