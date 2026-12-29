import { createSignal } from "solid-js";

/** The tabs of the Font dialog. */
export type FontTab = "font" | "advanced";

/** The tab that the Font dialog shows, or null while it is closed. */
const [fontTab, setFontTab] = createSignal<FontTab | null>(null);

export { fontTab };

/** Whether the Font dialog is open. */
export function isFontOpen(): boolean {
	return fontTab() !== null;
}

/** Opens the Font dialog at a tab, or turns to that. */
export function openFontTab(tab: FontTab): void {
	setFontTab(tab);
}

export function closeFontDialog(): void {
	setFontTab(null);
}
