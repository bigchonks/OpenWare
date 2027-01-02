import type { Drawing } from "./drawing.ts";
import { type Cluster, clustersOf, type FontFace, faceFor } from "./fonts.ts";
import type { LookedPiece, ParagraphData } from "./looks.ts";
import type { PictureBullet } from "./numbering.ts";
import type { TabStop } from "./paragraph-tabs.ts";
import type { MarkRoom } from "./shown-marks.ts";
import { nextStop } from "./tab-stops.ts";
import type { TextLook } from "./text-look.ts";
import type { XmlElement } from "./xml.ts";

/** An object, an equation, or text such as a note's mark that is not written in the file, in a line. */
export interface InlineObject {
	readonly width: number;
	readonly height: number;
	readonly drawing: Drawing | undefined;
	/** The text drawn in its place, such as a note's number. */
	readonly text: string;
}

/** Characters of one look that stand next to each other in a line. */
export interface Segment {
	/** The offset of its first character in the paragraph. */
	readonly start: number;
	/** The text drawn, one character for each it counts in the paragraph. */
	readonly text: string;
	readonly left: number;
	/** The room left free between it and the segment before it, beside an object that the line goes on past. */
	readonly gap: number;
	readonly width: number;
	/** How far the pen moves on for each character. */
	readonly advances: readonly number[];
	readonly kind: "text" | "tab" | "object" | "hyphen";
	readonly look: TextLook;
	readonly face: FontFace;
	/** The size it is drawn at, and how far above the baseline. */
	readonly size: number;
	readonly shift: number;
	/** The width added to each of its spaces to fill a justified line. */
	readonly wordSpacing: number;
	/** The width added to each of its characters to fill a distributed line. */
	readonly letterSpacing: number;
	/** What fills a tab, such as dot, or none. */
	readonly leader: string;
	readonly object: InlineObject | undefined;
	/** Whether it is a drop cap, which goes down beside the lines below. */
	readonly isDropped?: boolean;
	/** Whether its first character is at its right edge. */
	readonly isRightToLeft?: boolean;
}

/** What ends a line: no more room, a line break, a page or column break, or the paragraph's end. */
type LineEnd = "wrap" | "break" | "page" | "column" | "paragraph";

/** A line of a paragraph. Lengths are points from the left edge of the column and from its own top. */
export interface Line {
	readonly start: number;
	/** The offset after its last character, spaces and breaks included. */
	readonly end: number;
	/** The room left free above it, where objects leave none for text. */
	readonly skip: number;
	readonly left: number;
	readonly width: number;
	readonly height: number;
	readonly baseline: number;
	readonly ended: LineEnd;
	/** How many lines from it on stand beside the drop cap of its paragraph, itself among them, or would if there were as many. */
	readonly beside: number;
	/** What it holds from left to right, which is the order of the text but in a right-to-left paragraph. */
	readonly segments: readonly Segment[];
	/** Whether its paragraph runs from right to left. */
	readonly isRightToLeft?: boolean;
}

/** A paragraph's bullet or number, drawn before its first line. */
export interface Label {
	readonly text: string;
	readonly left: number;
	readonly width: number;
	readonly look: TextLook;
	readonly face: FontFace;
	/** The path of the picture drawn in place of the text, as high as the text. */
	readonly image: string | undefined;
	/** Whether its paragraph runs from right to left. */
	readonly isRightToLeft?: boolean;
}

export interface BrokenParagraph {
	readonly lines: readonly Line[];
	readonly label: Label | undefined;
}

/** What a paragraph's label reads or shows, and which side of it its place is on. */
export interface LabelSource {
	readonly text: string;
	readonly align: string;
	/** What comes between it and the text: tab, space or nothing. */
	readonly suffix: string;
	readonly picture: PictureBullet | undefined;
}

/** A part of a line that text goes into, from one distance to another from the column's left edge. */
export type Slot = readonly [from: number, to: number];

/** Where a line goes: how far below the place asked for, and the parts of it that objects leave free. */
export interface LineRoom {
	readonly skip: number;
	readonly slots: readonly Slot[];
}

/** A line that room is asked for. */
export interface AskedLine {
	/** Where it goes, from the top of the first line broken. */
	readonly top: number;
	readonly height: number;
	/** The width that its first slot needs for a word to fit. */
	readonly least: number;
}

/** What a paragraph is broken into lines with. */
export interface LineSource {
	readonly data: ParagraphData;
	/** The width of the column it is in. */
	readonly width: number;
	/** How far apart the tab stops are past those the paragraph sets. */
	readonly defaultTab: number;
	/** The character between whole numbers and decimals, which a decimal stop lines up. */
	readonly decimalSymbol: string;
	readonly label: LabelSource | undefined;
	/** Whether it is the last paragraph of its text, whose mark a page break before it moves to the next page. */
	readonly isLast: boolean;
	/** Whether hidden text shows, and optional hyphens take the room of their mark. */
	readonly marks: MarkRoom;
	/** The offset that the first line starts at, for what is left of a paragraph. */
	readonly from?: number;
	/** How many of the lines left of a paragraph stand beside its drop cap. */
	readonly beside?: number;
	/** The room that objects leave for a line, left out where none are near. */
	readonly room?: (line: AskedLine) => LineRoom;
	/** The object that a piece which counts as one stands for. */
	object(piece: LookedPiece): InlineObject;
	/** What a note's mark or a piece of a field's result reads on the page, or undefined for text that reads as it is written. */
	fieldText(piece: LookedPiece): string | undefined;
}

