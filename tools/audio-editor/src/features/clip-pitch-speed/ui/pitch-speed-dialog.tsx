import { createSignal, createUniqueId, Index, onMount, Show } from "solid-js";
import { type Args, interfaceSession } from "../../../model/command.ts";
import { t, translate } from "../../../text.ts";
import { centsOf, closeDialog, dialogTarget, semitonesOf, speedOf } from "../state.ts";
import "./pitch-speed-dialog.css";

type Target = NonNullable<ReturnType<typeof dialogTarget>>;

/** One numeric setting of the dialog: its label, the argument it sets, its value and its range. */
interface NumberSetting {
	label: string;
	arg: string;
	value: number;
	min: number;
	max: number;
}

/** A spinbutton that sets its argument with each value typed into it that is a number. */
function SettingSpinbutton(props: { setting: NumberSetting; onValue: (typed: Args) => void }) {
	const typed = (input: HTMLInputElement) => {
		if (Number.isFinite(input.valueAsNumber))
			props.onValue({ [props.setting.arg]: input.valueAsNumber });
	};
	return (
		<label class="field">
			{props.setting.label}
			<input
				type="number"
				min={props.setting.min}
				max={props.setting.max}
				value={props.setting.value}
				onInput={(event) => typed(event.currentTarget)}
			/>
		</label>
	);
}

/** The Pitch and Speed dialog of one clip: each value applies as it is typed, and Close or Escape closes it. */
function PitchSpeedWindow(props: { target: Target }) {
	const heading = createUniqueId();
	const [problem, setProblem] = createSignal("");
	let dialog!: HTMLDialogElement;
	onMount(() => dialog.showModal());
	const clip = () => props.target.clip;
	const set = (args: Args) =>
		interfaceSession()
			.run("clip.pitch-speed", { ...props.target.indices, ...args })
			.then(
				() => setProblem(""),
				(error: Error) => setProblem(error.message),
			);
	const settings = (): NumberSetting[] => [
		{ label: t("Semitones"), arg: "semitones", value: semitonesOf(clip()), min: -12, max: 12 },
		{ label: t("Cents"), arg: "cents", value: centsOf(clip()), min: -100, max: 100 },
		{ label: t("Speed (%)"), arg: "speed", value: speedOf(clip()), min: 10, max: 1000 },
	];
	return (
		<dialog ref={dialog} aria-labelledby={heading} onClose={closeDialog}>
			<div class="pitch-speed-dialog">
				<h2 id={heading}>{t("Pitch and Speed - {clip}", { clip: clip().name })}</h2>
				<Index each={settings()}>
					{(setting) => <SettingSpinbutton setting={setting()} onValue={set} />}
				</Index>
				<label class="pitch-speed-dialog__check">
					<input
						type="checkbox"
						checked={clip().voice === true}
						onChange={(event) => set({ optimizeForVoice: event.currentTarget.checked })}
					/>
					{t("Optimize for voice")}
				</label>
				<footer class="pitch-speed-dialog__actions">
					<Show when={problem()}>
						<p class="notice notice--danger" role="alert">
							{translate(problem())}
						</p>
					</Show>
					<button type="button" class="primary" onClick={() => dialog.close()}>
						{t("Close")}
					</button>
				</footer>
			</div>
		</dialog>
	);
}

/** The Pitch and Speed dialog, while it is open for a clip. */
export function PitchSpeedDialog() {
	return <Show when={dialogTarget()}>{(target) => <PitchSpeedWindow target={target()} />}</Show>;
}
