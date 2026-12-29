import type { PressNavigation } from "@openware/tool-sdk/headless";
import { batch, createSignal } from "solid-js";

/** The tabs of the Navigation pane. */
export type NavigationTab = PressNavigation["tab"];

const [navigationShown, setNavigationShown] = createSignal(false);
/** The tab that the pane shows, or opens on while it is hidden. */
const [navigationTab, setNavigationTab] = createSignal<NavigationTab>("headings");
/** What the pane's Search document holds. */
const [navigationQuery, setNavigationQuery] = createSignal("");

export { navigationQuery, navigationShown, navigationTab, setNavigationQuery };

/** Shows the pane on a tab. */
export function showNavigation(tab: NavigationTab): void {
	batch(() => {
		setNavigationTab(tab);
		setNavigationShown(true);
	});
}

/** Hides the pane, to open on a tab the next time, and ends its search. */
export function hideNavigation(tab: NavigationTab = navigationTab()): void {
	batch(() => {
		setNavigationTab(tab);
		setNavigationShown(false);
		setNavigationQuery("");
	});
}
