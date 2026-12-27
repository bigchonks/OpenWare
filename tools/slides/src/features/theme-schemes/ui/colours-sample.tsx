import type { SlidesThemeColours } from "@openware/tool-sdk/headless";
import { For } from "solid-js";
import { t } from "../../../text.ts";
import "./colours-sample.css";

const ACCENTS = ["accent1", "accent2", "accent3", "accent4", "accent5", "accent6"] as const;

/** The links of the sample, with the line that each stands on. */
const LINKS = [
	{ colour: "hyperlink", line: 56 },
	{ colour: "followedHyperlink", line: 74 },
] as const;

/** A slide in the colours of a scheme: a background with a text and links, over bars in the accents. It is a picture, whose colours are the person's to choose. */
function SamplePage(props: { colours: SlidesThemeColours; background: string; text: string }) {
	return (
		<svg class="colours-sample__page" viewBox="0 0 208 117" aria-hidden="true">
			<rect width="208" height="117" style={{ fill: props.background }} />
			<text class="colours-sample__title" x="12" y="32" style={{ fill: props.text }}>
				{t("design.theme-sample")}
			</text>
			<For each={LINKS}>
				{({ colour, line }) => (
					<text
						class="colours-sample__link"
						x="12"
						y={line}
						style={{ fill: props.colours[colour] }}
					>
						{t(`theme-schemes.${colour}`)}
					</text>
				)}
			</For>
			<For each={ACCENTS}>
				{(accent, index) => (
					<rect
						x={12 + index() * 31}
						y="86"
						width="29"
						height="20"
						style={{ fill: props.colours[accent] }}
					/>
				)}
			</For>
		</svg>
	);
}

/** Two sample slides in the colours of a scheme, one light and one dark. */
export function ColoursSample(props: { colours: SlidesThemeColours }) {
	return (
		<div class="colours-sample">
			<SamplePage
				colours={props.colours}
				background={props.colours.light1}
				text={props.colours.dark1}
			/>
			<SamplePage
				colours={props.colours}
				background={props.colours.dark2}
				text={props.colours.light2}
			/>
		</div>
	);
}
