import { projectLabel } from "./catalog.ts";
import type { ShellTool } from "./releases.ts";
import { CATEGORIES, type Category, TOPICS } from "./search-topics.ts";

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
}

/** The terms of each topic, and every spelling of the well-known programs for it. */
const PHRASES: Phrase[] = TOPICS.flatMap((topic) =>
	[...topic.terms, ...topic.hints, ...topic.software.flatMap((entry) => entry.split("|"))].map(
		(phrase) => ({ topic: topic.id, words: wordsOf(phrase) }),
	),
);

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
	id: Category;
	label: string;
}

/** The kinds of app its name and description tell of, such as Office, by which the lists filter. */
export function tagsOf(tool: Pick<ShellTool, "name" | "description">): Tag[] {
	const topics = topicsOf(fold(`${tool.name} ${tool.description}`));
	const kinds = new Set(TOPICS.filter(({ id }) => topics.has(id)).map((topic) => topic.category));
	return [...kinds].map((id) => ({ id, label: CATEGORIES[id] }));
}

/** Every tag the apps have, by label. */
export function tagsIn(tools: readonly ShellTool[]): Tag[] {
	const found = new Map(tools.flatMap(tagsOf).map((tag) => [tag.id, tag]));
	return [...found.values()].sort((a, b) => (a.label < b.label ? -1 : 1));
}

export const isTagged = (tool: ShellTool, tag: string | undefined): boolean =>
	tag === undefined || tagsOf(tool).some(({ id }) => id === tag);

/**
 * How many words of the search a phrase takes from the word at `start`; 0 when it does not fit. The
 * last word of a search may still be being typed, so it also counts as the start of a word, and a
 * phrase may stop short after it.
 */
function fitPhrase(words: string[], start: number, phrase: Phrase): number {
	const taken = Math.min(phrase.words.length, words.length - start);
	for (let offset = 0; offset < taken; offset += 1) {
		const typed = words[start + offset] ?? "";
		const expected = phrase.words[offset] ?? "";
		if (near(typed, expected, allowance(expected))) continue;
		const last = start + offset === words.length - 1;
		if (!last || typed.length < SHORTEST_PREFIX || !expected.startsWith(typed)) return 0;
	}
	return taken;
}

/** For each word of a search, the topics it points to, by a term or a program's name. */
function topicsNamed(words: string[]): Set<string>[] {
	const topics = words.map(() => new Set<string>());
	for (const phrase of PHRASES) {
		for (const start of words.keys()) {
			const taken = fitPhrase(words, start, phrase);
			for (let offset = 0; offset < taken; offset += 1) topics[start + offset]?.add(phrase.topic);
		}
	}
	return topics;
}

export interface AppMatch {
	tool: ShellTool;
	/** True when the app matched through what it is about, not through its own text. */
	similar: boolean;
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
export function searchApps(tools: readonly ShellTool[], query: string): AppMatch[] {
	const typed = wordsOf(query);
	const meaningful = typed.filter((word) => !FILLER.has(word));
	const words = meaningful.length > 0 ? meaningful : typed;
	if (words.length === 0) return tools.map((tool) => ({ tool, similar: false }));
	const topics = topicsNamed(words);
	const scored = tools.flatMap((tool, order) => {
		const subject = subjectOf(tool);
		const scores = words.map((word, index) => wordScore(word, topics[index] ?? new Set(), subject));
		if (scores.includes(0)) return [];
		const score = scores.reduce((sum, each) => sum + each, 0);
		return [{ tool, similar: scores.includes(TOPIC), score, order }];
	});
	scored.sort(
		(a, b) => Number(a.similar) - Number(b.similar) || b.score - a.score || a.order - b.order,
	);
	return scored.map(({ tool, similar }) => ({ tool, similar }));
}
