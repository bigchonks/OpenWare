// @vitest-environment node
import { describe, expect, it } from "vitest";
import { snappedMove } from "./snapped-move.ts";

const SLIDE = { start: 0, size: 960 };
const dragged = { start: 100, size: 240 };

describe("snappedMove", () => {
	it("lines a middle up with one within 4 pt", () => {
		expect(snappedMove(257, dragged, [SLIDE])).toEqual({ move: 260, guide: 480 });
		expect(snappedMove(264, dragged, [SLIDE])).toEqual({ move: 260, guide: 480 });
	});

	it("goes as far as dragged with nothing that near", () => {
		expect(snappedMove(255, dragged, [SLIDE])).toEqual({ move: 255, guide: null });
		expect(snappedMove(255, dragged, [])).toEqual({ move: 255, guide: null });
	});

	it("takes the nearest of several", () => {
		const other = { start: 358, size: 20 };
		expect(snappedMove(257, dragged, [SLIDE, other])).toEqual({ move: 258, guide: 358 });
	});
});
