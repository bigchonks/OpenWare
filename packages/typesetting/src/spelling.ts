import { Hunspell } from "hunspell-wasm";
import engineModule from "hunspell-wasm/wasm/hunspell.js";
import type { Language } from "./languages.ts";
import { readFile } from "./read-file.ts";

export { LANGUAGES, type Language } from "./languages.ts";

interface DictionaryFiles {
	readonly affixes: URL;
	readonly words: URL;
}

/** The package's types leave out the settings its module takes. */
const createModule: (settings: { wasmBinary: Uint8Array }) => Promise<unknown> = engineModule;

const ENGINE = new URL("../node_modules/hunspell-wasm/wasm/hunspell.wasm", import.meta.url);

const DICTIONARIES: Record<Language, DictionaryFiles> = {
	"en-GB": {
		affixes: new URL("../node_modules/dictionary-en-gb/index.aff", import.meta.url),
		words: new URL("../node_modules/dictionary-en-gb/index.dic", import.meta.url),
	},
	"en-US": {
		affixes: new URL("../node_modules/dictionary-en/index.aff", import.meta.url),
		words: new URL("../node_modules/dictionary-en/index.dic", import.meta.url),
	},
	"fr-FR": {
		affixes: new URL("../node_modules/dictionary-fr/index.aff", import.meta.url),
		words: new URL("../node_modules/dictionary-fr/index.dic", import.meta.url),
	},
	"de-DE": {
		affixes: new URL("../node_modules/dictionary-de/index.aff", import.meta.url),
		words: new URL("../node_modules/dictionary-de/index.dic", import.meta.url),
	},
	"es-ES": {
		affixes: new URL("../node_modules/dictionary-es/index.aff", import.meta.url),
		words: new URL("../node_modules/dictionary-es/index.dic", import.meta.url),
	},
	"it-IT": {
		affixes: new URL("../node_modules/dictionary-it/index.aff", import.meta.url),
		words: new URL("../node_modules/dictionary-it/index.dic", import.meta.url),
	},
	"pt-BR": {
		affixes: new URL("../node_modules/dictionary-pt/index.aff", import.meta.url),
		words: new URL("../node_modules/dictionary-pt/index.dic", import.meta.url),
	},
	"nl-NL": {
		affixes: new URL("../node_modules/dictionary-nl/index.aff", import.meta.url),
		words: new URL("../node_modules/dictionary-nl/index.dic", import.meta.url),
	},
};

export interface SpellingDictionary {
	isCorrect(word: string): boolean;
	/** Replacements for a misspelt word, the likeliest first. */
	suggest(word: string): string[];
	/** Counts a word as correct until the dictionary is closed, as a custom dictionary's words are. */
	add(word: string): void;
	/** Frees the dictionary's memory. */
	close(): void;
}

/** Opens a language's dictionary, which takes up to about a second. Keep it open while it is needed. */
export async function openDictionary(language: Language): Promise<SpellingDictionary> {
	const files = DICTIONARIES[language];
	const [wasmBinary, affixes, words] = await Promise.all([
		readFile(ENGINE),
		readFile(files.affixes),
		readFile(files.words),
	]);
	const text = new TextDecoder();
	const engine = await createModule({ wasmBinary });
	const hunspell = new Hunspell(engine, text.decode(affixes), text.decode(words));
	return {
		isCorrect: (word) => hunspell.testSpelling(word),
		suggest: (word) => hunspell.getSpellingSuggestions(word),
		add: (word) => hunspell.addWord(word),
		close: () => hunspell.dispose(),
	};
}
