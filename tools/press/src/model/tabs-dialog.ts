import { createSignal } from "solid-js";
import { t } from "../text.ts";
import type { CommandState } from "./command-actions.ts";
import type { MenuAction } from "./menu-action.ts";

/** What the Tabs dialog opens with: the position of the tab stop it shows in its fields, or null for none. */
interface OpenTabs {
	readonly position: number | null;
}

/** What the open Tabs dialog was opened with, or null while it is closed. */
const [openTabs, setOpenTabs] = createSignal<OpenTabs | null>(null);

export { openTabs };

/** Opens the Tabs dialog, with the tab stop at a position in its fields where one is given. */
export function openTabsDialog(position: number | null = null): void {
	setOpenTabs({ position });
}

export function closeTabsDialog(): void {
	setOpenTabs(null);
}

/** The item that opens the Tabs dialog, as the session's state has it now. */
export function tabsDialogAction(state: CommandState): MenuAction {
	return {
		label: t("tabs.title"),
		disabled: state.disabled.includes("format.tabs"),
		run: () => openTabsDialog(),
	};
}
