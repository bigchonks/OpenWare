import type { MenuAction } from "../../../model/menu-action.ts";
import { focusDocument } from "../../../shared/focus-document.ts";
import { PointerMenu } from "../../../shared/ui/pointer-menu.tsx";
import { t } from "../../../text.ts";

/** The menu that right-clicking the text opens at the pointer. */
export function TextMenu(props: {
	at: { readonly x: number; readonly y: number } | null;
	/** What it holds alone, unless there is nothing. */
	instead: readonly MenuAction[];
	/** What it holds before Cut for the place that was clicked. */
	first: readonly MenuAction[];
	/** What cuts, copies and pastes. */
	clipboard: readonly MenuAction[];
	/** What it holds after Paste for the place that was clicked. */
	more: readonly MenuAction[];
	onClose: () => void;
}) {
	const actions = () =>
		props.instead.length > 0 ? props.instead : [...props.first, ...props.clipboard, ...props.more];
	return (
		<PointerMenu
			label={t("document.menu")}
			at={props.at}
			actions={actions()}
			onClose={props.onClose}
			onLeave={focusDocument}
		/>
	);
}
