/** What the Special menu puts in both boxes, with the code of each. */
const IN_BOTH = {
	"paragraph-mark": "^p",
	tab: "^t",
	line: "^l",
	column: "^n",
	page: "^m",
	"em-dash": "^+",
	"en-dash": "^=",
	space: "^s",
	hyphen: "^~",
	"optional-hyphen": "^-",
	caret: "^^",
	section: "^%",
	paragraph: "^v",
} as const;

/** What it puts in Find what alone. */
const IN_FIND = {
	"any-character": "^?",
	"any-digit": "^#",
	"any-letter": "^$",
	"white-space": "^w",
	footnote: "^f",
	endnote: "^e",
	field: "^d",
	graphic: "^g",
	comment: "^a",
	"section-break": "^b",
} as const;

/** What it puts in Replace with alone. */
const IN_REPLACE = { found: "^&", clipboard: "^c" } as const;

type SpecialName = keyof typeof IN_BOTH | keyof typeof IN_FIND | keyof typeof IN_REPLACE;

/** What the Special menu lists for a box: the name of each item and the code that it puts in. */
export function specialCodes(box: "find" | "replace"): [name: SpecialName, code: string][] {
	const own = box === "find" ? IN_FIND : IN_REPLACE;
	return Object.entries({ ...IN_BOTH, ...own }) as [SpecialName, string][];
}
