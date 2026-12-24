import {
	LANGUAGES,
	type Language,
	openDictionary,
	type SpellingDictionary,
} from "@openware/typesetting/spelling";
import { createSignal } from "solid-js";

/** A language's dictionary, which remembers what it was asked. */
export interface Dictionary {
	isCorrect(word: string): boolean;
	/** Up to five words to put in a misspelt one's place, the likeliest first. */
	suggestions(word: string): readonly string[];
}

const MOST_SUGGESTIONS = 5;

/** The longest word that is looked up: no longer one is in a dictionary. */
const LONGEST_WORD = 100;

/** The dictionaries opened so far, null for one that cannot be. */
const opened = new Map<Language, Dictionary | null>();
const opening = new Map<Language, Promise<void>>();
const wanted = new Set<Language>();

const [version, setVersion] = createSignal(0);

/** Changes each time a dictionary is opened, so that what was read without it is checked then. */
export { version as dictionaryVersion };

/** The dictionary's language for a tag such as en-GB, or for a language alone such as fr, or undefined for text that is not checked. */
export function checkedLanguage(tag: string): Language | undefined {
	const small = tag.toLowerCase();
	return (
		LANGUAGES.find((language) => language.toLowerCase() === small) ??
		LANGUAGES.find((language) => language.split("-")[0] === small)
	);
}

function remembering(dictionary: SpellingDictionary): Dictionary {
	const correct = new Map<string, boolean>();
	const suggested = new Map<string, readonly string[]>();
	return {
		isCorrect(word) {
			if (word.length > LONGEST_WORD) return false;
			const known = correct.get(word) ?? dictionary.isCorrect(word);
			correct.set(word, known);
			return known;
		},
		suggestions(word) {
			if (word.length > LONGEST_WORD) return [];
			const known = suggested.get(word) ?? dictionary.suggest(word).slice(0, MOST_SUGGESTIONS);
			suggested.set(word, known);
			return known;
		},
	};
}

/** A language's dictionary: null when it cannot be opened, and undefined until loadWantedDictionaries has opened it. */
export function dictionaryOf(language: Language): Dictionary | null | undefined {
	const dictionary = opened.get(language);
	if (dictionary === undefined) wanted.add(language);
	return dictionary;
}

/** Whether a dictionary that text needs cannot be opened, so that errors in that text are not found. */
export function lacksDictionary(): boolean {
	version();
	return [...opened.values()].includes(null);
}

async function open(language: Language): Promise<void> {
	try {
		opened.set(language, remembering(await openDictionary(language)));
	} catch {
		opened.set(language, null);
	}
	setVersion((before) => before + 1);
}

/** Opens the dictionaries that text was read without. */
export async function loadWantedDictionaries(): Promise<void> {
	const missing = [...wanted];
	wanted.clear();
	await Promise.all(
		missing.map((language) => {
			const under = opening.get(language) ?? open(language);
			opening.set(language, under);
			return under;
		}),
	);
}
