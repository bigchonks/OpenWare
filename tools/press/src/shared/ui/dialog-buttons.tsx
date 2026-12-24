import { t } from "../../text.ts";
import "./dialog-buttons.css";

/** The OK and Cancel buttons at the end of a dialog. */
export function DialogButtons(props: {
	/** Whether the dialog lacks what OK needs. */
	isIncomplete?: boolean;
	onAccept: () => void;
	onCancel: () => void;
}) {
	return (
		<div class="dialog-buttons">
			<button
				type="button"
				class="primary"
				disabled={props.isIncomplete}
				onClick={() => props.onAccept()}
			>
				{t("button.ok")}
			</button>
			<button type="button" onClick={() => props.onCancel()}>
				{t("button.cancel")}
			</button>
		</div>
	);
}
