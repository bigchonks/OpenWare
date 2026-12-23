export type MoveUnit = "character" | "word" | "paragraph" | "text";
type Direction = "forward" | "back";

/** A move of the text cursor in a text whose paragraphs are joined by "\n". */
interface Move {
	readonly cursor: number;
	readonly unit: MoveUnit;
	readonly direction: Direction;
	/** Whether the move extends the selected text, which then ends with a paragraph and leaves its end mark out. */
	readonly isSelecting: boolean;
}

const CHARACTERS = new Intl.Segmenter(undefined, { granularity: "grapheme" });
const WORDS = new Intl.Segmenter(undefined, { granularity: "word" });

/** The part of a text from the start of the cursor's paragraph to the cursor. */
function beforeInParagraph(text: string, cursor: number): string {
	const before = text.slice(0, cursor);
	return before.slice(before.lastIndexOf("\n") + 1);
}

/** The part of a text from the cursor to the end of its paragraph. */
function afterInParagraph(text: string, cursor: number): string {
	const after = text.slice(cursor);
	const end = after.indexOf("\n");
	return end === -1 ? after : after.slice(0, end);
}

/** The next character's end, which is the next paragraph's start at a paragraph's end. */
function characterForward(text: string, cursor: number): number {
	const [next] = CHARACTERS.segment(afterInParagraph(text, cursor));
	return cursor + (next?.segment.length ?? 1);
}

/** The start of the character before the cursor, which is the end of the paragraph before at a paragraph's start. */
function characterBack(text: string, cursor: number): number {
	const before = beforeInParagraph(text, cursor);
	const last = CHARACTERS.segment(before).containing(before.length - 1);
	return cursor - (last?.segment.length ?? 1);
}

/** The next word's start in the cursor's paragraph, or the next paragraph's start at its end. */
function wordForward(text: string, cursor: number): number {
	const after = afterInParagraph(text, cursor);
	if (after === "") return cursor + 1;
	const [word] = WORDS.segment(after);
	const rest = after.slice(word?.segment.length);
	return cursor + after.length - rest.trimStart().length;
}

/** The start of the word at or before the cursor in its paragraph, or the end of the paragraph before at its start. */
function wordBack(text: string, cursor: number): number {
	const before = beforeInParagraph(text, cursor);
	if (before === "") return cursor - 1;
	const words = before.trimEnd();
	const word = WORDS.segment(words).containing(words.length - 1);
	return cursor - before.length + (word?.index ?? 0);
}

function paragraphForward(text: string, cursor: number, isSelecting: boolean): number {
	const isAtEnd = text[cursor] === "\n";
	const end = text.indexOf("\n", isSelecting && isAtEnd ? cursor + 1 : cursor);
	if (end === -1) return text.length;
	return isSelecting ? end : end + 1;
}

/** The start of the cursor's paragraph, or of the one before when it is there. */
function paragraphBack(text: string, cursor: number): number {
	return text.slice(0, cursor - 1).lastIndexOf("\n") + 1;
}

function forward(text: string, { cursor, unit, isSelecting }: Move): number {
	if (unit === "text" || cursor >= text.length) return text.length;
	if (unit === "paragraph") return paragraphForward(text, cursor, isSelecting);
	return unit === "word" ? wordForward(text, cursor) : characterForward(text, cursor);
}

function back(text: string, { cursor, unit }: Move): number {
	if (unit === "text" || cursor <= 0) return 0;
	if (unit === "paragraph") return paragraphBack(text, cursor);
	return unit === "word" ? wordBack(text, cursor) : characterBack(text, cursor);
}

/** Where a move by characters, words or paragraphs, or to an end of the text, takes the text cursor. */
export function cursorAfter(text: string, move: Move): number {
	return move.direction === "forward" ? forward(text, move) : back(text, move);
}
