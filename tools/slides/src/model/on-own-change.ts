import { type Accessor, createEffect, on } from "solid-js";
import { othersChanges } from "./document.ts";

/** Runs `action` at first and as any of `changes` does, but not where others changed the presentation: what a person sees stays where it is then. */
export function onOwnChange(changes: readonly Accessor<unknown>[], action: () => void): void {
	createEffect(
		on([othersChanges, ...changes], ([count], before) => {
			if (before === undefined || before[0] === count) action();
		}),
	);
}
