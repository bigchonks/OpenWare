import type { HeadlessSession } from "@openware/tool-sdk/headless";
import { createMemo } from "solid-js";
import { FALLBACKS, faceFor } from "../../../model/fonts.ts";
import { currentLayout } from "../../../model/state.ts";
import type { TextLook } from "../../../model/text-look.ts";
import { segmentStyle } from "../../../shared/segment-style.ts";
import { ComboBox } from "../../../shared/ui/combo-box.tsx";
import { t } from "../../../text.ts";
import {
	chooseStyle,
	type StyleState,
	shownStyle,
	showStyleSamples,
	styleChoices,
} from "../state.ts";

/** The sizes that names are drawn between, in points, so that each is legible and the list stays short. */
const LEAST_SIZE = 9;
const MOST_SIZE = 20;

const CAPITALS = { none: "normal", small: "small-caps", all: "all-caps" } as const;

/** How a style's name is drawn in the style, on the colour of the document's paper. */
function sampleStyle(look: TextLook): Record<string, string> {
	const size = Math.min(MOST_SIZE, Math.max(LEAST_SIZE, look.size));
	const paper = currentLayout().pages[0]?.paper.background;
	return {
		...segmentStyle(look, faceFor(look), FALLBACKS),
		"font-size": `${size}pt`,
		"font-variant": CAPITALS[look.capitals],
		"letter-spacing": `${look.spacing}pt`,
		...(paper === undefined ? {} : { "background-color": paper }),
	};
}

/** The Styles toolbar: the box with the style of the selection. */
export function StylesToolbar(props: { session: HeadlessSession; state: StyleState }) {
	const groups = createMemo(() => [
		{
			label: "",
			choices: styleChoices().map((choice) => ({
				value: choice.value,
				label: choice.label,
				get sample() {
					return sampleStyle(choice.look);
				},
				isOnPaper: true,
			})),
		},
	]);
	return (
		<div role="toolbar" aria-label={t("styles.styles")}>
			<ComboBox
				label={t("styles.style")}
				value={props.state.styleBox}
				shown={shownStyle(props.state)}
				groups={groups()}
				disabled={props.state.disabled.includes("style.apply")}
				completes={true}
				onOpen={() => void showStyleSamples()}
				onChoose={(style) => chooseStyle(props.session, style)}
			/>
		</div>
	);
}
