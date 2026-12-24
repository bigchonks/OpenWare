import { describe, expect, it } from "vitest";
import { keyCommand } from "./key-command.ts";

describe("keyCommand", () => {
	it("moves the cursor with the movement keys, and extends the selection with Shift", () => {
		expect(keyCommand("Ctrl+ArrowLeft")).toEqual({
			command: "text.move",
			args: { to: "word-left" },
		});
		expect(keyCommand("Ctrl+Alt+Shift+PageUp")).toEqual({
			command: "text.move",
			args: { to: "window-top", extend: true },
		});
	});

	it("types and deletes with the editing keys", () => {
		expect(keyCommand("Shift+Enter")).toEqual({ command: "text.type", args: { text: "\v" } });
		expect(keyCommand("Ctrl+Delete")).toEqual({
			command: "text.delete",
			args: { what: "word-after" },
		});
	});

	it("goes through the cells of a table with Tab", () => {
		expect(keyCommand("Tab")).toEqual({ command: "text.type", args: { text: "\t" } });
		expect(keyCommand("Tab", true)).toEqual({ command: "table.next-cell" });
		expect(keyCommand("Shift+Tab", true)).toEqual({ command: "table.previous-cell" });
		expect(keyCommand("Ctrl+Tab", true)).toEqual({ command: "table.type-tab" });
	});

	it("leaves other keys to the browser and the menus", () => {
		for (const keys of ["Shift+Tab", "Ctrl+S", "A"]) expect(keyCommand(keys)).toBeUndefined();
	});
});
