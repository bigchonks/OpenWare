import type { HeadlessSession } from "@openware/tool-sdk/headless";
import { createSignal } from "solid-js";
import { RadioChoices } from "../../../shared/ui/radio-choices.tsx";
import { SettingDialog } from "../../../shared/ui/setting-dialog.tsx";
import { t } from "../../../text.ts";
import {
	acceptUpdate,
	closeUpdateDialog,
	type Update,
	USUAL_UPDATE,
	updateChoices,
	updating,
} from "../state.ts";

/** Asks whether Update Table changes the page numbers alone or builds the entries again. */
export function UpdateContentsDialog(props: { session: HeadlessSession }) {
	const [chosen, setChosen] = createSignal<Update>(USUAL_UPDATE);
	const onOpen = (dialog: HTMLDialogElement) => {
		setChosen(USUAL_UPDATE);
		dialog.querySelector<HTMLInputElement>("input:checked")?.focus();
	};
	const accept = () => acceptUpdate(props.session, chosen());
	return (
		<SettingDialog
			open={updating()}
			title={t("contents.update-title")}
			onOpen={onOpen}
			onAccept={accept}
			onClose={closeUpdateDialog}
		>
			<RadioChoices
				label={t("contents.update-title")}
				choices={updateChoices()}
				chosen={chosen()}
				onChoose={setChosen}
				onAccept={() => {
					accept();
					closeUpdateDialog();
				}}
			/>
		</SettingDialog>
	);
}
