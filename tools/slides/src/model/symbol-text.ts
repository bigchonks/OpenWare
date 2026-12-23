/** Where files may put the characters of a symbol font: from here on, instead of from 0. */
const PRIVATE_USE = 0xf000;

/** The Unicode characters that look like those of Wingdings, which Openware has not, by their codes. */
const WINGDINGS: ReadonlyMap<number, string> = new Map([
	[0x4a, "☺"],
	[0x6c, "●"],
	[0x6d, "❍"],
	[0x6e, "■"],
	[0x6f, "□"],
	[0x71, "❑"],
	[0x72, "❒"],
	[0x73, "⬧"],
	[0x74, "⧫"],
	[0x75, "◆"],
	[0x76, "❖"],
	[0x77, "⬥"],
	[0x9f, "•"],
	[0xa1, "○"],
	[0xa7, "▪"],
	[0xa8, "◻"],
	[0xab, "★"],
	[0xd8, "➢"],
	[0xe0, "→"],
	[0xe8, "➔"],
	[0xf0, "⇨"],
	[0xfb, "✗"],
	[0xfc, "✓"],
	[0xfd, "☒"],
	[0xfe, "☑"],
]);

/** What a bullet's character in the font `font` looks like, in Unicode; a character of any other font is itself. */
export function symbolText(character: string, font: string | null): string {
	if (font?.toLowerCase() !== "wingdings") return character;
	const code = character.codePointAt(0) ?? 0;
	return WINGDINGS.get(code >= PRIVATE_USE ? code - PRIVATE_USE : code) ?? character;
}
