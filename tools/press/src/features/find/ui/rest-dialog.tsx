import { createEffect, createUniqueId } from "solid-js";
import { t } from "../../../text.ts";
import "./rest-dialog.css";

/** Asks whether Replace All goes on after the selected text. Escape and Cancel replace nothing. */
export function RestDialog(props: {
	open: boolean;
	onAnswer: (rest: boolean) => void;
	onCancel: () => void;
}) {
	const id = createUniqueId();
	let dialog: HTMLDialogElement | undefined;
	createEffect(() => {
		if (props.open) dialog?.showModal();
		else dialog?.close();
	});
	return (
		<dialog ref={dialog} class="rest-dialog" aria-labelledby={id} onCancel={() => props.onCancel()}>
			<h2 id={id}>{t("find.rest-question")}</h2>
			<div class="rest-dialog__buttons">
				<button type="button" class="primary" onClick={() => props.onAnswer(true)}>
					{t("find.yes")}
				</button>
				<button type="button" onClick={() => props.onAnswer(false)}>
					{t("find.no")}
				</button>
				<button type="button" onClick={() => props.onCancel()}>
					{t("button.cancel")}
				</button>
			</div>
		</dialog>
	);
}
