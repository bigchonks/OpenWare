import type { HeadlessSession } from "@openware/tool-sdk/headless";
import { DefineDialog } from "../../../shared/ui/define-dialog.tsx";
import { t } from "../../../text.ts";
import { acceptLink, closeDialog, isDialogOpen, linkQuestion } from "../state.ts";

/** Asks whether to delete the header or footer that is edited, before its section shows the one before in its place. */
export function LinkHeaderDialog(props: { session: HeadlessSession }) {
	return (
		<DefineDialog
			open={isDialogOpen("link")}
			title={t("header-options.link")}
			acceptLabel={t("header-options.yes")}
			onOpen={() => undefined}
			onAccept={() => void acceptLink(props.session)}
			onClose={closeDialog}
		>
			<p>{linkQuestion()}</p>
		</DefineDialog>
	);
}
