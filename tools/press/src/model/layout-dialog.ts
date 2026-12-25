import { createSignal } from "solid-js";

/** The tabs of the Layout dialog that Press can do so far. */
export type LayoutTab = "wrapping" | "size";

/** The tab that the Layout dialog shows, or null while it is closed. */
const [layoutTab, setLayoutTab] = createSignal<LayoutTab | null>(null);

export { layoutTab };

/** Opens the Layout dialog at a tab, or turns to that. */
export function openLayoutTab(tab: LayoutTab): void {
	setLayoutTab(tab);
}

export function closeLayout(): void {
	setLayoutTab(null);
}
