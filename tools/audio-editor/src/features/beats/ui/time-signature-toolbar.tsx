import { For } from "solid-js";
import { runCommand } from "../../../model/command.ts";
import { grid } from "../../../model/snap.ts";
import { t } from "../../../text.ts";
import { BEAT_NOTES, signatureCommand, tempoCommand } from "../state.ts";

const typed = (input: HTMLInputElement) =>
	Number.isFinite(input.valueAsNumber) ? input.valueAsNumber : undefined;
const STEPS: Record<string, number> = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1 };
const stepped = (run: (value?: number) => void) => (event: KeyboardEvent) => {
	const input = event.currentTarget as HTMLInputElement;
	if (STEPS[event.key] === undefined) return;
	event.preventDefault();
	input.stepUp(STEPS[event.key]);
	run(typed(input));
};

/** Tempo in beats per minute; beats per bar over note value. */
export function TimeSignatureToolbar() {
	return (
		<div class="frame__toolbar" role="toolbar" aria-label={t("Time Signature")}>
			<label class="frame__toolbar">
				{t("Tempo")}
				<input
					type="number"
					min="1"
					max="999"
					value={grid.tempo}
					onChange={(event) => runCommand(tempoCommand, { tempo: typed(event.currentTarget) })}
					onKeyDown={stepped((tempo) => runCommand(tempoCommand, { tempo }))}
				/>
			</label>
			<input
				type="number"
				aria-label={t("Time signature upper")}
				min="1"
				max="128"
				value={grid.upper}
				onChange={(event) => runCommand(signatureCommand, { upper: typed(event.currentTarget) })}
				onKeyDown={stepped((upper) => runCommand(signatureCommand, { upper }))}
			/>
			<select
				aria-label={t("Time signature lower")}
				onChange={(event) =>
					runCommand(signatureCommand, { lower: Number(event.currentTarget.value) })
				}
			>
				<For each={BEAT_NOTES}>
					{(note) => (
						<option value={note} selected={note === grid.lower}>
							{note}
						</option>
					)}
				</For>
			</select>
		</div>
	);
}
