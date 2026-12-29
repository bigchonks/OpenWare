// @vitest-environment node
import { beforeEach, expect, it } from "vitest";
import { createSession } from "../headless.ts";
import { currentSlide } from "./document.ts";
import type { DrawnObject } from "./objects.ts";
import { drawEffects } from "./pdf-effects.ts";
import type { Paint, SheetCanvas } from "./sheet-canvas.ts";

let tool: ReturnType<typeof createSession>;

/** The paints that the effects of the last object are filled with. */
async function filled(): Promise<Paint[]> {
	const object: DrawnObject | undefined = currentSlide()?.objects.at(-1);
	if (object === undefined) throw new Error("There is an object");
	const paints: Paint[] = [];
	const canvas: Partial<SheetCanvas> = {
		apart: async (draw) => draw(),
		transform: () => undefined,
		fill: (_path, paint) => {
			paints.push(paint);
		},
	};
	await drawEffects(canvas as SheetCanvas, object, 0);
	return paints;
}

beforeEach(async () => {
	tool = createSession();
	await tool.run("file.new");
	await tool.run("shape.draw", { shape: "Rectangle", x: 0, y: 0, toX: 90, toY: 90 });
});

it("draws nothing behind a shape without effects", async () => {
	expect(await filled()).toEqual([]);
});

it("draws a shadow in layers that are together as opaque as it is", async () => {
	await tool.run("shape.shadow", { preset: "Offset: Bottom Right", transparency: 60 });
	const paints = await filled();
	const through = paints.reduce(
		(rest, { colour }) => (rest * (colour?.transparency ?? 0)) / 100,
		1,
	);
	expect(through).toBeCloseTo(0.6);
});

it("leaves out a shadow inside of the shape, which would lie behind it", async () => {
	await tool.run("shape.shadow", { preset: "Inside: Top Left" });
	expect(await filled()).toEqual([]);
});
