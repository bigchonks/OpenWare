interface KeyCommand {
	readonly command: string;
	readonly args?: Readonly<Record<string, unknown>>;
}

/** Where the movement keys take the cursor. Shift with one of them extends the selection. */
const MOVES: Readonly<Record<string, string>> = {
	ArrowLeft: "character-left",
	ArrowRight: "character-right",
	ArrowUp: "line-up",
	ArrowDown: "line-down",
	Home: "line-start",
	End: "line-end",
	PageUp: "page-up",
	PageDown: "page-down",
	"Ctrl+ArrowLeft": "word-left",
	"Ctrl+ArrowRight": "word-right",
	"Ctrl+ArrowUp": "paragraph-up",
	"Ctrl+ArrowDown": "paragraph-down",
	"Ctrl+Home": "document-start",
	"Ctrl+End": "document-end",
	"Ctrl+Alt+PageUp": "window-top",
	"Ctrl+Alt+PageDown": "window-bottom",
};

const COMMANDS: Readonly<Record<string, KeyCommand>> = {
	Enter: { command: "text.type", args: { text: "\n" } },
	"Shift+Enter": { command: "text.type", args: { text: "\v" } },
	Tab: { command: "text.type", args: { text: "\t" } },
	Delete: { command: "text.delete" },
	Backspace: { command: "text.delete", args: { what: "character-before" } },
	"Shift+Backspace": { command: "text.delete", args: { what: "character-before" } },
	"Ctrl+Delete": { command: "text.delete", args: { what: "word-after" } },
	"Ctrl+Backspace": { command: "text.delete", args: { what: "word-before" } },
	Escape: { command: "select.none" },
};

/** What Tab does in a cell of a table. */
const CELL_COMMANDS: Readonly<Record<string, KeyCommand>> = {
	Tab: { command: "table.next-cell" },
	"Shift+Tab": { command: "table.previous-cell" },
	"Ctrl+Tab": { command: "table.type-tab" },
};

/** The command that keys pressed in the document, or with `isInCell` in a table of it, run, or undefined for keys that are not the document's. */
export function keyCommand(keys: string, isInCell = false): KeyCommand | undefined {
	const inCell = isInCell ? CELL_COMMANDS[keys] : undefined;
	if (inCell !== undefined) return inCell;
	const to = MOVES[keys.replace("Shift+", "")];
	if (to === undefined) return COMMANDS[keys];
	const args = keys.includes("Shift+") ? { to, extend: true } : { to };
	return { command: "text.move", args };
}
