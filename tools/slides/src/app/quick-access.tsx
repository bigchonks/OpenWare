import { ChevronDown, Redo2, Repeat, Save, Undo2 } from "lucide-solid";
import { UndoList } from "../features/undo/index.ts";
import { runCommand, type Session } from "../model/session.ts";
import { t } from "../text.ts";
import { IconButton } from "./icon-button.tsx";
import type { MenuAction } from "./menu-list.tsx";
import { PopupButton } from "./popup-button.tsx";

/** Undo and Redo, as the Edit menu names them. */
export interface HistoryActions {
	readonly undo: MenuAction;
	readonly redo: MenuAction;
	/** Whether Redo makes the last change again, as there is none to redo. */
	readonly isRepeat: boolean;
	/** The names of the changes that can be undone, the newest first. */
	readonly changes: readonly string[];
}

/** Moves the focus to the slide from a button that has nothing left to do, as keys pressed on a disabled one go nowhere. */
function keepFocus(): void {
	if (!document.activeElement?.matches("body, :disabled")) return;
	const editor = document.querySelector<HTMLElement>(".slide-editor");
	const slides = document.querySelector<HTMLElement>(".slides-workspace [role='listbox']");
	(editor ?? slides)?.focus({ preventScroll: true });
}

/** The Quick Access toolbar: Undo with the list of changes, Redo and Save. */
export function QuickAccess(props: {
	session: Session;
	history: HistoryActions;
	save: MenuAction;
}) {
	/** An action whose button has a name of its own, and its name in the menu in the tooltip. */
	const button = (label: string, action: MenuAction): MenuAction => ({
		...action,
		label,
		run: () => {
			action.run();
			keepFocus();
		},
	});
	return (
		<div role="toolbar" aria-label={t("toolbar.quick-access")} class="slides-frame__toolbar">
			<IconButton
				action={button(t("undo.undo"), props.history.undo)}
				tip={props.history.undo.label}
				icon={Undo2}
			/>
			<PopupButton
				label={t("undo.history")}
				popup="listbox"
				icon={ChevronDown}
				disabled={props.history.undo.disabled}
			>
				{(id, close) => (
					<UndoList
						id={id}
						changes={props.history.changes}
						onChoose={(step) => {
							close();
							runCommand(props.session, "edit.undo-to", { step });
							keepFocus();
						}}
					/>
				)}
			</PopupButton>
			<IconButton
				action={button(t("undo.redo"), props.history.redo)}
				tip={props.history.redo.label}
				icon={props.history.isRepeat ? Repeat : Redo2}
			/>
			<IconButton action={props.save} icon={Save} />
		</div>
	);
}
