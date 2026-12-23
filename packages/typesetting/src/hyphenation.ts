import type { Language } from "./languages.ts";

export { LANGUAGES, type Language } from "./languages.ts";

interface Patterns {
	readonly hyphenateSync: (text: string, options: { hyphenChar: string }) => string;
}

const PATTERNS: Record<Language, () => Promise<{ default: Patterns }>> = {
	"en-GB": () => import("hyphen/en-gb"),
	"en-US": () => import("hyphen/en-us"),
	"fr-FR": () => import("hyphen/fr"),
	"de-DE": () => import("hyphen/de"),
	"es-ES": () => import("hyphen/es"),
	"it-IT": () => import("hyphen/it"),
	"pt-BR": () => import("hyphen/pt"),
	"nl-NL": () => import("hyphen/nl"),
};

const BREAK = "\u0000";

/** Splits a word where its language lets a line end inside it: hyphenation into hy, phen, ation. */
export type Hyphenator = (word: string) => string[];

export async function openHyphenator(language: Language): Promise<Hyphenator> {
	const { default: patterns } = await PATTERNS[language]();
	return (word) => patterns.hyphenateSync(word, { hyphenChar: BREAK }).split(BREAK);
}
