import { expect, test } from "vitest";
import {
	expectFrame,
	makeDeck,
	objectNamed,
	openFile,
	random,
	shapeNamed,
	textOf,
	word,
} from "./support.ts";
import { clickAction, savedShape, savedSlide } from "./support-shapes.ts";

const JUMP = "ppaction://hlinkshowjump?jump=";

test("slides.action-buttons.home", async () => {
	const values = random("slides.action-buttons.home");
	const deck = makeDeck(values);
	const [x, y] = [values.int(20, 860), values.int(140, 440)];
	const tool = await openFile(deck.file);
	await tool.run("slide.select", { slide: 2 });
	await tool.run("shape.choose", { shape: "Action Button: Go Home" });
	await tool.run("shape.draw", { x, y });
	const button = await savedShape(tool, 2, tool.state().selection.objects[0] ?? "");
	expect(button.geometry).toBe("actionButtonHome");
	expectFrame(button, { left: x, top: y, width: 72, height: 72 });
	expect(clickAction(button)?.attributes.action).toBe(`${JUMP}firstslide`);
});

const NAVIGATION = [
	["Action Button: Back or Previous", "actionButtonBackPrevious", "previousslide"],
	["Action Button: Forward or Next", "actionButtonForwardNext", "nextslide"],
	["Action Button: Go to End", "actionButtonEnd", "lastslide"],
	["Action Button: Go Back", "actionButtonReturn", "lastslideviewed"],
] as const;

test("slides.action-buttons.navigation", async () => {
	const values = random("slides.action-buttons.navigation");
	const deck = makeDeck(values);
	const order = values.shuffle(NAVIGATION);
	const tool = await openFile(deck.file);
	await tool.run("slide.select", { slide: 2 });
	const names: string[] = [];
	for (const [index, [shape]] of order.entries()) {
		await tool.run("shape.choose", { shape });
		await tool.run("shape.draw", {
			x: 40 + index * 220 + values.int(0, 100),
			y: values.int(140, 440),
		});
		names.push(tool.state().selection.objects[0] ?? "");
	}
	const { slide } = await savedSlide(tool, 2);
	const buttons = names.map((name) => shapeNamed(slide, name));
	expect(buttons.map((button) => button.geometry)).toEqual(order.map(([, preset]) => preset));
	expect(buttons.map((button) => clickAction(button)?.attributes.action)).toEqual(
		order.map(([, , jump]) => `${JUMP}${jump}`),
	);
});

test("slides.action-buttons.blank", async () => {
	const values = random("slides.action-buttons.blank");
	const deck = makeDeck(values);
	const typed = word(values, deck.titles);
	const [x, y] = [values.int(20, 860), values.int(140, 440)];
	const tool = await openFile(deck.file);
	await tool.run("slide.select", { slide: 2 });
	await tool.run("shape.choose", { shape: "Action Button: Blank" });
	await tool.run("shape.draw", { x, y });
	const name = tool.state().selection.objects[0] ?? "";
	await tool.run("text.edit");
	await tool.run("text.type", { text: typed });
	expect(textOf(objectNamed(tool, name, 2))).toBe(typed);
	const button = await savedShape(tool, 2, name);
	expect(button.geometry).toBe("actionButtonBlank");
	const click = clickAction(button);
	expect(["", "ppaction://noaction"], "the click action").toContain(click?.attributes.action ?? "");
	expect(click?.attributes["r:id"] ?? "", "the click's hyperlink").toBe("");
});
