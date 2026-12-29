import type { PressMisspelling, PressPlace } from "@openware/tool-sdk/headless";
import { createSignal } from "solid-js";
import { carryPlaces, type TextParagraph, type TextPlace } from "./carry-places.ts";
import { closeWords } from "./close-words.ts";
import { customDictionary, customWords, isCustomWord } from "./custom-dictionary.ts";
import {
	checkedLanguage,
	type Dictionary,
	dictionaryOf,
	dictionaryVersion,
} from "./dictionaries.ts";
import { currentDocument, isJustChanged, openings, selection } from "./document.ts";
import { isSpellingHidden } from "./hidden-spelling.ts";
import { readInline } from "./inline.ts";
import type { LookedPiece, ParagraphData } from "./looks.ts";
import type { OpenDocument } from "./open-document.ts";
import { option } from "./options.ts";
import { passagesOf } from "./passages.ts";
import { lengthOf, paragraphAt } from "./places.ts";
import { isEmpty } from "./selection.ts";
import type { ParagraphBlock } from "./stories.ts";
import { type CheckedWord, wordsToCheck } from "./words-to-check.ts";
import type { XmlElement } from "./xml.ts";

/** A spelling error where it stands in the document. */
export interface SpellingError {
	readonly kind: PressMisspelling["kind"];
	/** The word as it stands in the text. */
	readonly word: string;
	/** The word as it was looked up. */
	readonly checked: CheckedWord;
	readonly paragraph: ParagraphBlock;
	/** The place of its paragraph among the document's in reading order, from 0. */
	readonly at: number;
	readonly start: number;
	readonly end: number;
	/** Up to five words to put in its place, the best first; none for a repeated word. */
	suggestions(): readonly string[];
}

/** An error as its paragraph alone tells it. */
type Found = Omit<SpellingError, "paragraph" | "at">;

// The errors of a paragraph

/** The text to check: deleted text is no part of a word, as a soft hyphen is not. */
function checkedText(pieces: readonly LookedPiece[]): string {
	return pieces
		.map(({ change, text }) => (change === "deleted" ? "\u00AD".repeat(text.length) : text))
		.join("");
}

/** The language a word is checked in, or undefined when some of it is not checked. */
function languageOf(pieces: readonly LookedPiece[], { start, end }: CheckedWord) {
	const holders = pieces.filter(
		(piece) => piece.start < end && piece.start + piece.text.length > start,
	);
	const tag = holders[0]?.look.proofing ?? null;
	const isSkipped = holders.some(({ look }) => look.proofing === null);
	return tag === null || isSkipped ? undefined : checkedLanguage(tag);
}

const MOST_SUGGESTIONS = 5;

/** What may take a misspelt word's place, the user's own words, unless the options leave them out, before those of its language. */
function suggestionsFor(word: string, dictionary: Dictionary): string[] {
	const own = option("mainDictionaryOnly") ? [] : closeWords(word, customWords());
	return [...new Set([...own, ...dictionary.suggestions(word)])].slice(0, MOST_SUGGESTIONS);
}

/** What is wrong with a word, a misspelling before a repetition, or undefined while its dictionary is not open. */
function errorsOfWord(data: ParagraphData, each: CheckedWord): Found[] | undefined {
	const language = languageOf(data.pieces, each);
	const dictionary = language === undefined ? null : dictionaryOf(language);
	if (dictionary === undefined) return undefined;
	if (dictionary === null) return [];
	const { word, start, end } = each;
	const place = { word: data.inline.text.slice(start, end), start, end, checked: each };
	const isCorrect = [word, ...each.within].some((written) => dictionary.isCorrect(written));
	const misspelt: Found = {
		...place,
		kind: "misspelt",
		suggestions: () => suggestionsFor(word, dictionary),
	};
	const repeated: Found = { ...place, kind: "repeated", suggestions: () => [] };
	const isRepeated = each.repeats && option("flagRepeated");
	return [...(isCorrect ? [] : [misspelt]), ...(isRepeated ? [repeated] : [])];
}

const NO_ERRORS: readonly Found[] = [];

/** The options that tell what is an error. */
const RULES = ["ignoreUppercase", "ignoreNumbers", "ignoreAddresses", "flagRepeated"] as const;

