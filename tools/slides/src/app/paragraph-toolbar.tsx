import { TextAlignCenter, TextAlignEnd, TextAlignJustify, TextAlignStart } from "lucide-solid";
import { t } from "../text.ts";
import { IconButton } from "./icon-button.tsx";
import type { MenuAction } from "./menu-list.tsx";

/** The Paragraph toolbar: how the paragraphs that paragraph commands act on are aligned. */
export function ParagraphToolbar(props: {
	actions: Readonly<Record<"left" | "centre" | "right" | "justify", MenuAction>>;
}) {
	return (
		<div role="toolbar" aria-label={t("toolbar.paragraph")} class="slides-frame__toolbar">
			<IconButton action={props.actions.left} icon={TextAlignStart} />
			<IconButton action={props.actions.centre} icon={TextAlignCenter} />
			<IconButton action={props.actions.right} icon={TextAlignEnd} />
			<IconButton action={props.actions.justify} icon={TextAlignJustify} />
		</div>
	);
}
