import { expect, test } from "vitest";
import type { TextBody } from "./text-body.ts";
import { textFrame } from "./text-frame.ts";

const FRAME = { left: 100, top: 200, width: 200, height: 60, rotation: 0 };
const BODY: TextBody = {
	insets: { left: 1, top: 2, right: 3, bottom: 4 },
	anchor: "top",
	direction: "horizontal",
	fits: false,
	wraps: true,
	staysUpright: false,
};

test("level text has the shape's room inside its margins", () => {
	expect(textFrame(FRAME, BODY)).toEqual({
		...{ left: 101, top: 202, width: 196, height: 54, margins: 6 },
		...{ turn: undefined, isSideways: false },
	});
});

test("text turned right starts at the shape's right edge and runs down it", () => {
	const frame = textFrame(FRAME, { ...BODY, direction: "rotate-90" });
	// Around the middle, 200, 230, the room is 60 wide and 200 high: its top is the shape's right.
	expect(frame).toEqual({
		...{ left: 172, top: 133, width: 54, height: 196, margins: 4 },
		...{ turn: { degrees: 90, x: 200, y: 230 }, isSideways: true },
	});
});

test("text turned left starts at the shape's left edge and runs up it", () => {
	const frame = textFrame(FRAME, { ...BODY, direction: "rotate-270" });
	expect(frame).toMatchObject({ left: 174, top: 131, turn: { degrees: 270 }, isSideways: true });
});

test("text turns with its shape unless it stays upright", () => {
	const turned = { ...FRAME, rotation: 90 };
	expect(textFrame(turned, BODY)).toMatchObject({ turn: { degrees: 90 }, isSideways: false });
	const upright = textFrame(turned, { ...BODY, staysUpright: true });
	expect(upright).toMatchObject({ turn: undefined, isSideways: true, width: 56, height: 194 });
});
