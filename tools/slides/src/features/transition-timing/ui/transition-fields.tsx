import type { Openware } from "@openware/tool-sdk";
import { LONGEST_TRANSITION } from "../../../model/transition.ts";
import { CheckField } from "../../../shared/ui/check-field.tsx";
import { FieldGroup } from "../../../shared/ui/field-group.tsx";
import { NumberField } from "../../../shared/ui/number-field.tsx";
import { t } from "../../../text.ts";
import {
	hasDuration,
	isSilent,
	SHORTEST_TRANSITION,
	type Timing,
	type TypedTiming,
} from "../state.ts";
import { SoundField } from "./sound-field.tsx";

const SECONDS = { name: "seconds", points: 1, step: 0.25 } as const;

/** How long the transition lasts and what it sounds like. */
export function TransitionFields(props: {
	openware: Openware;
	timing: Timing;
	onType: (changed: TypedTiming) => void;
	onSound: (sound: Pick<TypedTiming, "sound" | "files">) => void;
}) {
	return (
		<FieldGroup name={t("timing.transition")}>
			<NumberField
				label={t("timing.duration")}
				value={hasDuration() ? props.timing.duration : null}
				least={SHORTEST_TRANSITION}
				most={LONGEST_TRANSITION}
				unit={SECONDS}
				disabled={!hasDuration()}
				onChange={(duration) => props.onType({ duration: duration ?? Number.NaN })}
			/>
			<SoundField openware={props.openware} sound={props.timing.sound} onChange={props.onSound} />
			<CheckField
				label={t("timing.loop")}
				checked={props.timing.loop}
				disabled={isSilent(props.timing.sound)}
				onChange={(loop) => props.onType({ loop })}
			/>
		</FieldGroup>
	);
}
