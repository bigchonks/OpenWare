import { For } from "solid-js";
import { runCommand } from "../../../model/command.ts";
import { preferences } from "../../../model/preferences.ts";
import { playbackVolume, setPlaybackVolume } from "../../../model/transport.ts";
import { t } from "../../../text.ts";
import { clipped, heldLevels, meterLevels, resetClipCommand } from "../state.ts";
import "./playback-meter.css";

const SPEAKERS = ["Left", "Right"];
const along = (level: number | undefined) => {
	const range = preferences.meterDbRange;
	return `${Math.max(0, Math.min(1, 1 - (level ?? range) / range)) * 100}%`;
};
const percent = () => Math.round(playbackVolume() * 100);
/** The speaker of the meter's bar `index`, as its reading names it. */
const speaker = (index: number) => (index === 0 ? t("Left") : t("Right"));

/** A dB bar per speaker with peak hold and a click-to-clear clip indicator, and the volume. */
export function PlaybackMeter() {
	const reading = () =>
		meterLevels()
			.map((level, i) =>
				t("{speaker} {level} dB", { speaker: speaker(i), level: level.toFixed(1) }),
			)
			.join(", ");
	return (
		<div class="frame__toolbar playback-meter" role="toolbar" aria-label={t("Playback Meter")}>
			<button
				type="button"
				class="playback-meter__bars"
				aria-label={t("Reset clip indicator")}
				title={t("Playback meter, {range} dB to 0 dB: click to reset the clip indicator", {
					range: preferences.meterDbRange,
				})}
				onClick={() => runCommand(resetClipCommand)}
			>
				<For each={SPEAKERS}>
					{(_, i) => (
						<span class="playback-meter__bar">
							<span
								class="playback-meter__fill"
								style={{ "inline-size": along(meterLevels()[i()]) }}
							/>
							<span
								class="playback-meter__hold"
								style={{ "inset-inline-start": along(heldLevels()[i()]) }}
							/>
						</span>
					)}
				</For>
				<span class="playback-meter__clip" classList={{ "playback-meter__clip--on": clipped() }} />
			</button>
			<span class="visually-hidden" role="status" aria-live="off" aria-label={t("Playback meter")}>
				{reading()}
			</span>
			<input
				type="range"
				aria-label={t("Playback volume")}
				aria-valuetext={`${percent()} %`}
				min="0"
				max="100"
				step="1"
				value={percent()}
				onInput={(event) => setPlaybackVolume(Number(event.currentTarget.value) / 100)}
			/>
		</div>
	);
}
