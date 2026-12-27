import type { HeadlessSession } from "@openware/tool-sdk/headless";
import { createEffect, createSignal, createUniqueId, For, Show } from "solid-js";
import { problem } from "../../../model/document.ts";
import { MOST_COLUMNS, MOST_ROWS } from "../../../model/table-limits.ts";
import { AUTOFITS } from "../../../model/table-widths.ts";
import { DialogButtons } from "../../../shared/ui/dialog-buttons.tsx";
import { t } from "../../../text.ts";
import {
	acceptTable,
	closeInsertTable,
	insertingTable,
	opening,
	type TableSettings,
} from "../state.ts";
import { WidthBox } from "./width-box.tsx";
import "./insert-table-dialog.css";

type Change = (changed: Partial<TableSettings>) => void;

/** A box for a number of columns or rows. */
function CountField(props: {
	label: string;
	most: number;
	value: number;
	onChange: (value: number) => void;
}) {
	return (
		<label class="insert-table-dialog__count">
			{props.label}
			<input
				type="number"
				min={1}
				max={props.most}
				value={props.value}
				onInput={(event) => props.onChange(event.currentTarget.valueAsNumber)}
			/>
		</label>
	);
}

/** How the columns get their widths, Fixed column width with a box for the width beside it. */
function AutoFitChoice(props: { settings: TableSettings; onChange: Change }) {
	const name = createUniqueId();
	return (
		<fieldset class="insert-table-dialog__autofit">
			<legend>{t("tables.autofit")}</legend>
			<For each={AUTOFITS}>
				{(autofit) => (
					<div class="insert-table-dialog__choice">
						<label>
							<input
								type="radio"
								name={name}
								checked={props.settings.autofit === autofit}
								onChange={() => props.onChange({ autofit })}
							/>
							{t(`tables.${autofit}`)}
						</label>
						<Show when={autofit === "fixed"}>
							<WidthBox
								width={props.settings.columnWidth}
								disabled={props.settings.autofit !== "fixed"}
								onChange={(columnWidth) => props.onChange({ columnWidth })}
							/>
						</Show>
					</div>
				)}
			</For>
		</fieldset>
	);
}

/** Asks for the size of a table to insert, and stays open on a problem with it. */
export function InsertTableDialog(props: { session: HeadlessSession }) {
	const [settings, setSettings] = createSignal(opening());
	const id = createUniqueId();
	let dialog: HTMLDialogElement | undefined;
	createEffect(() => {
		if (!insertingTable()) {
			dialog?.close();
			return;
		}
		setSettings(opening());
		dialog?.showModal();
		dialog?.querySelector("input")?.select();
	});
	const change: Change = (changed) => setSettings({ ...settings(), ...changed });
	const accept = () => void acceptTable(props.session, { ...settings() });
	const onKeyDown = (event: KeyboardEvent) => {
		if (event.key !== "Enter" || !(event.target instanceof HTMLInputElement)) return;
		event.preventDefault();
		if (!event.isComposing) accept();
	};
	return (
		<dialog
			ref={dialog}
			class="insert-table-dialog"
			aria-labelledby={`${id}-title`}
			onCancel={() => closeInsertTable()}
			onKeyDown={onKeyDown}
		>
			<div class="insert-table-dialog__form">
				<h2 id={`${id}-title`}>{t("tables.insert")}</h2>
				<Show when={insertingTable() && problem()}>
					{(message) => (
						<p role="alert" class="notice notice--danger">
							{message()}
						</p>
					)}
				</Show>
				<CountField
					label={t("tables.columns")}
					most={MOST_COLUMNS}
					value={settings().columns}
					onChange={(columns) => change({ columns })}
				/>
				<CountField
					label={t("tables.rows")}
					most={MOST_ROWS}
					value={settings().rows}
					onChange={(rows) => change({ rows })}
				/>
				<AutoFitChoice settings={settings()} onChange={change} />
				<label>
					<input
						type="checkbox"
						checked={settings().remember}
						onChange={(event) => change({ remember: event.currentTarget.checked })}
					/>
					{t("tables.remember")}
				</label>
				<DialogButtons onAccept={accept} onCancel={closeInsertTable} />
			</div>
		</dialog>
	);
}