type Token = Omit<Segment, "left" | "gap"> & {
	/** Whether a line may end after it. */
	readonly breaks: boolean;
	readonly end: LineEnd | undefined;
	readonly isSpace: boolean;
	/** The place that an alignment tab goes to, which no tab stop of the paragraph sets. */
	readonly stop?: TabStop;
};

/** How large raised and lowered text, and small capitals, are drawn. */
const RAISED_SIZE = 0.65;
const SMALL_CAPITAL_SIZE = 0.8;
/** The room a tab takes in a line that has no other stop left. */
const LEAST_TAB = 1;

const OPTIONAL_HYPHEN = "\u00AD";

/** What an optional hyphen shows as among formatting marks. */
const HYPHEN_MARK = "¬";
/** The tabs, breaks and objects, each a part of its own. */
const LONE_CHARACTERS = "\t\v\f\uFFFC";

/** Finds the parts of a text: spaces, each of the characters that stand alone, and what is between. */
function partsPattern(alone: string): RegExp {
	return new RegExp(`[ \u3000]+|[${alone}]|[^ \u3000${alone}]+`, "g");
}

const PARTS = partsPattern(LONE_CHARACTERS);
/** The parts of a text whose optional hyphens stand alone too, as each takes the room of its mark. */
const MARKED_PARTS = partsPattern(LONE_CHARACTERS + OPTIONAL_HYPHEN);
/** Where a line may end inside text without spaces: after hyphens, dashes, spaces of a set width and breaks without width, and between East Asian characters. */
const BREAKS =
	"-\u2002-\u2006\u2008-\u200B\u2010\u2012-\u2014\u00AD\u3000-\u303F\uFF00-\uFFEF\\p{sc=Han}\\p{sc=Hira}\\p{sc=Kana}\\p{sc=Hang}\\p{sc=Bopo}";
const WORD_PARTS = new RegExp(`[^${BREAKS}]*[${BREAKS}]|[^${BREAKS}]+`, "gu");
const BREAKING_END = new RegExp(`[${BREAKS}]$`, "u");
const CASED = /\p{Ll}+|\P{Ll}+/gu;

function capital(text: string): string {
	return [...text]
		.map((each) => (each.toUpperCase().length === each.length ? each.toUpperCase() : each))
		.join("");
}

/** How far the pen moves on for each UTF-16 unit of a cluster, whose characters share its width, on type that is `across` wide. */
function clusterAdvances({ text, advance }: Cluster, across: number, spacing: number): number[] {
	const characters = [...text];
	const width = advance === 0 ? 0 : (advance * across) / characters.length + spacing;
	return characters.flatMap((each) => (each.length === 1 ? [width] : [width, 0]));
}

/** How far the pen moves on for each UTF-16 unit of text of a look, drawn at a size. */
function advancesOf(text: string, look: TextLook, size = look.size): number[] {
	const across = (size * look.scale) / 100;
	return clustersOf(text, faceFor(look), look.features).flatMap((cluster) =>
		clusterAdvances(cluster, across, look.spacing),
	);
}

function sum(values: readonly number[]): number {
	return values.reduce((total, value) => total + value, 0);
}

/** The size of a look's text, before small capitals are drawn smaller, and how far it is raised above the baseline. */
export function placing({ size, raised, position }: TextLook): { size: number; shift: number } {
	if (raised === "none") return { size, shift: position };
	const shift = size * (raised === "superscript" ? 0.35 : -0.14);
	return { size: size * RAISED_SIZE, shift: shift + position };
}

function textToken(look: TextLook, start: number, text: string, small = false): Token {
	const face = faceFor(look);
	const { size: whole, shift } = placing(look);
	const size = small ? whole * SMALL_CAPITAL_SIZE : whole;
	const shown = small || look.capitals === "all" ? capital(text) : text;
	const advances = advancesOf(shown, look, size);
	const isSpace = /^[ \u3000]/.test(text);
	return {
		...{ start, text: shown, advances, kind: "text", look, face, size, shift, isSpace },
		...{ width: sum(advances), leader: "none", object: undefined, end: undefined },
		...{ wordSpacing: 0, letterSpacing: 0 },
		breaks: isSpace || BREAKING_END.test(text),
	};
}

/** The tokens of text without spaces or tabs, cut where a line may end and, in small capitals, where the case changes. */
function wordTokens(look: TextLook, start: number, word: string): Token[] {
	const tokens: Token[] = [];
	let at = start;
	for (const part of word.match(WORD_PARTS) ?? []) {
		const cased = look.capitals === "small" ? (part.match(CASED) ?? []) : [part];
		for (const each of cased) {
			tokens.push(textToken(look, at, each, look.capitals === "small" && /^\p{Ll}/u.test(each)));
			at += each.length;
		}
	}
	return tokens;
}

/** Whether a piece of text takes other room in its line while formatting marks show. */
export function needsMarkRoom({ look, text }: LookedPiece): boolean {
	return look.hidden || text.includes(OPTIONAL_HYPHEN);
}

