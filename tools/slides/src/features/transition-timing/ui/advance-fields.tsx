import { LONGEST_WAIT } from "../../../model/transition.ts";
import { CheckField } from "../../../shared/ui/check-field.tsx";
import { FieldGroup } from "../../../shared/ui/field-group.tsx";
import { t } from "../../../text.ts";
import type { Timing, TypedTiming } from "../state.ts";
import { ClockField } from "./clock-field.tsx";
import "./advance-fields.css";

/** When the show goes on from the slide. */
export function AdvanceFields(props: { timing: Timing; onType: (changed: TypedTiming) => void }) {
	const time = () => (props.timing.after === false ? 0 : props.timing.after);
	return (
		<FieldGroup name={t("timing.advance-slide")}>
			<CheckField
				label={t("timing.on-mouse-click")}
				checked={props.timing.onMouseClick}
				onChange={(onMouseClick) => props.onType({ onMouseClick })}
			/>
			<div class="advance-fields__after">
				<CheckField
					label={t("timing.after")}
					checked={props.timing.after !== false}
					onChange={(isOn) => props.onType({ after: isOn ? 0 : false })}
				/>
				<ClockField
					label={t("timing.after")}
					seconds={time()}
					most={LONGEST_WAIT}
					onChange={(after) => props.onType({ after: after ?? Number.NaN })}
				/>
			</div>
		</FieldGroup>
	);
}
