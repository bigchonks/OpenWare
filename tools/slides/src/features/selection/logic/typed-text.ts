interface Input {
	/** What the browser is about to do, as an InputEvent's inputType names it. */
	readonly inputType: string;
	/** The text it brings, if any. */
	readonly text: string | undefined;
}

const KEYS: Readonly<Record<string, string>> = { insertParagraph: "\n", insertLineBreak: "\v" };
const BRINGS_TEXT: ReadonlySet<string> = new Set([
	"insertText",
	"insertReplacementText",
	"insertFromPaste",
]);
const DELETES =
	/^delete(ByCut|Content|(Content|Word|SoftLine|HardLine|EntireSoftLine)(Backward|Forward)?)$/;

/** The text to type for what a person does in an editable text, empty for deleting; undefined for what does not change it. */
export function typedText({ inputType, text }: Input): string | undefined {
	if (DELETES.test(inputType)) return "";
	return BRINGS_TEXT.has(inputType) ? text : KEYS[inputType];
}
