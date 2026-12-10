import { createUniqueId, onMount, Show } from "solid-js";
import { playbackVolume, setPlaybackVolume } from "../../../model/transport.ts";
import { t } from "../../../text.ts";
import { setVolumeOpen, volumeOpen } from "../state.ts";
import "./playback-volume-dialog.css";

/** The Adjust Playback Volume dialog: the Playback volume as a slider that changes what is heard at once; OK keeps it, Cancel or Escape puts it back. */
export function PlaybackVolumeDialog() {
	return (
		<Show when={volumeOpen()}>
			<VolumeWindow />
		</Show>
	);
}

function VolumeWindow() {
	const heading = createUniqueId();
	const slider = createUniqueId();
	const before = playbackVolume();
	let dialog!: HTMLDialogElement;
	onMount(() => dialog.showModal());
	const percent = () => Math.round(playbackVolume() * 100);
	const putBack = () => setPlaybackVolume(before);
	return (
		<dialog
			ref={dialog}
			aria-labelledby={heading}
			onCancel={putBack}
			onClose={() => setVolumeOpen(false)}
		>
			<div class="playback-volume">
				<h2 id={heading}>{t("Adjust Playback Volume")}</h2>
				<div class="playback-volume__field">
					<label for={slider}>{t("Playback volume")}</label>
					<input
						id={slider}
						type="range"
						min="0"
						max="100"
						step="1"
						value={percent()}
						aria-valuetext={`${percent()}%`}
						onInput={(event) => setPlaybackVolume(Number(event.currentTarget.value) / 100)}
					/>
					<output for={slider}>{percent()}%</output>
				</div>
				<div class="playback-volume__actions">
					<button
						type="button"
						onClick={() => {
							putBack();
							dialog.close();
						}}
					>
						{t("Cancel")}
					</button>
					<button type="button" class="primary" onClick={() => dialog.close()}>
						{t("OK")}
					</button>
				</div>
			</div>
		</dialog>
	);
}
