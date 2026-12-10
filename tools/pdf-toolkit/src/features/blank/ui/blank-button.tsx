import type { HeadlessSession, PdfState } from "@openware/tool-sdk/headless";
import { FilePlus } from "lucide-solid";
import { IconButton } from "../../../shared/ui/icon-button.tsx";
import { t } from "../../../text.ts";

/** The toolbar button that puts a blank page right after the last selected page, through
 * `session`. */
export function BlankButton(props: { session: HeadlessSession<PdfState> }) {
	return (
		<IconButton
			label={t("pages.insert-blank")}
			session={props.session}
			command="pages.insert-blank"
		>
			<FilePlus aria-hidden="true" />
		</IconButton>
	);
}
