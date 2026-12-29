import type { HeadlessSession } from "@openware/tool-sdk/headless";
import { createSignal } from "solid-js";
import { closeStyleDialog } from "../../../model/style-dialogs.ts";
import { DefineDialog } from "../../../shared/ui/define-dialog.tsx";
import { NameField } from "../../../shared/ui/name-field.tsx";
import { t } from "../../../text.ts";
import { acceptName, createAskedStyle, namesOf } from "../state.ts";

/** Asks for another name for a style, and stays open on a problem with it. */
export function RenameStyleDialog(props: { session: HeadlessSession }) {
	const [name, setName] = createSignal("");
	const asked = createAskedStyle("rename");
	return (
		<DefineDialog
			open={asked.isOpen()}
			title={t("edit-styles.rename-title")}
			onOpen={() => setName(namesOf(asked.style()))}
			onAccept={() => void acceptName(props.session, asked.style(), name())}
			onClose={closeStyleDialog}
		>
			<NameField name={name()} onType={setName} />
		</DefineDialog>
	);
}
