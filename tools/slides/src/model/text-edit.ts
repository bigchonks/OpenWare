import type { TextRange } from "./document.ts";
import { RUNS, readRunText } from "./text.ts";
import {
	childElements,
	childrenNamed,
	element,
	findChild,
	isSameElement,
	numberAttribute,
	withChildren,
	type XmlElement,
} from "./xml.ts";

/** An element of a paragraph with the text it shows, empty for one that shows none. */
interface Piece {
	readonly node: XmlElement;
	readonly text: string;
}

/** A paragraph being put together: its a:pPr and what it holds. */
interface Line {
	properties: XmlElement | undefined;
	readonly pieces: Piece[];
}

/** Text to put in place of some of an object's text. */
export interface TextEdit extends TextRange {
	/** "\n" ends a paragraph, "\v" breaks the line, and "\t" at a paragraph's start raises its list level. */
	readonly typed: string;
	/** The slide's position, which a slide number field shows. */
	readonly slideNumber: number;
	/** Whether "\t" at a paragraph's start is a character as elsewhere, and raises no list level. */
	readonly keepsTabs?: boolean;
	/** The a:rPr the typed text takes; unless given, that of the text around it. */
	readonly format?: XmlElement | undefined;
}

/** A change to the formatting of some of an object's text. */
interface FormatEdit extends TextRange {
	readonly slideNumber: number;
	/** Gives the run properties to put in place of some. */
	readonly change: (properties: XmlElement) => XmlElement;
}

/** Gives what each character of a stretch of text becomes, in as many items as it is given. */
export type CharacterChange = (characters: readonly string[]) => readonly string[];

/** A change to the characters of some of an object's text. */
interface CharacterEdit extends TextRange {
	readonly slideNumber: number;
	/** Changes the characters in the range, those of each paragraph by themselves. */
	readonly change: CharacterChange;
}

/** A change to what the paragraphs of an object's text hold in a range of it. */
interface PieceEdit extends TextRange {
	readonly slideNumber: number;
	/** Gives the pieces to put in place of those of a paragraph that are in the range. */
	readonly changePieces: (pieces: readonly Piece[]) => readonly Piece[];
	/** Gives the a:endParaRPr of a paragraph whose end is in the range. */
	readonly changeEnd: (end: XmlElement | undefined, isEmpty: boolean) => XmlElement | undefined;
}

/** The highest a:pPr lvl, which counts from 0. */
const HIGHEST_LEVEL = 8;

/** The elements of a paragraph that are its formatting. */
const FORMATTING: ReadonlySet<string> = new Set(["a:pPr", "a:endParaRPr"]);

function piecesOf(paragraph: XmlElement, slideNumber: number): Piece[] {
	return childElements(paragraph)
		.filter((node) => !FORMATTING.has(node.name))
		.map((node) => ({ node, text: RUNS.has(node.name) ? readRunText(node, slideNumber) : "" }));
}

function lengthOf(pieces: readonly Piece[]): number {
	return pieces.reduce((total, piece) => total + piece.text.length, 0);
}

function textPiece(text: string, format: XmlElement | undefined): Piece {
	const content = element("a:t", {}, [text]);
	return { node: element("a:r", {}, format === undefined ? [content] : [format, content]), text };
}

function breakPiece(format: XmlElement | undefined): Piece {
	return { node: element("a:br", {}, format === undefined ? [] : [format]), text: "\v" };
}

function formatOf(piece: Piece | undefined): XmlElement | undefined {
	return findChild(piece?.node, "a:rPr");
}

/** The pieces before `offset` and those after it. A field that is cut becomes plain text. */
function cut(pieces: readonly Piece[], offset: number): [Piece[], Piece[]] {
	const before: Piece[] = [];
	const after: Piece[] = [];
	let left = offset;
	for (const piece of pieces) {
		if (left >= piece.text.length) before.push(piece);
		else if (left <= 0) after.push(piece);
		else {
			before.push(textPiece(piece.text.slice(0, left), formatOf(piece)));
			after.push(textPiece(piece.text.slice(left), formatOf(piece)));
		}
		left -= piece.text.length;
	}
	return [before, after];
}

