import type { HeadlessSession } from "@openware/tool-sdk/headless";
import { createEffect, createSignal, createUniqueId, For, Show } from "solid-js";
import { problem } from "../../../model/document.ts";
import { DialogButtons } from "../../../shared/ui/dialog-buttons.tsx";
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
	const onKeyDown = (event: KeyboardEvent) => {
		if (event.key !== "Enter" || !(event.target instanceof HTMLInputElement)) return;
		event.preventDefault();
		accept();
	};
	return (
		<dialog
			ref={dialog}
			class="cells-dialog"
			aria-labelledby={`${id}-title`}
			onCancel={() => closeCellsDialog()}
			onKeyDown={onKeyDown}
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
				<fieldset class="cells-dialog__choices" aria-labelledby={`${id}-title`}>
					<For each={labels()}>
						{([each, label]) => (
							<label>
								<input
									type="radio"
									name={id}
									checked={shift() === each}
									onChange={() => setShift(each)}
								/>
								{label}
							</label>
						)}
					</For>
				</fieldset>
				<DialogButtons onAccept={accept} onCancel={closeCellsDialog} />
			</div>
		</dialog>
	);
}
