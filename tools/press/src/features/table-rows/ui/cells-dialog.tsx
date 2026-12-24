import type { HeadlessSession } from "@openware/tool-sdk/headless";
import { createEffect, createSignal, createUniqueId, Show } from "solid-js";
import { problem } from "../../../model/document.ts";
import { DialogButtons } from "../../../shared/ui/dialog-buttons.tsx";
import { RadioChoices } from "../../../shared/ui/radio-choices.tsx";
import { t } from "../../../text.ts";
import { acceptCells, CELL_DIALOGS, changingCells, closeCellsDialog } from "../state.ts";
import "./cells-dialog.css";

/** Asks where the other cells go when some are inserted or deleted, as Insert Cells or as Delete Cells. */
export function CellsDialog(props: { session: HeadlessSession }) {
	/** The one of the two that is open, or was last. */
	const [action, setAction] = createSignal<"insert" | "delete">("insert");
	const [shift, setShift] = createSignal<string>(CELL_DIALOGS.insert.usual);
	const id = createUniqueId();
	let dialog: HTMLDialogElement | undefined;
	createEffect(() => {
		const opened = changingCells();
		if (opened === null) {
			dialog?.close();
			return;
		}
		setAction(opened);
		setShift(CELL_DIALOGS[opened].usual);
		dialog?.showModal();
		dialog?.querySelector<HTMLInputElement>("input:checked")?.focus();
	});
	const title = () => t(`table-rows.${action()}-cells`);
	const labels = () =>
		action() === "insert"
			? CELL_DIALOGS.insert.shifts.map((each) => [each, t(`table-rows.insert-${each}`)] as const)
			: CELL_DIALOGS.delete.shifts.map((each) => [each, t(`table-rows.delete-${each}`)] as const);
	const accept = () => void acceptCells(props.session, action(), shift());
	return (
		<dialog
			ref={dialog}
			class="cells-dialog"
			aria-labelledby={`${id}-title`}
			onCancel={() => closeCellsDialog()}
		>
			<div class="cells-dialog__form">
				<h2 id={`${id}-title`}>{title()}</h2>
				<Show when={changingCells() !== null && problem()}>
					{(message) => (
						<p role="alert" class="notice notice--danger">
							{message()}
						</p>
					)}
				</Show>
				<RadioChoices
					label={title()}
					choices={labels()}
					chosen={shift()}
					onChoose={setShift}
					onAccept={accept}
				/>
				<DialogButtons onAccept={accept} onCancel={closeCellsDialog} />
			</div>
		</dialog>
	);
}
