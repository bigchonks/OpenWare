// @vitest-environment node
import { expect, it } from "vitest";
import { optionGroups, TRANSITION_NAMES, usualChoice } from "../../../model/transition-gallery.ts";
import { momentOf } from "../../../shared/moment-of.ts";
import { drawingOf } from "./drawing-of.ts";
import { pieceStyle } from "./piece-style.ts";

const SIZE = { width: 960, height: 540 };
/** Morph draws objects, and Random what it picks. */
const DRAWN = TRANSITION_NAMES.filter((name) => name !== "Morph" && name !== "Random");

it("draws the same pieces at every moment of a transition, whatever its options", () => {
	for (const name of DRAWN) {
		const groups = optionGroups(name);
		for (const option of [undefined, ...groups.flat()]) {
			const options = groups.map((group, index) =>
				option && group.includes(option) ? option : (usualChoice(name).options[index] ?? ""),
			);
			const shown = [0, 0.3, 0.5, 0.8, 1].map((share) =>
				(drawingOf(name)?.(momentOf(share, options, SIZE)) ?? []).map((piece) => {
					expect(JSON.stringify(pieceStyle(piece)), name).not.toMatch(/NaN|Infinity|undefined/);
					return `${piece.sheet} ${piece.part}`;
				}),
			);
			expect(shown[0]?.length, name).toBeGreaterThan(0);
			for (const pieces of shown) expect(pieces, name).toEqual(shown[0]);
		}
	}
});

it("knows no drawing for a name that is no transition", () => {
	expect(drawingOf("Nope")).toBeUndefined();
});
