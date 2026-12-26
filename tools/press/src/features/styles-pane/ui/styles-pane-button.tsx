import { SwatchBook } from "lucide-solid";
import type { MenuAction } from "../../../model/menu-action.ts";
import { IconButton } from "../../../shared/ui/icon-button.tsx";

/** The button of the Styles toolbar that shows and hides the Styles pane. */
export function StylesPaneButton(props: { action: MenuAction }) {
	return <IconButton name={props.action.label} action={props.action} icon={SwatchBook} />;
}