/** The token of an optional hyphen, as wide as its mark. */
function hyphenToken(look: TextLook, start: number): Token {
	const mark = textToken(look, start, HYPHEN_MARK);
	return { ...mark, text: OPTIONAL_HYPHEN, kind: "hyphen", breaks: true };
}

/** Where an alignment tab goes: an edge or the middle of the text's width, between its indents where it says so. */
function alignedStop({ attributes }: XmlElement, { data, width }: LineSource): TabStop {
	const { left, right } = data.look.indent;
	const [start, end] = attributes["w:relativeTo"] === "indent" ? [left, width - right] : [0, width];
	const leader = attributes["w:leader"] ?? "none";
	const kind = attributes["w:alignment"] ?? "left";
	if (kind === "center") return { position: (start + end) / 2, kind, leader };
	return { position: kind === "right" ? end : start, kind, leader };
}

/** The token of a character that is no text: a tab, a break or an object. */
function markToken(piece: LookedPiece, start: number, source: LineSource): Token {
	const { element, look } = piece;
	const character = piece.text.charAt(start - piece.start);
	const plain = { ...textToken(look, start, ""), text: character, advances: [0], breaks: true };
	if (element.name === "w:ptab")
		return { ...plain, kind: "tab", stop: alignedStop(element, source) };
	if (character === "\t") return { ...plain, kind: "tab" };
	if (character === "\v") return { ...plain, end: "break" };
	if (character === "\f") {
		return { ...plain, end: element.attributes["w:type"] === "column" ? "column" : "page" };
	}
	const object = source.object(piece);
	return { ...plain, kind: "object", object, width: object.width, advances: [object.width] };
}

/** The tokens of one part of a piece's text, which starts at `start` in the paragraph. */
function partTokens(piece: LookedPiece, start: number, part: string, source: LineSource): Token[] {
	if (/^[\t\v\f\uFFFC]/.test(part)) return [markToken(piece, start, source)];
	if (/^[ \u3000]/.test(part)) return [textToken(piece.look, start, part)];
	if (source.marks.hyphens && part === OPTIONAL_HYPHEN) return [hyphenToken(piece.look, start)];
	return wordTokens(piece.look, start, part);
}

/** The token of a note's mark or a piece of a field's result that reads `value` on the page, whatever is written in the file. */
function fieldToken({ look, start, text }: LookedPiece, value: string): Token {
	const drawn = textToken(look, start, value);
	const { width, text: shown } = drawn;
	const object = { width, height: look.size, drawing: undefined, text: shown };
	const advances = [width, ...Array.from({ length: text.length - 1 }, () => 0)];
	return { ...drawn, kind: "object", text, object, advances, isSpace: false, breaks: false };
}

/** The tokens of a piece of the paragraph's text. */
function pieceTokens(piece: LookedPiece, pattern: RegExp, source: LineSource): Token[] {
	const value = source.fieldText(piece);
	if (value !== undefined) return [fieldToken(piece, value)];
	return [...piece.text.matchAll(pattern)].flatMap(({ 0: part, index }) =>
		partTokens(piece, piece.start + index, part, source),
	);
}

function tokensOf(source: LineSource): Token[] {
	const { data, marks } = source;
	const pattern = marks.hyphens ? MARKED_PARTS : PARTS;
	const shown = data.pieces.filter(({ look }) => marks.hidden || !look.hidden);
	return shown.flatMap((piece) => pieceTokens(piece, pattern, source));
}

/** The characters of a token from one index up to another. */
function tokenPart(token: Token, from: number, to: number): Token {
	const advances = token.advances.slice(from, to);
	return {
		...token,
		start: token.start + from,
		text: token.text.slice(from, to),
		advances,
		width: sum(advances),
	};
}

/** A token cut in two where it is wider than the room for it, one character at least before the cut. */
function cutToken(token: Token, room: number): [Token, Token | undefined] {
	let width = 0;
	const at = token.advances.findIndex((advance, index) => {
		width += advance;
		return width > room + 0.01 && index > 0 && advance > 0;
	});
	if (at < 0) return [token, undefined];
	return [
		{ ...tokenPart(token, 0, at), breaks: true },
		tokenPart(token, at, token.advances.length),
	];
}

/** The tokens from an offset of the paragraph on. */
function tokensFrom(tokens: readonly Token[], offset: number): readonly Token[] {
	const at = tokens.findIndex(({ start, text }) => start + text.length > offset);
	const first = tokens[at];
	if (first === undefined) return [];
	if (first.start >= offset) return tokens.slice(at);
	const rest = tokenPart(first, offset - first.start, first.text.length);
	return [rest, ...tokens.slice(at + 1)];
}

/** How far a line reaches above and below its baseline, before its spacing. */
interface Extent {
	readonly above: number;
	readonly below: number;
}

function extentOf(token: Pick<Token, "face" | "look" | "object">): Extent {
	if (token.object?.drawing !== undefined) return { above: token.object.height, below: 0 };
	const { ascent, descent, gap } = token.face;
	const { size, position } = token.look;
	return {
		above: (ascent + gap / 2) * size + position,
		below: (descent + gap / 2) * size - position,
	};
}

