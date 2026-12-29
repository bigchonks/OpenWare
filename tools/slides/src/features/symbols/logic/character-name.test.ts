// @vitest-environment node
import { expect, it } from "vitest";
import { characterName } from "./character-name.ts";

it("names characters as Unicode does", () => {
	expect(characterName("20AC")).toBe("Euro Sign");
	expect(characterName("0020")).toBe("Space");
	expect(characterName("1F16A")).toBe("Raised Mc Sign");
});

it("knows no name for a character that no bundled font holds", () => {
	expect(characterName("4E2D")).toBeUndefined();
	expect(characterName("")).toBeUndefined();
});
