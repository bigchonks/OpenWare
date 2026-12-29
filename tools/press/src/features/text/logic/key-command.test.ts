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
		expect(keyCommand("Tab", "cell")).toEqual({ command: "table.next-cell" });
		expect(keyCommand("Shift+Tab", "cell")).toEqual({ command: "table.previous-cell" });
		expect(keyCommand("Ctrl+Tab", "cell")).toEqual({ command: "table.type-tab" });
	});

	it("moves through a table's cells and selects them with Alt", () => {
		expect(keyCommand("Alt+Home", "cell")).toEqual({
			command: "table.move-cursor",
			args: { to: "row-start" },
		});
		expect(keyCommand("Alt+Shift+PageDown", "cell")).toEqual({
			command: "table.move-cursor",
			args: { to: "column-end", extend: true },
		});
		expect(keyCommand("Alt+Numpad5", "cell")).toEqual({
			command: "table.select",
			args: { what: "table" },
		});
		for (const keys of ["Alt+Home", "Alt+Numpad5"]) expect(keyCommand(keys)).toBeUndefined();
	});

	it("moves and resizes selected objects with the arrow keys", () => {
		expect(keyCommand("ArrowUp", "objects")).toEqual({
			command: "object.nudge",
			args: { direction: "up" },
		});
		expect(keyCommand("Ctrl+Shift+ArrowLeft", "objects")).toEqual({
			command: "object.resize-key",
			args: { direction: "left", fine: true },
		});
		expect(keyCommand("Alt+ArrowLeft", "objects")).toEqual({
			command: "object.rotate-step",
			args: { direction: "left" },
		});
		expect(keyCommand("Alt+ArrowUp", "objects")).toBeUndefined();
		expect(keyCommand("Alt+ArrowLeft")).toBeUndefined();
		expect(keyCommand("Delete", "objects")).toEqual({ command: "text.delete" });
	});

	it("changes levels with Tab in Outline view, and types elsewhere", () => {
		expect(keyCommand("Tab", "outline")).toEqual({ command: "outline.demote" });
		expect(keyCommand("Shift+Tab", "outline")).toEqual({ command: "outline.promote" });
		expect(keyCommand("Enter", "outline")).toEqual(keyCommand("Enter"));
	});

	it("keeps what is removed of a background on Enter", () => {
		expect(keyCommand("Enter", "removal")).toEqual({ command: "picture.keep-changes" });
		expect(keyCommand("Escape", "removal")).toEqual({ command: "select.none" });
	});

	it("leaves other keys to the browser and the menus", () => {
		for (const keys of ["Shift+Tab", "Ctrl+S", "A"]) expect(keyCommand(keys)).toBeUndefined();
	});
});
