import { ListChecks } from "lucide-solid";
import { isSelectingSeveral, setSelectingSeveral } from "../model/select-several.ts";
import { t } from "../text.ts";
import { IconButton } from "./icon-button.tsx";

/** The toggle that makes each tap add a slide, an object or a cell to the selection, or take it out, as Ctrl and a click does. Only touch screens show it. */
export function SelectSeveral() {
	const action = () => ({
		label: t("select.several"),
		checked: isSelectingSeveral(),
		run: () => setSelectingSeveral((on) => !on),
	});
	return (
		<div class="touch-only icon-button--small">
			<IconButton action={action()} icon={ListChecks} />
		</div>
	);
}
