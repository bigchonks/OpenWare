import { t } from "../../text.ts";

/** A dialog's Cancel and OK buttons, OK being the primary one. */
export function CancelOk(props: { onCancel: () => void; onOk: () => void }) {
	return (
		<>
			<button type="button" onClick={() => props.onCancel()}>
				{t("Cancel")}
			</button>
			<button type="button" class="primary" onClick={() => props.onOk()}>
				{t("OK")}
			</button>
		</>
	);
}
