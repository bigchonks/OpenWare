import { createEffect, createSignal, createUniqueId, For, Index, onMount, Show } from "solid-js";
import { type Command, runCommand } from "../../../model/command.ts";
import { project } from "../../../model/project.ts";
import { t, translate } from "../../../text.ts";
import type { LabelRow } from "../state.ts";
import { currentRows, editCommand, labelEditorOpen, setLabelEditorOpen } from "../state.ts";
import "./label-editor-dialog.css";

function Cell(props: { label: string; value: string; onChange?: (value: string) => void }) {
	return (
		<label class="field">
			{props.label}
			<input
				value={props.value}
				readOnly={props.onChange === undefined}
				onChange={(event) => props.onChange?.(event.currentTarget.value)}
			/>
		</label>
	);
}

const shown = (seconds: number) => seconds.toFixed(3);

const labelTracks = () =>
	project.tracks.flatMap((track, index) => (track.labels ? [{ index, name: track.name }] : []));

function RowFields(props: {
	row: LabelRow;
	at: number;
	onFocus: () => void;
	onChange: (patch: Partial<LabelRow>) => void;
}) {
	const time = (edge: "start" | "end") => (typed: string) =>
		Number.isFinite(Number(typed)) && props.onChange({ [edge]: Number(typed) });
	return (
		<fieldset
			class="label-editor__row"
			aria-label={t("Label {number}", { number: props.at + 1 })}
			onFocusIn={props.onFocus}
		>
			<label class="field">
				{t("Track")}
				<select onChange={(event) => props.onChange({ track: Number(event.currentTarget.value) })}>
					<For each={labelTracks()}>
						{(track) => (
							<option value={track.index} selected={track.index === props.row.track}>
								{track.name}
							</option>
						)}
					</For>
				</select>
			</label>
			<Cell
				label={t("Label")}
				value={props.row.text}
				onChange={(text) => props.onChange({ text })}
			/>
			<Cell label={t("Start Time")} value={shown(props.row.start)} onChange={time("start")} />
			<Cell label={t("End Time")} value={shown(props.row.end)} onChange={time("end")} />
			<Cell label={t("Low Frequency")} value="" />
			<Cell label={t("High Frequency")} value="" />
		</fieldset>
	);
}

function Buttons(
	props: Record<"insert" | "delete" | "import" | "export" | "cancel" | "ok", () => void>,
) {
	const names = ["Insert", "Delete", "Import", "Export"] as const;
	return (
		<div class="label-editor__actions">
			<For each={names}>
				{(name) => (
					<button
						type="button"
						onClick={() => props[name.toLowerCase() as Lowercase<typeof name>]()}
					>
						{translate(name)}
					</button>
				)}
			</For>
			<span class="label-editor__gap" />
			<button type="button" onClick={() => props.cancel()}>
				{t("Cancel")}
			</button>
			<button type="button" class="primary" onClick={() => props.ok()}>
				{t("OK")}
			</button>
		</div>
	);
}

function rowAfter(near: LabelRow | undefined): LabelRow {
	const end = near?.end ?? 0;
	return { track: near?.track ?? labelTracks()[0]?.index ?? 0, text: "", start: end, end };
}

function LabelEditorWindow(props: { importItem: Command; exportItem: Command }) {
	const heading = createUniqueId();
	let dialog!: HTMLDialogElement;
	const [rows, setRows] = createSignal(currentRows());
	const [focused, setFocused] = createSignal(0);
	const known = new Set(labelTracks().map(({ index }) => index));
	onMount(() => dialog.showModal());
	// Labels of an imported track become rows.
	createEffect(() => {
		const added = labelTracks().filter(({ index }) => !known.has(index));
		for (const { index } of added) known.add(index);
		const fresh = currentRows().filter((row) => added.some(({ index }) => index === row.track));
		if (fresh.length > 0) setRows([...rows(), ...fresh]);
	});
	const change = (at: number, patch: Partial<LabelRow>) =>
		setRows(rows().map((row, i) => (i === at ? { ...row, ...patch } : row)));
	const insert = () => {
		const at = focused();
		setRows([...rows().slice(0, at + 1), rowAfter(rows()[at]), ...rows().slice(at + 1)]);
	};
	const ok = () => {
		runCommand(editCommand, { labels: rows() });
		dialog.close();
	};
	return (
		<dialog ref={dialog} aria-labelledby={heading} onClose={() => setLabelEditorOpen(false)}>
			<div class="label-editor">
				<h2 id={heading}>{t("Label Editor")}</h2>
				<div class="label-editor__rows">
					<Index each={rows()}>
						{(row, at) => (
							<RowFields
								row={row()}
								at={at}
								onFocus={() => setFocused(at)}
								onChange={(patch) => change(at, patch)}
							/>
						)}
					</Index>
				</div>
				<Buttons
					insert={insert}
					delete={() => setRows(rows().filter((_, i) => i !== focused()))}
					import={() => runCommand(props.importItem)}
					export={() => runCommand(props.exportItem)}
					cancel={() => dialog.close()}
					ok={ok}
				/>
			</div>
		</dialog>
	);
}

/** The open Label Editor: a row per label in time order; OK keeps changes as one undo step. */
export function LabelEditorDialog(props: { importItem: Command; exportItem: Command }) {
	return (
		<Show when={labelEditorOpen()}>
			<LabelEditorWindow importItem={props.importItem} exportItem={props.exportItem} />
		</Show>
	);
}
