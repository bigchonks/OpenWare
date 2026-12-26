import { t } from "../text.ts";

/** What a search finds that no character of the text stands for. */
export type SearchedItem = "field" | "comment";

/** The text that a pattern is looked for in. */
export interface SearchedText {
	readonly text: string;
	/** Where the item of a kind that starts at an offset ends, or undefined where none starts there. */
	itemEnd(item: SearchedItem, at: number): number | undefined;
}

/** One step of a pattern. The steps are followed in their order, but where one goes elsewhere. */
export type PatternStep =
	/** Passes one character. */
	| { readonly kind: "character"; readonly fits: (character: string) => boolean }
	/** Passes nothing, where the place is right. */
	| { readonly kind: "place"; readonly fits: (text: string, at: number) => boolean }
	/** Passes all of an item. */
	| { readonly kind: "item"; readonly item: SearchedItem }
	/** Notes the place as an edge of a group: that of group n is 2n where it starts and 2n + 1 where it ends. */
	| { readonly kind: "edge"; readonly slot: number }
	/** Goes so many steps on, or back. */
	| { readonly kind: "go"; readonly by: number }
	/** Goes so many steps on, or back, the first way before the second. */
	| { readonly kind: "fork"; readonly ways: readonly [number, number] };

export type TextPattern = readonly PatternStep[];

/** What a pattern found. */
export interface FoundText {
	readonly start: number;
	readonly end: number;
	/** The text of each group in the pattern. */
	readonly groups: readonly string[];
}

/** How often something is repeated, without an end where `most` is undefined. */
export interface Repeats {
	readonly least: number;
	readonly most: number | undefined;
}

/** The most steps of a pattern. */
const MOST_STEPS = 5000;
/** The most steps that are followed to find one match, which takes a second or so. */
const MOST_WORK = 20_000_000;

// Making patterns

/** Something repeated as often as it can be, from no time on. */
function anyTimes(steps: TextPattern): TextPattern {
	const { length } = steps;
	return [{ kind: "fork", ways: [1, length + 2] }, ...steps, { kind: "go", by: -(length + 1) }];
}

/** Something repeated no more often than it has to be, from no time on. */
export function asFewAsFit(steps: TextPattern): TextPattern {
	const { length } = steps;
	return [{ kind: "fork", ways: [length + 2, 1] }, ...steps, { kind: "go", by: -(length + 1) }];
}

/** Something that may be left out. */
function optional(steps: TextPattern): TextPattern {
	return [{ kind: "fork", ways: [1, steps.length + 1] }, ...steps];
}

function times(steps: TextPattern, count: number): PatternStep[] {
	return Array.from({ length: count }, () => steps).flat();
}

/** Something repeated as often as the numbers allow. Throws a problem where that makes too long a pattern. */
export function repeated(steps: TextPattern, { least, most }: Repeats): TextPattern {
	const copies = most ?? least + 1;
	if ((steps.length + 1) * copies > MOST_STEPS) throw new Error(t("problem.search-complex"));
	const rest = most === undefined ? anyTimes(steps) : times(optional(steps), most - least);
	return [...times(steps, least), ...rest];
}

// Following patterns

/** The last character that takes one unit of text; those after it take two. */
const LAST_OF_ONE_UNIT = 0xffff;

/** How far a pattern is followed. */
interface Position {
	readonly step: number;
	readonly at: number;
	readonly edges: readonly number[];
}

/** The character at a place in a text, or "" at its end. */
export function characterAt(text: string, at: number): string {
	const isPair = (text.codePointAt(at) ?? 0) > LAST_OF_ONE_UNIT;
	return text.slice(at, at + (isPair ? 2 : 1));
}

/** Where a step that passes text goes on from a place, or undefined where the text does not fit it. */
function passed(
	step: Exclude<PatternStep, { kind: "edge" | "go" | "fork" }>,
	{ text, itemEnd }: SearchedText,
	at: number,
): number | undefined {
	if (step.kind === "item") return itemEnd(step.item, at);
	if (step.kind === "place") return step.fits(text, at) ? at : undefined;
	const character = characterAt(text, at);
	return character !== "" && step.fits(character) ? at + character.length : undefined;
}

/** The positions that a step leads to, the one to try first last. */
function nextPositions(step: PatternStep, position: Position, source: SearchedText): Position[] {
	const { step: number, at, edges } = position;
	switch (step.kind) {
		case "go":
			return [{ ...position, step: number + step.by }];
		case "fork":
			return [...step.ways].reverse().map((by) => ({ ...position, step: number + by }));
		case "edge":
			return [{ step: number + 1, at, edges: edges.with(step.slot, at) }];
		default: {
			const end = passed(step, source, at);
			return end === undefined ? [] : [{ step: number + 1, at: end, edges }];
		}
	}
}

/** Follows one pattern through a text from many places. A fork that led nowhere from a place once does so whichever way it is reached, so none is tried twice, and the work grows with the text and not with the ways through it. */
class Follower {
	private readonly pattern: TextPattern;
	private readonly source: SearchedText;
	private readonly noEdges: readonly number[];
	private tried = new Set<number>();
	private work = 0;

	constructor(pattern: TextPattern, source: SearchedText) {
		this.pattern = pattern;
		this.source = source;
		const slots = pattern.flatMap((step) => (step.kind === "edge" ? [step.slot] : []));
		this.noEdges = new Array<number>(Math.max(-1, ...slots) + 1).fill(0);
	}

	/** What the pattern finds that starts at a place. An empty text is no find. */
	from(start: number): FoundText | undefined {
		const waiting: Position[] = [{ step: 0, at: start, edges: this.noEdges }];
		for (let position = waiting.pop(); position !== undefined; position = waiting.pop()) {
			const step = this.pattern[position.step];
			if (step === undefined && position.at > start) return this.found(start, position);
			if (step === undefined || this.isTried(step, position)) continue;
			waiting.push(...nextPositions(step, position, this.source));
		}
		return undefined;
	}

	private isTried({ kind }: PatternStep, { step, at }: Position): boolean {
		this.work += 1;
		if (this.work > MOST_WORK) throw new Error(t("problem.search-complex"));
		if (kind !== "fork") return false;
		const key = at * this.pattern.length + step;
		const isKnown = this.tried.has(key);
		this.tried.add(key);
		return isKnown;
	}

	private found(start: number, { at: end, edges }: Position): FoundText {
		const { text } = this.source;
		const groups = edges.flatMap((edge, slot) =>
			slot % 2 === 0 ? [text.slice(edge, edges[slot + 1])] : [],
		);
		return { start, end, groups };
	}
}

/** The first text that a pattern finds from an offset on. */
export function findText(
	pattern: TextPattern,
	source: SearchedText,
	from: number,
): FoundText | undefined {
	const follower = new Follower(pattern, source);
	const [first] = pattern;
	const { text } = source;
	let at = from;
	while (at < text.length) {
		const character = characterAt(text, at);
		const canStart = first?.kind !== "character" || first.fits(character);
		const found = canStart ? follower.from(at) : undefined;
		if (found !== undefined) return found;
		at += character.length;
	}
	return undefined;
}
