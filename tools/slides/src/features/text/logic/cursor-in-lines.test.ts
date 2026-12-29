// @vitest-environment node
import { describe, expect, it } from "vitest";
import { textLines } from "../../../model/text-lines.ts";
import { cursorInLines } from "./cursor-in-lines.ts";

const measured = (text: string, options = {}) => ({
	text,
	widths: [...text].map(() => 10),
	align: "l",
	marginLeft: 0,
	indent: 0,
	...options,
});
const lines = textLines([measured("one two three"), measured("a\vbcdefgh")], 80);

describe("cursorInLines", () => {
	it("moves up and down to the nearest place, and stays at the text's ends", () => {
		const move = (cursor: number, direction: "forward" | "back") =>
			cursorInLines(lines, { cursor, unit: "line", direction });
		expect(move(6, "forward")).toBe(13);
		expect(move(13, "forward")).toBe(15);
		expect(move(15, "forward")).toBe(17);
		expect(move(10, "back")).toBe(2);
		expect(move(2, "back")).toBe(2);
		expect(move(20, "forward")).toBe(20);
	});

	it("moves to the ends of the line the cursor is in", () => {
		const move = (cursor: number, direction: "forward" | "back") =>
			cursorInLines(lines, { cursor, unit: "line-end", direction });
		expect([move(5, "back"), move(5, "forward")]).toEqual([0, 7]);
		expect([move(9, "back"), move(9, "forward")]).toEqual([8, 13]);
		expect([move(14, "forward"), move(20, "back")]).toEqual([15, 16]);
	});
});
