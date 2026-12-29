import { type Accessor, createEffect, on } from "solid-js";

/** Keeps the option of a list that `selector` finds in view as any of `changes` does, and the focus on it while the list has the focus. */
export function keepInView(
	list: () => HTMLElement | undefined,
	selector: string,
	changes: readonly Accessor<unknown>[],
): void {
	createEffect(
		on([...changes], () => {
			const option = list()?.querySelector<HTMLElement>(selector);
			option?.scrollIntoView({ block: "nearest", inline: "nearest" });
			if (list()?.contains(document.activeElement)) option?.focus();
		}),
	);
}
