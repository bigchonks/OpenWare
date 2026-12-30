// What changed between two states of a document, so a save sends that and not the whole. The shell
// finds the edits and the accounts service makes them, both with this file.

export type Json = null | boolean | number | string | Json[] | { [key: string]: Json };
type JsonObject = { [key: string]: Json };

/** One change to the value found by following `at` from the top. It has one of the three others. */
export interface Edit {
	at: (string | number)[];
	/** The value that takes its place, or that a new key gets. */
	set?: Json;
	/** Part of a string: `insert` in place of the `remove` characters from `from` on. */
	text?: { from: number; remove: number; insert: string };
	/** The keys an object has afterwards, in their order. */
	keys?: string[];
}

/** An edit that does not fit the state it is made to. */
export class EditError extends Error {}

const isObject = (value: Json | undefined): value is JsonObject =>
	typeof value === "object" && value !== null && !Array.isArray(value);

const own = (value: JsonObject, key: string): Json | undefined =>
	Object.hasOwn(value, key) ? value[key] : undefined;

/** Strings shorter than this are sent whole. */
const SHORT = 64;

function textEdit(before: string, after: string): Edit["text"] {
	const shorter = Math.min(before.length, after.length);
	let from = 0;
	while (from < shorter && before[from] === after[from]) from += 1;
	let same = 0;
	while (same < shorter - from && before.at(-1 - same) === after.at(-1 - same)) same += 1;
	return {
		from,
		remove: before.length - from - same,
		insert: after.slice(from, after.length - same),
	};
}

const sameKeys = (a: readonly string[], b: readonly string[]) =>
	a.length === b.length && a.every((key, index) => key === b[index]);

function* objectEdits(before: JsonObject, after: JsonObject, at: Edit["at"]): Generator<Edit> {
	const wanted = Object.keys(after);
	for (const key of wanted) {
		const old = own(before, key);
		const next = after[key] as Json;
		if (old === undefined) yield { at: [...at, key], set: next };
		else yield* edits(old, next, [...at, key]);
	}
	const held = Object.keys(before);
	const added = wanted.filter((key) => !Object.hasOwn(before, key));
	if (!sameKeys([...held, ...added], wanted)) yield { at, keys: wanted };
}

function* edits(before: Json, after: Json, at: Edit["at"]): Generator<Edit> {
	if (before === after) return;
	if (isObject(before) && isObject(after)) {
		yield* objectEdits(before, after, at);
	} else if (Array.isArray(before) && Array.isArray(after) && before.length === after.length) {
		for (const [index, next] of after.entries())
			yield* edits(before[index] as Json, next, [...at, index]);
	} else if (typeof before === "string" && typeof after === "string" && after.length >= SHORT) {
		yield { at, text: textEdit(before, after) as NonNullable<Edit["text"]> };
	} else {
		yield { at, set: after };
	}
}

/** The edits that make `after` of `before`. */
export const editsBetween = (before: Json, after: Json): Edit[] => [...edits(before, after, [])];

function edited(value: Json, edit: Edit): Json {
	if (edit.text !== undefined) {
		const { from, remove, insert } = edit.text;
		if (typeof value !== "string" || from + remove > value.length)
			throw new EditError("There is no such text");
		return value.slice(0, from) + insert + value.slice(from + remove);
	}
	if (edit.keys !== undefined) {
		if (!isObject(value)) throw new EditError("There is no such object");
		return Object.fromEntries(
			edit.keys.map((key) => {
				if (!Object.hasOwn(value, key)) throw new EditError(`There is no ${key}`);
				return [key, value[key] as Json];
			}),
		);
	}
	return edit.set as Json;
}

function changed(value: Json, edit: Edit, depth: number): Json {
	const step = edit.at[depth];
	if (step === undefined) return edited(value, edit);
	if (Array.isArray(value) && typeof step === "number" && step < value.length)
		return value.with(step, changed(value[step] as Json, edit, depth + 1));
	if (!isObject(value) || typeof step !== "string") throw new EditError("There is no such place");
	const old = own(value, step);
	if (old !== undefined) return { ...value, [step]: changed(old, edit, depth + 1) };
	if (edit.set === undefined || depth !== edit.at.length - 1)
		throw new EditError(`There is no ${step}`);
	return { ...value, [step]: edit.set };
}

/** The state after the edits. The one given stays as it is. Throws EditError when one does not fit. */
export const withEdits = (state: Json, list: readonly Edit[]): Json =>
	list.reduce<Json>((value, edit) => changed(value, edit, 0), state);

const isIndex = (value: unknown): value is number =>
	typeof value === "number" && Number.isSafeInteger(value) && value >= 0;

function isEdit(value: unknown): value is Edit {
	if (typeof value !== "object" || value === null) return false;
	const { at, set, text, keys } = value as { [Key in keyof Edit]: unknown };
	if (!Array.isArray(at) || !at.every((step) => typeof step === "string" || isIndex(step)))
		return false;
	if ([set, text, keys].filter((part) => part !== undefined).length !== 1) return false;
	if (keys !== undefined)
		return Array.isArray(keys) && keys.every((key) => typeof key === "string");
	if (text === undefined) return true;
	const { from, remove, insert } = (text ?? {}) as Record<string, unknown>;
	return isIndex(from) && isIndex(remove) && typeof insert === "string";
}

/** Whether a value from outside is a list of edits. */
export const areEdits = (value: unknown): value is Edit[] =>
	Array.isArray(value) && value.every(isEdit);
