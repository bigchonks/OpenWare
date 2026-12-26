import { expect, test } from "vitest";
import { specialCharacters } from "./special-characters.ts";

test("Each special character is listed once, with its key where it has one", () => {
	const listed = specialCharacters();
	expect(new Set(listed.map(({ character }) => character)).size).toBe(20);
	expect(listed.filter(({ shortcut }) => shortcut !== undefined)).toEqual([
		{ name: "Nonbreaking Space", character: "\u00A0", shortcut: "Ctrl+Shift+Space" },
		{ name: "Registered", character: "®", shortcut: "Ctrl+Alt+R" },
		{ name: "Trademark", character: "™", shortcut: "Ctrl+Alt+T" },
		{ name: "Ellipsis", character: "…", shortcut: "Ctrl+Alt+." },
	]);
});
