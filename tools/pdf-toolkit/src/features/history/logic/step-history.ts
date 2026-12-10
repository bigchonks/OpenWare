/** Earlier and undone states, most recent last. */
export interface Stacks<T> {
	past: T[];
	future: T[];
}

/** Moves one state back ("undo") or forward ("redo") from `current`, or returns null when there
 * is no state that way. */
export function stepHistory<T>(
	stacks: Stacks<T>,
	current: T,
	direction: "undo" | "redo",
): { stacks: Stacks<T>; state: T } | null {
	const [from, to] =
		direction === "undo" ? [stacks.past, stacks.future] : [stacks.future, stacks.past];
	const state = from.at(-1);
	if (state === undefined) return null;
	const moved = { from: from.slice(0, -1), to: [...to, current] };
	const next =
		direction === "undo"
			? { past: moved.from, future: moved.to }
			: { past: moved.to, future: moved.from };
	return { stacks: next, state };
}
