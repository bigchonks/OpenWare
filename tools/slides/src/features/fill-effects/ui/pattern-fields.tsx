import type { JSX } from "solid-js";
import {
	PATTERN_PRESETS,
	PATTERNS,
	type Pattern,
	type PatternPreset,
} from "../../../model/pattern-fill.ts";
import type { Session } from "../../../model/session.ts";
import { ColourChoice } from "../../../shared/ui/colour-choice.tsx";
import { type Swatch, SwatchGrid } from "../../../shared/ui/swatch-grid.tsx";
import { t } from "../../../text.ts";
import { fillWithPattern } from "../state.ts";
import { PatternPicture } from "./pattern-picture.tsx";
import "./pattern-fields.css";

/** How many patterns a row of the grid has. */
const COLUMNS = 8;

/** The patterns, in the colours of the one that a shape has, and those colours. The menus are the buttons that open the colours. */
export function PatternFields(props: {
	session: Session;
	pattern: Pattern;
	foregroundMenu: JSX.Element;
	backgroundMenu: JSX.Element;
}) {
	const swatch = (preset: PatternPreset): Swatch => ({
		label: t(`pattern.${preset}`),
		hex: props.pattern.background.hex,
		checked: preset === props.pattern.preset,
		picture: () => <PatternPicture pattern={{ ...props.pattern, preset }} />,
		run: () => fillWithPattern(props.session, { pattern: PATTERNS[preset].name }),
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
