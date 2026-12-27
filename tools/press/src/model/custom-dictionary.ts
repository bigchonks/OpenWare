import type { HeadlessPlatform } from "@openware/tool-sdk/headless";
import { createSignal } from "solid-js";
import { t } from "../text.ts";
import { setProblem } from "./document.ts";
import { plainWord } from "./words-to-check.ts";

/** Where the words are in the tool's scratch storage. */
const PATH = "custom-dictionary.json";

/** The most characters that a word has: a longer one is in no dictionary. */
const LONGEST_WORD = 100;

/** The scratch storage of this device, or undefined for a session that keeps nothing. */
let scratch: HeadlessPlatform["scratch"] | undefined;

/** The user's own words, each by what it is found by. */
type Dictionary = ReadonlyMap<string, string>;

const [customDictionary, setCustomDictionary] = createSignal<Dictionary>(new Map());

export { customDictionary };

/** What a word is found by: it is the same word with and without a capital first letter. */
function keyOf(word: string): string {
	return word.charAt(0).toLowerCase() + word.slice(1);
}

/** Whether the user has added a word, or one that differs in its first letter's case alone. */
export function isCustomWord(word: string): boolean {
	return customDictionary().has(keyOf(word));
}

/** The user's words in alphabetical order. */
export function customWords(): string[] {
	return [...customDictionary().values()].sort((one, other) => one.localeCompare(other));
}

/** Throws the problem with a text that cannot be a word of the dictionary. */
function checkWord(word: string): void {
	if (word === "" || /\s/.test(word)) throw new Error(t("problem.dictionary-word"));
	if (word.length > LONGEST_WORD) {
		throw new Error(t("problem.dictionary-long", { most: LONGEST_WORD }));
	}
}

function isWord(value: unknown): value is string {
	if (typeof value !== "string") return false;
	try {
		checkWord(value);
		return true;
	} catch {
		return false;
	}
}

/** The words that this device keeps: none where they cannot be read. */
async function readWords(): Promise<readonly string[]> {
	try {
		const data = await scratch?.read(PATH);
		const kept: unknown = data ? JSON.parse(new TextDecoder().decode(data)) : [];
		return Array.isArray(kept) ? kept.filter(isWord) : [];
	} catch {
		return [];
	}
}

/** Takes up the words that this device keeps. */
export async function loadCustomDictionary(platform: HeadlessPlatform | undefined): Promise<void> {
	scratch = platform?.scratch;
	const words = await readWords();
	setCustomDictionary(new Map(words.map((word) => [keyOf(word), word])));
}

/** Has the dictionary hold these words from now on, on this device in later sessions too. */
async function keepWords(words: Dictionary): Promise<void> {
	setCustomDictionary(words);
	const data = new TextEncoder().encode(JSON.stringify(customWords()));
	await scratch?.write(PATH, data).catch(() => setProblem(t("problem.dictionary-not-kept")));
}

/** The dictionary with a word more. Throws for one that cannot be a word or that is there already. */
function withWord(words: Dictionary, written: string): Dictionary {
	const word = plainWord(written);
	checkWord(word);
	if (words.has(keyOf(word))) throw new Error(t("problem.in-dictionary", { word }));
	return new Map([...words, [keyOf(word), word]]);
}

/** The dictionary with a word less. Throws for one that is not there. */
function withoutWord(words: Dictionary, written: string): Dictionary {
	const key = keyOf(plainWord(written));
	if (!words.has(key)) throw new Error(t("problem.not-in-dictionary", { word: written }));
	return new Map([...words].filter(([each]) => each !== key));
}

/** Adds a word, takes one out, or does both. Throws for a word that it cannot do that with, and changes nothing then. */
export async function changeCustomWords(change: {
	readonly add?: string | undefined;
	readonly delete?: string | undefined;
}): Promise<void> {
	const before = customDictionary();
	const added = change.add === undefined ? before : withWord(before, change.add);
	const after = change.delete === undefined ? added : withoutWord(added, change.delete);
	if (after !== before) await keepWords(after);
}
