import { For } from "solid-js";
import { runCommand, type Session } from "../../../model/session.ts";
import { DIRECTION_NAMES } from "../../../model/text-direction.ts";
import { MARGIN_SIDES, type MarginSide, MOST_MARGIN } from "../../../model/text-margins.ts";
import { lengthUnit } from "../../../shared/length-unit.ts";
import { CheckField } from "../../../shared/ui/check-field.tsx";
import { ChoiceField } from "../../../shared/ui/choice-field.tsx";
import { NumberField } from "../../../shared/ui/number-field.tsx";
import { RadioGroup } from "../../../shared/ui/radio-group.tsx";
import { t } from "../../../text.ts";
import { AUTOFIT_NAMES, type Autofit, columnsDialog, textLayoutShown } from "../state.ts";
import "./text-layout-fields.css";

/** What the Format Shape pane's Text Box section sets besides where the text sits: its direction, fit, margins, wrapping and columns. */
export function TextLayoutFields(props: {
	session: Session;
	isDisabled: (command: string) => boolean;
}) {
	const isShapeless = () => props.isDisabled("text.margins");
	const margin = (side: MarginSide) => (
		<NumberField
			label={t(`text-layout.${side}-margin`)}
			value={textLayoutShown().margins[side] ?? null}
			most={MOST_MARGIN}
			unit={lengthUnit(navigator.language)}
			disabled={isShapeless()}
			onCommit={(length) =>
				length !== undefined && runCommand(props.session, "text.margins", { [side]: length })
			}
		/>
	);
	return (
		<div class="text-layout-fields">
			<ChoiceField
				label={t("text-layout.direction-field")}
				value={textLayoutShown().direction ?? ""}
				choices={DIRECTION_NAMES.map((value) => ({ value, label: t(`text-layout.${value}`) }))}
				disabled={props.isDisabled("text.direction")}
				onChange={(direction) => runCommand(props.session, "text.direction", { direction })}
			/>
			<RadioGroup<Autofit | "">
				label={t("text-layout.autofit")}
				value={textLayoutShown().autofit ?? ""}
				choices={AUTOFIT_NAMES.map((value) => ({ value, label: t(`text-layout.${value}`) }))}
				disabled={isShapeless()}
				onChange={(mode) => runCommand(props.session, "text.autofit", { mode })}
			/>
			<For each={MARGIN_SIDES}>{margin}</For>
			<CheckField
				label={t("text-layout.wrap")}
				checked={isShapeless() ? false : (textLayoutShown().wraps ?? null)}
				disabled={isShapeless()}
				onChange={(on) => runCommand(props.session, "text.wrap", { on })}
			/>
			<button type="button" disabled={isShapeless()} onClick={columnsDialog.open}>
				{t("text-layout.columns")}
			</button>
		</div>
	);
}
