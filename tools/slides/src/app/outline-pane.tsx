import type { HeadlessSession } from "@openware/tool-sdk/headless";
import { Outline } from "../features/outline-view/index.ts";
import { focusText } from "../features/text/index.ts";
import { editedText } from "../model/object-selection.ts";
import { t } from "../text.ts";
import { ContextMenu } from "./context-menu.tsx";
import type { MenuAction, MenuEntry } from "./menu-list.tsx";
import { Shortcuts } from "./shortcuts.tsx";

/** The Outline with the keys of `actions`, and the menu of these that a right-click on it opens, which starts with `clipboard`. */
export function OutlinePane(props: {
	session: HeadlessSession;
	clipboard: readonly MenuEntry[];
	actions: readonly MenuAction[];
}) {
	let pane: HTMLElement | undefined;
	const focus = () => {
		if (editedText() !== null) focusText();
		else pane?.querySelector<HTMLElement>("[aria-current]")?.focus({ preventScroll: true });
	};
	/** Selects the slide that a right-click falls on beside its text. One on text puts the text cursor there. */
	const pick = (target: Element) => {
		const isInText = target.closest("[contenteditable]") !== null;
		const button = target.closest("li")?.querySelector("button");
		if (!isInText && button?.getAttribute("aria-current") === null) button.click();
		return true;
	};
	return (
		<ContextMenu
			label={t("outline-view.name")}
			entries={[...props.clipboard, ...props.actions]}
			opensAt={pick}
			onClose={focus}
		>
			<Outline
				session={props.session}
				ref={(element) => {
					pane = element;
				}}
			/>
			<Shortcuts actions={props.actions} within={() => pane} />
		</ContextMenu>
	);
}
