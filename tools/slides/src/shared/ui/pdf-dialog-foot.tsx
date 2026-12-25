import { createEffect, Show } from "solid-js";
import { pdfProgress } from "../../model/pdf-job.ts";
import { t } from "../../text.ts";
import { DialogButtons } from "./dialog-buttons.tsx";
import { DialogProblem } from "./dialog-problem.tsx";
import "./pdf-dialog-foot.css";

/** The foot of a dialog that writes a PDF: how far the PDF is while one is written, what is wrong, and the buttons. `accept` is the button that starts it, left out where the PDF is written from the start. */
export function PdfDialogFoot(props: {
	progress: string;
	problem: string | null;
	accept?: { readonly label: string; readonly run: () => void };
	onCancel: () => void;
}) {
	const isWriting = () => pdfProgress() !== null;
	let cancel: HTMLButtonElement | undefined;
	createEffect(() => {
		// The dialog's fields give the focus up while they are disabled.
		if (isWriting()) cancel?.focus();
	});
	return (
		<>
			<Show when={pdfProgress()}>
				{(progress) => (
					<label class="pdf-dialog-foot__progress">
						{props.progress}
						<progress max={progress().total} value={progress().drawn} />
					</label>
				)}
			</Show>
			<DialogProblem text={props.problem} />
			<DialogButtons>
				<Show when={props.accept}>
					{(accept) => (
						<button
							type="button"
							class="primary"
							disabled={isWriting()}
							onClick={() => accept().run()}
						>
							{accept().label}
						</button>
					)}
				</Show>
				<button ref={cancel} type="button" onClick={() => props.onCancel()}>
					{t("dialog.cancel")}
				</button>
			</DialogButtons>
		</>
	);
}
