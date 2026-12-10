import { Index } from "solid-js";
import { ModeSelect } from "../../../shared/ui/mode-select.tsx";
import { t, translate } from "../../../text.ts";
import { chooseSpectralMode, spectralFields, spectralMode, typeSpectralField } from "../state.ts";
import "./spectral-selection-toolbar.css";

const MODES: [id: string, name: string][] = [
	["low-high", "Low and High frequencies"],
	["center-width", "Center frequency and Width"],
];
/** Each mode's two fields: the name and the unit of each. */
const FIELDS: Record<string, [name: string, unit: string][]> = {
	"low-high": [
		["Low frequency", "Hz"],
		["High frequency", "Hz"],
	],
	"center-width": [
		["Center frequency", "Hz"],
		["Width", "octaves"],
	],
};

/** A field's value as it shows: empty while no frequency is set. */
const shown = (value: number | undefined) =>
	value === undefined ? "" : String(Math.round(value * 1000) / 1000);
/** Selects the frequencies typed into the field at `index`; text that is no number puts the value back. */
function commit(index: number, input: HTMLInputElement) {
	const text = input.value.trim();
	const value = text === "" ? null : Number(text);
	if (Number.isNaN(value)) input.value = shown(spectralFields()[index]);
	else typeSpectralField(index, value);
}

/** The Spectral Selection toolbar: the selected frequencies in two fields, which the mode chooses between. */
export function SpectralSelectionToolbar() {
	return (
		<div class="frame__toolbar" role="toolbar" aria-label={t("Spectral Selection")}>
			<ModeSelect
				label={t("Spectral selection mode")}
				modes={MODES}
				chosen={spectralMode()}
				onChoose={chooseSpectralMode}
			/>
			<Index each={FIELDS[spectralMode()]}>
				{(field, index) => (
					<label class="spectral-field">
						{translate(field()[0])}
						<input
							class="spectral-field__input"
							aria-label={translate(field()[0])}
							inputmode="decimal"
							value={shown(spectralFields()[index])}
							onChange={(event) => commit(index, event.currentTarget)}
						/>
						{translate(field()[1])}
					</label>
				)}
			</Index>
		</div>
	);
}
