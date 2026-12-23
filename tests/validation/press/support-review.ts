import { expect } from "vitest";
import type {
	HeadlessFile,
	PressChange,
	PressSpellingError,
} from "../../../packages/tool-sdk/src/headless/index.ts";
import type { Random } from "../../harness/seed.ts";
import {
	type BlockSpec,
	type InlineSpec,
	openFile,
	type Press,
	place,
	REPORT,
	rangeAt,
	select,
	selectText,
	word,
	writeDocx,
} from "./support.ts";

// What the review tests (press.word-count to press.restrict-formatting) share: sentences of real
// words, since a made-up word is a spelling error, words that are certainly misspelt, documents
// with tracked changes and comments, and the commands their "given" needs.

// Every word below is correct in English, of both kinds, and none is part of another.
const LOOKS = ["quick", "small", "clever", "gentle", "silent", "young", "happy", "brave"];
const COLOURS = ["brown", "green", "white", "black", "golden", "yellow", "purple", "orange"];
const ANIMALS = ["fox", "horse", "rabbit", "tiger", "badger", "donkey", "spider", "hamster"];
/** No French words either. */
const MOVES = ["jumps", "climbs", "walks"];
const MOODS = ["lazy", "sleepy", "tired", "hungry", "angry", "nervous"];
const OTHERS = ["dog", "sheep", "goose", "pigeon", "lizard", "turtle"];
const PLACES = ["Garden", "Kitchen", "Office", "Market", "School", "Library", "Museum", "Bridge"];

/**
 * Misspelt words whose correction the dictionary certainly suggests. Its search has a time limit, so
 * on a busy machine it misses recieve's; these it finds before it looks at the clock.
 */
const MISSPELT: readonly (readonly [wrong: string, right: string])[] = [
	["alfabet", "alphabet"],
	["attenshun", "attention"],
	["posishun", "position"],
	["relashun", "relation"],
	["stashun", "station"],
	["menshun", "mention"],
	["elefant", "elephant"],
	["dolfin", "dolphin"],
	["telefone", "telephone"],
	["paragraf", "paragraph"],
	["condishun", "condition"],
];

export const capital = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

/** A misspelt word and its correction, both in lower case. */
export function misspelling(values: Random): { readonly wrong: string; readonly right: string } {
	const [wrong, right] = values.pick(MISSPELT);
	return { wrong, right };
}

/** A sentence like fox.docx's of other real words, each of which stands in it once. */
export interface RealLine {
	readonly file: HeadlessFile;
	readonly text: string;
	/** What stands in the places of quick, brown, fox, jumps, lazy and dog. */
	readonly quick: string;
	readonly brown: string;
	readonly fox: string;
	readonly jumps: string;
	readonly lazy: string;
	readonly dog: string;
	/** The sentence with one of its words changed. */
	with(old: string, changed: string): string;
}

export function realLine(values: Random): RealLine {
	const [quick, brown, fox] = [values.pick(LOOKS), values.pick(COLOURS), values.pick(ANIMALS)];
	const [jumps, lazy, dog] = [values.pick(MOVES), values.pick(MOODS), values.pick(OTHERS)];
	const text = `The ${quick} ${brown} ${fox} ${jumps} over the ${lazy} ${dog}.`;
	return {
		file: { name: `${word(values).toLowerCase()}.docx`, bytes: writeDocx({ blocks: [text] }) },
		...{ text, quick, brown, fox, jumps, lazy, dog },
		with: (old, changed) => text.replace(old, changed),
	};
}

/** report.docx with three other places in its list, one of which, `twice`, stands in Table 1 too. */
export interface RealReport {
	readonly file: HeadlessFile;
	readonly twice: string;
	/** Its paragraph, 7 to 9, and its row in column 1 of Table 1, 2 or 3. */
	readonly paragraph: number;
	readonly row: number;
}

export function realReport(values: Random): RealReport {
	const [first = "", second = "", third = "", other = ""] = values.shuffle(PLACES);
	const places = [first, second, third];
	const paragraph = values.int(7, 9);
	const twice = places[paragraph - 7] ?? "";
	const row = values.int(2, 3);
	const inTable = row === 2 ? [twice, other] : [other, twice];
	const rows = [["Region", "Q1", "Q2"], ...inTable.map((name) => [name, "10", "20"])];
	const blocks = [
		...REPORT.blocks.slice(0, 6),
		...places.map((text): BlockSpec => ({ text, list: "bullets" })),
		...["Sales grew by 12 per cent.", { rows }, "Thank you for reading."],
	];
	const name = `${word(values).toLowerCase()}.docx`;
	return { file: { name, bytes: writeDocx({ blocks }) }, twice, paragraph, row };
}

/** Replaces every match, as Replace All does. */
export async function replaceAll(tool: Press, findWhat: string, replaceWith: string) {
	await tool.run("edit.replace-all", { findWhat, replaceWith });
}

/** The words flagged now, in order. */
export function flagged(tool: Press): string[] {
	return tool.state().misspellings.map((error) => error.word);
}

/** Puts the cursor in a misspelt word of paragraph 1 and returns what its right-click menu suggests. */
export async function suggestionsAt(tool: Press, wrong: string): Promise<readonly string[]> {
	await place(tool, 1, rangeAt(tool, 1, wrong).start + 1);
	const error = (await tool.run("review.spelling-suggestions")) as PressSpellingError;
	expect(error).toMatchObject({ kind: "misspelt", word: wrong });
	return error.suggestions;
}

