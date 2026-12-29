import { describe, expect, it, test } from "vitest";
import { hashText, iconPath, tileColours, tileLetters } from "./app-tile.ts";
import { TILE_PALETTE } from "./tile-palette.ts";

describe("tileLetters", () => {
	it.each([
		["PDF toolkit", "Pt"],
		["Example", "Ex"],
		["image resizer pro", "Ir"],
		["Attacker", "At"],
		["x", "X"],
		["  notes  ", "No"],
		["3D viewer", "3v"],
		["Résumé builder", "Rb"],
		["Sign-in helper", "Sh"],
		["Notes (beta)", "Nb"],
		["", ""],
		["!!", ""],
	])("%s gives %s", (name, letters) => {
		expect(tileLetters(name)).toBe(letters);
	});
});

describe("tileColours", () => {
	it("hashes the same text to the same value every time", () => {
		expect(hashText("pdf-toolkit")).toBe(hashText("pdf-toolkit"));
		expect(hashText("")).toBe(0x811c9dc5);
		expect(hashText("a")).toBe(0xe40c292c);
	});

	it("gives a project the same palette entry every time", () => {
		for (const project of ["example", "pdf-toolkit", "security-fixtures"]) {
			expect(tileColours(project)).toBe(tileColours(project));
			expect(TILE_PALETTE).toContain(tileColours(project));
		}
	});

	it("keeps the colours of known projects", () => {
		expect(tileColours("example").hue).toBe("violet");
		expect(tileColours("pdf-toolkit").hue).toBe("green");
		expect(tileColours("security-fixtures").hue).toBe("orange");
		expect(tileColours("audio-editor").hue, "its icon is pink").toBe("magenta");
	});

	it("spreads projects over several hues", () => {
		const hues = new Set(
			Array.from({ length: 40 }, (_, index) => tileColours(`project-${index}`).hue),
		);
		expect(hues.size).toBeGreaterThanOrEqual(6);
	});
});

test("an icon's address holds the project's id and nothing else", () => {
	expect(iconPath("pdf-toolkit")).toBe("/app-icons/pdf-toolkit.svg");
	expect(iconPath("../x?y")).toBe("/app-icons/..%2Fx%3Fy.svg");
});
