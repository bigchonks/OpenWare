import { BookCheck, BookX } from "lucide-solid";
import type { MenuAction } from "../../../model/menu-action.ts";
import { StatusButton } from "../../../shared/ui/status-button.tsx";
import { t } from "../../../text.ts";

/** The status bar's button that checks the spelling. Its icon shows whether there are errors, and its tooltip how many. A right-click opens a menu. */
export function SpellingButton(props: {
	action: MenuAction;
	menu: readonly MenuAction[];
	hasErrors: boolean;
}) {
	return (
		<StatusButton
			name={t("spelling.title")}
			action={props.action}
			icon={props.hasErrors ? BookX : BookCheck}
			menuLabel={t("spelling.title")}
			menu={props.menu}
		/>
	);
}
