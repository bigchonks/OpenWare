import type { HeadlessSession, PdfState } from "@openware/tool-sdk/headless";
import { Copy } from "lucide-solid";
import { IconButton } from "../../../shared/ui/icon-button.tsx";
import { t } from "../../../text.ts";

/** The toolbar button that puts a copy of each selected page right after it, through `session`. */
export function DuplicateButton(props: { session: HeadlessSession<PdfState> }) {
	return (
		<IconButton label={t("pages.duplicate")} session={props.session} command="pages.duplicate">
			<Copy aria-hidden="true" />
		</IconButton>
	);
}