function measureHeight(extents: readonly Extent[], look: ParagraphData["look"]) {
	const above = Math.max(...extents.map((each) => each.above));
	const below = Math.max(...extents.map((each) => each.below));
	const { rule, value } = look.spacing.line;
	if (rule === "exactly") return { height: value, baseline: value * 0.8 };
	const natural = above + below;
	const height = rule === "multiple" ? natural * Math.max(0.06, value) : Math.max(natural, value);
	return { height, baseline: height - below };
}

/** A tab whose width depends on the text after it, as before a right or centred stop. */
interface OpenTab {
	readonly index: number;
	readonly left: number;
	readonly stop: TabStop;
}

/** How wide the text after an open tab is, and how much of that goes before a decimal stop. */
interface Following {
	readonly width: number;
	readonly toDecimal: number;
}

/** How wide tokens are up to the first decimal symbol in them, or all of them where none has one. */
function widthToDecimal(tokens: readonly Token[], symbol: string): number {
	const at = tokens.findIndex(({ kind, text }) => kind === "text" && text.includes(symbol));
	const token = tokens[at];
	if (token === undefined) return sum(tokens.map((each) => each.width));
	const before = sum(tokens.slice(0, at).map((each) => each.width));
	return before + sum(token.advances.slice(0, token.text.indexOf(symbol)));
}

/** The share of a line's spare room that goes before its text. */
export function alignedShare(align: ParagraphData["look"]["align"]): number {
	if (align === "right") return 1;
	return align === "centre" ? 0.5 : 0;
}

/** How many of a token's characters take room, which are those that spacing widens. */
function widthCount({ advances }: Token): number {
	return advances.filter((advance) => advance > 0).length;
}

/** A token with each of its characters that takes room widened. */
function widened(token: Token, by: number): Token {
	const advances = token.advances.map((advance) => (advance > 0 ? advance + by : advance));
	return { ...token, advances, width: sum(advances) };
}

/** The index after a line's last token that shows, which leaves out the spaces and the break at its end. */
function shownEnd(line: readonly Token[]): number {
	return line.findLastIndex((token) => !token.isSpace && token.end === undefined) + 1;
}

/** The tokens of a line in three: up to its last tab, those that fill it, and the spaces and the break at its end. */
function fillingParts(line: readonly Token[]) {
	const from = line.findLastIndex((token) => token.kind === "tab") + 1;
	const to = Math.max(from, shownEnd(line));
	return { before: line.slice(0, from), filling: line.slice(from, to), after: line.slice(to) };
}

/** A line spread over spare room by widening its spaces. */
function justified(line: readonly Token[], spare: number): readonly Token[] {
	const { before, filling, after } = fillingParts(line);
	const count = sum(filling.filter((token) => token.isSpace).map(widthCount));
	if (count === 0) return line;
	const each = spare / count;
	const spread = filling.map((token) =>
		token.isSpace ? { ...widened(token, each), wordSpacing: each } : token,
	);
	return [...before, ...spread, ...after];
}

/** A line spread over spare room by widening all its characters but the last, which ends at the edge. */
function distributed(line: readonly Token[], spare: number): readonly Token[] {
	const { before, filling, after } = fillingParts(line);
	const last = filling.findLast((token) => widthCount(token) > 0);
	if (last === undefined) return line;
	const at = filling.indexOf(last);
	const end = last.advances.findLastIndex((advance) => advance > 0);
	const inner = [...filling.slice(0, at), ...(end > 0 ? [tokenPart(last, 0, end)] : [])];
	const count = sum(inner.map(widthCount));
	if (count === 0) return line;
	const each = spare / count;
	const spread = inner.map((token) => ({ ...widened(token, each), letterSpacing: each }));
	const rest = [tokenPart(last, end, last.advances.length), ...filling.slice(at + 1)];
	return [...before, ...spread, ...rest, ...after];
}

/** The look of a paragraph's mark as it counts for the height of its line. */
function markOf(data: ParagraphData): Pick<Token, "face" | "look" | "object"> {
	return { look: data.mark, face: faceFor(data.mark), object: undefined };
}

/** The narrowest text beside a drop cap: one that leaves less room stands in the line like other text. */
const LEAST_BESIDE = 36;

/** A drop cap as the lines beside it leave room for it. */
interface PlacedCap {
	/** The letters, none once the first line is placed. */
	readonly tokens: readonly Token[];
	/** Where the letters start. */
	readonly left: number;
	/** How far they move the text beside them to the right. */
	readonly inset: number;
	/** How many of the lines to break stand beside them. */
	readonly beside: number;
}

/** How high a line of text alone is in a paragraph, and how far its baseline is from its top. */
export function lineMeasure(
	look: TextLook,
	paragraph: ParagraphData["look"],
): { height: number; baseline: number } {
	return measureHeight([extentOf({ face: faceFor(look), look, object: undefined })], paragraph);
}

/** Where the first line that is broken starts, the drop cap there, and how high a line may get that starts at an offset. */
interface FirstLine {
	readonly firstLeft: number;
	readonly cap: PlacedCap | undefined;
	heightFrom(start: number): number;
}

