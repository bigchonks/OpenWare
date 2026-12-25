import { createEffect, createUniqueId } from "solid-js";
import { cancelPdfJob } from "../../../model/pdf-job.ts";
import { PdfProgress } from "../../../shared/ui/pdf-progress.tsx";
import { t } from "../../../text.ts";
import { isPreparing } from "../state.ts";
import "./send-dialog.css";

/** Shows how far the PDF to send is while that takes more than a moment, and can stop it. */
export function SendDialog() {
	const id = createUniqueId();
	let dialog: HTMLDialogElement | undefined;
	createEffect(() => {
		if (isPreparing()) dialog?.showModal();
		else dialog?.close();
	});
	return (
		<dialog ref={dialog} class="send-dialog" aria-labelledby={id} onCancel={cancelPdfJob}>
			<div class="send-dialog__content">
				<h2 id={id}>{t("send-to.menu")}</h2>
				<PdfProgress label={(drawn) => t("send-to.progress", { ...drawn })} />
				<button type="button" onClick={cancelPdfJob}>
					{t("button.cancel")}
				</button>
			</div>
		</dialog>
	);
}
