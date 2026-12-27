import { expect, it } from "vitest";
import * as shell from "../../shell/src/app-tile.ts";
import { hashText, markCells, tileColours, tileLetters } from "./app-tile.ts";

it.each(["pdf-toolkit", "audio-editor", "audio-editor-native", "slides", "press", "example", "x"])(
	"gives %s the tile it has on the website",
	(id) => {
		expect(shell.tileColours(id)).toMatchObject(tileColours(id));
		expect(hashText(id)).toBe(shell.hashText(id));
	},
);

it.each(["PDF toolkit", "Audio editor (desktop)", "Press", ""])(
	"letters %j the same way",
	(name) => {
		expect(tileLetters(name)).toBe(shell.tileLetters(name));
	},
);

it("draws a mirrored mark that is never empty", () => {
	for (let index = 0; index < 500; index += 1) {
		const cells = markCells(`5F${index}`);
		expect(cells).toHaveLength(9);
		expect(cells).toContain(true);
		for (const row of [0, 3, 6]) expect(cells[row]).toBe(cells[row + 2]);
	}
});
