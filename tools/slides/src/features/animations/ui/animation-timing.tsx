import { runCommand, type Session } from "../../../model/session.ts";
import { START_NAMES } from "../../../model/start-names.ts";
import { ChoiceField } from "../../../shared/ui/choice-field.tsx";
import { NumberField } from "../../../shared/ui/number-field.tsx";
import { t } from "../../../text.ts";
import { DELAYS, DURATIONS, hasLastingEffect, shownTiming } from "../state.ts";
import "./animation-timing.css";

const SECONDS = { name: "seconds", points: 1, step: 0.25 } as const;

/** When the selected effects start, how long they last and how long they wait. */
export function AnimationTiming(props: {
	session: Session;
	isDisabled: (command: string) => boolean;
}) {
	const set = (command: string) => (seconds: number | undefined) => {
		// What is no number goes to the command too, which tells what is wrong with it.
		runCommand(props.session, command, { seconds: seconds ?? Number.NaN });
	};
	const starts = Object.values(START_NAMES).map((start) => ({
		value: start,
		label: t(`animation.start.${start}`),
	}));
	return (
		<div class="animation-timing">
			<ChoiceField
				label={t("animation.start")}
				value={shownTiming()?.start ?? ""}
				choices={starts}
				disabled={props.isDisabled("animation.start")}
				onChange={(start) => runCommand(props.session, "animation.start", { start })}
			/>
			<NumberField
				label={t("animation.duration")}
				value={hasLastingEffect() ? (shownTiming()?.duration ?? null) : null}
				{...DURATIONS}
				unit={SECONDS}
				disabled={props.isDisabled("animation.duration") || !hasLastingEffect()}
				onCommit={set("animation.duration")}
			/>
			<NumberField
				label={t("animation.delay")}
				value={shownTiming()?.delay ?? null}
				{...DELAYS}
				unit={SECONDS}
				disabled={props.isDisabled("animation.delay")}
				onCommit={set("animation.delay")}
			/>
		</div>
	);
}
