import type { HeadlessSession } from "@openware/tool-sdk/headless";
import { createSignal } from "solid-js";
import { closeStyleDialog } from "../../../model/style-dialogs.ts";
import { DefineDialog } from "../../../shared/ui/define-dialog.tsx";
import { t } from "../../../text.ts";
import { acceptChanges, changedDraft, createAskedStyle, NOTHING_TYPED } from "../state.ts";
import { StyleForm } from "./style-form.tsx";

/** Asks for the settings of a style, and stays open on a problem with them. */
export function ModifyStyleDialog(props: { session: HeadlessSession }) {
	const [typed, setTyped] = createSignal(NOTHING_TYPED);
	const asked = createAskedStyle("modify");
	return (
		<DefineDialog
			open={asked.isOpen()}
			title={t("edit-styles.modify-title")}
			isWide={true}
			onOpen={() => setTyped(NOTHING_TYPED)}
			onAccept={() => void acceptChanges(props.session, asked.style(), typed())}
			onClose={closeStyleDialog}
		>
			<StyleForm
				read={(settings) => changedDraft(asked.style(), settings)}
				typed={typed()}
				isNew={false}
				isShort={false}
				onType={setTyped}
			/>
		</DefineDialog>
	);
}
