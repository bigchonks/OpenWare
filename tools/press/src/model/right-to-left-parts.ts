// Which parts of a right-to-left paragraph's text run from left to right, as the Unicode
// bidirectional algorithm has them: a number, and words of a left-to-right script with what stands
// between them. Each character is given a kind, one letter of a string, and the rules change those:
// L left-to-right, R right-to-left, D a digit, C what may part digits, E what may stand beside a
// number, S a tab or break, and N the rest.

const RIGHT_TO_LEFT = /[\p{sc=Hebr}\p{sc=Arab}\p{sc=Syrc}\p{sc=Thaa}\p{sc=Nkoo}\p{sc=Adlm}\u200F]/u;
const DIGIT = /[0-9\u0660-\u0669\u06F0-\u06F9]/;
const LETTER = /[\p{L}\p{Nl}\p{Nd}\u200E]/u;
const MARK = /\p{M}/u;

const PARTS_DIGITS = "+-,./:\u00A0";
const BESIDE_NUMBERS = /[#%\u00B0\u2030\p{Sc}]/u;
const BREAKS = "\t\v\f";

const BRACKETS: Readonly<Record<string, string>> = { "(": ")", "[": "]", "{": "}" };

function kindOf(character: string): string {
	if (BREAKS.includes(character)) return "S";
	if (DIGIT.test(character)) return "D";
	if (PARTS_DIGITS.includes(character)) return "C";
	if (BESIDE_NUMBERS.test(character)) return "E";
	if (RIGHT_TO_LEFT.test(character)) return "R";
	return LETTER.test(character) ? "L" : "N";
}

/** The kind of each UTF-16 unit of a text. A mark is of the kind of the character that it stands on. */
function kindsOf(text: string): string {
	let kinds = "";
	for (const character of text) {
		const kind = MARK.test(character) ? (kinds.at(-1) ?? "N") : kindOf(character);
		kinds += kind.repeat(character.length);
	}
	return kinds;
}

/** Kinds with each number whole, and as part of left-to-right text where it follows that. */
function withNumbers(kinds: string): string {
	return kinds
		.replace(/DC(?=D)/g, "DD")
		.replace(/E+(?=D)|DE+/g, (part) => "D".repeat(part.length))
		.replace(/L[^R]*/g, (part) => part.replaceAll("D", "L"));
}

/** The pairs of brackets in a text, by where each opens and closes. */
function bracketPairs(text: string): [number, number][] {
	const open: { readonly at: number; readonly end: string }[] = [];
	const pairs: [number, number][] = [];
	for (const [at, character] of text.split("").entries()) {
		const end = BRACKETS[character];
		if (end !== undefined) open.push({ at, end });
		const opened = open.findLastIndex((each) => each.end === character);
		const pair = open[opened];
		if (pair === undefined) continue;
		pairs.push([pair.at, at]);
		open.length = opened;
	}
	return pairs.sort(([one], [other]) => one - other);
}

/** Kinds with brackets round left-to-right text that follows such text as part of it, so that both show on their sides. */
function withBrackets(kinds: string, text: string): string {
	const changed = kinds.split("");
	for (const [from, to] of bracketPairs(text)) {
		const inside = changed.slice(from + 1, to);
		const before = changed.slice(0, from).findLast((kind) => "LRD".includes(kind));
		const isPart = inside.includes("L") && !inside.some((kind) => "RD".includes(kind));
		if (!isPart || before !== "L") continue;
		changed[from] = "L";
		changed[to] = "L";
	}
	return changed.join("");
}

/** Whether each UTF-16 unit of the text of a right-to-left paragraph runs from right to left. */
export function rightToLeftParts(text: string): boolean[] {
	const kinds = withBrackets(withNumbers(kindsOf(text)), text).replace(/L[NCES]+(?=L)/g, (part) =>
		"L".repeat(part.length),
	);
	const isLeftToRight = kinds.split("").map((kind) => kind === "L" || kind === "D");
	// Tabs and breaks, and the spaces before them, always follow the paragraph.
	for (const { 0: part, index } of text.matchAll(/ *[\t\v\f]/g)) {
		isLeftToRight.fill(false, index, index + part.length);
	}
	return isLeftToRight.map((each) => !each);
}

/** The parts of a text that each run in one direction, in the order that they stand in from the right edge. */
export function partsFromRight(text: string): { text: string; isRightToLeft: boolean }[] {
	const parts: { text: string; isRightToLeft: boolean }[] = [];
	const turned = rightToLeftParts(text);
	for (const [at, isRightToLeft] of turned.entries()) {
		const last = parts.at(-1);
		if (last?.isRightToLeft === isRightToLeft) last.text += text.charAt(at);
		else parts.push({ text: text.charAt(at), isRightToLeft });
	}
	return parts;
}
