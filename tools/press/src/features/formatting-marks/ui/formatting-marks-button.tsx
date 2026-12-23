import type { HeadlessSession } from "@openware/tool-sdk/headless";
import { Pilcrow } from "lucide-solid";
import type { CommandState } from "../../../model/command-actions.ts";
import { IconButton } from "../../../shared/ui/icon-button.tsx";
import { t } from "../../../text.ts";
import { formattingMarksAction } from "../state.ts";

/** The last button of the Paragraph toolbar, which shows and hides the formatting marks. */
export function FormattingMarksButton(props: { session: HeadlessSession; state: CommandState }) {
	return (
		<IconButton
			name={t("marks.show")}
			action={formattingMarksAction(props.session, props.state)}
			icon={Pilcrow}
		/>
	);
}
