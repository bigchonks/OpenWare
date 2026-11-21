import { createSignal } from "solid-js";
import list from "./languages.json" with { type: "json" };

// A tool's text in the person's language (docs/languages.md). A tool keeps one catalog for each of
// the suite's languages in its `locales` folder: `en.json` is the source, which the tool imports,
// and the others are fetched when the shell names one. `createText` gives the tool the function its
// interface calls for every word it shows.

export interface Language {
	/** The language's tag, such as `pt-BR`, which also names its catalog file. */
	code: string;
	/** The language's name in the language itself. */
	name: string;
	/** Its name in English. */
	english: string;
	/** The script it is written in, such as `latin` or `han`. */
	script: string;
	direction: "ltr" | "rtl";
}

/** The language every tool is written in, which the specs name controls in. */
export const SOURCE: string = list.source;

/** A language no catalog is written for: the source text with its letters accented and in
 * brackets, such as `[Öƥéñ]` for Open. Text that does not change in it was not taken from the
 * catalog, which is how the interface check tells. */
export const PSEUDO: string = list.pseudo;

/** The suite's languages, the source first. */
export const LANGUAGES: readonly Language[] = list.languages.map((each) => ({
	code: each.code,
	name: each.name,
	english: each.english,
	script: each.script,
	direction: "direction" in each && each.direction === "rtl" ? "rtl" : "ltr",
}));

/** What a text's `{name}` places are filled with. A text with plural forms picks its form by
 * `count`. */
export type Values = Readonly<Record<string, string | number>>;

/** A text's plural forms, by the categories of its language: every language has `other`. */
export type Forms = Readonly<Partial<Record<Intl.LDMLPluralRule, string>>>;

/** One language's texts by key. */
export type Catalog = Readonly<Record<string, string | Forms>>;

/** Fetches the catalog of a language other than the source. */
export type Loader = (code: string) => Promise<Catalog>;

interface Shown {
	code: string;
	/** The language's catalog; null for the source and the pseudo-language, which need none. */
	catalog: Catalog | null;
}

const [shown, setShown] = createSignal<Shown>({ code: SOURCE, catalog: null });
let wanted = SOURCE;

/** The language the tool is shown in. Reading it inside a component follows changes. */
export function language(): string {
	return shown().code;
}

/** Whether `code` is one of the suite's languages, or the pseudo-language. */
export function isLanguage(code: string): boolean {
	return code === PSEUDO || LANGUAGES.some((each) => each.code === code);
}

/** The direction the shown language is written in. */
export function direction(): "ltr" | "rtl" {
	return LANGUAGES.find((each) => each.code === language())?.direction ?? "ltr";
}

/**
 * Shows the tool in `code`, once `load` has fetched its catalog. `connect` calls this with the
 * shell's language, so a tool does not. A language whose catalog cannot be fetched leaves the tool
 * in the language it was in, and the promise rejects.
 */
export async function setLanguage(code: string, load: Loader): Promise<void> {
	if (!isLanguage(code)) throw new Error(`${code} is not one of the suite's languages`);
	wanted = code;
	const catalog = code === SOURCE || code === PSEUDO ? null : await load(code);
	// A later call that settled first has the last word.
	if (wanted === code) setShown({ code, catalog });
}

const PLACE = /\{(\w+)\}/g;
const PLAIN = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";
const ACCENTED = "ÅƁÇÐÉƑĜĤÎĴĶĻṀÑÖÞǪŔŠŢÛṼŴẊÝŽåƀçðéƒĝĥîĵķļɱñöþǫŕšţûṽŵẋýž";

/** `text` as the pseudo-language shows it: letters accented, places kept, in brackets. */
export function pseudo(text: string): string {
	const parts = text.split(/(\{\w+\})/);
	const accented = parts.map((part, index) =>
		index % 2 === 1
			? part
			: [...part].map((letter) => ACCENTED[PLAIN.indexOf(letter)] ?? letter).join(""),
	);
	return `[${accented.join("")}]`;
}

function fill(template: string, values: Values | undefined): string {
	return template.replace(PLACE, (place, name: string) => {
		const value = values?.[name];
		return value === undefined ? place : String(value);
	});
}

/** The form of `entry` for `values.count` in the language `code`. */
function form(
	entry: string | Forms | undefined,
	code: string,
	values: Values | undefined,
): string | undefined {
	if (entry === undefined || typeof entry === "string") return entry;
	const count = values?.count;
	const category = typeof count === "number" ? new Intl.PluralRules(code).select(count) : "other";
	return entry[category] ?? entry.other;
}

/**
 * The function a tool shows its text with, given the tool's source catalog (`locales/en.json`):
 * `t("edit.undo")`, or `t("tracks.count", { count: 3 })` for a text with places. It gives the text
 * in the shown language, or the source's where that language's catalog has no such key, and inside
 * a component it follows a change of language.
 */
export function createText<Source extends Catalog>(
	source: Source,
): (key: keyof Source & string, values?: Values) => string {
	return (key, values) => {
		const { code, catalog } = shown();
		const own = form(catalog?.[key], code, values);
		const template = own ?? form(source[key], SOURCE, values) ?? key;
		return fill(code === PSEUDO ? pseudo(template) : template, values);
	};
}
