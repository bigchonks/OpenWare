import type { JSX } from "solid-js";
import {
	PATTERN_PRESETS,
	PATTERNS,
	type Pattern,
	type PatternPreset,
} from "../../model/pattern-fill.ts";
import { t } from "../../text.ts";
import { ColourChoice } from "./colour-choice.tsx";
import { PatternPicture } from "./pattern-picture.tsx";
import { type Swatch, SwatchGrid } from "./swatch-grid.tsx";
import "./pattern-fields.css";

/** How many patterns a row of the grid has. */
const COLUMNS = 8;

/** The patterns, in the colours of the one in use, and those colours. The menus are the buttons that open the colours. */
export function PatternFields(props: {
	pattern: Pattern;
	foregroundMenu: JSX.Element;
	backgroundMenu: JSX.Element;
	/** Takes the name of the pattern chosen, as commands take it. */
	onChoose: (pattern: string) => void;
}) {
	const swatch = (preset: PatternPreset): Swatch => ({
		label: t(`pattern.${preset}`),
		hex: props.pattern.background.hex,
		checked: preset === props.pattern.preset,
		picture: () => <PatternPicture pattern={{ ...props.pattern, preset }} />,
		run: () => props.onChoose(PATTERNS[preset].name),
	});
	const rows = () =>
		Array.from({ length: Math.ceil(PATTERN_PRESETS.length / COLUMNS) }, (_, row) =>
			PATTERN_PRESETS.slice(row * COLUMNS, (row + 1) * COLUMNS).map(swatch),
		);
	return (
		<>
			<div class="pattern-fields__patterns">
				<SwatchGrid
					label={t("fill-effects.patterns")}
					rows={rows()}
					onChoose={(chosen) => chosen.run()}
				/>
			</div>
			<ColourChoice menu={props.foregroundMenu} hex={props.pattern.foreground.hex} />
			<ColourChoice menu={props.backgroundMenu} hex={props.pattern.background.hex} />
		</>
	);
}