/** The options that tell what is an error, as they are now. */
function rulesNow(): string {
	return RULES.map(option).join(" ");
}

/** The errors of paragraphs, which are read anew once their text or its look changes, or the options `rules`. */
let known = { rules: "", errors: new WeakMap<ParagraphData, readonly Found[]>() };

function errorsInParagraph(data: ParagraphData): readonly Found[] {
	const rules = rulesNow();
	if (known.rules !== rules) known = { rules, errors: new WeakMap() };
	const read = known.errors.get(data);
	if (read !== undefined) return read;
	const words = wordsToCheck(checkedText(data.pieces), {
		uppercase: option("ignoreUppercase"),
		numbers: option("ignoreNumbers"),
		addresses: option("ignoreAddresses"),
	});
	const found = words.map((word) => errorsOfWord(data, word));
	if (found.includes(undefined)) return NO_ERRORS;
	const errors = found.flatMap((each) => each ?? []);
	known.errors.set(data, errors.length === 0 ? NO_ERRORS : errors);
	return errors;
}

// What the user ignores

/** The place of an error that is ignored there alone, its paragraph counted in reading order. */
interface IgnoredPlace extends TextPlace {
	readonly kind: SpellingError["kind"];
}

/** What is ignored in an open document. */
interface Ignored {
	/** The number of the opening that opened the document: the next one's ignores nothing. */
	readonly opening: number;
	/** The errors ignored wherever they stand, each as its kind and its word. */
	readonly everywhere: ReadonlySet<string>;
	/** The document that the places are in, as the last change left it. */
	readonly document: OpenDocument;
	readonly places: readonly IgnoredPlace[];
}

let ignored: Ignored | undefined;
/** Changes each time the user ignores something. */
const [ignoring, setIgnoring] = createSignal(0);

function errorKey({ kind, word }: Pick<SpellingError, "kind" | "word">): string {
	return `${kind} ${word}`;
}

function paragraphsOf(document: OpenDocument): readonly ParagraphBlock[] {
	return passagesOf(document).flatMap(({ paragraphs }) => paragraphs);
}

function textsOf(document: OpenDocument): TextParagraph[] {
	return paragraphsOf(document).map(({ element }) => ({ element, text: readInline(element).text }));
}

/** The places ignored, where the changes since they were asked for last have taken them. */
function placesNow({ document: before, places }: Ignored, document: OpenDocument) {
	if (before === document || places.length === 0) return places;
	return carryPlaces(places, textsOf(before), textsOf(document));
}

/** What is ignored in the document that is open. */
function ignoredNow(): Ignored {
	ignoring();
	const document = currentDocument();
	const opening = openings();
	ignored =
		ignored?.opening === opening
			? { ...ignored, document, places: placesNow(ignored, document) }
			: { opening, everywhere: new Set(), document, places: [] };
	return ignored;
}

function changeIgnored(change: Pick<Ignored, "places"> | Pick<Ignored, "everywhere">): void {
	ignored = { ...ignoredNow(), ...change };
	setIgnoring((before) => before + 1);
}

/** Stops flagging an error where it is, until the document closes. */
export function ignoreHere({ at, start, end, kind }: SpellingError): void {
	const { places } = ignoredNow();
	changeIgnored({ places: [...places, { at, start, end, kind }] });
}

/** Stops flagging an error's word everywhere in the document, until that closes. */
export function ignoreEverywhere(error: SpellingError): void {
	const { everywhere } = ignoredNow();
	changeIgnored({ everywhere: new Set([...everywhere, errorKey(error)]) });
}

/** Flags again all that was ignored in the document. */
export function forgetIgnored(): void {
	const nothing = { everywhere: new Set<string>(), places: [] };
	changeIgnored(nothing);
}

// The errors of the document

/** The errors of the open document, worked out once for all that ask. */
interface Errors {
	/** What they were worked out from. */
	readonly from: readonly unknown[];
	readonly all: readonly SpellingError[];
	readonly inParagraph: ReadonlyMap<XmlElement, readonly SpellingError[]>;
}

let lastErrors: Errors | undefined;

