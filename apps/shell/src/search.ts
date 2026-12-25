import { projectLabel } from "./catalog.ts";
import type { ShellTool } from "./releases.ts";
import { TOPICS } from "./search-topics.ts";

/** Words that describe the search, not the app: "audacity alternative", "free pdf app". */
const FILLER = new Set(
	"a an the to for of in my like similar alternative alternatives replacement instead vs app apps software program free online web browser based best open source".split(
		" ",
	),
);
const SHORTEST_PREFIX = 3;

/** Lower case, without accents, with every other character as a space. */
export function fold(text: string): string {
	return text
		.normalize("NFKD")
		.replace(/\p{M}/gu, "")
		.toLowerCase()
		.replace(/[^\p{L}\p{N}]+/gu, " ")
		.trim();
}

const wordsOf = (text: string): string[] => {
	const folded = fold(text);
	return folded === "" ? [] : folded.split(" ");
};

/** How many typing mistakes a word of this length may hold and still count. */
const allowance = (word: string): number => (word.length >= 9 ? 2 : word.length >= 5 ? 1 : 0);

/** One row of the edit distance table, from the two rows before it: `[last, beforeLast]`. */
function nextRow(a: string, b: string, row: number, [last, beforeLast]: number[][]): number[] {
	const current = [row];
	for (let column = 1; column <= b.length; column += 1) {
		const same = a[row - 1] === b[column - 1];
		const swapped =
			row > 1 && column > 1 && a[row - 1] === b[column - 2] && a[row - 2] === b[column - 1];
		current.push(
			Math.min(
				(last?.[column] ?? 0) + 1,
				(current[column - 1] ?? 0) + 1,
				(last?.[column - 1] ?? 0) + (same ? 0 : 1),
				swapped ? (beforeLast?.[column - 2] ?? 0) + 1 : Number.POSITIVE_INFINITY,
			),
		);
	}
	return current;
}

/** Whether two words are within `limit` edits; swapping neighbouring letters is one edit. */
export function near(a: string, b: string, limit: number): boolean {
	if (a === b) return true;
	if (limit === 0 || Math.abs(a.length - b.length) > limit) return false;
	let rows: number[][] = [Array.from({ length: b.length + 1 }, (_, column) => column), []];
	for (let row = 1; row <= a.length; row += 1) {
		rows = [nextRow(a, b, row, rows), rows[0] ?? []];
	}
	return (rows[0]?.[b.length] ?? limit + 1) <= limit;
}

interface Phrase {
	topic: string;
	words: string[];
	/** The program's display name; absent for a topic's own terms. */
	software?: string;
}

const PHRASES: Phrase[] = TOPICS.flatMap((topic) => [
	...[...topic.terms, ...topic.hints].map((term) => ({ topic: topic.id, words: wordsOf(term) })),
	...topic.software.flatMap((entry) => {
		const [name = "", ...others] = entry.split("|");
		return [name, ...others].map((spelling) => ({
			topic: topic.id,
			words: wordsOf(spelling),
			software: name,
		}));
	}),
]);

/** The topics an app's own text names: a term as a word, its plural, or the start of a longer word. */
function topicsOf(text: string): Set<string> {
	const padded = ` ${text} `;
	const words = text.split(" ");
	const named = (term: string): boolean => {
		const folded = fold(term);
		if (folded.includes(" ")) return padded.includes(` ${folded} `);
		return words.some(
			(word) =>
				word === folded || word === `${folded}s` || (folded.length >= 5 && word.startsWith(folded)),
		);
	};
	return new Set(TOPICS.filter((topic) => topic.terms.some(named)).map((topic) => topic.id));
}

export interface Tag {
	id: string;
	label: string;
}

/** The topics an app's name and description name, such as Audio, by which the lists filter. */
export function tagsOf(tool: Pick<ShellTool, "name" | "description">): Tag[] {
	const topics = topicsOf(fold(`${tool.name} ${tool.description}`));
	return TOPICS.filter(({ id }) => topics.has(id)).map(({ id, label }) => ({ id, label }));
}

/** Every tag the apps have, by label. */
export function tagsIn(tools: readonly ShellTool[]): Tag[] {
	const found = new Map(tools.flatMap(tagsOf).map((tag) => [tag.id, tag]));
	return [...found.values()].sort((a, b) => (a.label < b.label ? -1 : 1));
}

export const isTagged = (tool: ShellTool, tag: string | undefined): boolean =>
	tag === undefined || tagsOf(tool).some(({ id }) => id === tag);

interface Reading {
	/** For each word of the search, the topics it points to. */
	topics: Set<string>[];
	/** The programs the search names in full, in the order typed. */
	software: string[];
}

/**
 * How a phrase fits the search from the word at `start`: the number of words it takes and whether
 * it was typed in full. The last word of a search may still be being typed, so it also counts as
 * the start of a word, and a phrase may stop short after it.
 */