/** What the status bar reads for a number of words. */
export const wordsText = (count: number): string => (count === 1 ? "1 word" : `${count} words`);

// Documents with changes and comments

interface MarkedWord {
	readonly text: string;
	readonly start: number;
	readonly end: number;
}

/** A document like review.docx in made-up words, by two made-up people. */
export interface MadeReview {
	readonly file: HeadlessFile;
	/** The same line before its changes and comments, as fox.docx is to review.docx. */
	readonly original: HeadlessFile;
	/** The people in the places of Sam and Ana. */
	readonly sam: string;
	readonly ana: string;
	/** What stands in the places of very, brown, fox, lazy and dog, with offsets that count every change. */
	readonly very: MarkedWord;
	readonly brown: MarkedWord;
	readonly fox: MarkedWord;
	readonly lazy: MarkedWord;
	readonly dog: MarkedWord;
	/** The line in All Markup, with every change accepted and with every change rejected. */
	readonly all: string;
	readonly accepted: string;
	readonly rejected: string;
	/** Comment 1, on brown by Sam, open; comment 2, on dog by Ana, resolved; and Sam's reply to it. */
	readonly first: string;
	readonly second: string;
	readonly reply: string;
}

export function makeReview(values: Random): MadeReview {
	const taken: string[] = [];
	const next = () => {
		const made = word(values, taken);
		taken.push(made);
		return made;
	};
	const [sam, ana, start] = [next(), next(), next()];
	const lower = () => next().toLowerCase();
	const [very, quick, brown, fox] = [lower(), lower(), lower(), lower()];
	const [jumps, lazy, dog] = [lower(), lower(), lower()];
	const [first, second, reply] = [
		`${next()} ${lower()} ${lower()}`,
		`${next()} ${lower()}?`,
		next(),
	];
	const line = (...words: string[]) => `${words.join(" ")}.`;
	const all = line(start, very, quick, brown, fox, jumps, lazy, dog);
	const marked = (text: string): MarkedWord => {
		const at = all.indexOf(text);
		return { text, start: at, end: at + text.length };
	};
	const text: InlineSpec[] = [
		`${start} `,
		{ text: `${very} `, inserted: sam },
		`${quick} `,
		{ text: brown, comment: 1 },
		" ",
		{ text: fox, bold: true, formatted: ana },
		` ${jumps} `,
		{ text: `${lazy} `, deleted: sam },
		{ text: dog, comment: 2 },
		".",
	];
	const comments = [
		{ author: sam, text: first },
		{ author: ana, text: second, resolved: true, replies: [{ author: sam, text: reply }] },
	];
	const rejected = line(start, quick, brown, fox, jumps, lazy, dog);
	const named = (bytes: Uint8Array): HeadlessFile => ({
		name: `${next().toLowerCase()}.docx`,
		bytes,
	});
	return {
		file: named(writeDocx({ blocks: [{ text }], comments })),
		original: named(writeDocx({ blocks: [rejected] })),
		...{ sam, ana, all, rejected, first, second, reply },
		...{ very: marked(very), brown: marked(brown), fox: marked(fox) },
		...{ lazy: marked(lazy), dog: marked(dog) },
		accepted: line(start, very, quick, brown, fox, jumps, dog),
	};
}

// Tracked changes

/** Press with `file` open and Track Changes on. */
export async function openTracked(file: HeadlessFile): Promise<Press> {
	const tool = await openFile(file);
	await tool.run("tracking.track-changes", { on: true });
	return tool;
}

/** Whether the status bar's Track Changes reads as pressed. */
export const tracking = (tool: Press): boolean => tool.state().pressed.includes("Track Changes");

/** Each change as [kind, author, text], in order. */
export function changesOf(tool: Press): [string, string, string][] {
	return tool.state().changes.map(({ kind, author, text }) => [kind, author, text]);
}

/** The only change of a kind; throws when there is none or more. */
export function changeOf(tool: Press, kind: PressChange["kind"]): PressChange {
	const found = tool.state().changes.filter((change) => change.kind === kind);
	if (found.length === 1 && found[0] !== undefined) return found[0];
	const there = changesOf(tool).map((change) => change.join(" "));
	throw new Error(`There are ${found.length} changes ${kind} among: ${there.join("; ")}`);
}

/** Cuts paragraph 5 with its mark and pastes it at the start of paragraph 10, with Track Changes on. */
export async function moveParagraph(tool: Press): Promise<void> {
	await select(tool, { paragraph: 5, start: 0, to: 6, end: 0 });
	await tool.run("edit.cut");
	await place(tool, 10);
	await tool.run("edit.paste");
}

/** Comments on the first `text` of a paragraph under the session's own name. */
export async function comment(tool: Press, on: string, text: string): Promise<void> {
	await selectText(tool, 1, on);
	await tool.run("comment.new");
	await tool.run("comment.post", { text });
}

// Protection

/** Ticks an editing restriction and starts protection. */
export async function protect(tool: Press, type: string, password?: string): Promise<void> {
	await tool.run("review.editing-restriction", { limit: true, type });
	await tool.run("review.start-protection", password === undefined ? {} : { password });
}

/** Which of `commands` are disabled now. */
export function disabledOf(tool: Press, ...commands: string[]): string[] {
	const { disabled } = tool.state();
	return commands.filter((command) => disabled.includes(command));
}
