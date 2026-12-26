// @vitest-environment node
import { beforeEach, expect, it } from "vitest";
import { createSession } from "../headless.ts";
import { currentSlide } from "./document.ts";
import { layOutInBox } from "./text-in-box.ts";

let tool: ReturnType<typeof createSession>;

/** Draws a rectangle of 200 x 100 pt with text in it, each word a line of its own. */
beforeEach(async () => {
	tool = createSession();
	await tool.run("file.new");
	const frame = { x: 100, y: 100, toX: 300, toY: 200 };
	await tool.run("shape.choose", { shape: "Rectangle" });
	await tool.run("shape.draw", frame);
	await tool.run("text.edit", { object: "Rectangle 3" });
	await tool.run("text.type", { text: "one\ntwo\nthree\nfour\nfive\nsix" });
	await tool.run("select.none");
	await tool.run("object.select", { objects: ["Rectangle 3"] });
	await tool.run("paragraph.align-left");
});

async function laidOut() {
	const object = currentSlide()?.objects.find(({ name }) => name === "Rectangle 3");
	if (object?.text == null) throw new Error("There is no rectangle with text");
	return await layOutInBox(object.text, object);
}

/** Where each line's first piece is drawn. */
const places = ({ lines }: Awaited<ReturnType<typeof laidOut>>) =>
	lines.map(({ pieces, top }) => [Math.round(pieces[0]?.x ?? 0), Math.round(top)]);

it("fills columns one after the other", async () => {
	await tool.run("text.columns", { number: 2, spacing: 20 });
	const laid = await laidOut();
	expect(laid.isInside).toBe(true);
	const [column] = [(200 - 14.4 - 20) / 2 + 20];
	expect(places(laid).at(-1)).toEqual([Math.round(column), 22]);
});

it("makes columns deeper that are too short for their text", async () => {
	await tool.run("text.columns", { number: 2 });
	await tool.run("text.margins", { top: 40, bottom: 40 });
	const laid = await laidOut();
	expect(laid.isInside).toBe(false);
	expect(new Set(places(laid).map(([left]) => left)).size).toBe(2);
});

it("stands letters below each other, each line right of the one before", async () => {
	await tool.run("text.direction", { direction: "stacked" });
	const [first, second, third, next] = (await laidOut()).lines;
	expect(first?.pieces[0]?.text).toBe("o");
	expect(second?.baseline).toBeGreaterThan(first?.baseline ?? 0);
	expect(third?.baseline).toBeGreaterThan(second?.baseline ?? 0);
	expect(next?.pieces[0]?.x).toBeGreaterThan((first?.pieces[0]?.x ?? 0) + 10);
});
