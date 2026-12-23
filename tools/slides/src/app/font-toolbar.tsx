import {
	AArrowDown,
	AArrowUp,
	Baseline,
	Bold,
	ChevronDown,
	Italic,
	Strikethrough,
	Underline,
} from "lucide-solid";
import { FontBox, fontColourShown, SizeBox } from "../features/font/index.ts";
import type { Session } from "../model/session.ts";
import { t } from "../text.ts";
import { IconButton } from "./icon-button.tsx";
import { MenuButton } from "./menu-button.tsx";
import type { MenuAction, MenuEntry } from "./menu-list.tsx";

/** The Font toolbar: the font, size, style and colour of the text that text commands act on. */
export function FontToolbar(props: {
	session: Session;
	boxes: { readonly font: string; readonly size: number | null };
	disabled: boolean;
	actions: Readonly<
		Record<
			"bold" | "italic" | "underline" | "strikethrough" | "increase" | "decrease" | "colour",
			MenuAction
		>
	>;
	colours: readonly MenuEntry[];
}) {
	return (
		<div role="toolbar" aria-label={t("toolbar.font")} class="slides-frame__toolbar">
			<FontBox session={props.session} font={props.boxes.font} disabled={props.disabled} />
			<SizeBox session={props.session} size={props.boxes.size} disabled={props.disabled} />
			<IconButton action={props.actions.increase} icon={AArrowUp} />
			<IconButton action={props.actions.decrease} icon={AArrowDown} />
			<IconButton action={props.actions.bold} icon={Bold} />
			<IconButton action={props.actions.italic} icon={Italic} />
			<IconButton action={props.actions.underline} icon={Underline} />
			<IconButton action={props.actions.strikethrough} icon={Strikethrough} />
			<IconButton action={props.actions.colour} icon={Baseline} colour={fontColourShown()} />
			<MenuButton
				label={t("font.choose-colour")}
				icon={ChevronDown}
				disabled={props.disabled}
				entries={props.colours}
			/>
		</div>
	);
}
