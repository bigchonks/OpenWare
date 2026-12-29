import { expect, test } from "vitest";
import { builtInTheme } from "./built-in-themes.ts";
import { textLine } from "./lines.ts";
import { propertiesOf } from "./properties.ts";
import { textLines } from "./text-lines.ts";
import { readTextLook } from "./text-look.ts";
import { readTheme } from "./theme.ts";
import { element } from "./xml.ts";

const THEME = readTheme(builtInTheme("Openware"));

/** The lines of "two words" underlined in a way. */
function linesOf(underline: string, colour: Readonly<Record<string, string>> = {}) {
	const line = element("w:u", { "w:val": underline, ...colour });
	const look = readTextLook(propertiesOf(element("w:rPr", {}, [line])), THEME);
	return textLine("two words", look).segments.flatMap((segment) => textLines(segment, 10));
}

test("Each kind of underline has lines of its own", () => {
	expect(linesOf("none")).toEqual([]);
	expect(linesOf("single")).toHaveLength(1);
	expect(linesOf("words")).toHaveLength(2);
	expect(linesOf("double")).toHaveLength(2);
	expect(linesOf("wavyDouble")).toHaveLength(2);
	expect(linesOf("thick")[0]?.width).toBeGreaterThan(linesOf("single")[0]?.width ?? 0);
	expect(linesOf("dotDash")[0]?.dashes).toHaveLength(4);
});

test("An underline has its own colour, or that of the text", () => {
	expect(linesOf("single", { "w:color": "FF0000" })[0]?.colour).toBe("#FF0000");
	expect(linesOf("single")[0]?.colour).toBe("#000000");
});
