import { expect, test } from "vitest";
import { typedCharacter } from "./typed-character.ts";

const CHARACTERS = ["A", "→", "✓"];

test("A code in hexadecimal digits finds its character", () => {
	expect(typedCharacter("2192", CHARACTERS)).toBe("→");
	expect(typedCharacter(" u+2713 ", CHARACTERS)).toBe("✓");
	expect(typedCharacter("41", CHARACTERS)).toBe("A");
});

test("What is no code of the characters finds none", () => {
	for (const code of ["", "arrow", "2193", "FFFFFF", "1234567", "-41"]) {
		expect(typedCharacter(code, CHARACTERS)).toBeUndefined();
	}
});
