import { expect, test } from "vitest";
import { draggedIndent } from "./dragged-indent.ts";

const HANGING = { left: 54, right: 30, firstLine: -36 };

test("First Line Indent moves the first line alone", () => {
	expect(draggedIndent(HANGING, "first-line", 60)).toEqual({ left: 54, right: 30, firstLine: 6 });
});

test("Hanging Indent moves every line but the first", () => {
	expect(draggedIndent(HANGING, "hanging", 18)).toEqual({ left: 18, right: 30, firstLine: 0 });
});

test("Left Indent moves both together and Right Indent the right edge", () => {
	expect(draggedIndent(HANGING, "left", 72)).toEqual({ left: 72, right: 30, firstLine: -36 });
	expect(draggedIndent(HANGING, "right", -10)).toEqual({ left: 54, right: -10, firstLine: -36 });
});
