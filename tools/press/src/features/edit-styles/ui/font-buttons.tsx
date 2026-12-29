import { Bold, Italic, Underline } from "lucide-solid";
import { AUTOMATIC } from "../../../model/box-elements.ts";
import { FONT_SIZES } from "../../../model/font-sizes.ts";
import { typedNumber } from "../../../shared/typed-number.ts";
import { ColourField } from "../../../shared/ui/colour-field.tsx";
import { FontSetting } from "../../../shared/ui/font-setting.tsx";
import { IconButton } from "../../../shared/ui/icon-button.tsx";
import { SettingBox } from "../../../shared/ui/setting-box.tsx";
import { t } from "../../../text.ts";
import type { StyleForm } from "../state.ts";

/** The name of the font style that is bold, italic, both or neither. */
function styleName(isBold: boolean, isItalic: boolean) {
	if (isBold) return isItalic ? "Bold Italic" : "Bold";
	return isItalic ? "Italic" : "Regular";
}

/** The font, the size, the colour and the usual effects of a style. */
export function FontButtons(props: { form: StyleForm }) {
	const font = () => props.form.draft().settings.font;
	const change = (changed: Readonly<Record<string, unknown>>) =>
		props.form.change({ font: changed });
	const isBold = () => font().style === "Bold" || font().style === "Bold Italic";
	const isItalic = () => font().style === "Italic" || font().style === "Bold Italic";
	const isUnderlined = () => font().underline !== "(none)";
	return (
		<fieldset class="style-form__buttons" aria-label={t("edit-styles.font-buttons")}>
			<FontSetting font={font().font ?? ""} onChoose={(name) => change({ font: name })} />
			<SettingBox
				label={t("font.size")}
				value={String(font().size ?? "")}
				groups={[
					{
						label: "",
						choices: FONT_SIZES.map((size) => ({ value: String(size), label: String(size) })),
					},
				]}
				onChoose={(size) => change({ size: typedNumber(size) })}
			/>
			<IconButton
				name={t("font.bold")}
				action={{
					label: t("font.bold"),
					checked: isBold(),
					run: () => change({ style: styleName(!isBold(), isItalic()) }),
				}}
				icon={Bold}
			/>
			<IconButton
				name={t("font.italic")}
				action={{
					label: t("font.italic"),
					checked: isItalic(),
					run: () => change({ style: styleName(isBold(), !isItalic()) }),
				}}
				icon={Italic}
			/>
			<IconButton
				name={t("font.underline")}
				action={{
					label: t("font.underline"),
					checked: isUnderlined(),
					run: () => change({ underline: isUnderlined() ? "(none)" : "Single" }),
				}}
				icon={Underline}
			/>
			<ColourField
				label={t("font.colour")}
				colour={font().colour}
				first={AUTOMATIC}
				onChoose={(colour) => change({ colour })}
			/>
		</fieldset>
	);
}
