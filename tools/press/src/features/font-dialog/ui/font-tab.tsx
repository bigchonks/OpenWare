import { createMemo } from "solid-js";
import { AUTOMATIC } from "../../../model/box-elements.ts";
import type { Arguments } from "../../../model/command.ts";
import { currentDocument } from "../../../model/document.ts";
import { allFontChoices, fontChoice, showFontSamples } from "../../../model/font-choices.ts";
import type { ShownFont } from "../../../model/font-settings.ts";
import { FONT_SIZES } from "../../../model/font-sizes.ts";
import {
	FONT_STYLE_NAMES,
	TEXT_SWITCHES,
	UNDERLINE_NAMES,
	type UnderlineStyle,
} from "../../../model/text-settings.ts";
import { ColourField } from "../../../shared/ui/colour-field.tsx";
import { ListSetting } from "../../../shared/ui/list-setting.tsx";
import { TickBoxes } from "../../../shared/ui/tick-boxes.tsx";
import { t } from "../../../text.ts";
import { typedNumber } from "../logic/typed-number.ts";
import { SettingBox } from "./setting-box.tsx";

const SIZES = [
	{ label: "", choices: FONT_SIZES.map((size) => ({ value: String(size), label: String(size) })) },
];

function fontGroups() {
	const { heading, body } = currentDocument().looks.theme.fonts;
	const themed = [
		fontChoice("+Body", t("font-dialog.body-font"), body),
		fontChoice("+Heading", t("font-dialog.heading-font"), heading),
	];
	return [{ label: "", choices: [...themed, ...allFontChoices()] }];
}

function underlineLabel(style: UnderlineStyle): string {
	return style === "(none)" ? t("font-dialog.no-underline") : t(`advanced-find.underline-${style}`);
}

/** The font, its style, size and colour, the underline and the effects. */
export function FontTab(props: { settings: ShownFont; onChange: (changed: Arguments) => void }) {
	const groups = createMemo(fontGroups);
	const fontLabel = () => {
		const { font } = props.settings;
		const listed = groups()[0]?.choices.find(({ value }) => value === font);
		return listed?.label ?? font ?? "";
	};
	return (
		<div class="font-dialog__tab">
			<div class="font-dialog__row">
				<SettingBox
					label={t("font.font")}
					value={props.settings.font ?? ""}
					shown={fontLabel()}
					groups={groups()}
					completes={true}
					onOpen={() => void showFontSamples()}
					onChoose={(font) => props.onChange({ font })}
				/>
				<ListSetting
					label={t("font-dialog.style")}
					choices={FONT_STYLE_NAMES}
					chosen={props.settings.style}
					nameOf={(style) => t(`advanced-find.style-${style}`)}
					onChoose={(style) => props.onChange({ style })}
				/>
				<SettingBox
					label={t("font-dialog.size")}
					value={String(props.settings.size ?? "")}
					groups={SIZES}
					onChoose={(size) => props.onChange({ size: typedNumber(size) })}
				/>
			</div>
			<div class="font-dialog__row">
				<ColourField
					label={t("font.colour")}
					colour={props.settings.colour}
					first={AUTOMATIC}
					onChoose={(colour) => props.onChange({ colour })}
				/>
				<ListSetting
					label={t("font-dialog.underline")}
					choices={UNDERLINE_NAMES}
					chosen={props.settings.underline}
					nameOf={underlineLabel}
					onChoose={(underline) => props.onChange({ underline })}
				/>
				<ColourField
					label={t("font-dialog.underline-colour")}
					colour={props.settings.underlineColour}
					first={AUTOMATIC}
					disabled={props.settings.underline === "(none)"}
					onChoose={(underlineColour) => props.onChange({ underlineColour })}
				/>
			</div>
			<TickBoxes
				class="font-dialog__group"
				heading={t("advanced-find.effects")}
				names={TEXT_SWITCHES}
				labelOf={(name) => t(`advanced-find.${name}`)}
				isOn={(name) => props.settings[name]}
				onChange={props.onChange}
			/>
		</div>
	);
}
