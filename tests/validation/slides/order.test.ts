import { expect, test } from "vitest";
import {
	makeDeck,
	objectNames,
	openFile,
	openFixture,
	random,
	savePptx,
	selectObjects,
	slideAt,
} from "./support.ts";
import { draw } from "./support-arrange.ts";

/** `names` with the one at `from` moved to `to`, both from 0. */
function moveTo(names: readonly string[], from: number, to: number): string[] {
	const moved = [...names];
	const [name] = moved.splice(from, 1);
	if (name !== undefined) moved.splice(to, 0, name);
	return moved;
}

/** A deck like deck.pptx with two to four shapes on slide 3, and slide 3's objects back to front. */
function orderDeck(id: string) {
	const values = random(id);
	const deck = makeDeck(values, { shapes: values.int(2, 4) });
	return { values, deck, names: ["Title 1", ...deck.shapes.map((shape) => shape.name)] };
}

test("slides.order.front", async () => {
	const tool = await openFixture("blank.pptx");
	const first = await draw(tool, "Rectangle", [100, 100], [300, 200]);
	const second = await draw(tool, "Rectangle", [200, 150], [400, 250]);
	await tool.run("object.select", { objects: [first] });
	await tool.run("arrange.bring-to-front");
	expect(objectNames(slideAt(tool, 1))).toEqual([second, first]);
	const saved = (await savePptx(tool)).slides[0];
	expect(saved?.shapes.map((shape) => shape.name)).toEqual([second, first]);
});

test("slides.order.back-keys", async () => {
	const { values, deck, names } = orderDeck("slides.order.back-keys");
	const at = values.int(2, names.length - 1);
	const tool = await openFile(deck.file);
	await selectObjects(tool, 3, names[at] ?? "");
	await tool.run("arrange.send-backward");
	expect(objectNames(slideAt(tool, 3))).toEqual(moveTo(names, at, at - 1));
	await tool.run("arrange.send-to-back");
	expect(objectNames(slideAt(tool, 3))).toEqual(moveTo(names, at, 0));
});

test("slides.order.forward-keys", async () => {
	const { values, deck, names } = orderDeck("slides.order.forward-keys");
	const at = values.int(0, names.length - 3);
	const tool = await openFile(deck.file);
	await selectObjects(tool, 3, names[at] ?? "");
	await tool.run("arrange.bring-forward");
	expect(objectNames(slideAt(tool, 3))).toEqual(moveTo(names, at, at + 1));
	await tool.run("arrange.bring-to-front");
	expect(objectNames(slideAt(tool, 3))).toEqual(moveTo(names, at, names.length - 1));
});

test("slides.order.several", async () => {
	const { values, deck, names } = orderDeck("slides.order.several");
	const first = values.int(0, names.length - 3);
	const chosen = [names[first] ?? "", names[values.int(first + 1, names.length - 1)] ?? ""];
	const tool = await openFile(deck.file);
	await selectObjects(tool, 3, ...chosen);
	await tool.run("arrange.bring-to-front");
	expect(objectNames(slideAt(tool, 3))).toEqual([
		...names.filter((name) => !chosen.includes(name)),
		...chosen,
	]);
});

test("slides.order.frontmost", async () => {
	const { deck, names } = orderDeck("slides.order.frontmost");
	const tool = await openFile(deck.file);
	await selectObjects(tool, 3, names.at(-1) ?? "");
	await tool.run("arrange.bring-forward");
	await tool.run("arrange.bring-to-front");
	expect(objectNames(slideAt(tool, 3))).toEqual(names);
	await tool.run("select.none");
	const commands = ["bring-to-front", "bring-forward", "send-to-back", "send-backward"];
	expect(tool.state().disabled).toEqual(
		expect.arrayContaining(commands.map((command) => `arrange.${command}`)),
	);
});
