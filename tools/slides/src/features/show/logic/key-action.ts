/** The actions of the show that keys run. */
export type ShowAction =
	| "next"
	| "previous"
	| "first"
	| "last"
	| "black"
	| "white"
	| "end"
	| "grid"
	| "controls";

const KEYS: Readonly<Record<ShowAction, readonly string[]>> = {
	next: ["n", "PageDown", "ArrowRight", "ArrowDown", "Enter", " "],
	previous: ["p", "PageUp", "ArrowLeft", "ArrowUp", "Backspace"],
	first: ["Home"],
	last: ["End"],
	black: ["b", "."],
	white: ["w", ","],
	end: ["Escape"],
	grid: ["g"],
	controls: ["t"],
};

const ACTIONS: ReadonlyMap<string, ShowAction> = new Map(
	Object.entries(KEYS).flatMap(([action, keys]) =>
		keys.map((key) => [key, action as ShowAction] as const),
	),
);

/** What a key does in the running show, or undefined for a key that it does not use. */
export function keyAction({
	key,
	ctrlKey,
	metaKey,
	altKey,
}: Pick<KeyboardEvent, "key" | "ctrlKey" | "metaKey" | "altKey">): ShowAction | undefined {
	if (ctrlKey || metaKey || altKey) return undefined;
	return ACTIONS.get(key.length === 1 ? key.toLowerCase() : key);
}
