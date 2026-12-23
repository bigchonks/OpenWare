interface InputCommand {
	readonly command: string;
	readonly args: Readonly<Record<string, unknown>>;
}

/** What the browser's kinds of input delete, as the keys of an on-screen keyboard ask for. */
const DELETIONS: Readonly<Record<string, string>> = {
	deleteContentBackward: "character-before",
	deleteContentForward: "character-after",
	deleteWordBackward: "word-before",
	deleteWordForward: "word-after",
};

/** The command that an input the browser is about to make runs instead, or undefined for one Press leaves out. */
export function inputCommand(type: string, data: string | null): InputCommand | undefined {
	const what = DELETIONS[type];
	if (what !== undefined) return { command: "text.delete", args: { what } };
	const typed = new Map([
		["insertText", data ?? ""],
		["insertReplacementText", data ?? ""],
		["insertParagraph", "\n"],
		["insertLineBreak", "\v"],
	]).get(type);
	if (typed === undefined || typed === "") return undefined;
	return { command: "text.type", args: { text: typed } };
}
