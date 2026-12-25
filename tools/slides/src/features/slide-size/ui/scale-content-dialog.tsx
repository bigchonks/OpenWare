import { DialogButtons } from "../../../shared/ui/dialog-buttons.tsx";
import { ModalDialog } from "../../../shared/ui/modal-dialog.tsx";
import { t } from "../../../text.ts";
import { answerScale, isAskingScale } from "../state.ts";
import "./scale-content-dialog.css";

/** Asks how to scale what the slides hold to another shape of slide. `onClosed` puts the focus back where it was. */
export function ScaleContentDialog(props: { onClosed: () => void }) {
	return (
		<ModalDialog
			title={t("scale-content.title")}
			class="scale-content-dialog"
			isOpen={isAskingScale()}
			firstField="button"
			onCancel={() => answerScale(null)}
			onClosed={props.onClosed}
		>
			<p>{t("scale-content.question")}</p>
			<DialogButtons>
				<button type="button" onClick={() => answerScale("maximise")}>
					{t("scale-content.maximise")}
				</button>
				<button type="button" class="primary" onClick={() => answerScale("ensure-fit")}>
					{t("scale-content.ensure-fit")}
				</button>
				<button type="button" onClick={() => answerScale(null)}>
					{t("dialog.cancel")}
				</button>
			</DialogButtons>
		</ModalDialog>
	);
}
