import { AUTOMATIC, NO_COLOUR } from "../../../model/box-elements.ts";
import type { GivenBox } from "../../../model/box-settings.ts";
import { PATTERN_NAMES } from "../../../model/shading.ts";
import { ColourField } from "../../../shared/ui/colour-field.tsx";
import { ListSetting } from "../../../shared/ui/list-setting.tsx";
import { t } from "../../../text.ts";
import { hasInside, type ShownBox } from "../state.ts";
import { BoxPreview } from "./box-preview.tsx";

/** The Shading tab: the fill, the pattern over it, and how they look. */
export function ShadingTab(props: { settings: ShownBox; onChange: (changed: GivenBox) => void }) {
	return (
		<div class="borders-dialog__columns">
			<div class="borders-dialog__fields">
				<ColourField
					label={t("shading.fill")}
					colour={props.settings.fill}
					first={NO_COLOUR}
					onChoose={(fill) => props.onChange({ fill })}
				/>
				<ListSetting
					label={t("shading.pattern")}
					choices={PATTERN_NAMES}
					chosen={props.settings.pattern}
					nameOf={(pattern) => t(`shading.pattern-${pattern}`)}
					onChoose={(pattern) => props.onChange({ pattern })}
				/>
				<ColourField
					label={t("shading.pattern-colour")}
					colour={props.settings.patternColour}
					first={AUTOMATIC}
					disabled={props.settings.pattern === "Clear"}
					onChoose={(patternColour) => props.onChange({ patternColour })}
				/>
			</div>
			<BoxPreview settings={props.settings} hasInside={hasInside(props.settings.applyTo)} />
		</div>
	);
}
