import type { JSX } from "solid-js";
import { t } from "../../text.ts";
import "./dialog-buttons.css";

/** The OK and Cancel buttons at the end of a dialog. */
export function DialogButtons(props: {
	/** What the button that accepts the dialog reads in place of OK. */
	acceptLabel?: string | undefined;
	/** What the button that leaves the dialog reads in place of Cancel. */
	cancelLabel?: string | undefined;
	/** Whether the dialog lacks what OK needs. */
	isIncomplete?: boolean | undefined;
	/** The buttons between that one and Cancel, for a dialog that does more than one thing. */
	others?: JSX.Element;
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
			{props.others}
			<button type="button" onClick={() => props.onCancel()}>
				{props.cancelLabel ?? t("button.cancel")}
			</button>
		</div>
	);
}
