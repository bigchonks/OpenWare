import type { HeadlessSession } from "@openware/tool-sdk/headless";
import {
	AArrowDown,
	AArrowUp,
	Baseline,
	Bold,
	Italic,
	RemoveFormatting,
	Strikethrough,
	Subscript,
	Superscript,
	Underline,
} from "lucide-solid";
import { createMemo, type JSX } from "solid-js";
import { runCommand } from "../../../model/command-actions.ts";
import { showFontSamples } from "../../../model/font-choices.ts";
import { FONT_SIZES } from "../../../model/font-sizes.ts";
import type { MenuAction } from "../../../model/menu-action.ts";
import { ComboBox } from "../../../shared/ui/combo-box.tsx";
import { IconButton } from "../../../shared/ui/icon-button.tsx";
import { MenuButton } from "../../../shared/ui/menu-button.tsx";
import { t } from "../../../text.ts";
import { type FontState, fontActions, fontGroups, setSizeBox } from "../state.ts";
import "./font-toolbar.css";

/** The number typed into the Font Size box, with a point or a comma. */
function typedSize(text: string): number {
	return Number.parseFloat(text.trim().replace(",", "."));
}

const SIZE_GROUPS = [
	{ label: "", choices: FONT_SIZES.map((size) => ({ value: String(size), label: String(size) })) },
];

/** The Font toolbar: the font, size, style, script and colour of the selected text. */
export function FontToolbar(props: {
	session: HeadlessSession;
	state: FontState;
	/** The menu of the arrow beside Underline. */
	underlines: MenuAction;
	/** What stands before Font Colour. */
	children: JSX.Element;
}) {
	const actions = createMemo(() => fontActions(props.session, props.state));
	const fonts = createMemo(fontGroups);
	const isDisabled = (command: string) => props.state.disabled.includes(command);
	const run = (command: string, args: Readonly<Record<string, unknown>>) =>
		void runCommand(props.session, command, args);
	return (
		<div role="toolbar" aria-label={t("font.font")} class="font-toolbar">
			<ComboBox
				label={t("font.font")}
				value={props.state.fontBoxes.font}
				groups={fonts()}
				disabled={isDisabled("text.font")}
				completes={true}
				onOpen={() => void showFontSamples()}
				onChoose={(font) => run("text.font", { font })}
			/>
			<ComboBox
				label={t("font.size")}
				value={String(props.state.fontBoxes.size ?? "")}
				groups={SIZE_GROUPS}
				disabled={isDisabled("text.font-size")}
				isNarrow={true}
				onReady={setSizeBox}
				onChoose={(size) => run("text.font-size", { size: typedSize(size) })}
			/>
			<IconButton name={t("font.increase")} action={actions().increase} icon={AArrowUp} />
			<IconButton name={t("font.decrease")} action={actions().decrease} icon={AArrowDown} />
			<IconButton name={t("font.bold")} action={actions().bold} icon={Bold} />
			<IconButton name={t("font.italic")} action={actions().italic} icon={Italic} />
			<span class="font-toolbar__pair">
				<IconButton name={t("font.underline")} action={actions().underline} icon={Underline} />
				<MenuButton
					label={t("font.choose-underline")}
					actions={props.underlines.submenu ?? []}
					disabled={props.underlines.disabled}
					isArrow={true}
				/>
			</span>
			<IconButton
				name={t("font.strikethrough")}
				action={actions().strikethrough}
				icon={Strikethrough}
			/>
			<IconButton name={t("font.subscript")} action={actions().subscript} icon={Subscript} />
			<IconButton name={t("font.superscript")} action={actions().superscript} icon={Superscript} />
			{props.children}
			<span class="font-toolbar__pair">
				<IconButton name={t("font.colour")} action={actions().lastColour} icon={Baseline} />
				<MenuButton
					label={t("font.choose-colour")}
					actions={actions().chooseColour.submenu}
					disabled={actions().chooseColour.disabled}
					isArrow={true}
				/>
			</span>
			<IconButton name={t("font.clear")} action={actions().clear} icon={RemoveFormatting} />
		</div>
	);
}
