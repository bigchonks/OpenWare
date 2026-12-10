import type { Openware } from "@openware/tool-sdk";
import { createSignal, type JSX, onMount, Show } from "solid-js";
import { type Command, interfaceSession, runCommand } from "../../../model/command.ts";
import { project } from "../../../model/project.ts";
import { t } from "../../../text.ts";
import type { Measurement } from "../state.ts";
import {
	background,
	contrastOpen,
	foreground,
	measureBackground,
	measureForeground,
	resetContrast,
	result,
	setContrastOpen,
} from "../state.ts";
import "./contrast-dialog.css";

/** A time textbox as hh:mm:ss.mmm, labelled `label` and named `name` in English. */
export type TimeBox = (
	label: string,
	name: string,
	seconds: () => number,
	onCommit: (seconds: number) => void,
) => JSX.Element;

const decibels = (db: number) => t("{value} dB", { value: db.toFixed(1) });
const level = (each: Measurement | undefined) => (each ? decibels(each.db) : "");
const shown = (db: number | null) => (db === null ? t("not measured") : decibels(db));

/** The texts of the Foreground or Background group, in the shown language. */
const GROUP_TEXTS = {
	Foreground: () => ({
		legend: t("Foreground"),
		measure: t("Measure foreground"),
	}),
	Background: () => ({
		legend: t("Background"),
		measure: t("Measure background"),
	}),
};

/** The result's message, as the model words it, in the shown language. */
function resultText(): string {
	const { foreground, background, difference, passes } = result();
	const verdict =
		difference === null
			? t("Measure both the foreground and the background")
			: t("Difference {difference} dB Average RMS, WCAG 2 {verdict}", {
					difference: difference.toFixed(1),
					verdict: passes ? t("Pass") : t("Fail"),
				});
	return t("Foreground {foreground}, Background {background}. {verdict}", {
		foreground: shown(foreground),
		background: shown(background),
		verdict,
	});
}

/** Foreground or Background group: start, end, level and Measure, which runs `measuring`. */
function MeasureGroup(props: {
	which: "Foreground" | "Background";
	measured: () => Measurement | undefined;
	measuring: Command;
	timeBox: TimeBox;
}) {
	const [start, setStart] = createSignal(props.measured()?.start ?? 0);
	const [end, setEnd] = createSignal(props.measured()?.end ?? 0);
	const measure = () => {
		const { selection } = project;
		if (selection.end > selection.start) {
			setStart(selection.start);
			setEnd(selection.end);
		}
		runCommand(props.measuring, { start: start(), end: end() });
	};
	const texts = () => GROUP_TEXTS[props.which]();
	return (
		<fieldset class="contrast-dialog__group">
			<legend>{texts().legend}</legend>
			{props.timeBox("Start", `${props.which} start`, start, setStart)}
			{props.timeBox("End", `${props.which} end`, end, setEnd)}
			<span>{t("Volume: {level}", { level: level(props.measured()) })}</span>
			<button type="button" onClick={measure}>
				{texts().measure}
			</button>
		</fieldset>
	);
}

function ContrastWindow(props: { openware: Openware; timeBox: TimeBox }) {
	let dialog!: HTMLDialogElement;
	onMount(() => dialog.show());
	const exportReport = async () => {
		const file = await interfaceSession().save({ format: "contrast", name: "contrast.txt" });
		await props.openware.files.save({ name: file.name, data: file.bytes, type: "text/plain" });
	};
	return (
		<dialog
			ref={dialog}
			class="contrast-dialog"
			aria-labelledby="contrast-heading"
			onClose={() => setContrastOpen(false)}
			onKeyDown={(event) => event.key === "Escape" && dialog.close()}
		>
			<h2 id="contrast-heading">{t("Contrast Analysis")}</h2>
			<MeasureGroup
				which="Foreground"
				measured={foreground}
				measuring={measureForeground}
				timeBox={props.timeBox}
			/>
			<MeasureGroup
				which="Background"
				measured={background}
				measuring={measureBackground}
				timeBox={props.timeBox}
			/>
			<p role="status" aria-label={t("Contrast result")}>
				{resultText()}
			</p>
			<div class="contrast-dialog__actions">
				<button type="button" onClick={() => void exportReport().catch(() => undefined)}>
					{t("Export")}
				</button>
				<button type="button" onClick={() => runCommand(resetContrast)}>
					{t("Reset")}
				</button>
				<button type="button" onClick={() => dialog.close()}>
					{t("Close")}
				</button>
			</div>
		</dialog>
	);
}

/** Contrast Analysis dialog, with `timeBox` for its times. */
export function ContrastDialog(props: { openware: Openware; timeBox: TimeBox }) {
	return (
		<Show when={contrastOpen()}>
			<ContrastWindow openware={props.openware} timeBox={props.timeBox} />
		</Show>
	);
}
