import { createSignal } from "solid-js";
import type { MenuAction } from "../../model/menu-action.ts";
import { t } from "../../text.ts";

/** Whether the ruler shows above the document. */
const [rulerShown, setRulerShown] = createSignal(false);

export { rulerShown };

/** The Ruler item of the View menu, which changes the window alone and so nothing of the session. */
export function rulerAction(): MenuAction {
	return {
		label: t("ruler.show"),
		checked: rulerShown(),
		run: () => setRulerShown((isShown) => !isShown),
	};
}