/** Fills the lines of one paragraph. */
class LineFiller {
	readonly lines: Line[] = [];
	/** How far objects move the start of the first line to the right. */
	firstShift = 0;
	private readonly source: LineSource;
	private readonly first: FirstLine;
	/** The parts of the line that text goes into, none until it is opened, and the place of the one being filled. */
	private slots: readonly Slot[] = [];
	private slot = 0;
	private skip = 0;
	/** Where the line goes, from the top of the first one. */
	private top = 0;
	/** The tokens of the line's slots that are full, and their segments. */
	private full: readonly Token[] = [];
	private readonly segments: Segment[] = [];
	/** The tokens of the slot being filled. */
	private line: Token[] = [];
	private openTab: OpenTab | undefined;
	private start = 0;
	private x = 0;

	constructor(source: LineSource, first: FirstLine) {
		this.source = source;
		this.first = first;
		this.start = source.from ?? 0;
	}

	private get left(): number {
		return this.slots[this.slot]?.[0] ?? 0;
	}

	private get right(): number {
		return this.slots[this.slot]?.[1] ?? 0;
	}

	/** Whether nothing follows a page or column break. */
	get endedByPage(): boolean {
		const ended = this.lines.at(-1)?.ended;
		return this.isFresh && (ended === "page" || ended === "column");
	}

	/** How many lines from this one on stand beside the drop cap. */
	private get beside(): number {
		return Math.max(0, (this.first.cap?.beside ?? 0) - this.lines.length);
	}

	/** Puts the letters of the drop cap at the start of the first line. */
	private placeCap(): void {
		const { tokens, left } = this.first.cap ?? { tokens: [], left: 0 };
		let x = this.firstShift + left;
		for (const token of tokens) {
			addSegment(this.segments, { ...token, left: x, gap: 0, isDropped: true });
			x += token.width;
		}
	}

	/** Whether the line holds nothing yet. */
	private get isFresh(): boolean {
		return this.line.length === 0 && this.slot === 0;
	}

	/** Finds the room for the next line, whose first word is `least` wide. */
	private open(least: number): void {
		if (this.slots.length > 0) return;
		const { room, width, data } = this.source;
		const { left: own, right } = data.look.indent;
		const isFirst = this.lines.length === 0;
		const inset = this.beside > 0 ? (this.first.cap?.inset ?? 0) : 0;
		const left = inset + (isFirst ? this.first.firstLeft : own);
		const whole: LineRoom = { skip: 0, slots: [[0, width]] };
		const { skip, slots } =
			room?.({
				top: this.top,
				height: this.first.heightFrom(this.start),
				least: left + least + right,
			}) ?? whole;
		this.skip = skip;
		this.slots = slots.map(([from, to], at) => {
			const start = at === 0 ? from + left : from;
			return [start, Math.max(start + 1, at === slots.length - 1 ? to - right : to)];
		});
		if (isFirst) {
			this.firstShift = slots[0]?.[0] ?? 0;
			this.placeCap();
		}
		this.x = this.left;
	}

	/** Goes on in the next slot of the line, or on a new line whose first word is `least` wide. */
	private advance(least: number): void {
		if (this.slot + 1 >= this.slots.length) {
			this.finish("wrap");
			this.open(least);
			return;
		}
		this.fillSlot("wrap");
		this.slot += 1;
		this.x = this.left;
	}

	/** Adds tokens that stay together on a line, but for the spaces at their end. */
	addWord(word: readonly Token[]): void {
		const wide = sum(word.filter((token) => !token.isSpace).map((token) => token.width));
		this.open(wide);
		while (!this.isFresh && this.xAfter(wide) > this.right + 0.01) this.advance(wide);
		for (const token of word) this.addFitting(token);
	}

	/** Adds a token, cut wherever a line is full where it is wider than one. */
	private addFitting(token: Token): void {
		let rest: Token | undefined = token;
		while (rest !== undefined) {
			this.open(0);
			const [part, after] = this.fitting(rest);
			this.add(part);
			rest = after;
			if (rest !== undefined) this.advance(0);
		}
	}

	/** The part of a token that fits the slot, which only text is cut for, and the rest. */
	private fitting(token: Token): [Token, Token | undefined] {
		const fits = this.xAfter(token.width) <= this.right + 0.01;
		if (fits || token.kind !== "text" || token.isSpace) return [token, undefined];
		// The text after a tab that is open takes the room of the tab.
		const from = this.openTab === undefined ? this.x : this.left;
		return cutToken(token, Math.max(1, this.right - from));
	}

	private add(token: Token): void {
		if (token.kind === "tab") {
			this.addTab(token);
			return;
		}
		this.line.push(token);
		this.x += token.width;
		this.settleTab();
		if (token.end !== undefined) this.finish(token.end);
	}

	private nextStop(): TabStop {
		const { tabs, indent } = this.source.data.look;
		const own = tabs.find((tab) => tab.position > this.x + 0.01 && tab.kind !== "bar");
		if (own !== undefined) return own;
		const position = nextStop(this.x, this.source.defaultTab);
		const hanging = indent.firstLine < 0 && this.x < indent.left - 0.01;
		const next = hanging ? Math.min(position, indent.left) : position;
		return { position: next, kind: "left", leader: "none" };
	}

