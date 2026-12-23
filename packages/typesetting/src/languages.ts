/** The languages with a spelling dictionary and hyphenation patterns, as BCP 47 tags. */
export const LANGUAGES = [
	"en-GB",
	"en-US",
	"fr-FR",
	"de-DE",
	"es-ES",
	"it-IT",
	"pt-BR",
	"nl-NL",
] as const;

export type Language = (typeof LANGUAGES)[number];
