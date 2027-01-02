/** The most text one answer holds: more would crowd out the rest of an agent's context. */
export const MOST_TEXT = 20_000;
/** A longer list of commands has their ids alone. */
export const MOST_LISTED = 8_000;

/** What is at a place in the state, for a path that leads past it. */
function holds(at: unknown): string {
	if (Array.isArray(at))
		return `. There is a list of ${at.length}, counted from 0 here though commands count from 1`;
	if (typeof at !== "object" || at === null) return "";
	return `. There are: ${Object.keys(at).slice(0, 60).join(", ")}`;
}

/** The part of the state `path` leads to: each key an object's member or a list's index. */
export function part(state: unknown, path: unknown): unknown {
	const keys = Array.isArray(path) ? (path as unknown[]) : [];
	return keys.reduce((at: unknown, key) => {
		const found =
			at !== null && typeof at === "object" && (typeof key === "string" || typeof key === "number")
				? (at as Record<string | number, unknown>)[key]
				: undefined;
		if (found === undefined)
			throw new Error(`The state has nothing at ${JSON.stringify(key)}${holds(at)}`);
		return found;
	}, state);
}

/** What a call resolved with as text. An answer that is too long is refused with what to ask instead. */
export function shown(value: unknown): string {
	const text =
		value === null || value === undefined
			? "Done."
			: typeof value === "string"
				? value
				: JSON.stringify(value, null, 2);
	if (text.length > MOST_TEXT) {
		throw new Error(
			`The answer is ${text.length} characters long. Ask for a part of it: state takes a path, and commands takes words to search for.`,
		);
	}
	return text;
}
