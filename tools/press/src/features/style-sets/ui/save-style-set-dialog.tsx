import type { HeadlessSession } from "@openware/tool-sdk/headless";
import { createSignal } from "solid-js";
import { DefineDialog } from "../../../shared/ui/define-dialog.tsx";
import { NameField } from "../../../shared/ui/name-field.tsx";
import { t } from "../../../text.ts";
import { acceptSet, closeSaving, isSavingSet, newSetName } from "../state.ts";

/** Asks for the name of the style set that the document's defaults and built-in styles make. */
export function SaveStyleSetDialog(props: { session: HeadlessSession }) {
	const [name, setName] = createSignal("");
	return (
		<DefineDialog
			open={isSavingSet()}
			title={t("style-sets.save-as")}
			acceptLabel={t("theme-schemes.save")}
			onOpen={() => setName(newSetName())}
			onAccept={() => void acceptSet(props.session, name())}
			onClose={closeSaving}
		>
			<NameField name={name()} onType={setName} />
		</DefineDialog>
	);
}
