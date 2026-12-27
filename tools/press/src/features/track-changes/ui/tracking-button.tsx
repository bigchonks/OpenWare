import { FilePenLine } from "lucide-solid";
import type { MenuAction } from "../../../model/menu-action.ts";
import { StatusButton } from "../../../shared/ui/status-button.tsx";
import { t } from "../../../text.ts";

/** The status bar's toggle for Track Changes, with a menu that a right-click opens. */
export function TrackingButton(props: { action: MenuAction }) {
	return (
		<StatusButton
			name={props.action.label}
			action={props.action}
			icon={FilePenLine}
			menuLabel={t("tracking.menu")}
			menu={[props.action]}
		/>
	);
}
