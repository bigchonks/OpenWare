import { DialogButtons } from "../../../shared/ui/dialog-buttons.tsx";
import { t } from "../../../text.ts";

/** The foot of a dialog that saves a scheme. */
export function SaveCancel(props: { onSave: () => void; onCancel: () => void }) {
	return (
		<DialogButtons>
			<button type="button" class="primary" onClick={() => props.onSave()}>
				{t("theme-schemes.save")}
			</button>
			<button type="button" onClick={() => props.onCancel()}>
				{t("dialog.cancel")}
			</button>
		</DialogButtons>
	);
}
