import { createSignal } from "solid-js";
import { t } from "../../text.ts";
import { SettingDialog } from "./setting-dialog.tsx";

/** The Set As Default button of a dialog, which asks first whether its settings become those of new documents. */
export function DefaultButton(props: {
	question: string;
	/** Runs once the answer is yes. */
	onAccept: () => void;
}) {
	const [isAsking, setIsAsking] = createSignal(false);
	return (
		<>
			<button type="button" onClick={() => setIsAsking(true)}>
				{t("paragraph.set-default")}
			</button>
			<SettingDialog
				open={isAsking()}
				title={t("paragraph.set-default")}
				acceptLabel={t("button.yes")}
				cancelLabel={t("button.no")}
				onOpen={() => undefined}
				onAccept={() => props.onAccept()}
				onClose={() => setIsAsking(false)}
			>
				<p>{props.question}</p>
			</SettingDialog>
		</>
	);
}
