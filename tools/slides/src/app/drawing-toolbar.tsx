import { ImagePlus, PaintBucket, PencilLine, Shapes, Table, TextCursorInput } from "lucide-solid";
import { t } from "../text.ts";
import { IconButton } from "./icon-button.tsx";
import { MenuButton } from "./menu-button.tsx";
import type { MenuAction, MenuEntry } from "./menu-list.tsx";

/** The Drawing toolbar: shapes to draw, pictures and tables to insert, and how the selected ones look. */
export function DrawingToolbar(props: {
	shapes: readonly MenuEntry[];
	textBox: MenuAction;
	/** Inserts pictures. */
	picture: MenuAction;
	/** The sizes of table to insert, and the other ways to make one. */
	tables: readonly MenuEntry[];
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
				label={t("table.insert")}
				icon={Table}
				hasArrow
				disabled={props.isDisabled("table.insert")}
				entries={props.tables}
			/>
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
