import { ImagePlus, PaintBucket, PencilLine, Shapes, TextCursorInput } from "lucide-solid";
import { t } from "../text.ts";
import { IconButton } from "./icon-button.tsx";
import { MenuButton } from "./menu-button.tsx";
import type { MenuAction, MenuEntry } from "./menu-list.tsx";

/** The Drawing toolbar: shapes to draw, pictures to insert, and how the selected ones look. */
export function DrawingToolbar(props: {
	shapes: readonly MenuEntry[];
	textBox: MenuAction;
	/** Inserts pictures. */
	picture: MenuAction;
	fills: readonly MenuEntry[];
	outlines: readonly MenuEntry[];
	/** Tells whether a command does not apply now. */
	isDisabled: (command: string) => boolean;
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
			<IconButton action={props.picture} icon={ImagePlus} />
			<MenuButton
				label={t("fill.shape")}
				icon={PaintBucket}
				hasArrow
				disabled={props.isDisabled("shape.fill")}
				entries={props.fills}
			/>
			<MenuButton
				label={t("outline.shape")}
				icon={PencilLine}
				hasArrow
				disabled={props.isDisabled("shape.outline")}
				entries={props.outlines}
			/>
		</div>
	);
}
