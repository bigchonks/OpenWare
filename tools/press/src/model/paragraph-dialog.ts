import { createSignal } from "solid-js";
import type { CommandState } from "./command-actions.ts";
import type { MenuAction } from "./menu-action.ts";

/** The tabs of the Paragraph dialog. */
export type ParagraphTab = "indents" | "breaks";

/** The tab that the Paragraph dialog shows, or null while it is closed. */
const [paragraphTab, setParagraphTab] = createSignal<ParagraphTab | null>(null);

export { paragraphTab };

/** Opens the Paragraph dialog at a tab, or turns to that. */
export function openParagraphTab(tab: ParagraphTab): void {
	setParagraphTab(tab);
}

export function closeParagraphDialog(): void {
	setParagraphTab(null);
}

/** An item that opens the Paragraph dialog at its first tab, as the session's state has it now. */
export function paragraphDialogAction(state: CommandState, label: string): MenuAction {
	return {
		label,
		disabled: state.disabled.includes("format.paragraph"),
		run: () => openParagraphTab("indents"),
	};
}
