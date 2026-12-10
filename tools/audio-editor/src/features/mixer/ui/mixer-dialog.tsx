import { For, type JSX, Show } from "solid-js";
import { isAudio, project, type Track } from "../../../model/project.ts";
import { t } from "../../../text.ts";
import { mixerOpen, setMixerOpen } from "../state.ts";
import "./mixer-dialog.css";

/**
 * The Mixer, a window that stays open beside the tracks with a strip per audio track in project
 * order, each holding the track's controls that `strip` gives, so changes match its control panel.
 */
export function MixerDialog(props: { strip: (track: Track) => JSX.Element }) {
	const close = () => setMixerOpen(false);
	return (
		<Show when={mixerOpen()}>
			<dialog
				open
				class="mixer-dialog"
				aria-labelledby="mixer-heading"
				onKeyDown={(event) => event.key === "Escape" && close()}
			>
				<h2 id="mixer-heading">{t("Mixer")}</h2>
				<div class="mixer-dialog__strips">
					<For each={project.tracks.filter(isAudio)}>
						{(track) => (
							<fieldset class="mixer-dialog__strip">
								<legend>{track.name}</legend>
								{props.strip(track)}
							</fieldset>
						)}
					</For>
				</div>
				<button type="button" class="mixer-dialog__close" onClick={close}>
					{t("Close")}
				</button>
			</dialog>
		</Show>
	);
}
