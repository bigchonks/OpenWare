import type { HeadlessSession, PdfState } from "@openware/tool-sdk/headless";
import { Redo2, Undo2 } from "lucide-solid";
import { IconButton } from "../../../shared/ui/icon-button.tsx";
import { t } from "../../../text.ts";

/** The toolbar's Undo and Redo buttons, which run their commands through `session`. */
export function HistoryButtons(props: { session: HeadlessSession<PdfState> }) {
	return (
		<>
			<IconButton
				label={t("history.undo")}
				shortcut="Ctrl+Z"
				session={props.session}
				command="history.undo"
			>
				<Undo2 aria-hidden="true" />
			</IconButton>
			<IconButton
				label={t("history.redo")}
				shortcut="Ctrl+Shift+Z"
				session={props.session}
				command="history.redo"
			>
				<Redo2 aria-hidden="true" />
			</IconButton>
		</>
	);
}
