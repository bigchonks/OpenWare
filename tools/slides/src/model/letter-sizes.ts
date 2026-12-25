/** What of its size superscript and subscript text keeps. */
const RAISED = 2 / 3;

/** What of its size a small letter keeps when it is drawn as a small capital. */
const SMALL_CAPITAL = 0.8;

/** Small letters with their accents, or whatever else lies between them. */
const STRETCHES = /(?:\p{Ll}\p{M}*)+|\P{Ll}+/gu;

/** Characters next to each other whose letters are drawn at one size, a `share` of the text's. */
interface LetterStretch {
	readonly text: string;
	readonly share: number;
}

/** What of its size text keeps for its offset from the line, a share of 1. */
export function offsetShare(offset: number): number {
	return offset === 0 ? 1 : RAISED;
}

/** Splits a text where small capitals start or end. Text without them is one stretch. */
export function letterStretches(text: string, caps: "none" | "small" | "all"): LetterStretch[] {
	if (caps !== "small") return [{ text, share: 1 }];
	const stretches = text.match(STRETCHES) ?? [];
	return stretches.map((stretch) => ({
		text: stretch,
		share: /^\p{Ll}/u.test(stretch) ? SMALL_CAPITAL : 1,
	}));
}
