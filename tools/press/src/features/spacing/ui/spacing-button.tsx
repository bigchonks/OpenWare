import type { HeadlessSession } from "@openware/tool-sdk/headless";
import { LineHeight } from "lucide-solid";
import type { CommandState } from "../../../model/command-actions.ts";
import { MenuButton } from "../../../shared/ui/menu-button.tsx";
import { t } from "../../../text.ts";
import { spacingActions } from "../state.ts";

/** The button of the Paragraph toolbar that opens the items of the Spacing menu under it. */
export function SpacingButton(props: { session: HeadlessSession; state: CommandState }) {
	return (
		<MenuButton
			label={t("spacing.button")}
			icon={LineHeight}
			actions={spacingActions(props.session, props.state)}
			disabled={props.state.disabled.includes("paragraph.line-spacing")}
		/>
	);
}
