import { For } from "solid-js";
import type { Args } from "../../../model/command.ts";
import { t } from "../../../text.ts";
import { BANDS, bandName } from "../state.ts";
import "./graphic-eq-bands.css";

type Gains = Record<string, number>;

/** A band's name, such as "31 Hz" or "1 kHz", in the shown language. */
const bandLabel = (hz: number) =>
	hz >= 1000
		? t("{frequency} kHz", { frequency: hz / 1000 })
		: t("{frequency} Hz", { frequency: hz });

/** One slider per band, -20 to 20 dB, with Flatten and Invert. */
export function GraphicEqBands(props: { values: () => Args; onChange: (typed: Args) => void }) {
	const gains = () => props.values().bands as Gains;
	const set = (bands: Gains) => props.onChange({ ...props.values(), bands });
	const every = (change: (gain: number) => number) =>
		set(Object.fromEntries(Object.entries(gains()).map(([hz, gain]) => [hz, change(gain)])));
	return (
		<div class="graphic-eq">
			<div class="graphic-eq__bands">
				<For each={BANDS}>
					{(hz) => (
						<label class="graphic-eq__band">
							<input
								type="range"
								class="graphic-eq__slider"
								aria-label={bandLabel(hz)}
								aria-orientation="vertical"
								min={-20}
								max={20}
								step={1}
								value={gains()[String(hz)] ?? 0}
								onInput={(event) => set({ ...gains(), [hz]: event.currentTarget.valueAsNumber })}
							/>
							<span aria-hidden="true">{bandName(hz).replace(" Hz", "").replace(" kHz", "k")}</span>
						</label>
					)}
				</For>
			</div>
			<div class="graphic-eq__actions">
				<button type="button" onClick={() => every(() => 0)}>
					{t("Flatten")}
				</button>
				<button type="button" onClick={() => every((gain) => -gain)}>
					{t("Invert")}
				</button>
			</div>
		</div>
	);
}
