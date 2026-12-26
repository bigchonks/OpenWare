import { t } from "../text.ts";
import { type StepMaker, WORD_ENDS, WORD_STARTS } from "./pattern-steps.ts";
import { isInLine } from "./search-codes.ts";
import {
	asFewAsFit,
	characterAt,
	type Repeats,
	repeated,
	type TextPattern,
} from "./text-pattern.ts";

/** The most groups that Replace with can name. */
const MOST_GROUPS = 9;

/** Finds how often what precedes it is repeated, such as {2}, {2,} or {2,3}. */
const COUNT = /\{(\d{1,3})(?:(,)(\d{0,3}))?\}/y;
/** Finds a code at a place. */
const CODE_HERE = /\^(?:u(\d{1,7})|(.))/suy;

/** The characters of a class: from the first to the last. */
type CharacterRange = readonly [first: string, last: string];

function invalid(): Error {
	return new Error(t("problem.wildcards"));
}

/** Reads text with wildcards from left to right into a pattern. */
class WildcardReader {
	private readonly text: string;
	private readonly maker: StepMaker;
	private at = 0;
	private groups = 0;

	constructor(text: string, maker: StepMaker) {
		this.text = text;
		this.maker = maker;
	}

	/** Reads all of the text. */
	all(): TextPattern {
		const pattern = this.sequence();
		if (this.at < this.text.length) throw invalid();
		return pattern;
	}

	/** Reads as far as the end of the group that it is in, or of the text. */
	private sequence(): TextPattern {
		const parts: TextPattern[] = [];
		while (this.at < this.text.length && this.text[this.at] !== ")") {
			const repeats = this.repeats();
			if (repeats === undefined) {
				parts.push(this.part());
				continue;
			}
			const before = parts.pop();
			if (before === undefined) throw invalid();
			parts.push(repeated(before, repeats));
		}
		return parts.flat();
	}

	/** Reads how often what precedes is found, or nothing where the text does not tell that here. */
	private repeats(): Repeats | undefined {
		if (this.text[this.at] === "@") {
			this.at += 1;
			return { least: 1, most: undefined };
		}
		const count = this.take(COUNT);
		if (count === undefined) return undefined;
		const [, written, comma, limit = ""] = count;
		const least = Number(written);
		const most = comma === undefined ? least : Number(limit);
		if (comma !== undefined && limit === "") return { least, most: undefined };
		if (most < Math.max(1, least)) throw invalid();
		return { least, most };
	}

	/** What an expression finds at the place read, which goes on after it. */
	private take(expression: RegExp): RegExpExecArray | undefined {
		expression.lastIndex = this.at;
		const found = expression.exec(this.text);
		if (found === null) return undefined;
		this.at += found[0].length;
		return found;
	}

	/** Reads one character. */
	private sign(): string {
		const sign = characterAt(this.text, this.at);
		if (sign === "") throw invalid();
		this.at += sign.length;
		return sign;
	}

	/** Reads one wildcard, code or character. */
	private part(): TextPattern {
		const code = this.take(CODE_HERE);
		if (code !== undefined) {
			const [written, number, sign] = code;
			return this.maker.code(number, sign) ?? this.maker.text(written);
		}
		const sign = this.sign();
		switch (sign) {
			case "?":
				return this.maker.any(isInLine);
			case "*":
				return asFewAsFit(this.maker.any(isInLine));
			case "<":
				return [WORD_STARTS];
			case ">":
				return [WORD_ENDS];
			case "(":
				return this.group();
			case "[":
				return this.maker.any(this.characters());
			default:
				return this.literal(sign);
		}
	}

	/** A sign that stands for itself, as every one does after a backslash. */
	private literal(sign: string): TextPattern {
		if (sign === "\\") return this.maker.character(this.sign());
		if ("]{}".includes(sign)) throw invalid();
		return this.maker.character(sign);
	}

	/** Reads a group after its opening bracket. */
	private group(): TextPattern {
		const slot = this.groups * 2;
		this.groups += 1;
		if (this.groups > MOST_GROUPS) throw invalid();
		const inside = this.sequence();
		if (inside.length === 0 || this.sign() !== ")") throw invalid();
		return [{ kind: "edge", slot }, ...inside, { kind: "edge", slot: slot + 1 }];
	}

	/** Reads a class after its opening bracket: whether a character is one of it. A class of all others takes no paragraph's mark. */
	private characters(): (character: string) => boolean {
		const isOther = this.text[this.at] === "!";
		if (isOther) this.at += 1;
		const ranges: CharacterRange[] = [];
		while (this.text[this.at] !== "]") ranges.push(this.range());
		this.at += 1;
		if (ranges.length === 0) throw invalid();
		const isIn = (character: string) =>
			ranges.some(
				([first, last]) => compare(first, character) <= 0 && compare(character, last) <= 0,
			);
		return isOther ? (character) => isInLine(character) && !isIn(character) : isIn;
	}

	/** Reads one character of a class, or the first and the last of several with a hyphen between them. */
	private range(): CharacterRange {
		const first = this.member();
		const isSeveral = this.text[this.at] === "-" && this.text[this.at + 1] !== "]";
		if (!isSeveral) return [first, first];
		this.at += 1;
		const last = this.member();
		if (compare(first, last) > 0) throw invalid();
		return [first, last];
	}

	private member(): string {
		const sign = this.sign();
		return sign === "\\" ? this.sign() : sign;
	}
}

function compare(one: string, other: string): number {
	return (one.codePointAt(0) ?? 0) - (other.codePointAt(0) ?? 0);
}

/** The pattern of text with wildcards. Throws a problem where they make none. */
export function wildcardPattern(text: string, maker: StepMaker): TextPattern {
	return new WildcardReader(text, maker).all();
}