function fitPhrase(
	words: string[],
	start: number,
	phrase: Phrase,
): { taken: number; inFull: boolean } | undefined {
	const taken = Math.min(phrase.words.length, words.length - start);
	let inFull = taken === phrase.words.length;
	for (let offset = 0; offset < taken; offset += 1) {
		const typed = words[start + offset] ?? "";
		const expected = phrase.words[offset] ?? "";
		if (near(typed, expected, allowance(expected))) continue;
		const last = start + offset === words.length - 1;
		if (!last || typed.length < SHORTEST_PREFIX || !expected.startsWith(typed)) return undefined;
		inFull = false;
	}
	return { taken, inFull };
}

/** A program a search names in full: where its name starts and how many words it takes. */
interface Named {
	at: number;
	words: number;
	software: string;
}

/** The named programs in the order typed, without those inside a longer name: "Adobe" in "Adobe Acrobat". */
function programs(named: Named[]): string[] {
	const within = (inner: Named, outer: Named) =>
		outer.words > inner.words &&
		outer.at <= inner.at &&
		inner.at + inner.words <= outer.at + outer.words;
	const kept = named.filter((each) => !named.some((other) => within(each, other)));
	kept.sort((a, b) => a.at - b.at);
	return [...new Set(kept.map((each) => each.software))];
}

/** Finds the topic terms and program names in a search. */
function read(words: string[]): Reading {
	const topics = words.map(() => new Set<string>());
	const named: Named[] = [];
	for (const phrase of PHRASES) {
		for (const start of words.keys()) {
			const fit = fitPhrase(words, start, phrase);
			if (fit === undefined) continue;
			for (let offset = 0; offset < fit.taken; offset += 1)
				topics[start + offset]?.add(phrase.topic);
			if (fit.inFull && phrase.software !== undefined)
				named.push({ at: start, words: fit.taken, software: phrase.software });
		}
	}
	return { topics, software: programs(named) };
}

export interface AppMatch {
	tool: ShellTool;
	/** True when the app matched through what it is about, not through its own text. */
	similar: boolean;
}

export interface AppSearch {
	matches: AppMatch[];
	/** Well-known programs the search named, such as "Audacity". */
	software: string[];
}

const NAME = 4;
const TEXT = 2;
const TYPO = 1.5;
const TOPIC = 1;

/** An app's own text, folded once for a search. */
interface Subject {
	name: string;
	text: string;
	words: string[];
	topics: Set<string>;
}

function subjectOf(tool: ShellTool): Subject {
	const text = fold(`${tool.name} ${tool.description} ${projectLabel(tool.project)}`);
	// The files an app opens say what it is for, as .docx does.
	const topics = topicsOf(fold(`${text} ${tool.opens.join(" ").replaceAll(".", " ")}`));
	return { name: fold(tool.name), text, words: text.split(" "), topics };
}

/** How well one word of a search fits an app; 0 when it does not. */
function wordScore(word: string, topics: Set<string>, subject: Subject): number {
	if (subject.name.includes(word)) return NAME;
	if (subject.text.includes(word)) return TEXT;
	if (subject.words.some((own) => near(word, own, allowance(own)))) return TYPO;
	return [...topics].some((topic) => subject.topics.has(topic)) ? TOPIC : 0;
}

/**
 * The apps a search finds, best first. Every word must fit the app: in its name, description or
 * project, as a near miss of one of their words, or as a topic or a well-known program for what
 * the app is about. "audacity" finds the audio apps.
 */
export function searchApps(tools: readonly ShellTool[], query: string): AppSearch {
	const typed = wordsOf(query);
	const meaningful = typed.filter((word) => !FILLER.has(word));
	const words = meaningful.length > 0 ? meaningful : typed;
	if (words.length === 0) {
		return { matches: tools.map((tool) => ({ tool, similar: false })), software: [] };
	}
	const reading = read(words);
	const scored = tools.flatMap((tool, order) => {
		const subject = subjectOf(tool);
		const scores = words.map((word, index) =>
			wordScore(word, reading.topics[index] ?? new Set(), subject),
		);
		if (scores.includes(0)) return [];
		const score = scores.reduce((sum, each) => sum + each, 0);
		return [{ tool, similar: scores.includes(TOPIC), score, order }];
	});
	scored.sort(
		(a, b) => Number(a.similar) - Number(b.similar) || b.score - a.score || a.order - b.order,
	);
	return {
		matches: scored.map(({ tool, similar }) => ({ tool, similar })),
		software: reading.software,
	};
}

/** A list in words: "Audacity", "Audacity and Reaper", "Audacity, Reaper and Cubase". */
export function inWords(names: readonly string[]): string {
	if (names.length < 2) return names.join("");
	return `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
}

/** Why a similar app is in the results: the programs the search named, else the search itself. */
export function similarityNote(search: AppSearch, query: string): string {
	return search.software.length > 0
		? `Similar to ${inWords(search.software.slice(0, 2))}`
		: `Related to “${query.trim()}”`;
}

/** Well-known programs an app does the work of, such as "Audacity", for its card. */
export function knownAlternatives(tool: ShellTool, limit: number): string[] {
	const { topics } = subjectOf(tool);
	return TOPICS.filter((topic) => topics.has(topic.id))
		.flatMap((topic) => topic.software.map((name) => name.split("|")[0] ?? ""))
		.filter((name) => name !== "")
		.slice(0, limit);
}