/** The paragraph that `offset` of the whole text is in, by index, and the offset in it. */
function placeAt(lengths: readonly number[], offset: number): { index: number; offset: number } {
	let left = offset;
	for (const [index, length] of lengths.entries()) {
		if (left <= length) return { index, offset: left };
		left -= length + 1;
	}
	throw new Error("The offset is past the end of the text");
}

/** The text without the characters XML cannot hold, each line end as "\n". */
function cleanText(text: string): string {
	const isKept = (character: string) => character >= " " || "\n\v\t".includes(character);
	return [...text.replace(/\r\n?/g, "\n")].filter(isKept).join("");
}

/** The formatting that text typed between two texts takes from one of them: without its link, unless the other is of the same link. */
function atLinkEdge(
	format: XmlElement | undefined,
	other: XmlElement | undefined,
): XmlElement | undefined {
	const link = findChild(format, "a:hlinkClick");
	const otherLink = findChild(other, "a:hlinkClick");
	if (format === undefined || link === undefined) return format;
	if (otherLink !== undefined && isSameElement(link, otherLink)) return format;
	return withChildren(
		format,
		childElements(format).filter((each) => each !== link),
	);
}

/** The formatting typed text takes: that of the text it replaces, else of the text before it, after it, or of the paragraph's end. */
function typingFormat(
	paragraph: XmlElement,
	[before, after]: readonly [Piece[], Piece[]],
	replaces: boolean,
): XmlElement | undefined {
	const last = before.findLast((piece) => piece.text !== "");
	const next = after.find((piece) => piece.text !== "");
	if (replaces && next !== undefined) return formatOf(next);
	if (last !== undefined) return atLinkEdge(formatOf(last), formatOf(next));
	if (next !== undefined) return atLinkEdge(formatOf(next), undefined);
	const end = findChild(paragraph, "a:endParaRPr");
	return end === undefined ? undefined : { ...end, name: "a:rPr" };
}

function raisedLevel(properties: XmlElement | undefined): XmlElement {
	const { attributes, children } = properties ?? element("a:pPr");
	const level = Math.min(HIGHEST_LEVEL, numberAttribute(properties, "lvl", 0) + 1);
	return element("a:pPr", { ...attributes, lvl: level }, children);
}

/** How typed text is written. */
type Typing = Pick<TextEdit, "format" | "keepsTabs">;

/** Types characters without a paragraph's end into the end of a line. */
function typeInLine(line: Line, text: string, { format, keepsTabs = false }: Typing): void {
	for (const token of text.split(/([\v\t])/).filter((each) => each !== "")) {
		if (token === "\t" && !keepsTabs && lengthOf(line.pieces) === 0) {
			line.properties = raisedLevel(line.properties);
		} else {
			line.pieces.push(token === "\v" ? breakPiece(format) : textPiece(token, format));
		}
	}
}

/** The paragraphs that typing `text` at the end of `first` leaves. */
function typeAfter(first: Line, text: string, typing: Typing): Line[] {
	const lines: Line[] = [];
	let line = first;
	for (const typed of text.split("\n")) {
		if (lines.length > 0) line = { properties: line.properties, pieces: [] };
		lines.push(line);
		typeInLine(line, typed, typing);
	}
	return lines;
}

function isRun(piece: Piece | undefined): boolean {
	return piece?.node.name === "a:r";
}

function isSameFormat(one: XmlElement | undefined, other: XmlElement | undefined): boolean {
	if (one === undefined || other === undefined) return one === other;
	return isSameElement(one, other);
}

/** The pieces with neighbouring runs of the same formatting as one, so typing makes no run for each character. */
function joinRuns(pieces: readonly Piece[]): Piece[] {
	const joined: Piece[] = [];
	for (const piece of pieces) {
		const last = joined.at(-1);
		const format = formatOf(piece);
		const joins = isRun(last) && isRun(piece) && isSameFormat(formatOf(last), format);
		if (joins) joined.pop();
		joined.push(joins ? textPiece(`${last?.text}${piece.text}`, format) : piece);
	}
	return joined;
}

