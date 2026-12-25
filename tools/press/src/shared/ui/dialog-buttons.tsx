import { t } from "../../text.ts";
import "./dialog-buttons.css";

/** The OK and Cancel buttons at the end of a dialog. */
export function DialogButtons(props: {
	/** What the button that accepts the dialog reads in place of OK. */
	acceptLabel?: string | undefined;
	/** Whether the dialog lacks what OK needs. */
	isIncomplete?: boolean | undefined;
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
				{props.acceptLabel ?? t("button.ok")}
			</button>
			<button type="button" onClick={() => props.onCancel()}>
				{t("button.cancel")}
			</button>
		</div>
	);
}
