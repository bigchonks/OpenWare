import type { HeadlessSession, PdfState } from "@openware/tool-sdk/headless";
import { RotateCcw, RotateCw } from "lucide-solid";
import { IconButton } from "../../../shared/ui/icon-button.tsx";
import { t } from "../../../text.ts";

/** The toolbar buttons that turn the selected pages a quarter turn either way, through `session`. */
export function RotateButtons(props: { session: HeadlessSession<PdfState> }) {
	return (
		<>
			<IconButton
				label={t("pages.rotate-left")}
				session={props.session}
				command="pages.rotate-left"
			>
				<RotateCcw aria-hidden="true" />
			</IconButton>
			<IconButton
				label={t("pages.rotate-right")}
				session={props.session}
				command="pages.rotate-right"
			>
				<RotateCw aria-hidden="true" />
			</IconButton>
		</>
	);
}
