import { ModalDialog } from "../../../shared/ui/modal-dialog.tsx";
import { PdfDialogFoot } from "../../../shared/ui/pdf-dialog-foot.tsx";
import { t } from "../../../text.ts";
import { cancelSend, isMakingPdf } from "../state.ts";
import "./send-progress-dialog.css";

/** Shows how far the PDF to send is, and stops it with Cancel. `onClosed` puts the focus back where it was. */
export function SendProgressDialog(props: { onClosed: () => void }) {
	return (
		<ModalDialog
			title={t("send-to.title")}
			class="send-progress-dialog"
			isOpen={isMakingPdf()}
			firstField="button"
			onCancel={cancelSend}
			onClosed={props.onClosed}
		>
			<div class="send-progress-dialog__content">
				<PdfDialogFoot progress={t("send-to.progress")} problem={null} onCancel={cancelSend} />
			</div>
		</ModalDialog>
	);
}
