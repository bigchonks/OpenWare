import type { Drawing } from "./drawing.ts";
import { advanceIn, type FontFace, faceFor } from "./fonts.ts";
import type { LookedPiece, ParagraphData } from "./looks.ts";
import type { PictureBullet } from "./numbering.ts";
import type { TabStop } from "./paragraph-look.ts";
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
}

/** What ends a line: no more room, a line break, a page or column break, or the paragraph's end. */
type LineEnd = "wrap" | "break" | "page" | "column" | "paragraph";

/** A line of a paragraph. Lengths are points from the left edge of the column and from its own top. */
export interface Line {
	readonly start: number;
	/** The offset after its last character, spaces and breaks included. */
	readonly end: number;
	readonly left: number;
	readonly width: number;
	readonly height: number;
	readonly baseline: number;
	readonly ended: LineEnd;
	readonly segments: readonly Segment[];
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
}

export interface BrokenParagraph {
	readonly lines: readonly Line[];
	readonly label: Label | undefined;
}

/** What a paragraph's label reads or shows, and which side of it its place is on. */
export interface LabelSource {
	readonly text: string;
	readonly align: string;
	readonly picture: PictureBullet | undefined;
}

/** What a paragraph is broken into lines with. */
export interface LineSource {
	readonly data: ParagraphData;
	/** The width of the column it is in. */
	readonly width: number;
	/** How far apart the tab stops are past those the paragraph sets. */
	readonly defaultTab: number;
	readonly label: LabelSource | undefined;
	/** Whether it is the last paragraph of its text, whose mark a page break before it moves to the next page. */
	readonly isLast: boolean;
	/** Whether hidden text shows, and optional hyphens take the room of their mark. */
	readonly showsMarks: boolean;
	/** The object that a piece which counts as one stands for. */
	object(piece: LookedPiece): InlineObject;
	/** What a note's mark or a piece of a field's result reads on the page, or undefined for text that reads as it is written. */
	fieldText(piece: LookedPiece): string | undefined;
}

