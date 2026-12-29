import { createSignal } from "solid-js";

/** How Outline view shows the paragraphs, as its menu switches it. */
export interface OutlineSettings {
	/** Whether text shows in its own fonts and sizes, and not all of it in one plain font. */
	readonly textFormatting: boolean;
	/** Whether only the first line of each body paragraph shows. */
	readonly firstLineOnly: boolean;
}

const FIRST_SETTINGS: OutlineSettings = { textFormatting: true, firstLineOnly: false };

const [outlineSettings, setOutlineSettings] = createSignal(FIRST_SETTINGS);

export { outlineSettings };

/** Switches some of the settings and leaves the others. */
export function changeOutlineSettings(changed: Partial<OutlineSettings>): void {
	setOutlineSettings({ ...outlineSettings(), ...changed });
}

/** Has Outline view show the text as it does at first. */
export function resetOutlineSettings(): void {
	setOutlineSettings(FIRST_SETTINGS);
}
