import type { HeadlessSession, PdfState } from "@openware/tool-sdk/headless";
import { Trash2 } from "lucide-solid";
import { IconButton } from "../../../shared/ui/icon-button.tsx";
import { t } from "../../../text.ts";

/** The toolbar button that removes the selected pages through `session`. */
export function DeleteButton(props: { session: HeadlessSession<PdfState> }) {
	return (
		<IconButton
			label={t("pages.delete")}
			shortcut={t("key.delete")}
			session={props.session}
			command="pages.delete"
		>
			<Trash2 aria-hidden="true" />
		</IconButton>
	);
}
