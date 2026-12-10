import type { Openware } from "@openware/tool-sdk";
import type { HeadlessFile } from "@openware/tool-sdk/headless";
import { createSignal, createUniqueId, For, Index, onMount, Show } from "solid-js";
import { type Args, runCommand } from "../../../model/command.ts";
import { chooseFiles } from "../../../model/files.ts";
import { project } from "../../../model/project.ts";
import { CancelOk } from "../../../shared/ui/cancel-ok.tsx";
import { t, translate } from "../../../text.ts";
import { readTagTemplate } from "../logic/read-tag-template.ts";
import { tagTemplate } from "../logic/tag-template.ts";
import {
	editCommand,
	metadataOpen,
	STANDARD_TAGS,
	setDefaultTags,
	setMetadataOpen,
} from "../state.ts";
import "./metadata-dialog.css";

type Tags = readonly (readonly [string, string])[];

/** A row of the table: a tag's name and value, and a standard tag's label, which keeps its name fixed. */
interface Row {
	name: string;
	value: string;
	label?: string;
}

const STANDARD_NAMES = new Set<string>(STANDARD_TAGS.map(([, name]) => name));

/** The rows showing `tags`: one per standard tag, then one per added tag. */
function rowsOf(tags: Tags): Row[] {
	const tagValueOf = (name: string) => tags.find(([each]) => each === name)?.[1] ?? "";
	const standard = STANDARD_TAGS.map(([, name, label]) => ({
		name,
		label,
		value: tagValueOf(name),
	}));
	const added = tags.filter(([name]) => !STANDARD_NAMES.has(name));
	return [...standard, ...added.map(([name, value]) => ({ name, value }))];
}

/** The tags the rows hold, leaving out those without a name or a value. */
const tagsOf = (rows: readonly Row[]): [string, string][] =>
	rows
		.filter((row) => row.name.trim() !== "" && row.value !== "")
		.map((row) => [row.name.trim(), row.value]);

/** The args of edit.metadata that set the tags the rows hold. */
function argsOf(rows: readonly Row[]): Args {
	const tagValueOf = (name: string) => rows.find((row) => row.name === name)?.value ?? "";
	const standard = STANDARD_TAGS.map(([arg, name]) => [arg, tagValueOf(name)]);
	const added = rows.filter((row) => row.label === undefined && row.name.trim() !== "");
	const custom = Object.fromEntries(added.map((row) => [row.name, row.value]));
	return { ...Object.fromEntries(standard), custom };
}

/** A row: a standard tag's label and Value box, or an added tag's Tag and Value boxes. */
function TagRow(props: { row: Row; onFocus: () => void; onChange: (patch: Partial<Row>) => void }) {
	const id = createUniqueId();
	const valueBox = (label?: string) => (
		<input
			id={id}
			aria-label={label}
			value={props.row.value}
			onInput={(event) => props.onChange({ value: event.currentTarget.value })}
		/>
	);
	return (
		<tr onFocusIn={() => props.onFocus()}>
			<Show
				when={props.row.label}
				fallback={
					<>
						<td>
							<input
								aria-label={t("Tag")}
								value={props.row.name}
								onInput={(event) => props.onChange({ name: event.currentTarget.value })}
							/>
						</td>
						<td>{valueBox(t("Value"))}</td>
					</>
				}
			>
				<th scope="row">
					<label for={id}>{translate(props.row.label ?? "")}</label>
				</th>
				<td>{valueBox()}</td>
			</Show>
		</tr>
	);
}

/** A row of buttons, each with its name and action, disabled while `disabled` says so. */
function Buttons(props: { buttons: [string, () => void, (() => boolean)?][] }) {
	return (
		<div class="metadata-dialog__buttons">
			<For each={props.buttons}>
				{([name, act, disabled]) => (
					<button type="button" disabled={disabled?.() === true} onClick={() => act()}>
						{name}
					</button>
				)}
			</For>
		</div>
	);
}

function MetadataWindow(props: { openware: Openware }) {
	const heading = createUniqueId();
	let dialog!: HTMLDialogElement;
	let body!: HTMLTableSectionElement;
	const [rows, setRows] = createSignal(rowsOf(project.tags));
	const [focused, setFocused] = createSignal(-1);
	const [problem, setProblem] = createSignal("");
	onMount(() => dialog.showModal());
	const change = (at: number, patch: Partial<Row>) =>
		setRows(rows().map((row, i) => (i === at ? { ...row, ...patch } : row)));
	const add = () => {
		setRows([...rows(), { name: "", value: "" }]);
		body.querySelector<HTMLInputElement>("tr:last-child input")?.focus();
	};
	const remove = () => setRows(rows().filter((_, i) => i !== focused()));
	const addedFocused = () => rows()[focused()]?.label === undefined && focused() >= 0;
	const clear = () => setRows(rows().map((row) => ({ ...row, value: "" })));
	const load = ([file]: HeadlessFile[]) => {
		if (file === undefined) return;
		try {
			setRows(rowsOf(readTagTemplate(new TextDecoder().decode(file.bytes))));
			setProblem("");
		} catch {
			setProblem(t("{name} is not a metadata template.", { name: file.name }));
		}
	};
	const save = () => {
		const data = new TextEncoder().encode(tagTemplate(tagsOf(rows())));
		void props.openware.files.save({ name: "Tags.xml", data, type: "application/xml" });
	};
	const ok = () => {
		runCommand(editCommand, argsOf(rows()));
		dialog.close();
	};
	return (
		<dialog ref={dialog} aria-labelledby={heading} onClose={() => setMetadataOpen(false)}>
			<div class="metadata-dialog">
				<h2 id={heading}>{t("Edit Metadata Tags")}</h2>
				<Show when={problem() !== ""}>
					<p class="notice notice--danger" role="alert">
						{problem()}
					</p>
				</Show>
				<div class="metadata-dialog__rows">
					<table class="table">
						<thead>
							<tr>
								<th scope="col">{t("Tag")}</th>
								<th scope="col">{t("Value")}</th>
							</tr>
						</thead>
						<tbody ref={body}>
							<Index each={rows()}>
								{(row, at) => (
									<TagRow
										row={row()}
										onFocus={() => setFocused(at)}
										onChange={(patch) => change(at, patch)}
									/>
								)}
							</Index>
						</tbody>
					</table>
				</div>
				<Buttons
					buttons={[
						[t("Add"), add],
						[t("Remove"), remove, () => !addedFocused()],
						[t("Clear"), clear],
					]}
				/>
				<Buttons
					buttons={[
						[t("Load"), () => chooseFiles(".xml", load)],
						[t("Save"), save],
						[t("Set Default"), () => setDefaultTags(tagsOf(rows()))],
					]}
				/>
				<div class="metadata-dialog__actions">
					<CancelOk onCancel={() => dialog.close()} onOk={ok} />
				</div>
			</div>
		</dialog>
	);
}

/** The Edit Metadata Tags dialog, open while Metadata Editor has opened it: a row per tag; OK keeps the tags, Cancel or Escape drops them. */
export function MetadataDialog(props: { openware: Openware }) {
	return (
		<Show when={metadataOpen()}>
			<MetadataWindow openware={props.openware} />
		</Show>
	);
}
