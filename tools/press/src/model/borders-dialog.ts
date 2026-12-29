import { createSignal } from "solid-js";
import type { BoxScope } from "./format-box.ts";

/** The tabs of the Borders and Shading dialog. */
export type BordersTab = "borders" | "page" | "shading";

/** The tab that the Borders and Shading dialog shows, or null while it is closed. */
const [bordersTab, setBordersTab] = createSignal<BordersTab | null>(null);

export { bordersTab };

/** What the dialog's Apply to opens at, or undefined for what suits the selection. */
let openedScope: BoxScope | undefined;

export function openedBordersScope(): BoxScope | undefined {
	return openedScope;
}

/** Opens the Borders and Shading dialog at a tab, or turns to that. */
export function openBordersTab(tab: BordersTab): void {
	setBordersTab(tab);
}

/** Opens the dialog for the borders of what a scope holds. */
export function openBordersFor(scope: BoxScope): void {
	openedScope = scope;
	setBordersTab("borders");
}

export function closeBordersDialog(): void {
	openedScope = undefined;
	setBordersTab(null);
}