	/** Where a tab goes, on a new line where it has no stop left on this one. */
	private stopFor(token: Token): TabStop {
		if (token.stop !== undefined) return token.stop;
		if (this.nextStop().position > this.right + 0.01 && this.line.length > 0) this.advance(0);
		return this.nextStop();
	}

	private addTab(token: Token): void {
		const stop = this.stopFor(token);
		const isOpen = ["right", "center", "decimal", "end"].includes(stop.kind);
		const width = isOpen
			? 0
			: Math.max(LEAST_TAB, Math.min(stop.position, Math.max(this.right, this.x)) - this.x);
		this.openTab = isOpen ? { index: this.line.length, left: this.x, stop } : undefined;
		this.line.push({ ...token, width, advances: [width], leader: stop.leader });
		this.x += width;
		this.settleTab();
	}

	/** The text after the open tab, with `added` more to come. */
	private following({ index }: OpenTab, added = 0): Following {
		const tokens = this.line.slice(index + 1);
		const width = sum(tokens.map((each) => each.width));
		const toDecimal = widthToDecimal(tokens, this.source.decimalSymbol);
		return { width: width + added, toDecimal: toDecimal < width ? toDecimal : width + added };
	}

	/** How wide the open tab is with some text after it, which it puts at its stop. */
	private openWidth({ stop, left }: OpenTab, { width, toDecimal }: Following): number {
		const shares: Readonly<Record<string, number>> = { center: width / 2, decimal: toDecimal };
		return Math.max(0, stop.position - left - (shares[stop.kind] ?? width));
	}

	/** Where the line would end with more text, for which an open tab makes room. */
	private xAfter(added: number): number {
		const tab = this.openTab;
		if (tab === undefined) return this.x + added;
		const following = this.following(tab, added);
		return tab.left + this.openWidth(tab, following) + following.width;
	}

	/** Gives the open tab the width that puts the text after it at its stop. */
	private settleTab(): void {
		const tab = this.openTab;
		if (tab === undefined) return;
		const token = this.line[tab.index];
		if (token === undefined) return;
		const following = this.following(tab);
		const width = this.openWidth(tab, following);
		this.line[tab.index] = { ...token, width, advances: [width] };
		this.x = tab.left + width + following.width;
	}

	/** The slot's tokens as its paragraph's alignment spreads them. The last line of justified text keeps its width. */
	private spread(ended: LineEnd, spare: number): readonly Token[] {
		const { align } = this.source.data.look;
		if (align === "distributed") return distributed(this.line, spare);
		const isSpread = align === "justified" && (ended === "wrap" || ended === "break");
		return isSpread ? justified(this.line, spare) : this.line;
	}

	/** Places the slot's tokens in it as its paragraph is aligned, and returns where they start and end. */
	private fillSlot(ended: LineEnd): { left: number; end: number } {
		const shown = this.line.slice(0, shownEnd(this.line));
		const spare = this.right - this.left - sum(shown.map((token) => token.width));
		const left = this.left + Math.max(0, spare) * alignedShare(this.source.data.look.align);
		const before = this.segments.at(-1);
		let gap = before === undefined ? 0 : left - before.left - before.width;
		let x = left;
		for (const token of this.spread(ended, Math.max(0, spare))) {
			addSegment(this.segments, { ...token, left: x, gap });
			x += token.width;
			gap = 0;
		}
		this.full = [...this.full, ...this.line];
		this.line = [];
		this.openTab = undefined;
		return { left, end: x };
	}

	finish(ended: LineEnd): void {
		this.open(0);
		const slot = this.fillSlot(ended);
		const { data } = this.source;
		const segments = this.segments.splice(0);
		const last = segments.at(-1);
		const end = last === undefined ? this.start : last.start + last.text.length;
		const isBare = this.full.length === 0 || ended === "paragraph";
		const measured = isBare ? [...this.full, markOf(data)] : this.full;
		const { height, baseline } = measureHeight(measured.map(extentOf), data.look);
		const left = segments[0]?.left ?? slot.left;
		const width = Math.max(slot.end, last === undefined ? 0 : last.left + last.width) - left;
		const { skip, start, beside } = this;
		const place = { left, width, height, baseline };
		this.lines.push({ start, end, skip, ...place, ended, beside, segments });
		this.start = end;
		this.top += skip + height;
		this.full = [];
		this.slots = [];
		this.slot = 0;
	}
}

/** Adds a segment to a line, to the one before it where they look the same. */
function addSegment(segments: Segment[], added: Segment): void {
	const last = segments.at(-1);
	const joins =
		last !== undefined &&
		last.kind === "text" &&
		added.kind === "text" &&
		last.look === added.look &&
		last.size === added.size &&
		last.wordSpacing === added.wordSpacing &&
		last.letterSpacing === added.letterSpacing &&
		added.gap === 0 &&
		last.start + last.text.length === added.start;
	if (!joins) {
		segments.push(added);
		return;
	}
	segments[segments.length - 1] = {
		...last,
		text: last.text + added.text,
		width: last.width + added.width,
		advances: [...last.advances, ...added.advances],
	};
}

