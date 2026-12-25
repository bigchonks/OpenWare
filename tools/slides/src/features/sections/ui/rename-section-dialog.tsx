import { createSignal, untrack } from "solid-js";
import { sections } from "../../../model/document.ts";
import type { Session } from "../../../model/session.ts";
import { acceptOnEnter } from "../../../shared/accept-on-enter.ts";
import { DialogButtons } from "../../../shared/ui/dialog-buttons.tsx";
import { DialogProblem } from "../../../shared/ui/dialog-problem.tsx";
import { ModalDialog } from "../../../shared/ui/modal-dialog.tsx";
import { t } from "../../../text.ts";
import { renameDialog, renamedPosition } from "../state.ts";
import "./rename-section-dialog.css";

/** The dialog's name and buttons, which start anew each time it opens. */
function NameSettings(props: { session: Session }) {
	const [name, setName] = createSignal(
		untrack(() => sections()[renamedPosition() - 1]?.name ?? ""),
	);
	const rename = () =>
		void renameDialog.run(props.session, "section.rename", {
			section: renamedPosition(),
			name: name(),
		});
	return (
		<div class="rename-section-dialog__settings" role="none" onKeyDown={acceptOnEnter(rename)}>
			<label class="field">
				{t("section.name")}
				<input
					type="text"
					autocomplete="off"
					value={name()}
					onFocus={(event) => event.currentTarget.select()}
					onInput={(event) => setName(event.currentTarget.value)}
				/>
			</label>
			<DialogProblem text={renameDialog.problem()} />
			<DialogButtons>
				<button type="button" class="primary" onClick={rename}>
					{t("section.rename-button")}
				</button>
				<button type="button" onClick={renameDialog.close}>
					{t("dialog.cancel")}
				</button>
			</DialogButtons>
		</div>
	);
}

/** Asks for the name of a section, with the one it has selected. `onClosed` puts the focus back where it was. */
export function RenameSectionDialog(props: { session: Session; onClosed: () => void }) {
	return (
		<ModalDialog
			title={t("section.rename")}
			class="rename-section-dialog"
			isOpen={renameDialog.isOpen()}
			firstField="input"
			onCancel={renameDialog.close}
			onClosed={props.onClosed}
		>
			<NameSettings session={props.session} />
		</ModalDialog>
	);
}
