import type { JsonValue } from "../types.ts";
import { mergeLists } from "./lists.ts";
import { mergeWords } from "./words.ts";
import { mergeXml } from "./xml.ts";

type JsonObject = { [key: string]: JsonValue };

const isObject = (value: JsonValue | undefined): value is JsonObject =>
	typeof value === "object" && value !== null && !Array.isArray(value);
const isPlain = (value: JsonValue) => typeof value !== "object" || value === null;
const own = (value: JsonObject, key: string) =>
	Object.hasOwn(value, key) ? value[key] : undefined;

const text = (value: JsonValue | undefined) => JSON.stringify(value);

/** The keys of the merged object: theirs in their order, with what only I have after what it follows. */
function mergeKeys(base: JsonObject, mine: JsonObject, theirs: JsonObject): string[] {
	const added = (key: string) => !Object.hasOwn(base, key);
	const after = new Map<string | undefined, string[]>();
	let last: string | undefined;
	for (const key of Object.keys(mine)) {
		if (Object.hasOwn(theirs, key)) last = key;
		else if (added(key)) after.set(last, [...(after.get(last) ?? []), key]);
	}
	const kept = (key: string) => Object.hasOwn(mine, key) || added(key);
	return [
		...(after.get(undefined) ?? []),
		...Object.keys(theirs).flatMap((key) => [
			...(kept(key) ? [key] : []),
			...(after.get(key) ?? []),
		]),
	];
}

function mergeObjects(base: JsonObject, mine: JsonObject, theirs: JsonObject): JsonObject {
	return Object.fromEntries(
		mergeKeys(base, mine, theirs).map((key) => {
			const [was, my, their] = [own(base, key), own(mine, key), own(theirs, key)];
			if (my === undefined || their === undefined) return [key, (my ?? their) as JsonValue];
			return [key, was === undefined ? both(my, their) : mergeStates(was, my, their)];
		}),
	);
}

/** What two sides added under one name: together when both are objects, and mine otherwise. */
const both = (mine: JsonValue, theirs: JsonValue): JsonValue =>
	isObject(mine) && isObject(theirs) ? mergeObjects({}, mine, theirs) : mine;

function likeness(a: JsonValue, b: JsonValue): number {
	if (isObject(a) && isObject(b)) {
		const [first, second] = [own(a, "id"), own(b, "id")];
		if (first !== undefined || second !== undefined) return first === second ? 1 : 0;
		const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
		const same = [...keys].filter((key) => text(own(a, key)) === text(own(b, key))).length;
		return 0.01 + (0.99 * same) / Math.max(1, keys.size);
	}
	return Array.isArray(a) && Array.isArray(b) ? 0.5 : 0;
}

function mergeArrays(base: JsonValue[], mine: JsonValue[], theirs: JsonValue[]): JsonValue[] {
	const sizes = new Set([base.length, mine.length, theirs.length]);
	// Such as a place or a colour, whose parts have no life of their own.
	if (sizes.size === 1 && [base, mine, theirs].every((list) => list.every(isPlain)))
		return base.map((was, at) => mergeStates(was, mine[at] as JsonValue, theirs[at] as JsonValue));
	return mergeLists<JsonValue>(base, mine, theirs, {
		key: text,
		likeness,
		merge: mergeStates,
		unique: true,
	});
}

/** A text of one word is a name, a colour or a code, of which one side's is kept whole. */
const mergeText = (base: string, mine: string, theirs: string): string =>
	[base, mine, theirs].some((words) => /\s/.test(words)) ? mergeWords(base, mine, theirs) : mine;

/**
 * Merges two states that were both made from `base`: what either changed is in the result, down to
 * the words of a text and the elements of an XML part. Where both changed the same thing, `mine` is
 * kept, and what either took out is gone.
 *
 * An app undoes its person's own work with it, and leaves other people's: merge what the document
 * was before the step (`mine`) with what it is now (`theirs`), from what the step made (`base`).
 */
export function mergeStates(base: JsonValue, mine: JsonValue, theirs: JsonValue): JsonValue {
	if (mine === base || text(mine) === text(base)) return theirs;
	if (theirs === base || text(theirs) === text(base)) return mine;
	if (isObject(base) && isObject(mine) && isObject(theirs)) return mergeObjects(base, mine, theirs);
	if (Array.isArray(base) && Array.isArray(mine) && Array.isArray(theirs))
		return mergeArrays(base, mine, theirs);
	if (typeof base === "string" && typeof mine === "string" && typeof theirs === "string")
		return mergeXml(base, mine, theirs) ?? mergeText(base, mine, theirs);
	return mine;
}
