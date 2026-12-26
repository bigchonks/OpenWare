/** A character that is inserted by its name. */
interface SpecialCharacter {
	readonly character: string;
	/** The key that types it. */
	readonly shortcut?: string;
}

/** The special characters by the names insert.special-character takes, in the order of the dialog's list. */
const CHARACTERS = {
	"Em Dash": { character: "—" },
	"En Dash": { character: "–" },
	"Nonbreaking Hyphen": { character: "\u2011" },
	"Optional Hyphen": { character: "\u00AD" },
	"Em Space": { character: "\u2003" },
	"En Space": { character: "\u2002" },
	"1/4 Em Space": { character: "\u2005" },
	"Nonbreaking Space": { character: "\u00A0", shortcut: "Ctrl+Shift+Space" },
	Copyright: { character: "©" },
	Registered: { character: "®", shortcut: "Ctrl+Alt+R" },
	Trademark: { character: "™", shortcut: "Ctrl+Alt+T" },
	Section: { character: "§" },
	Paragraph: { character: "¶" },
	Ellipsis: { character: "…", shortcut: "Ctrl+Alt+." },
	"Single Opening Quote": { character: "‘" },
	"Single Closing Quote": { character: "’" },
	"Double Opening Quote": { character: "“" },
	"Double Closing Quote": { character: "”" },
	"No-Width Optional Break": { character: "\u200B" },
	"No-Width Non Break": { character: "\u2060" },
} as const satisfies Readonly<Record<string, SpecialCharacter>>;

export type SpecialName = keyof typeof CHARACTERS;

/** The special characters, each with its name. */
export function specialCharacters(): (SpecialCharacter & { readonly name: SpecialName })[] {
	const names = Object.keys(CHARACTERS) as SpecialName[];
	return names.map((name) => ({ name, ...CHARACTERS[name] }));
}
