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

/** Where keys take the cursor within its table. Shift with one of them selects the cells up to there. */
const CELL_MOVES: Readonly<Record<string, string>> = {
	"Alt+Home": "row-start",
	"Alt+End": "row-end",
	"Alt+PageUp": "column-start",
	"Alt+PageDown": "column-end",
};

/** What other keys do in a cell of a table. */
const CELL_COMMANDS: Readonly<Record<string, KeyCommand>> = {
	Tab: { command: "table.next-cell" },
	"Shift+Tab": { command: "table.previous-cell" },
	"Ctrl+Tab": { command: "table.type-tab" },
	"Alt+Numpad5": { command: "table.select", args: { what: "table" } },
};

/** What other keys do in Outline view. */
const OUTLINE_COMMANDS: Readonly<Record<string, KeyCommand>> = {
	Tab: { command: "outline.demote" },
	"Shift+Tab": { command: "outline.promote" },
};

/** The command that moves the cursor as keys do, with Shift extending the selection, or undefined for keys that `moves` lacks. */
function moveCommand(
	command: string,
	moves: Readonly<Record<string, string>>,
	keys: string,
): KeyCommand | undefined {
	const to = moves[keys.replace("Shift+", "")];
	if (to === undefined) return undefined;
	return { command, args: keys.includes("Shift+") ? { to, extend: true } : { to } };
}

/** The ways that the arrow keys take a selected object. */
const DIRECTIONS: Readonly<Record<string, string>> = {
	ArrowUp: "up",
	ArrowDown: "down",
	ArrowLeft: "left",
	ArrowRight: "right",
};

/** What other keys do with selected objects. */
const OBJECT_COMMANDS: Readonly<Record<string, KeyCommand>> = {
	"Alt+ArrowRight": { command: "object.rotate-step", args: { direction: "right" } },
	"Alt+ArrowLeft": { command: "object.rotate-step", args: { direction: "left" } },
};

/** The command that keys run on selected objects: the arrow keys move them, resize them with Shift, and do either by a little with Ctrl. */
function objectCommand(keys: string): KeyCommand | undefined {
	const [, ctrl, shift, arrow = ""] = /^(Ctrl\+)?(Shift\+)?(Arrow\w+)$/.exec(keys) ?? [];
	const direction = DIRECTIONS[arrow];
	if (direction === undefined) return OBJECT_COMMANDS[keys];
	return {
		command: shift === undefined ? "object.nudge" : "object.resize-key",
		args: ctrl === undefined ? { direction } : { direction, fine: true },
	};
}

/** The keys that end crop mode. Others do what they do with any selected object. */
const CROP_END: ReadonlySet<string> = new Set(["Escape", "Enter"]);

function cropCommand(keys: string): KeyCommand | undefined {
	if (!CROP_END.has(keys)) return objectCommand(keys);
	return { command: "picture.crop-mode", args: { on: false } };
}

/** The command that keys run on a picture whose background is being removed. */
function removalCommand(keys: string): KeyCommand | undefined {
	return keys === "Enter" ? { command: "picture.keep-changes" } : objectCommand(keys);
}

function cellCommand(keys: string): KeyCommand | undefined {
	return CELL_COMMANDS[keys] ?? moveCommand("table.move-cursor", CELL_MOVES, keys);
}

/** What the keys are pressed on: the text, that in Outline view, a cell of a table, selected objects, or a picture that is cropped or whose background is being removed. */
type KeyTarget = "text" | "outline" | "cell" | "objects" | "crop" | "removal";

/** The command that keys pressed in the document run, or undefined for keys that are not the document's. */
export function keyCommand(keys: string, on: KeyTarget = "text"): KeyCommand | undefined {
	const targets = {
		text: undefined,
		outline: (pressed: string) => OUTLINE_COMMANDS[pressed],
		cell: cellCommand,
		objects: objectCommand,
		crop: cropCommand,
		removal: removalCommand,
	};
	const special = targets[on]?.(keys);
	if (special !== undefined) return special;
	return moveCommand("text.move", MOVES, keys) ?? COMMANDS[keys];
}
