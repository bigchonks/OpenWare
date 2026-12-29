// @vitest-environment node
import { expect, it } from "vitest";
import { draggedEdges } from "./dragged-edges.ts";

const frame = { width: 200, height: 100 };
const none = { left: 0, top: 0, right: 0, bottom: 0 };

it("moves the edges that the handle is on, inwards or outwards", () => {
	const left = { across: -1, down: 0 } as const;
	expect(draggedEdges({ frame, sides: left, move: { x: 30, y: 9 }, keepsShape: false })).toEqual({
		...none,
		left: 30,
	});
	const corner = { across: 1, down: 1 } as const;
	expect(
		draggedEdges({ frame, sides: corner, move: { x: 40, y: -10 }, keepsShape: false }),
	).toEqual({ ...none, right: -40, bottom: 10 });
});

it("leaves some of the frame", () => {
	const top = { across: 0, down: -1 } as const;
	const edges = draggedEdges({ frame, sides: top, move: { x: 0, y: 500 }, keepsShape: false });
	expect(edges).toEqual({ ...none, top: 99 });
});

it("keeps the proportions of the frame, the other side about its middle", () => {
	const right = { across: 1, down: 0 } as const;
	expect(draggedEdges({ frame, sides: right, move: { x: -50, y: 0 }, keepsShape: true })).toEqual({
		left: 0,
		right: 50,
		top: 12.5,
		bottom: 12.5,
	});
	const corner = { across: -1, down: -1 } as const;
	expect(draggedEdges({ frame, sides: corner, move: { x: 20, y: 50 }, keepsShape: true })).toEqual({
		...none,
		left: 20,
		top: 10,
	});
});