/** Text of one look and without tabs or breaks on a line of its own. */
export function textLine(
	text: string,
	look: TextLook,
): Pick<Line, "width" | "height" | "baseline" | "segments"> {
	const parts = [...text.matchAll(PARTS)].map(({ 0: part, index }) => ({ part, index }));
	const tokens = parts.flatMap(({ part, index }) =>
		part.startsWith(" ") ? [textToken(look, index, part)] : wordTokens(look, index, part),
	);
	const segments: Segment[] = [];
	let width = 0;
	for (const token of tokens) {
		addSegment(segments, { ...token, left: width, gap: 0 });
		width += token.width;
	}
	const { above, below } = extentOf({ face: faceFor(look), look, object: undefined });
	return { width, height: above + below, baseline: above, segments };
}

/** How wide a paragraph's label is. */
function labelWidth({ text, picture }: LabelSource, look: TextLook): number {
	if (picture !== undefined) return picture.ratio * look.size;
	return sum(advancesOf(text, look));
}

/** Where the text starts after a label that ends at `after`. A tab goes to the first stop, which the left indent of a hanging line is too. */
function textAfterLabel(
	{ data, defaultTab }: LineSource,
	{ suffix }: LabelSource,
	after: number,
): number {
	if (suffix === "nothing") return after;
	if (suffix === "space") {
		return after + sum(advancesOf(" ", data.label));
	}
	const { tabs, indent } = data.look;
	const own = tabs.find((tab) => tab.position > after && tab.kind !== "bar")?.position;
	const hanging = after <= indent.left ? indent.left : undefined;
	if (own === undefined && hanging === undefined) return nextStop(after, defaultTab);
	return Math.min(own ?? Number.POSITIVE_INFINITY, hanging ?? Number.POSITIVE_INFINITY);
}

/** Where a list paragraph's label and the text after it start. */
function placeLabel(source: LineSource): {
	label: Label | undefined;
	left: number;
} {
	const { data, label } = source;
	const { indent } = data.look;
	const left = indent.left + indent.firstLine;
	if (label === undefined || label.text === "") return { label: undefined, left };
	const { text, picture } = label;
	const width = labelWidth(label, data.label);
	const share = { right: 1, end: 1, center: 0.5 }[label.align] ?? 0;
	const start = left - width * share;
	return {
		label: {
			...{ text, left: start, width, look: data.label, face: faceFor(data.label) },
			image: picture?.image,
		},
		left: textAfterLabel(source, label, start + width),
	};
}

/** How high a line may get that starts with some tokens: as high as those that fit its column make it. */
function heightAhead(tokens: readonly Token[], { data, width }: LineSource): number {
	let taken = 0;
	const beyond = tokens.findIndex((token) => {
		taken += token.width;
		return taken > width || token.end !== undefined;
	});
	const ahead = beyond < 0 ? tokens : tokens.slice(0, beyond + 1);
	return measureHeight([...ahead, markOf(data)].map(extentOf), data.look).height;
}

/** The drop cap that lines are broken beside, or undefined where none is or it leaves the text no room. */
function placeCap(source: LineSource, tokens: readonly Token[]): PlacedCap | undefined {
	const { data, from = 0, width } = source;
	const { dropCap, look } = data;
	if (dropCap === undefined) return undefined;
	const letters = tokens.filter(({ start }) => start < dropCap.end);
	const taken = sum(letters.map((token) => token.width)) + dropCap.distance;
	const { left, right } = look.indent;
	if (width - left - right - taken < LEAST_BESIDE) return undefined;
	const isInText = dropCap.position === "dropped";
	return {
		tokens: from === 0 ? letters : [],
		left: isInText ? left : left - taken,
		inset: isInText ? taken : 0,
		beside: source.beside ?? dropCap.lines,
	};
}

/** Where the first line and the drop cap in it start: after the label of a list item, and never before a drop cap. */
function placeFirst(
	source: LineSource,
	{ label, left }: ReturnType<typeof placeLabel>,
	cap: PlacedCap | undefined,
): Pick<FirstLine, "firstLeft" | "cap"> {
	const own = source.data.look.indent.left;
	if (source.from !== undefined && source.from > 0) return { firstLeft: own, cap };
	if (cap === undefined) return { firstLeft: left, cap };
	if (label !== undefined) return { firstLeft: left, cap: { ...cap, left: cap.left + left - own } };
	return { firstLeft: cap.inset > 0 ? Math.max(own, left) : left, cap };
}

/** How far the baseline of the last line beside a drop cap is below that of the first. Lines that the paragraph lacks are as high as its last one. */
function depthOfCap(lines: readonly Line[], count: number): number {
	const [first, last] = [lines[0], lines.at(-1)];
	if (first === undefined || last === undefined) return 0;
	const above = Array.from({ length: count - 1 }, (_, at) => {
		return (lines[at] ?? last).height + (lines[at + 1]?.skip ?? 0);
	});
	return sum(above) + (lines[count - 1] ?? last).baseline - first.baseline;
}

/** Lines with the drop cap in the first one let down to stand on the last line beside it. */
function withCapLowered(lines: readonly Line[]): readonly Line[] {
	const [first, ...others] = lines;
	if (first === undefined || first.beside === 0) return lines;
	const shift = -depthOfCap(lines, first.beside);
	const segments = first.segments.map((each) => (each.isDropped ? { ...each, shift } : each));
	return [{ ...first, segments }, ...others];
}

