import { createMemo } from "solid-js";
import { currentDocument } from "../../model/document.ts";
import { allFontChoices, fontChoice, showFontSamples } from "../../model/font-choices.ts";
import { t } from "../../text.ts";
import { SettingBox } from "./setting-box.tsx";

/** The theme's fonts, then every font of the app. */
function fontGroups() {
	const { heading, body } = currentDocument().looks.theme.fonts;
	const themed = [
		fontChoice("+Body", t("font-dialog.body-font"), body),
		fontChoice("+Heading", t("font-dialog.heading-font"), heading),
	];
	return [{ label: "", choices: [...themed, ...allFontChoices()] }];
}

/** The font that a dialog sets, typed or chosen from the list. */
export function FontSetting(props: {
	/** Its name, or +Body or +Heading for one of the theme's. */
	font: string;
	disabled?: boolean;
	onChoose: (font: string) => void;
}) {
	const groups = createMemo(fontGroups);
	const shown = () => {
		const listed = groups()[0]?.choices.find(({ value }) => value === props.font);
		return listed?.label ?? props.font;
	};
	return (
		<SettingBox
			label={t("font.font")}
			value={props.font}
			shown={shown()}
			groups={groups()}
			completes={true}
			disabled={props.disabled === true}
			onOpen={() => void showFontSamples()}
			onChoose={props.onChoose}
		/>
	);
}
