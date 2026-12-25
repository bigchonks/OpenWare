import { linkText } from "./link-target.ts";
import { linksIn, type TextLink } from "./links.ts";
import type { LookedPiece } from "./looks.ts";
import { bulletLabel, type ListPlace } from "./numbering.ts";
import type { OpenDocument } from "./open-document.ts";
import { shownPieces } from "./shown-pieces.ts";
import { type Block, type ParagraphBlock, paragraphsWithin, type TableBlock } from "./stories.ts";
import type { TextLook } from "./text-look.ts";

/** The most marks in a row that make a heading in Markdown. */
const LOWEST_HEADING = 6;

const QUOTES = new Set(["Quote", "Intense Quote"]);

/** The characters that Markdown reads as marks wherever they are. */
const MARKS = /[\\`*_[\]<>~]/g;

/** The sign that has Markdown read the start of a line as that of a heading, a list or a rule. */
const LINE_START = /(?<=^\s*)[#+=-]|(?<=^\s*\d+)[.)]/;

/** The characters that stand for something other than text, such as an object or a page break. */
const NO_TEXT = /[\uFFFC\f\u00AD]/g;

/** A line across the text. */
const RULE = "---";

/** How far in each level of a list stands, enough for the text of any item above it. */
const LEVEL_INDENT = "    ";

/** The marks around text that looks other than its paragraph does, the outermost first. */
function marksOf(look: TextLook, plain: TextLook): string[] {
	return [
		...(look.strike !== "none" && plain.strike === "none" ? ["~~"] : []),
		...(look.bold && !plain.bold ? ["**"] : []),
		...(look.italic && !plain.italic ? ["*"] : []),
	];
}

/** Writes text with marks around parts of it, none of which starts or ends with a space inside its marks. */
class MarkedText {
	private text = "";
	private open: readonly string[] = [];

	add(text: string, marks: readonly string[]): void {
		const [, space = "", rest = ""] = /^(\s*)(.*)$/s.exec(text) ?? [];
		if (rest === "") {
			this.text += space;
			return;
		}
		const changed = marks.findIndex((mark, at) => this.open[at] !== mark);
		const kept = Math.min(changed < 0 ? marks.length : changed, this.open.length);
		this.close(kept);
		this.text += space + marks.slice(kept).join("") + rest;
		this.open = marks;
	}

	end(): string {
		this.close(0);
		return this.text;
	}

	private close(kept: number): void {
		const written = this.text.trimEnd();
		const space = this.text.slice(written.length);
		this.text = written + this.open.slice(kept).toReversed().join("") + space;
		this.open = this.open.slice(0, kept);
	}
}

/** Writes what is copied from a document as Markdown. */
class MarkdownWriter {
	private readonly document: OpenDocument;
	private readonly links: ReadonlyMap<ParagraphBlock["element"], readonly TextLink[]>;
	/** How many numbered items each level of the list being written has so far. */
	private counts: number[] = [];

	constructor(document: OpenDocument) {
		this.document = document;
		this.links = Map.groupBy(linksIn(document), ({ paragraph }) => paragraph.element);
	}

	write(blocks: readonly Block[]): string {
		let written = "";
		let wasItem = false;
		for (const block of blocks) {
			const item = this.itemOf(block);
			const isItem = item !== undefined;
			if (!isItem) this.counts = [];
			const text = item ?? this.block(block);
			if (text === "") continue;
			const gap = isItem && wasItem ? "\n" : "\n\n";
			written += written === "" ? text : gap + text;
			wasItem = isItem;
		}
		return written;
	}

	private block(block: Block): string {
		if (block.kind === "table") return this.table(block);
		const { style, frame } = this.document.looks.paragraph(block);
		const level = headingLevel(style);
		const text = this.paragraph(block);
		if (text === "") return frame?.bottom ? RULE : "";
		if (level > 0) return `${"#".repeat(level)} ${text.replaceAll("\n", " ")}`;
		const lines = text.split("\n").map((line) => line.replace(LINE_START, "\\$&"));
		return QUOTES.has(style) ? `> ${lines.join("\\\n> ")}` : lines.join("\\\n");
	}

	/** A list's item, or undefined for any other block. */
	private itemOf(block: Block): string | undefined {
		if (block.kind === "table") return undefined;
		const { list, style } = this.document.looks.paragraph(block);
		if (list === undefined || headingLevel(style) > 0) return undefined;
		// An item can only be one level below the one above it.
		const depth = Math.min(list.level, this.counts.length);
		const isBullet = this.isBullet(list);
		const count = isBullet ? 0 : (this.counts[depth] ?? 0) + 1;
		this.counts = [...this.counts.slice(0, depth), count];
		const text = this.paragraph(block).replaceAll("\n", " ");
		return `${LEVEL_INDENT.repeat(depth)}${isBullet ? "-" : `${count}.`} ${text}`;
	}

	private isBullet(place: ListPlace): boolean {
		const level = this.document.looks.lists.levelAt(place);
		return level === undefined || bulletLabel(level) !== undefined;
	}

	/** The text of a paragraph with its marks and links, "\n" where a line of it ends. */
	private paragraph(block: ParagraphBlock): string {
		const { looks } = this.document;
		const plain = looks.textIn(block, new Map());
		const pieces = shownPieces(this.document, block);
		const links = this.links.get(block.element) ?? [];
		const linkOf = ({ start }: LookedPiece) =>
			links.find((link) => link.start <= start && start < link.end);
		return [...Map.groupBy(pieces, (piece) => partOf(piece, linkOf(piece), links))]
			.map(([, part]) => {
				const text = markedText(part, plain);
				const link = part[0] && linkOf(part[0]);
				return link === undefined || text === "" ? text : linked(text, link);
			})
			.join("")
			.trim();
	}

	private table({ rows }: TableBlock): string {
		const lines = rows.map(({ cells }) => {
			const texts = cells.flatMap(({ continues, span, story }) => {
				const paragraphs = continues ? [] : paragraphsWithin(story);
				const lines = paragraphs.map((each) => this.paragraph(each)).filter((each) => each !== "");
				const text = lines.join("\n").replaceAll("|", "\\|").replaceAll("\n", "<br>");
				return [text, ...Array.from({ length: span - 1 }, () => "")];
			});
			return `| ${texts.join(" | ")} |`;
		});
		const [first = "", ...others] = lines;
		const columns = (rows[0]?.cells ?? []).reduce((count, { span }) => count + span, 0);
		return [first, `|${" --- |".repeat(columns)}`, ...others].join("\n");
	}
}

/** What tells the parts of a paragraph apart: each link is one, and so is the text up to the next link. */
function partOf(
	{ start }: LookedPiece,
	link: TextLink | undefined,
	links: readonly TextLink[],
): TextLink | number {
	return link ?? links.filter((each) => each.end <= start).length;
}

function markedText(pieces: readonly LookedPiece[], plain: TextLook): string {
	const marked = new MarkedText();
	for (const { text, look } of pieces) {
		const written = text.replace(NO_TEXT, "").replaceAll("\v", "\n").replace(MARKS, "\\$&");
		marked.add(written, marksOf(look, plain));
	}
	return marked.end();
}

function linked(text: string, link: TextLink): string {
	const address = linkText(link).replaceAll(" ", "%20");
	return `[${text}](${address.replace(/[()\\]/g, "\\$&")})`;
}

/** How many marks a paragraph in a style has as a heading, 0 for none. */
function headingLevel(style: string): number {
	if (style === "Title") return 1;
	const level = Number(/^heading ([1-9])$/i.exec(style)?.[1] ?? 0);
	return Math.min(level, LOWEST_HEADING);
}

/** What a document's body holds as Markdown, its blocks an empty line apart and the items of a list one below the other. */
export function markdownOf(document: OpenDocument): string {
	return new MarkdownWriter(document).write(document.body.blocks);
}
