import { currentSlide } from "../../../model/document.ts";
import { FONTS } from "../../../model/fonts.ts";
import { requestFont } from "../../../model/request-font.ts";
import { runCommand, type Session } from "../../../model/session.ts";
import { fontFamily } from "../../../shared/font-family.ts";
import { t } from "../../../text.ts";
import { type Choice, ChoiceBox } from "./choice-box.tsx";

/** A font as the box lists it, drawn in itself. */
function fontChoice(value: string, label: string, font: string): Choice {
	return { value, label, style: { "font-family": `"${fontFamily(font)}", sans-serif` } };
}

/** The Font box: shows the text's font and takes another, from its list or typed. */
export function FontBox(props: { session: Session; font: string; disabled: boolean }) {
	const themeFonts = () => {
		const { heading, body } = currentSlide()?.master.theme.fonts ?? { heading: "", body: "" };
		return [
			fontChoice("+Heading", t("font.headings", { font: heading }), heading),
			fontChoice("+Body", t("font.body", { font: body }), body),
		];
	};
	const groups = () => [
		{ label: t("font.theme-fonts"), choices: themeFonts() },
		{ label: t("font.all-fonts"), choices: FONTS.map((font) => fontChoice(font, font, font)) },
	];
	return (
		<ChoiceBox
			label={t("format.font")}
			value={props.font}
			groups={groups()}
			disabled={props.disabled}
			onOpen={() => {
				for (const font of FONTS) requestFont(font);
			}}
			onChoose={(font) => runCommand(props.session, "text.font", { font })}
		/>
	);
}
