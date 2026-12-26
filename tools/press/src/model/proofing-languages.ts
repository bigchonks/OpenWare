/** The languages that text can be marked with, by the names that commands take. */
const TAGS = {
	"English (United Kingdom)": "en-GB",
	"English (United States)": "en-US",
	French: "fr-FR",
	German: "de-DE",
	Spanish: "es-ES",
	Italian: "it-IT",
	"Portuguese (Brazil)": "pt-BR",
	Dutch: "nl-NL",
	Arabic: "ar-SA",
	"Chinese (Simplified)": "zh-CN",
	"Chinese (Traditional)": "zh-TW",
	Czech: "cs-CZ",
	Danish: "da-DK",
	Finnish: "fi-FI",
	Greek: "el-GR",
	Hebrew: "he-IL",
	Hindi: "hi-IN",
	Hungarian: "hu-HU",
	Indonesian: "id-ID",
	Japanese: "ja-JP",
	Korean: "ko-KR",
	"Norwegian Bokmål": "nb-NO",
	Polish: "pl-PL",
	"Portuguese (Portugal)": "pt-PT",
	Romanian: "ro-RO",
	Russian: "ru-RU",
	Swedish: "sv-SE",
	Thai: "th-TH",
	Turkish: "tr-TR",
	Ukrainian: "uk-UA",
	Vietnamese: "vi-VN",
} as const;

export type LanguageName = keyof typeof TAGS;

export const LANGUAGE_NAMES = Object.keys(TAGS) as LanguageName[];

/** The language with a name, or undefined for one that is not listed. */
export function languageNamed(name: string): LanguageName | undefined {
	return LANGUAGE_NAMES.find((each) => each === name);
}

export function languageTag(name: LanguageName): string {
	return TAGS[name];
}

/** The name of the language that text is marked with, such as French for fr-FR or fr, or undefined for one that is not listed. */
export function languageOfTag(tag: string): LanguageName | undefined {
	const small = tag.toLowerCase();
	return (
		LANGUAGE_NAMES.find((name) => TAGS[name].toLowerCase() === small) ??
		LANGUAGE_NAMES.find((name) => TAGS[name].split("-")[0] === small)
	);
}
