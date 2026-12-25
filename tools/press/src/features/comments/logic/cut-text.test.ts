import { expect, test } from "vitest";
import { cutText } from "./cut-text.ts";

test("cuts a text at the offsets inside it, each once and in order", () => {
	const parts = cutText("one two", [4, 3, 4, 0, 7, -2, 90]);
	expect(parts).toEqual([
		{ start: 0, text: "one" },
		{ start: 3, text: " " },
		{ start: 4, text: "two" },
	]);
	expect(cutText("", [0, 1])).toEqual([{ start: 0, text: "" }]);
});
