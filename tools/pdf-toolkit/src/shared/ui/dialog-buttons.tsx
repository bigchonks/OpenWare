import { t } from "../../text.ts";
import "./dialog-buttons.css";

/** The buttons at the foot of an options dialog: Cancel, and the primary button named `confirm`
 * that carries out the action, such as Apply. */
export function DialogButtons(props: {
	confirm: string;
	onCancel: () => void;
	onConfirm: () => void;
}) {
	return (
		<div class="dialog-buttons">
			<button type="button" onClick={() => props.onCancel()}>
				{t("dialog.cancel")}
			</button>
			<button type="button" class="primary" onClick={() => props.onConfirm()}>
				{props.confirm}
			</button>
		</div>
	);
}
