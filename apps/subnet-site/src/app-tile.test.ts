import { expect, it } from "vitest";
import * as shell from "../../shell/src/app-tile.ts";
import {
	TILE_INK as SHELL_INK,
	STAGE_COLOURS as SHELL_STAGES,
} from "../../shell/src/tile-palette.ts";
import {
	hashText,
	iconOf,
	markCells,
	STAGE_COLOURS,
	TILE_INK,
	tileColours,
	tileLetters,
} from "./app-tile.ts";

it.each(["audio-editor-native", "slides", "press", "example", "x"])(
	"gives %s the tile it has on the website",
	(id) => {
		expect(shell.tileColours(id)).toMatchObject(tileColours(id));
		expect(hashText(id)).toBe(shell.hashText(id));
	},
);

it.each(["Slides", "Audio editor (desktop)", "Press", ""])("letters %j the same way", (name) => {
	expect(tileLetters(name)).toBe(shell.tileLetters(name));
});

it("draws a mirrored mark that is never empty", () => {
	for (let index = 0; index < 500; index += 1) {
		const cells = markCells(`5F${index}`);
		expect(cells).toHaveLength(9);
		expect(cells).toContain(true);
		for (const row of [0, 3, 6]) expect(cells[row]).toBe(cells[row + 2]);
	}
});

it("shows the website's icons, in its ink", () => {
	expect(iconOf("slides")).toMatch(/slides.*\.svg/);
	expect(iconOf("no-such-app")).toBeUndefined();
	expect(TILE_INK).toBe(SHELL_INK);
	expect(STAGE_COLOURS).toEqual(SHELL_STAGES);
});