/** A paragraph's a:p. An empty one keeps the formatting for the text typed into it next. */
function writeLine(
	{ properties, pieces }: Line,
	format: XmlElement | undefined,
	end: XmlElement | undefined,
): XmlElement {
	const isEmpty = lengthOf(pieces) === 0;
	const kept = isEmpty && format !== undefined ? { ...format, name: "a:endParaRPr" } : end;
	const nodes = joinRuns(pieces).map((piece) => piece.node);
	return element(
		"a:p",
		{},
		[properties, ...nodes, kept].filter((node) => node !== undefined),
	);
}

/** The paragraphs of a p:txBody; one empty paragraph for one that holds none. */
export function paragraphsIn(body: XmlElement): XmlElement[] {
	const found = childrenNamed(body, "a:p");
	return found.length === 0 ? [element("a:p")] : found;
}

/** A p:txBody with `paragraphs` in place of its own. */
export function withParagraphs(body: XmlElement, paragraphs: readonly XmlElement[]): XmlElement {
	const others = childElements(body).filter((each) => each.name !== "a:p");
	return withChildren(body, [...others, ...paragraphs]);
}

/** Gives each paragraph of a p:txBody the a:pPr that `change` makes of its own, or leaves the paragraph as it is where that gives undefined. */
export function changeParagraphs(
	body: XmlElement,
	change: (properties: XmlElement, index: number) => XmlElement | undefined,
): XmlElement {
	const paragraphs = paragraphsIn(body).map((paragraph, index) => {
		const changed = change(findChild(paragraph, "a:pPr") ?? element("a:pPr"), index);
		if (changed === undefined) return paragraph;
		const others = childElements(paragraph).filter((each) => each.name !== "a:pPr");
		return withChildren(paragraph, [changed, ...others]);
	});
	return withParagraphs(body, paragraphs);
}

/** Where text is replaced, and the a:rPr that the text in its place takes. */
type Replacement = Pick<TextEdit, "start" | "end" | "slideNumber" | "format">;

/** Replaces some of the text of a p:txBody by what `write` puts after the line it is given, in the formatting of the text around it. Gives where the text cursor is then too. */
function replaceLines(
	body: XmlElement,
	{ start, end, slideNumber, format: given }: Replacement,
	write: (first: Line, format: XmlElement | undefined) => Line[],
): { body: XmlElement; cursor: number } {
	const paragraphs = paragraphsIn(body);
	const pieces = paragraphs.map((paragraph) => piecesOf(paragraph, slideNumber));
	const lengths = pieces.map(lengthOf);
	const [from, to] = [placeAt(lengths, start), placeAt(lengths, end)];
	const first = paragraphs[from.index] ?? element("a:p");
	const opening = cut(pieces[from.index] ?? [], from.offset);
	const [, tail] = cut(pieces[to.index] ?? [], to.offset);
	const format = given ?? typingFormat(first, opening, end > start);

	const lines = write({ properties: findChild(first, "a:pPr"), pieces: opening[0] }, format);
	const writtenLength = lines.reduce((total, each) => total + lengthOf(each.pieces) + 1, -1);
	lines.at(-1)?.pieces.push(...tail);

	const last = findChild(first, "a:endParaRPr");
	const written = lines.map((each) => writeLine(each, format, last));
	const kept = paragraphs.toSpliced(from.index, to.index - from.index + 1, ...written);
	return {
		body: withParagraphs(body, kept),
		cursor: start - from.offset + writtenLength,
	};
}

/** Types over some of the text of a p:txBody. Gives where the text cursor is then too. */
export function replaceText(
	body: XmlElement,
	{ typed, keepsTabs = false, ...replacement }: TextEdit,
): { body: XmlElement; cursor: number } {
	return replaceLines(body, replacement, (first, format) =>
		typeAfter(first, cleanText(typed), { format, keepsTabs }),
	);
}

