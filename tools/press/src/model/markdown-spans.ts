/** Where a link of a Markdown text leads. */
export interface MarkdownLink {
	readonly address: string;
	/** What its title says, if it has one. */
	readonly title: string | undefined;
}

/** Text of a Markdown paragraph that looks the same, "\v" where a line of it ends. */
export interface MarkdownSpan {
	readonly text: string;
	readonly bold: boolean;
	readonly italic: boolean;
	readonly strike: boolean;
	readonly code: boolean;
	readonly link: MarkdownLink | undefined;
}

/** The links that a Markdown text defines apart from where it uses them, by their keys. */
export type MarkdownReferences = ReadonlyMap<string, MarkdownLink>;

type Mark = "bold" | "italic" | "strike";

/** A row of the same marks, such as **, that may start or end a look. */
interface MarkRow {
	readonly sign: string;
	/** How many of its marks are not used yet, which stay text. */
	count: number;
	readonly length: number;
	readonly canOpen: boolean;
	readonly canClose: boolean;
	readonly ends: Mark[];
	readonly starts: Mark[];
}

/** A part of a paragraph: text, a row of marks, or a bracket that a link starts or ends at. */
interface Node {
	text: string;
	readonly isCode?: boolean;
	readonly row?: MarkRow;
	link?: MarkdownLink;
	isLinkEnd?: boolean;
}

/** A bracket that a link may start at. */
interface Bracket {
	/** Its place among the nodes. */
	readonly node: number;
	/** Where the text after it starts in the source. */
	readonly from: number;
	readonly isPicture: boolean;
}

/** The most rows of marks that wait for their ends at a time, more than any text has. */
const MOST_OPEN = 100;
/** The longest name of a reference. */
const LONGEST_REFERENCE = 999;