/** Breaks a paragraph into lines, one at least. */
export function breakLines(source: LineSource): BrokenParagraph {
	const { from = 0, data } = source;
	const labelled = placeLabel(source);
	const { label } = labelled;
	const all = tokensOf(source);
	const cap = placeCap(source, all);
	const start = cap === undefined ? from : Math.max(from, data.dropCap?.end ?? 0);
	const tokens = tokensFrom(all, start);
	const filler = new LineFiller(source, {
		...placeFirst(source, labelled, cap),
		heightFrom: (start) => heightAhead(tokensFrom(tokens, start), source),
	});
	let word: Token[] = [];
	for (const token of tokens) {
		word.push(token);
		if (!token.breaks) continue;
		filler.addWord(word);
		word = [];
	}
	if (word.length > 0) filler.addWord(word);
	if (source.isLast || !filler.endedByPage) filler.finish("paragraph");
	const lines = withCapLowered(filler.lines);
	if (label === undefined || from > 0) return { lines, label: undefined };
	return { lines, label: { ...label, left: label.left + filler.firstShift } };
}

/** The width of the longest stretch of a paragraph that no line ends in. */
export function longestWord(source: LineSource): number {
	let longest = 0;
	let word = 0;
	for (const { isSpace, width, breaks } of tokensOf(source)) {
		if (!isSpace) word += width;
		longest = Math.max(longest, word);
		if (breaks) word = 0;
	}
	return longest;
}

/** The segments of a line in the order of the text. */
export function inTextOrder({ segments, isRightToLeft }: Line): readonly Segment[] {
	return isRightToLeft ? [...segments].sort((one, other) => one.start - other.start) : segments;
}

/** How far a place in a segment is from the column's left edge. */
function offsetInSegment(segment: Segment, offset: number): number {
	const { start, left, width, advances, isRightToLeft } = segment;
	const passed = sum(advances.slice(0, offset - start));
	return isRightToLeft ? left + width - passed : left + passed;
}

/** How far a place in a line is from the column's left edge. In a right-to-left paragraph, where text may turn round there, it is beside the character before it. */
export function offsetToX(line: Line, offset: number): number {
	const segments = inTextOrder(line);
	const segment = line.isRightToLeft
		? (segments.findLast((each) => each.start < offset) ?? segments[0])
		: segments.findLast((each) => each.start <= offset);
	return segment === undefined ? line.left : offsetInSegment(segment, offset);
}

/** A part of a line from left to right, from the column's left edge. */
interface LineArea {
	readonly left: number;
	readonly width: number;
}

/** The parts of a right-to-left line that a stretch of its text covers, those that meet as one. */
function areasFromRight({ segments }: Line, start: number, end: number): LineArea[] {
	const areas: LineArea[] = [];
	let isOpen = false;
	for (const segment of segments) {
		const from = Math.max(start, segment.start);
		const to = Math.min(end, segment.start + segment.text.length);
		if (from >= to) {
			isOpen = false;
			continue;
		}
		const edges = [offsetInSegment(segment, from), offsetInSegment(segment, to)];
		const [left, right] = [Math.min(...edges), Math.max(...edges)];
		const last = isOpen && segment.gap === 0 ? areas.at(-1) : undefined;
		if (last !== undefined && Math.abs(last.left + last.width - left) < 0.01)
			areas[areas.length - 1] = { left: last.left, width: right - last.left };
		else areas.push({ left, width: right - left });
		isOpen = true;
	}
	return areas;
}

/** The parts of a line that a stretch of its paragraph covers: none where the line holds none of it, and one unless the text there runs both ways. */
export function areasInLine(
	line: Line,
	{ start, end }: { start: number; end: number },
): LineArea[] {
	if (start >= line.end || end <= line.start) return [];
	const [from, to] = [Math.max(line.start, start), Math.min(line.end, end)];
	if (line.isRightToLeft) return areasFromRight(line, from, to);
	const left = offsetToX(line, from);
	return [{ left, width: offsetToX(line, to) - left }];
}

/** How far a mark `width` wide that comes after a line's text is from the column's left edge. */
export function markAfter({ left, width: taken, isRightToLeft }: Line, width: number): number {
	return isRightToLeft ? left - width : left + taken;
}

/** The character of a line at a distance from the column's left edge, by its offset, or undefined where none is. */
export function characterAt({ segments }: Line, x: number): number | undefined {
	const segment = segments.find(({ left, width }) => left <= x && x < left + width);
	if (segment === undefined) return undefined;
	const { left, width, start, advances, isRightToLeft } = segment;
	let rest = isRightToLeft ? left + width - x : x - left;
	const at = advances.findIndex((advance) => {
		rest -= advance;
		return rest < 0;
	});
	return start + (at < 0 ? advances.length - 1 : at);
}

/** The place in a line nearest to a distance from the column's left edge. */
export function xToOffset(line: Line, x: number): number {
	const segment = line.segments.findLast((each) => each.left <= x) ?? line.segments[0];
	if (segment === undefined) return line.start;
	const { start, text, left, width, advances, isRightToLeft } = segment;
	const away = isRightToLeft ? left + width - x : x - left;
	let passed = 0;
	for (const [index, advance] of advances.entries()) {
		if (away < passed + advance / 2) return start + index;
		passed += advance;
	}
	return start + text.length;
}