/** Puts a field, such as a slide number, in place of some of the text of a p:txBody. `makeField` gives its a:fld from the a:rPr that text typed there takes. Gives where the text cursor is then too. */
export function replaceWithField(
	body: XmlElement,
	replacement: Replacement,
	makeField: (format: XmlElement | undefined) => XmlElement,
): { body: XmlElement; cursor: number } {
	return replaceLines(body, replacement, (first, format) => {
		const node = makeField(format);
		first.pieces.push({ node, text: readRunText(node, replacement.slideNumber) });
		return [first];
	});
}

/** A p:txBody with all of its text taken out. What is typed into it next takes the formatting the text had. */
export function withoutText(body: XmlElement, slideNumber: number): XmlElement {
	const lengths = paragraphsIn(body).map((each) => lengthOf(piecesOf(each, slideNumber)));
	const end = lengths.reduce((total, length) => total + length + 1, -1);
	return replaceText(body, { start: 0, end, typed: "", slideNumber }).body;
}

/** The paragraphs, as a:p, that some of the text of a p:txBody is in, holding that text alone. */
export function copyParagraphs(
	body: XmlElement,
	{ start, end, slideNumber }: Pick<TextEdit, "start" | "end" | "slideNumber">,
): XmlElement[] {
	let offset = 0;
	return paragraphsIn(body).flatMap((paragraph) => {
		const pieces = piecesOf(paragraph, slideNumber);
		const [from, to] = [start - offset, end - offset];
		const length = lengthOf(pieces);
		offset += length + 1;
		if (to < 0 || from > length) return [];
		const [upToEnd] = cut(pieces, to);
		const [, inside] = cut(upToEnd, Math.max(0, from));
		return [
			writeLine(
				{ properties: findChild(paragraph, "a:pPr"), pieces: inside },
				undefined,
				undefined,
			),
		];
	});
}

/** The lines that the paragraphs `pasted` leave after `first`, which keeps its own properties unless it is empty. */
function pasteAfter(first: Line, pasted: readonly XmlElement[], slideNumber: number): Line[] {
	return pasted.map((paragraph, index) => {
		const own = findChild(paragraph, "a:pPr") ?? first.properties;
		const pieces = piecesOf(paragraph, slideNumber);
		if (index > 0) return { properties: own, pieces };
		const isEmpty = lengthOf(first.pieces) === 0;
		return { properties: isEmpty ? own : first.properties, pieces: [...first.pieces, ...pieces] };
	});
}

/** Puts copied paragraphs, with the formatting of their own that they have, in place of some of the text of a p:txBody. Gives where the text cursor is then too. */
export function replaceWithParagraphs(
	body: XmlElement,
	replacement: Replacement,
	pasted: readonly XmlElement[],
): { body: XmlElement; cursor: number } {
	return replaceLines(body, replacement, (first) =>
		pasteAfter(first, pasted, replacement.slideNumber),
	);
}

/** The a:rPr that text typed at `start` of a p:txBody takes, or undefined when nothing around it has one. */
export function typedFormat(
	body: XmlElement,
	{ start, slideNumber }: Pick<TextEdit, "start" | "slideNumber">,
): XmlElement | undefined {
	const paragraphs = paragraphsIn(body);
	const pieces = paragraphs.map((paragraph) => piecesOf(paragraph, slideNumber));
	const { index, offset } = placeAt(pieces.map(lengthOf), start);
	const sides = cut(pieces[index] ?? [], offset);
	return typingFormat(paragraphs[index] ?? element("a:p"), sides, false);
}

/** A piece of text with its run properties changed. */
function changePiece(piece: Piece, change: FormatEdit["change"]): Piece {
	if (piece.text === "") return piece;
	const others = childElements(piece.node).filter((each) => each.name !== "a:rPr");
	const format = change(formatOf(piece) ?? element("a:rPr"));
	return { node: withChildren(piece.node, [format, ...others]), text: piece.text };
}

