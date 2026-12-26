import { createSignal } from "solid-js";
import { runCommand, type Session } from "../../../model/session.ts";
import { askedSection } from "../../../model/task-pane.ts";
import { lengthUnit } from "../../../shared/length-unit.ts";
import { ChoiceField } from "../../../shared/ui/choice-field.tsx";
import { NumberField } from "../../../shared/ui/number-field.tsx";
import { PaneSection } from "../../../shared/ui/pane-section.tsx";
import { t } from "../../../text.ts";
import { type Origin, positionShown, SLIDE_REACH } from "../state.ts";

function originChoices(): { value: Origin; label: string }[] {
	return [
		{ value: "top-left", label: t("format-shape.top-left") },
		{ value: "centre", label: t("format-shape.centre") },
	];
}

/** The Format Shape pane's Position section: where the top left corner of the selected objects' frames lies, measured from a point of the slide. */
export function PositionSection(props: { session: Session; disabled: boolean }) {
	const [xFrom, setXFrom] = createSignal<Origin>("top-left");
	const [yFrom, setYFrom] = createSignal<Origin>("top-left");
	const shown = () => positionShown(xFrom(), yFrom());
	const place = (args: Readonly<Record<string, unknown>>) =>
		runCommand(props.session, "object.position", args);
	return (
		<PaneSection name="position" title={t("format-shape.position")}>
			<NumberField
				label={t("format-shape.horizontal")}
				value={shown().x}
				{...SLIDE_REACH}
				unit={lengthUnit(navigator.language)}
				disabled={props.disabled}
				isAskedFor={askedSection() === "position"}
				onCommit={(x) => x !== undefined && place({ x, xFrom: xFrom() })}
			/>
			<ChoiceField
				label={t("format-shape.horizontal-from")}
				value={xFrom()}
				choices={originChoices()}
				disabled={props.disabled}
				onChange={setXFrom}
			/>
			<NumberField
				label={t("format-shape.vertical")}
				value={shown().y}
				{...SLIDE_REACH}
				unit={lengthUnit(navigator.language)}
				disabled={props.disabled}
				onCommit={(y) => y !== undefined && place({ y, yFrom: yFrom() })}
			/>
			<ChoiceField
				label={t("format-shape.vertical-from")}
				value={yFrom()}
				choices={originChoices()}
				disabled={props.disabled}
				onChange={setYFrom}
			/>
		</PaneSection>
	);
}
