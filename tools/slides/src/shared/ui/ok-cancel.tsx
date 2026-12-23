import type { JSX } from "solid-js";
import { t } from "../../text.ts";
import { DialogButtons } from "./dialog-buttons.tsx";

/** The foot of a dialog that applies its settings with OK, after any buttons of the dialog's own. */
export function OkCancel(props: {
	onOk: () => void;
	onCancel: () => void;
	children?: JSX.Element;
}) {
	return (
		<DialogButtons>
			{props.children}
			<button type="button" class="primary" onClick={() => props.onOk()}>
				{t("dialog.ok")}
			</button>
			<button type="button" onClick={() => props.onCancel()}>
				{t("dialog.cancel")}
			</button>
		</DialogButtons>
	);
}