/** The a:endParaRPr of a paragraph, changed. An empty paragraph gets one, as it keeps the format for what is typed into it. */
function changeEnd(
	end: XmlElement | undefined,
	isEmpty: boolean,
	change: FormatEdit["change"],
): XmlElement | undefined {
	if (end === undefined && !isEmpty) return undefined;
	return { ...change({ ...(end ?? element("a:rPr")), name: "a:rPr" }), name: "a:endParaRPr" };
}

/** Changes a paragraph from `start` to `end` of its own characters. */
function changeParagraph(
	paragraph: XmlElement,
	{ start, end, slideNumber, changePieces, changeEnd: endOf }: PieceEdit,
): XmlElement {
	const pieces = piecesOf(paragraph, slideNumber);
	const length = lengthOf(pieces);
	if (end < 0 || start > length) return paragraph;
	const from = Math.max(0, start);
	const [before, rest] = cut(pieces, from);
	const [inside, after] = cut(rest, end - from);
	const ownEnd = findChild(paragraph, "a:endParaRPr");
	return writeLine(
		{
			properties: findChild(paragraph, "a:pPr"),
			pieces: [...before, ...changePieces(inside), ...after],
		},
		undefined,
		end >= length ? endOf(ownEnd, length === 0) : ownEnd,
	);
}

/** Changes what the paragraphs of a p:txBody hold in a range of its text. */
function changeRange(body: XmlElement, { start, end, ...edit }: PieceEdit): XmlElement {
	let offset = 0;
	const paragraphs = paragraphsIn(body).map((paragraph) => {
		const place = { start: start - offset, end: end - offset };
		offset += lengthOf(piecesOf(paragraph, edit.slideNumber)) + 1;
		return changeParagraph(paragraph, { ...edit, ...place });
	});
	return withParagraphs(body, paragraphs);
}

/** Changes the formatting of some of the text of a p:txBody. */
export function changeFormat(body: XmlElement, { change, ...range }: FormatEdit): XmlElement {
	return changeRange(body, {
		...range,
		changePieces: (pieces) => pieces.map((piece) => changePiece(piece, change)),
		changeEnd: (end, isEmpty) => changeEnd(end, isEmpty, change),
	});
}

/** Changes the run properties of some of the text of a p:txBody, and not those of what is typed at a paragraph's end. */
export function changeRuns(body: XmlElement, { change, ...range }: FormatEdit): XmlElement {
	return changeRange(body, {
		...range,
		changePieces: (pieces) => pieces.map((piece) => changePiece(piece, change)),
		changeEnd: (end) => end,
	});
}

/** Pieces of a paragraph with their characters changed. Fields and line breaks stay as they are. */
function changeLetters(pieces: readonly Piece[], change: CharacterChange): Piece[] {
	const lengths = pieces.map((piece) => [...piece.text].length);
	const changed = change(pieces.flatMap((piece) => [...piece.text]));
	let offset = 0;
	return pieces.map((piece, index) => {
		const start = offset;
		offset += lengths[index] ?? 0;
		if (!isRun(piece)) return piece;
		return textPiece(changed.slice(start, offset).join(""), formatOf(piece));
	});
}

/** Changes the characters of some of the text of a p:txBody, each keeping its formatting. */
export function changeCharacters(
	body: XmlElement,
	{ change, ...range }: CharacterEdit,
): XmlElement {
	return changeRange(body, {
		...range,
		changePieces: (pieces) => changeLetters(pieces, change),
		changeEnd: (end) => end,
	});
}

/** The characters of a p:txBody, its paragraphs joined by "\n". */
export function charactersOf(body: XmlElement, slideNumber: number): string {
	const texts = paragraphsIn(body).map((paragraph) =>
		piecesOf(paragraph, slideNumber).map((piece) => piece.text),
	);
	return texts.map((pieces) => pieces.join("")).join("\n");
}