type Token = Omit<Segment, "left"> & {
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
/** Where a line may end inside text without spaces: after hyphens and dashes, and between East Asian characters. */
const BREAKS =
	"-\u2010\u2012-\u2014\u00AD\u3000-\u303F\uFF00-\uFFEF\\p{sc=Han}\\p{sc=Hira}\\p{sc=Kana}\\p{sc=Hang}\\p{sc=Bopo}";
const WORD_PARTS = new RegExp(`[^${BREAKS}]*[${BREAKS}]|[^${BREAKS}]+`, "gu");
const BREAKING_END = new RegExp(`[${BREAKS}]$`, "u");
const CASED = /\p{Ll}+|\P{Ll}+/gu;

function capital(text: string): string {
	return [...text]
		.map((each) => (each.toUpperCase().length === each.length ? each.toUpperCase() : each))
		.join("");
}

function advancesOf(text: string, face: FontFace, size: number, spacing: number): number[] {
	return [...text].flatMap((character) => {
		const width = character === OPTIONAL_HYPHEN ? 0 : advanceIn(face, character) * size + spacing;
		return character.length === 1 ? [width] : [width, 0];
	});
}

function sum(values: readonly number[]): number {
	return values.reduce((total, value) => total + value, 0);
}

/** The size of a look's text, and how far it is raised above the baseline. */
function placing({ size, raised }: TextLook): { size: number; shift: number } {
	if (raised === "none") return { size, shift: 0 };
	return { size: size * RAISED_SIZE, shift: size * (raised === "superscript" ? 0.35 : -0.14) };
}

function textToken(look: TextLook, start: number, text: string, small = false): Token {
	const face = faceFor(look);
	const { size: whole, shift } = placing(look);
	const size = small ? whole * SMALL_CAPITAL_SIZE : whole;
	const shown = small || look.capitals === "all" ? capital(text) : text;
	const advances = advancesOf(shown, face, size, look.spacing);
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
	if (source.showsMarks && part === OPTIONAL_HYPHEN) return [hyphenToken(piece.look, start)];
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
	const { data, showsMarks } = source;
	const pattern = showsMarks ? MARKED_PARTS : PARTS;
	const shown = data.pieces.filter(({ look }) => showsMarks || !look.hidden);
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

/** The parts of a token that is wider than a line, each as wide as fits. */
function cutToken(token: Token, room: number): Token[] {
	const parts: Token[] = [];
	let from = 0;
	let width = 0;
	const add = (to: number) => {
		parts.push({ ...tokenPart(token, from, to), breaks: true });
		from = to;
		width = 0;
	};
	token.advances.forEach((advance, index) => {
		if (width + advance > room && index > from && advance > 0) add(index);
		width += advance;
	});
	add(token.advances.length);
	return parts;
}

/** How far a line reaches above and below its baseline, before its spacing. */
interface Extent {
	readonly above: number;
	readonly below: number;
}

function extentOf(token: Pick<Token, "face" | "look" | "object">): Extent {
	if (token.object?.drawing !== undefined) return { above: token.object.height, below: 0 };
	const { ascent, descent, gap } = token.face;
	const { size } = token.look;
	return { above: (ascent + gap / 2) * size, below: (descent + gap / 2) * size };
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

/** The share of a line's spare room that goes before its text. */
function alignedShare(align: ParagraphData["look"]["align"]): number {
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

/** Fills the lines of one paragraph. */
class LineFiller {
	readonly lines: Line[] = [];
	private readonly source: LineSource;
	private readonly firstLeft: number;
	private line: Token[] = [];
	private openTab: OpenTab | undefined;
	private start = 0;
	private x: number;

	constructor(source: LineSource, firstLeft: number) {
		this.source = source;
		this.firstLeft = firstLeft;
		this.x = firstLeft;
	}

	private get left(): number {
		return this.lines.length === 0 ? this.firstLeft : this.source.data.look.indent.left;
	}

	private get right(): number {
		return Math.max(this.left + 1, this.source.width - this.source.data.look.indent.right);
	}

	/** Whether nothing follows a page or column break. */
	get endedByPage(): boolean {
		const ended = this.lines.at(-1)?.ended;
		return this.line.length === 0 && (ended === "page" || ended === "column");
	}

	/** Adds tokens that stay together on a line, but for the spaces at their end. */
	addWord(word: readonly Token[]): void {
		const wide = sum(word.filter((token) => !token.isSpace).map((token) => token.width));
		if (this.line.length > 0 && this.xAfter(wide) > this.right + 0.01) this.finish("wrap");
		for (const token of word) this.addFitting(token);
	}

	private addFitting(token: Token): void {
		const room = this.right - this.x;
		const parts =
			token.kind === "text" && !token.isSpace && token.width > room + 0.01
				? cutToken(token, Math.max(1, this.right - this.left))
				: [token];
		parts.forEach((part, index) => {
			if (index > 0) this.finish("wrap");
			this.add(part);
		});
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
		if (this.nextStop().position > this.right + 0.01 && this.line.length > 0) this.finish("wrap");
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

	/** How wide the open tab is with text `following` wide after it, which it puts at its stop. */
	private openWidth({ stop, left }: OpenTab, following: number): number {
		const share = stop.kind === "center" ? following / 2 : following;
		return Math.max(0, stop.position - left - share);
	}

	/** Where the line would end with more text, for which an open tab makes room. */
	private xAfter(added: number): number {
		const tab = this.openTab;
		if (tab === undefined) return this.x + added;
		const following = sum(this.line.slice(tab.index + 1).map((each) => each.width)) + added;
		return tab.left + this.openWidth(tab, following) + following;
	}

	/** Gives the open tab the width that puts the text after it at its stop. */
	private settleTab(): void {
		const tab = this.openTab;
		if (tab === undefined) return;
		const token = this.line[tab.index];
		if (token === undefined) return;
		const following = sum(this.line.slice(tab.index + 1).map((each) => each.width));
		const width = this.openWidth(tab, following);
		this.line[tab.index] = { ...token, width, advances: [width] };
		this.x = tab.left + width + following;
	}

	/** The line's tokens as its paragraph's alignment spreads them. The last line of justified text keeps its width. */
	private spread(ended: LineEnd, spare: number): readonly Token[] {
		const { align } = this.source.data.look;
		if (align === "distributed") return distributed(this.line, spare);
		const isSpread = align === "justified" && (ended === "wrap" || ended === "break");
		return isSpread ? justified(this.line, spare) : this.line;
	}

	finish(ended: LineEnd): void {
		const { data } = this.source;
		const shown = this.line.slice(0, shownEnd(this.line));
		const spare = this.right - this.left - sum(shown.map((token) => token.width));
		const left = this.left + Math.max(0, spare) * alignedShare(data.look.align);
		const segments: Segment[] = [];
		let x = left;
		for (const token of this.spread(ended, Math.max(0, spare))) {
			addSegment(segments, { ...token, left: x });
			x += token.width;
		}
		const last = segments.at(-1);
		const end = last === undefined ? this.start : last.start + last.text.length;
		const mark = { look: data.mark, face: faceFor(data.mark), object: undefined };
		const measured =
			this.line.length === 0 || ended === "paragraph" ? [...this.line, mark] : this.line;
		const { height, baseline } = measureHeight(measured.map(extentOf), data.look);
		this.lines.push({
			start: this.start,
			end,
			left,
			width: x - left,
			height,
			baseline,
			ended,
			segments,
		});
		this.start = end;
		this.line = [];
		this.openTab = undefined;
		this.x = this.left;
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

/** How wide a paragraph's label is. */
function labelWidth({ text, picture }: LabelSource, look: TextLook): number {
	if (picture !== undefined) return picture.ratio * look.size;
	return sum(advancesOf(text, faceFor(look), look.size, look.spacing));
}

/** Where a list paragraph's label and the text after it start. */
function placeLabel({ data, label, defaultTab }: LineSource): {
	label: Label | undefined;
	left: number;
} {
	const { indent } = data.look;
	const left = indent.left + indent.firstLine;
	if (label === undefined || label.text === "") return { label: undefined, left };
	const { text, picture } = label;
	const width = labelWidth(label, data.label);
	const share = { right: 1, end: 1, center: 0.5 }[label.align] ?? 0;
	const start = left - width * share;
	const after = start + width;
	const next = nextStop(after, defaultTab);
	return {
		label: {
			...{ text, left: start, width, look: data.label, face: faceFor(data.label) },
			image: picture?.image,
		},
		left: after <= indent.left ? indent.left : next,
	};
}

/** Breaks a paragraph into lines, one at least. */
export function breakLines(source: LineSource): BrokenParagraph {
	const { label, left } = placeLabel(source);
	const filler = new LineFiller(source, left);
	let word: Token[] = [];
	for (const token of tokensOf(source)) {
		word.push(token);
		if (!token.breaks) continue;
		filler.addWord(word);
		word = [];
	}
	if (word.length > 0) filler.addWord(word);
	if (source.isLast || !filler.endedByPage) filler.finish("paragraph");
	return { lines: filler.lines, label };
}

/** How far a place in a line is from the column's left edge. */
export function offsetToX(line: Line, offset: number): number {
	const segment = line.segments.findLast((each) => each.start <= offset);
	if (segment === undefined) return line.left;
	return segment.left + sum(segment.advances.slice(0, offset - segment.start));
}

/** How far a stretch of a paragraph is from the left edge of a line's column, and how wide in that line, or undefined where the line holds none of it. */
export function areaInLine(line: Line, { start, end }: { start: number; end: number }) {
	if (start >= line.end || end <= line.start) return undefined;
	const left = offsetToX(line, Math.max(line.start, start));
	return { left, width: offsetToX(line, Math.min(line.end, end)) - left };
}

/** The place in a line nearest to a distance from the column's left edge. */
export function xToOffset(line: Line, x: number): number {
	const segment = line.segments.findLast((each) => each.left <= x) ?? line.segments[0];
	if (segment === undefined) return line.start;
	let left = segment.left;
	for (const [index, advance] of segment.advances.entries()) {
		if (x < left + advance / 2) return segment.start + index;
		left += advance;
	}
	return segment.start + segment.text.length;
}
