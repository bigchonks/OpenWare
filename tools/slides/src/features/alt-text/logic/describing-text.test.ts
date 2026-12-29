// @vitest-environment node
import { expect, it } from "vitest";
import { describingText } from "./describing-text.ts";

it("keeps what was typed, with its lines and tabs", () => {
	expect(describingText(" Orange\tcircle\nbelow \u{1F7E0} ")).toBe(
		" Orange\tcircle\nbelow \u{1F7E0} ",
	);
	expect(describingText("One\r\nTwo\rThree")).toBe("One\nTwo\nThree");
});

it("leaves out characters that no file can hold", () => {
	expect(describingText("A\u0000B\u0007C\uFFFFD\uD800E")).toBe("ABCDE");
});
