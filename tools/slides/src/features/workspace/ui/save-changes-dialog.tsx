import { createEffect } from "solid-js";
import { asked, unsavedQuestion } from "../../../model/unsaved-changes.ts";
import { DialogButtons } from "../../../shared/ui/dialog-buttons.tsx";
import { t } from "../../../text.ts";
import { answerUnsaved, type Host } from "../state.ts";
import "./save-changes-dialog.css";

/** Asks whether to save the changes to the open presentation before another takes its place. */
export function SaveChangesDialog(props: { host: Host }) {
	let dialog: HTMLDialogElement | undefined;
	const answer = (reply: "save" | "discard" | "cancel") => void answerUnsaved(props.host, reply);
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
			<DialogButtons>
				<button type="button" class="primary" onClick={() => answer("save")}>
					{t("unsaved.save")}
				</button>
				<button type="button" onClick={() => answer("discard")}>
					{t("unsaved.discard")}
				</button>
				<button type="button" onClick={() => answer("cancel")}>
					{t("dialog.cancel")}
				</button>
			</DialogButtons>
		</dialog>
	);
}
