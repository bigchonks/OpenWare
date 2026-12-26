import { expect, test } from "vitest";
import { characterOfCode, codeOfCharacter } from "./character-codes.ts";

test("A code is read as Unicode or in the Windows Latin 1 code page", () => {
	expect(characterOfCode(" u+20ac ", "Unicode (hex)")).toBe("€");
	expect(characterOfCode("1D400", "Unicode (hex)")).toBe("𝐀");
	expect(characterOfCode("128", "ASCII (decimal)")).toBe("€");
	expect(characterOfCode("80", "ASCII (hex)")).toBe("€");
});

test("What is no code of a character finds none", () => {
	for (const code of ["", "euro", "110000", "D800", "0", "FFFF", "FFFC", "0378", "1234567"]) {
		expect(characterOfCode(code, "Unicode (hex)"), code).toBeUndefined();
	}
	expect(characterOfCode("256", "ASCII (decimal)")).toBeUndefined();
	expect(characterOfCode("129", "ASCII (decimal)")).toBeUndefined();
	expect(characterOfCode("2g", "ASCII (hex)")).toBeUndefined();
});

test("A character has a code in Unicode, and in the code page where that holds it", () => {
	expect(codeOfCharacter("€", "Unicode (hex)")).toBe("20AC");
	expect(codeOfCharacter("€", "ASCII (decimal)")).toBe("128");
	expect(codeOfCharacter("±", "ASCII (hex)")).toBe("B1");
	expect(codeOfCharacter("π", "ASCII (decimal)")).toBeUndefined();
});