/** Whether an error is ignored in the paragraph that these places are in, or everywhere. */
function isIgnored(error: Found, here: readonly IgnoredPlace[], everywhere: Ignored["everywhere"]) {
	const isPlace = ({ kind, start, end }: IgnoredPlace) =>
		kind === error.kind && start === error.start && end === error.end;
	return everywhere.has(errorKey(error)) || here.some(isPlace);
}

/** Whether an error is a word of the user's own dictionary, or a part of one. */
function isAllowed({ kind, checked }: Found): boolean {
	return kind === "misspelt" && [checked.word, ...checked.within].some(isCustomWord);
}

/** Every error that is not ignored, in reading order and one for each word. */
function errorsLeft({ document, everywhere, places }: Ignored): SpellingError[] {
	const placesIn = Map.groupBy(places, ({ at }) => at);
	return paragraphsOf(document).flatMap((paragraph, at) => {
		const here = placesIn.get(at) ?? [];
		return errorsInParagraph(document.looks.paragraph(paragraph))
			.filter((error) => !isAllowed(error))
			.filter((error) => !isIgnored(error, here, everywhere))
			.filter((error, index, left) => left[index - 1]?.start !== error.start)
			.map((error) => ({ ...error, paragraph, at }));
	});
}

function errors(): Errors {
	const now = ignoredNow();
	const from = [
		...[now.document, now.everywhere, now.places],
		...[dictionaryVersion(), customDictionary(), rulesNow()],
	];
	if (lastErrors?.from.every((each, index) => each === from[index])) return lastErrors;
	const all = errorsLeft(now);
	const inParagraph = Map.groupBy(all, ({ paragraph }) => paragraph.element);
	lastErrors = { from, all, inParagraph };
	return lastErrors;
}

/** The errors of the open document in reading order. */
export function spellingErrors(): readonly SpellingError[] {
	return errors().all;
}

/** Whether an error is the word that is being typed: it ends its paragraph, with the cursor still in it. */
function isBeingTyped({ paragraph, start, end }: SpellingError): boolean {
	const selected = selection();
	if (!isJustChanged() || selected.kind !== "text" || !isEmpty(selected)) return false;
	const { offset } = selected.head;
	if (offset < start || offset > end || end < lengthOf(paragraph)) return false;
	const typedIn = paragraphAt(currentDocument(), { in: selected.in, ...selected.head });
	return typedIn.element === paragraph.element;
}

/** Whether the document shows an error: not while its errors are hidden or none are checked for, or the word is being typed. */
function isFlagged(error: SpellingError): boolean {
	return option("checkSpelling") && !isSpellingHidden() && !isBeingTyped(error);
}

/** The errors that the document shows. */
export function flaggedErrors(): SpellingError[] {
	return errors().all.filter(isFlagged);
}

/** The errors that a paragraph shows. */
export function flaggedIn({ element }: ParagraphBlock): SpellingError[] {
	return (errors().inParagraph.get(element) ?? []).filter(isFlagged);
}

/** The first error that starts at a place or after it, or with `isInside` holds it, going on from the document's start after its end. */
export function errorFrom(place: PressPlace, isInside: boolean): SpellingError | undefined {
	const document = currentDocument();
	const { element } = paragraphAt(document, place);
	const at = paragraphsOf(document).findIndex((paragraph) => paragraph.element === element);
	const isAfter = (error: SpellingError) => {
		if (error.at !== at) return error.at > at;
		return isInside ? error.end > place.offset : error.start >= place.offset;
	};
	const { all } = errors();
	return all.find(isAfter) ?? all[0];
}

/** The error that holds a place of the document or ends there. */
export function errorAt(place: PressPlace): SpellingError | undefined {
	const { element } = paragraphAt(currentDocument(), place);
	const { offset } = place;
	return errors()
		.inParagraph.get(element)
		?.find(({ start, end }) => start <= offset && offset <= end);
}

/** An error as the session's state gives it. */
export function misspelling({
	kind,
	word,
	paragraph,
	start,
	end,
}: SpellingError): PressMisspelling {
	return { kind, word, paragraph: paragraph.number, start, end, in: paragraph.story.where };
}
