import { BookOpen, FileText, Globe } from "lucide-solid";
import type { MenuAction } from "../../../model/menu-action.ts";
import { IconButton } from "../../../shared/ui/icon-button.tsx";
import "./view-buttons.css";

/** The status bar's buttons for the views, the one of the view that is shown pressed. */
export function ViewButtons(props: {
	actions: { readonly read: MenuAction; readonly print: MenuAction; readonly web: MenuAction };
}) {
	const buttons = () => props.actions;
	return (
		<div class="view-buttons">
			<IconButton name={buttons().read.label} action={buttons().read} icon={BookOpen} />
			<IconButton name={buttons().print.label} action={buttons().print} icon={FileText} />
			<IconButton name={buttons().web.label} action={buttons().web} icon={Globe} />
		</div>
	);
}