const ESCAPED = /\\([!-/:-@[-`{-~])/g;
const SPACE = /^\s?$/;
const PUNCTUATION = /[\p{P}\p{S}]/u;

/** The next part of a paragraph's source: each alternative starts with a character of its own. */
const PART =
	/\\(?<escaped>[!-/:-@[-`{-~])|(?<broken>\\\n| *\n)|(?<ticks>`+)|(?<marks>\*+|_+|~+)|(?<open>!?\[)|(?<close>\])|<(?<address>(?:https?:\/\/|mailto:)[^\s<>]+)>|<\/?[a-z][^<>]*>|[^\\\n `*_~![\]<]+| +|[\s\S]/iy;

/** Where a link leads, in brackets after its text. */
const TARGET =
	/\(\s*(?:<(?<quoted>[^<>\n]*)>|(?<plain>(?:\\.|[^\s()\\]|\((?:\\.|[^\s()\\])*\))*))(?:\s+(?:"(?<double>(?:\\.|[^"\\])*)"|'(?<single>(?:\\.|[^'\\])*)'))?\s*\)/y;

/** The name of a reference after a link's text, empty where the text is the name. */
const REFERENCE = /\[([^[\]]*)\]/y;

function unescaped(text: string): string {
	return text.replace(ESCAPED, "$1");
}

/** The key of a reference: its name whatever its capitals and spaces. */
export function referenceKey(name: string): string {
	return name.trim().replace(/\s+/g, " ").toLowerCase();
}

/** What `pattern` finds exactly at a place. */
function matchAt(pattern: RegExp, source: string, at: number): RegExpExecArray | null {
	pattern.lastIndex = at;
	return pattern.exec(source);
}

/** The row of marks from `start` to `end`, which starts or ends a look by the characters around it. */
function markRow(source: string, start: number, end: number): MarkRow {
	const [before, after] = [source.charAt(start - 1), source.charAt(end)];
	const isSpaceBefore = SPACE.test(before);
	const isSpaceAfter = SPACE.test(after);
	const isSignBefore = PUNCTUATION.test(before);
	const isSignAfter = PUNCTUATION.test(after);
	const opens = !isSpaceAfter && (!isSignAfter || isSpaceBefore || isSignBefore);
	const closes = !isSpaceBefore && (!isSignBefore || isSpaceAfter || isSignAfter);
	const sign = source.charAt(start);
	// An underscore inside a word is a part of it, as in a file's name.
	const isInWord = sign === "_" && opens && closes;
	const length = end - start;
	const counts = sign !== "~" || length === 2;
	return {
		sign,
		count: length,
		length,
		canOpen: counts && opens && (!isInWord || isSignBefore),
		canClose: counts && closes && (!isInWord || isSignAfter),
		ends: [],
		starts: [],
	};
}

/** Whether a row of marks may end what another one starts. */
function fits(opener: MarkRow, closer: MarkRow): boolean {
	if (opener.sign !== closer.sign) return false;
	const isEitherBoth = opener.canClose || closer.canOpen;
	const isMultiple = opener.length % 3 === 0 && closer.length % 3 === 0;
	return !isEitherBoth || isMultiple || (opener.length + closer.length) % 3 !== 0;
}

/** Uses the marks that two rows share: two of them make text bold, or struck through, and one italic. */
function pair(opener: MarkRow, closer: MarkRow): void {
	const used = Math.min(2, opener.count, closer.count);
	const double: Mark = opener.sign === "~" ? "strike" : "bold";
	const mark = used === 2 ? double : "italic";
	opener.count -= used;
	closer.count -= used;
	opener.starts.push(mark);
	closer.ends.push(mark);
}

/** Ends with a row of marks what the rows before it start. */
function closeWith(closer: MarkRow, open: MarkRow[]): void {
	while (closer.count > 0) {
		const at = open.findLastIndex((opener) => fits(opener, closer));
		const opener = open[at];
		if (opener === undefined) return;
		pair(opener, closer);
		open.length = opener.count > 0 ? at + 1 : at;
	}
}

/** Finds which rows of marks belong together among some nodes. */
function pairMarks(nodes: readonly Node[], from: number, done: Set<MarkRow>): void {
	const open: MarkRow[] = [];
	for (const { row } of nodes.slice(from)) {
		if (row === undefined || done.has(row)) continue;
		done.add(row);
		if (row.canClose) closeWith(row, open);
		if (row.canOpen && row.count > 0) open.push(row);
		if (open.length > MOST_OPEN) open.shift();
	}
}

/** Reads the source of one paragraph into nodes. */
class SpanReader {
	readonly nodes: Node[] = [];
	private readonly source: string;
	private readonly references: MarkdownReferences;
	private readonly paired = new Set<MarkRow>();
	private brackets: Bracket[] = [];
	private at = 0;

	constructor(source: string, references: MarkdownReferences) {
		this.source = source;
		this.references = references;
	}

	read(): readonly Node[] {
		while (this.at < this.source.length) this.next();
		pairMarks(this.nodes, 0, this.paired);
		return this.nodes;
	}

	private next(): void {
		const start = this.at;
		const found = matchAt(PART, this.source, start);
		const [text = this.source.charAt(start)] = found ?? [];
		const { escaped, broken, ticks, marks, open, close, address } = found?.groups ?? {};
		this.at += text.length;
		if (broken !== undefined) this.add(/^(?:\\| {2})/.test(broken) ? "\v" : " ");
		else if (ticks !== undefined) this.code(ticks);
		else if (marks !== undefined) {
			this.nodes.push({ text: "", row: markRow(this.source, start, this.at) });
		} else if (open !== undefined) this.open(open);
		else if (close !== undefined) this.close();
		else if (address !== undefined) this.address(address);
		else this.add(escaped ?? text.replaceAll("\n", " "));
	}

	private add(text: string): void {
		this.nodes.push({ text });
	}

	/** Reads text between two rows of as many backticks, which holds no marks. */
	private code(ticks: string): void {
		const ending = new RegExp(`(?<!\`)${ticks}(?!\`)`, "g");
		ending.lastIndex = this.at;
		const end = ending.exec(this.source)?.index;
		if (end === undefined) {
			this.add(ticks);
			return;
		}
		const text = this.source.slice(this.at, end).replaceAll("\n", " ");
		const isPadded = /^ .*[^ ].* $/.test(text);
		this.nodes.push({ text: isPadded ? text.slice(1, -1) : text, isCode: true });
		this.at = end + ticks.length;
	}

	private address(address: string): void {
		const text = address.replace(/^mailto:/i, "");
		this.nodes.push({ text: "", link: { address, title: undefined } });
		this.add(text);
		this.nodes.push({ text: "", isLinkEnd: true });
	}

	private open(text: string): void {
		const isPicture = text.startsWith("!");
		this.brackets.push({ node: this.nodes.length, from: this.at, isPicture });
		this.add(text);
	}

	/** Ends a link where its text has a target, or else keeps the bracket. */
	private close(): void {
		const bracket = this.brackets.pop();
		const opening = bracket && this.nodes[bracket.node];
		const link = bracket && this.target(bracket);
		if (bracket === undefined || opening === undefined || link === undefined) {
			this.add("]");
			return;
		}
		pairMarks(this.nodes, bracket.node, this.paired);
		opening.text = "";
		opening.link = link;
		if (this.nodes.length === bracket.node + 1) this.add(link.address);
		this.nodes.push({ text: "", isLinkEnd: true });
		// A link holds no other link, while a picture may stand in one.
		if (!bracket.isPicture) this.brackets = [];
	}

	/** Where the link leads whose text ends here, and goes on after that. */
	private target({ from }: Bracket): MarkdownLink | undefined {
		const found = matchAt(TARGET, this.source, this.at);
		if (found !== null) {
			this.at += found[0].length;
			const { quoted, plain = "", double, single } = found.groups ?? {};
			const title = double ?? single;
			return {
				address: unescaped(quoted ?? plain),
				title: title === undefined ? undefined : unescaped(title),
			};
		}
		return this.reference(from);
	}

	private reference(from: number): MarkdownLink | undefined {
		const isShort = this.at - from <= LONGEST_REFERENCE;
		if (this.references.size === 0) return undefined;
		const named = matchAt(REFERENCE, this.source, this.at);
		const own = isShort ? this.source.slice(from, this.at - 1) : "";
		const link = this.references.get(referenceKey(named?.[1] || own));
		if (link !== undefined) this.at += named?.[0].length ?? 0;
		return link;
	}
}

/** Follows the looks and links that nodes start and end, and joins text that looks the same. */
class SpanWriter {
	readonly spans: MarkdownSpan[] = [];
	private readonly marks = { bold: 0, italic: 0, strike: 0 };
	private readonly links: MarkdownLink[] = [];

	add({ text, isCode = false, row, link, isLinkEnd = false }: Node): void {
		if (isLinkEnd) this.links.pop();
		if (link !== undefined) this.links.push(link);
		for (const mark of row?.ends ?? []) this.marks[mark] -= 1;
		this.write(row === undefined ? text : row.sign.repeat(row.count), isCode);
		for (const mark of row?.starts ?? []) this.marks[mark] += 1;
	}

	private write(text: string, code: boolean): void {
		if (text === "") return;
		const { bold, italic, strike } = this.marks;
		const look = { bold: bold > 0, italic: italic > 0, strike: strike > 0, code };
		const [link] = this.links;
		const last = this.spans.at(-1);
		const isSame =
			last !== undefined &&
			last.link === link &&
			(["bold", "italic", "strike", "code"] as const).every((each) => last[each] === look[each]);
		if (isSame) this.spans[this.spans.length - 1] = { ...last, text: last.text + text };
		else this.spans.push({ ...look, text, link });
	}
}

/** Reads the source of a Markdown paragraph: its text without the marks, and how each part of it looks. */
export function readSpans(source: string, references: MarkdownReferences): MarkdownSpan[] {
	const writer = new SpanWriter();
	for (const node of new SpanReader(source, references).read()) writer.add(node);
	return writer.spans;
}
