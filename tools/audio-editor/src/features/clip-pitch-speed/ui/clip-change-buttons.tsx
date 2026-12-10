import { Show } from "solid-js";
import { type Args, runOnTrack } from "../../../model/command.ts";
import type { Clip, Track } from "../../../model/project.ts";
import { t } from "../../../text.ts";
import { openDialog, pitchOf, pitchSpeedCommand, speedOf } from "../state.ts";
import "./clip-change-buttons.css";

/** A pitch change as its Clip pitch button shows it, with its sign, such as +12 or -0.5. */
const signed = (pitch: number) => (pitch > 0 ? `+${pitch}` : String(pitch));

/** A clip's Clip pitch and Clip speed buttons, in its title bar while its pitch or speed is changed, each named for what it changes and showing its value: a click opens Pitch and Speed, and Ctrl and a click resets it. */
export function ClipChangeButtons(props: { track: Track; clip: Clip }) {
	const click = (event: MouseEvent, reset: Args) => {
		if (!(event.ctrlKey || event.metaKey)) {
			openDialog(props);
			return;
		}
		const clip = props.track.clips.indexOf(props.clip);
		runOnTrack(pitchSpeedCommand, props.track, { clip, ...reset });
	};
	return (
		<>
			<Show when={pitchOf(props.clip) !== 0}>
				<button
					type="button"
					class="clip-change"
					title={t("Clip pitch {value}", { value: signed(pitchOf(props.clip)) })}
					onClick={(event) => click(event, { semitones: 0, cents: 0 })}
				>
					<span class="visually-hidden">{t("Clip pitch")}</span>
					<span aria-hidden="true">{signed(pitchOf(props.clip))}</span>
				</button>
			</Show>
			<Show when={speedOf(props.clip) !== 100}>
				<button
					type="button"
					class="clip-change"
					title={t("Clip speed {value}", { value: `${speedOf(props.clip)}%` })}
					onClick={(event) => click(event, { speed: 100 })}
				>
					<span class="visually-hidden">{t("Clip speed")}</span>
					<span aria-hidden="true">{`${speedOf(props.clip)}%`}</span>
				</button>
			</Show>
		</>
	);
}
