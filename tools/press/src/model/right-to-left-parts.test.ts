import { expect, test } from "vitest";
import { partsFromRight } from "./right-to-left-parts.ts";

/** The parts of a text from the right edge, those that run from left to right in angle brackets. */
function shown(text: string): string {
	return partsFromRight(text)
		.map((part) => (part.isRightToLeft ? part.text : `<${part.text}>`))
		.join("");
}

test("Words of a left-to-right script keep their order and the full stop after them goes to the left", () => {
	expect(shown("The quick, brown fox.")).toBe("<The quick, brown fox>.");
});

test("Hebrew runs from the right with the numbers and words in it from the left", () => {
	expect(shown("שלום 3.14% fox jumps עולם")).toBe("שלום <3.14%> <fox jumps> עולם");
	expect(shown("page 10 of 12")).toBe("<page 10 of 12>");
	expect(shown("1. fox")).toBe("<1>. <fox>");
});

test("Brackets show on both sides of left-to-right text that goes on in them", () => {
	expect(shown("fox (dog)")).toBe("<fox (dog)>");
	expect(shown("fox (כלב)")).toBe("<fox> (כלב)");
	expect(shown("(fox)")).toBe("(<fox>)");
});

test("A tab and the spaces before it part text", () => {
	expect(shown("fox \tdog")).toBe("<fox> \t<dog>");
});

test("A mark and a character of two units stay whole", () => {
	expect(shown("e\u0301 𝒳")).toBe("<e\u0301 𝒳>");
	expect(shown("😀")).toBe("😀");
});
