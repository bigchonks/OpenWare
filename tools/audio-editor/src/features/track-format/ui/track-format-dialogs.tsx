import { createUniqueId, For, onMount, Show } from "solid-js";
import { interfaceSession, runOnTrack } from "../../../model/command.ts";
import { project } from "../../../model/project.ts";
import { CancelOk } from "../../../shared/ui/cancel-ok.tsx";
import { NameDialog } from "../../../shared/ui/name-dialog.tsx";
import { t } from "../../../text.ts";
import {
	askingRate,
	RATES,
	rateCommand,
	resampling,
	setAskingRate,
	setResampling,
} from "../state.ts";

/** The Resample dialog: New sample rate (Hz), at the first selected track's rate, and OK, which resamples the selected tracks keeping their length and pitch. */
function ResampleWindow() {
	const heading = createUniqueId();
	const current = project.tracks.find((track) => track.selected)?.sampleRate ?? project.rate;
	let dialog!: HTMLDialogElement;
	let rate!: HTMLSelectElement;
	onMount(() => dialog.showModal());
	const resample = () => {
		interfaceSession()
			.run("tracks.resample", { rate: Number(rate.value) })
			.catch(() => undefined);
		dialog.close();
	};
	return (
		<dialog ref={dialog} aria-labelledby={heading} onClose={() => setResampling(false)}>
			<div class="name-dialog">
				<h2 id={heading}>{t("Resample")}</h2>
				<label class="name-dialog__field">
					{t("New sample rate (Hz)")}
					<select ref={rate}>
						<For each={RATES}>
							{(each) => (
								<option value={each} selected={each === current}>
									{each}
								</option>
							)}
						</For>
					</select>
				</label>
				<footer class="name-dialog__actions">
					<CancelOk onCancel={() => dialog.close()} onOk={resample} />
				</footer>
			</div>
		</dialog>
	);
}
/** The Resample dialog, and the prompt of the Track menu's Rate > Other for the rate to set, while either is open. */
export function TrackFormatDialogs() {
	return (
		<>
			<Show when={resampling()}>
				<ResampleWindow />
			</Show>
			<Show when={askingRate()}>
				{(track) => (
					<NameDialog
						title={t("Set Rate")}
						label={t("Sample rate (Hz)")}
						value={String(track().sampleRate)}
						onOk={(typed) => runOnTrack(rateCommand, track(), { rate: Number(typed) })}
						onClose={() => setAskingRate(undefined)}
					/>
				)}
			</Show>
		</>
	);
}
