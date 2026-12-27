import { createSignal } from "solid-js";

/** The tabs of the Borders and Shading dialog. */
export type BordersTab = "borders" | "page" | "shading";

/** The tab that the Borders and Shading dialog shows, or null while it is closed. */
const [bordersTab, setBordersTab] = createSignal<BordersTab | null>(null);

export { bordersTab };

/** Opens the Borders and Shading dialog at a tab, or turns to that. */
export function openBordersTab(tab: BordersTab): void {
	setBordersTab(tab);
}

export function closeBordersDialog(): void {
	setBordersTab(null);
}
