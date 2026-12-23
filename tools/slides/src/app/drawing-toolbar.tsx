import { PaintBucket, Shapes, TextCursorInput } from "lucide-solid";
import { t } from "../text.ts";
import { IconButton } from "./icon-button.tsx";
import { MenuButton } from "./menu-button.tsx";
import type { MenuAction, MenuEntry } from "./menu-list.tsx";

/** The Drawing toolbar: shapes to draw, and how the selected ones look. */
export function DrawingToolbar(props: {
	shapes: readonly MenuEntry[];
	textBox: MenuAction;
	fills: readonly MenuEntry[];
	/** Whether no shape is selected that takes a fill. */
	disabled: boolean;
}) {
	return (
		<div role="toolbar" aria-label={t("toolbar.drawing")} class="slides-frame__toolbar">
			<MenuButton
				label={t("insert.shapes")}
				icon={Shapes}
				hasArrow
				disabled={props.textBox.disabled ?? false}
				entries={props.shapes}
			/>
			<IconButton action={props.textBox} icon={TextCursorInput} />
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
