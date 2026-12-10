import { Headphones, SlidersHorizontal, VolumeX } from "lucide-solid";
import { Show } from "solid-js";
import { runOnTrack } from "../../../model/command.ts";
import type { Track } from "../../../model/project.ts";
import { IconButton } from "../../../shared/ui/icon-button.tsx";
import { t, translate } from "../../../text.ts";
import {
	GAIN_LIMIT,
	gainCommand,
	muteCommand,
	PAN_LIMIT,
	panCommand,
	soloCommand,
} from "../state.ts";
import "./track-mixer.css";

/** What a slider of the mixer reads and how far its keys move it. */
interface MixSliderProps {
	label: string;
	value: number;
	text: string;
	limit: number;
	step: number;
	page: number;
	onSet: (value: number) => void;
}
/** A slider of the mixer: the arrow keys move it a step, Page Up and Page Down a page, and a double-click resets it. */
function MixSlider(props: MixSliderProps) {
	const onKeyDown = (event: KeyboardEvent) => {
		const sign = { PageUp: 1, PageDown: -1 }[event.key];
		if (sign === undefined) return;
		event.preventDefault();
		props.onSet(props.value + sign * props.page);
	};
	return (
		<input
			type="range"
			class="track-mixer__slider"
			aria-label={props.label}
			aria-valuetext={props.text}
			title={`${props.label}: ${props.text}`}
			min={-props.limit}
			max={props.limit}
			step={props.step}
			value={props.value}
			onChange={(event) => props.onSet(Number(event.currentTarget.value))}
			onKeyDown={onKeyDown}
			onDblClick={() => props.onSet(0)}
		/>
	);
}
const gainText = (gain: number) =>
	t("{value} dB", { value: `${gain >= 0 ? "+" : ""}${gain.toFixed(1)}` });
function panText(pan: number): string {
	const percent = Math.abs(pan);
	if (pan === 0) return t("Center");
	return pan < 0 ? t("{percent}% Left", { percent }) : t("{percent}% Right", { percent });
}
/** A track's Mute and Solo toggles and a button running `extra`, as small icon buttons in a row, and its Gain and Pan sliders below them, in its control panel and its strip of the Mixer. */
export function TrackMixer(props: { track: Track; extra?: typeof muteCommand }) {
	const run = (command: typeof muteCommand) => () => runOnTrack(command, props.track);
	return (
		<div class="track-mixer">
			<div class="track-mixer__buttons">
				<IconButton
					small
					label={t("Mute")}
					icon={VolumeX}
					pressed={props.track.mute}
					onClick={run(muteCommand)}
				/>
				<IconButton
					small
					label={t("Solo")}
					icon={Headphones}
					pressed={props.track.solo}
					onClick={run(soloCommand)}
				/>
				<Show when={props.extra}>
					{(extra) => (
						<IconButton
							small
							label={translate(extra().name)}
							icon={SlidersHorizontal}
							onClick={run(extra())}
						/>
					)}
				</Show>
			</div>
			<MixSlider
				label={t("Gain")}
				value={props.track.gain}
				text={gainText(props.track.gain)}
				limit={GAIN_LIMIT}
				step={0.5}
				page={6}
				onSet={(gain) => runOnTrack(gainCommand, props.track, { gain })}
			/>
			<MixSlider
				label={t("Pan")}
				value={props.track.pan}
				text={panText(props.track.pan)}
				limit={PAN_LIMIT}
				step={10}
				page={20}
				onSet={(pan) => runOnTrack(panCommand, props.track, { pan })}
			/>
		</div>
	);
}
