import { BookCheck, BookX } from "lucide-solid";
import type { MenuAction } from "../../../model/menu-action.ts";
import { IconButton } from "../../../shared/ui/icon-button.tsx";
import { t } from "../../../text.ts";
import "./spelling-button.css";

/** The status bar's button that checks the spelling. Its icon shows whether there are errors, and its tooltip how many. */
export function SpellingButton(props: { action: MenuAction; hasErrors: boolean }) {
	return (
		<span class="spelling-button">
			<IconButton
				name={t("spelling.title")}
				action={props.action}
				icon={props.hasErrors ? BookX : BookCheck}
			/>
		</span>
	);
}
