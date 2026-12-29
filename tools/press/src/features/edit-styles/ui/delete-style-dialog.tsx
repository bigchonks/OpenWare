import type { HeadlessSession } from "@openware/tool-sdk/headless";
import { closeStyleDialog } from "../../../model/style-dialogs.ts";
import { DefineDialog } from "../../../shared/ui/define-dialog.tsx";
import { t } from "../../../text.ts";
import { acceptDelete, createAskedStyle, deleteQuestion } from "../state.ts";

/** Asks whether to delete a style of the user's. */
export function DeleteStyleDialog(props: { session: HeadlessSession }) {
	const asked = createAskedStyle("delete");
	return (
		<DefineDialog
			open={asked.isOpen()}
			title={t("edit-styles.delete-title")}
			acceptLabel={t("edit-styles.delete")}
			onOpen={() => undefined}
			onAccept={() => void acceptDelete(props.session, asked.style())}
			onClose={closeStyleDialog}
		>
			<p>{deleteQuestion(asked.style())}</p>
		</DefineDialog>
	);
}
