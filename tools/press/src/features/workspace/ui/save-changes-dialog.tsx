import { createEffect } from "solid-js";
import { answerUnsaved, asked, unsavedQuestion } from "../../../model/unsaved-changes.ts";
import { t } from "../../../text.ts";
import "./save-changes-dialog.css";

/** Asks whether to save the changes to the document before another takes its place. */
export function SaveChangesDialog(props: { onSave: (next: () => void) => Promise<void> }) {
	let dialog: HTMLDialogElement | undefined;
	const answer = (reply: Parameters<typeof answerUnsaved>[0]) => void answerUnsaved(reply);
	createEffect(() => {
		if (asked() === null) dialog?.close();
		else dialog?.showModal();
	});
	return (
		<dialog
			ref={dialog}
			class="save-changes-dialog"
			aria-labelledby="save-changes-title"
			aria-describedby="save-changes-question"
			onCancel={() => answer("cancel")}
		>
			<h2 id="save-changes-title">{t("unsaved.title")}</h2>
			<p id="save-changes-question">{unsavedQuestion()}</p>
			<div class="save-changes-dialog__buttons">
				<button type="button" class="primary" onClick={() => answer(props.onSave)}>
					{t("unsaved.save")}
				</button>
				<button type="button" onClick={() => answer("discard")}>
					{t("unsaved.discard")}
				</button>
				<button type="button" onClick={() => answer("cancel")}>
					{t("button.cancel")}
				</button>
			</div>
		</dialog>
	);
}
