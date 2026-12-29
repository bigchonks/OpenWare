// @vitest-environment node
import { beforeEach, expect, it } from "vitest";
import { createSession } from "../headless.ts";
import { currentSlide } from "./document.ts";
import { drawObjects } from "./pdf-slide.ts";
import type { SheetCanvas } from "./sheet-canvas.ts";

let tool: ReturnType<typeof createSession>;

/** How many fills and lines the PDF draws for the table, whose cells have no text. */
async function drawn(): Promise<{ fills: number; lines: number }> {
	const count = { fills: 0, lines: 0 };
	const canvas: Partial<SheetCanvas> = {
		apart: async (draw) => draw(),
		group: async (_kind, draw) => draw(),
		decoration: async (draw) => draw(),
		transform: () => undefined,
		fill: (_path, { colour, gradient }) => {
			if (colour !== null || gradient !== null) count.fills += 1;
		},
		stroke: (_path, { colour, gradient }) => {
			if (colour !== null || gradient !== null) count.lines += 1;
		},
	};
	const table = currentSlide()?.objects.filter(({ kind }) => kind === "table") ?? [];
	const backdrop = { place: [1, 0, 0, 1, 0, 0], draw: async () => undefined } as const;
	await drawObjects(canvas as SheetCanvas, table, backdrop);
	return count;
}

beforeEach(async () => {
	tool = createSession();
	await tool.run("file.new");
	await tool.run("table.insert", { columns: 2, rows: 2 });
	await tool.run("table.clear-style");
});

it("draws nothing for a bare table, also with a shadow", async () => {
	await tool.run("table.shadow", { shadow: "Offset: Bottom" });
	expect(await drawn()).toEqual({ fills: 0, lines: 0 });
});

it("draws what a style lays behind the cells", async () => {
	await tool.run("table.style", { style: "Themed Style 1 - Accent 1" });
	await tool.run("table.header-row", { on: false });
	await tool.run("table.banded-rows", { on: false });
	expect((await drawn()).fills).toBe(1);
});

it("draws lines from corner to corner", async () => {
	await tool.run("table.borders", { border: "diagonal-down" });
	await tool.run("table.borders", { border: "diagonal-up" });
	expect((await drawn()).lines).toBe(2);
});

it("draws the shadow of a table that nothing shows through", async () => {
	await tool.run("table.style", { style: "Medium Style 2 - Accent 1" });
	const { fills } = await drawn();
	await tool.run("table.shadow", { shadow: "Offset: Bottom" });
	expect((await drawn()).fills).toBeGreaterThan(fills);
});
