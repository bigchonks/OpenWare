/** A run of an answer's text. */
export interface Span {
	text: string;
	style: "plain" | "bold" | "code";
}

export type Block =
	| { kind: "paragraph"; lines: Span[][] }
	| { kind: "list"; ordered: boolean; items: Span[][] };

const MARKED = /\*\*(.+?)\*\*|`([^`\n]+)`/g;
const BULLET = /^\s*[-*•]\s+/;
const NUMBER = /^\s*\d{1,3}[.)]\s+/;
const HEADING = /^\s*#{1,6}\s+/;

function spans(line: string): Span[] {
	const found: Span[] = [];
	let from = 0;
	for (const match of line.matchAll(MARKED)) {
		if (match.index > from) found.push({ text: line.slice(from, match.index), style: "plain" });
		const [, bold, code] = match;
		found.push({ text: bold ?? code ?? "", style: bold === undefined ? "code" : "bold" });
		from = match.index + match[0].length;
	}
	if (from < line.length) found.push({ text: line.slice(from), style: "plain" });
	return found;
}

/** Adds a line to the list before it, across empty lines too, or starts a list. */
function addItem(blocks: Block[], line: string, ordered: boolean): void {
	const item = spans(line.replace(ordered ? NUMBER : BULLET, ""));
	const last = blocks.at(-1);
	if (last?.kind === "list" && last.ordered === ordered) last.items.push(item);
	else blocks.push({ kind: "list", ordered, items: [item] });
}

/**
 * An answer's paragraphs and lists. It knows the little of Markdown the assistant is told to use;
 * anything else shows as it was written, and nothing is ever read as HTML.
 */
export function blocksOf(text: string): Block[] {
	const blocks: Block[] = [];
	let open: Block | undefined;
	for (const line of text.split("\n")) {
		if (line.trim() === "") {
			open = undefined;
			continue;
		}
		const ordered = NUMBER.test(line);
		if (ordered || BULLET.test(line)) addItem(blocks, line, ordered);
		else if (open?.kind === "paragraph") open.lines.push(spans(line));
		else blocks.push({ kind: "paragraph", lines: [spans(line.replace(HEADING, ""))] });
		open = blocks.at(-1);
	}
	return blocks;
}
