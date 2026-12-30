import type { Accessor } from "solid-js";
import { onOwnChange } from "./on-own-change.ts";

/** Keeps the option of a list that `selector` finds in view as any of `changes` does, and the focus on it while the list has the focus. What others change scrolls nothing. */
export function keepInView(
	list: () => HTMLElement | undefined,
	selector: string,
	changes: readonly Accessor<unknown>[],
): void {
	onOwnChange(changes, () => {
		const option = list()?.querySelector<HTMLElement>(selector);
		option?.scrollIntoView({ block: "nearest", inline: "nearest" });
		if (list()?.contains(document.activeElement)) option?.focus();
	});
}
