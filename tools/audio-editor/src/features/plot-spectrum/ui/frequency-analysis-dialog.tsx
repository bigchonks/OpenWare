import type { Openware } from "@openware/tool-sdk";
import { createSignal, onMount, Show } from "solid-js";
import { createStore } from "solid-js/store";
import { interfaceSession } from "../../../model/command.ts";
import { optionValue } from "../../../model/effect.ts";
import { ChoiceField } from "../../../shared/ui/choice-field.tsx";
import { t, translate } from "../../../text.ts";
import type { AnalysisOptions } from "../logic/frequency-analysis.ts";
import {
	ALGORITHMS,
	plotted,
	SIZES,
	setSpectrumOpen,
	spectrumOpen,
	WINDOW_FUNCTIONS,
} from "../state.ts";
import { SpectrumPlot } from "./spectrum-plot.tsx";
import "./frequency-analysis-dialog.css";

const options = (labels: string[]) =>
	labels.map((label): [string, string] => [optionValue(label), translate(label)]);
const SIZE_OPTIONS = SIZES.map((size): [string, string] => [String(size), String(size)]);
const AXES = ["Linear frequency", "Log frequency"];

interface Chosen extends AnalysisOptions {
	axis: string;
	grids: boolean;
}

function OptionsRow(props: {
	chosen: Chosen;
	onChange: <K extends keyof Chosen>(key: K, value: Chosen[K]) => void;
}) {
	const choice = (
		label: string,
		key: "algorithm" | "windowFunction" | "axis",
		all: [string, string][],
	) => (
		<ChoiceField
			label={label}
			options={all}
			value={props.chosen[key]}
			onChange={(value) => props.onChange(key, value)}
		/>
	);
	return (
		<div class="frequency-analysis__options">
			{choice(t("Algorithm"), "algorithm", options(ALGORITHMS))}
			<ChoiceField
				label={t("Size")}
				options={SIZE_OPTIONS}
				value={String(props.chosen.size)}
				onChange={(value) => props.onChange("size", Number(value))}
			/>
			{choice(t("Function"), "windowFunction", options(WINDOW_FUNCTIONS))}
			{choice(t("Axis"), "axis", options(AXES))}
			<label class="frequency-analysis__check">
				<input
					type="checkbox"
					checked={props.chosen.grids}
					onChange={(event) => props.onChange("grids", event.currentTarget.checked)}
				/>
				{t("Grids")}
			</label>
		</div>
	);
}

async function exportSpectrum(openware: Openware, { algorithm, size, windowFunction }: Chosen) {
	const file = await interfaceSession().save({
		format: "spectrum",
		algorithm,
		size,
		function: windowFunction,
	});
	await openware.files.save({ name: file.name, data: file.bytes, type: "text/plain" });
}

function FrequencyAnalysisWindow(props: { openware: Openware }) {
	let dialog!: HTMLDialogElement;
	const [chosen, setChosen] = createStore<Chosen>({
		...{ algorithm: "spectrum", size: 1024, windowFunction: "hann-window" },
		...{ axis: "log-frequency", grids: true },
	});
	const [points, setPoints] = createSignal<[number, number][]>([]);
	const [problem, setProblem] = createSignal("");
	const replot = () => {
		try {
			setPoints(plotted(chosen));
			setProblem("");
		} catch (error) {
			setPoints([]);
			setProblem((error as Error).message);
		}
	};
	onMount(() => {
		dialog.show();
		replot();
	});
	return (
		<dialog
			ref={dialog}
			class="frequency-analysis"
			aria-labelledby="frequency-analysis-heading"
			onClose={() => setSpectrumOpen(false)}
			onKeyDown={(event) => event.key === "Escape" && dialog.close()}
		>
			<h2 id="frequency-analysis-heading">{t("Frequency Analysis")}</h2>
			<Show when={problem() !== ""}>
				<p role="alert">{translate(problem())}</p>
			</Show>
			<SpectrumPlot points={points()} log={chosen.axis === "log-frequency"} grids={chosen.grids} />
			<OptionsRow
				chosen={chosen}
				onChange={(key, value) => {
					setChosen(key, value);
					if (key !== "axis" && key !== "grids") replot();
				}}
			/>
			<div class="frequency-analysis__actions">
				<button
					type="button"
					onClick={() => void exportSpectrum(props.openware, chosen).catch(() => undefined)}
				>
					{t("Export")}
				</button>
				<button type="button" onClick={replot}>
					{t("Replot")}
				</button>
				<button type="button" onClick={() => dialog.close()}>
					{t("Close")}
				</button>
			</div>
		</dialog>
	);
}

/** Frequency Analysis, open once Analyze > Plot Spectrum opens it. */
export function FrequencyAnalysisDialog(props: { openware: Openware }) {
	return (
		<Show when={spectrumOpen()}>
			<FrequencyAnalysisWindow openware={props.openware} />
		</Show>
	);
}
