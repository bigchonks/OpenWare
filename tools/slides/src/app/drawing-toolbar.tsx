import { PaintBucket } from "lucide-solid";
import { t } from "../text.ts";
import { MenuButton } from "./menu-button.tsx";
import type { MenuEntry } from "./menu-list.tsx";

/** The Drawing toolbar: how the selected shapes look. */
export function DrawingToolbar(props: { fills: readonly MenuEntry[]; disabled: boolean }) {
	return (
		<div role="toolbar" aria-label={t("toolbar.drawing")} class="slides-frame__toolbar">
			<MenuButton
				label={t("fill.shape")}
				icon={PaintBucket}
				hasArrow
				disabled={props.disabled}
				entries={props.fills}
			/>
		</div>
	);
}
