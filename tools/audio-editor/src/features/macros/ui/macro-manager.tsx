import type { Openware } from "@openware/tool-sdk";
import { createEffect, createSignal, createUniqueId, on, onMount, Show } from "solid-js";
import { interfaceSession } from "../../../model/command.ts";
import { chooseFiles } from "../../../model/files.ts";
import { reportProblem } from "../../../model/project.ts";
import { transport } from "../../../model/transport.ts";
import { NameDialog } from "../../../shared/ui/name-dialog.tsx";
import { t, translate } from "../../../text.ts";
import { stepLabel } from "../logic/step-label.ts";
import {
	applyToFiles,
	applyToProject,
	commandName,
	exportMacro,
	importMacro,
	isBuiltIn,
	type MacroStep,
	macros,
	macroWindow,
	removeMacro,
	renameMacro,
	restoreMacro,
	setMacroWindow,
} from "../state.ts";
import { OptionList } from "./option-list.tsx";
import { SelectCommandDialog } from "./select-command-dialog.tsx";
import "./macro-manager.css";

type Naming = "New Macro" | "Rename Macro";
const ignore = () => undefined;

/** The title of the name prompt, in the shown language. */
const namingTitle = (naming: Naming) =>
	naming === "New Macro" ? t("New Macro") : t("Rename Macro");

/** Makes an empty macro named `name` through the session and chooses it, unless one already has the name. */
function newMacro(name: string, choose: (index: number) => void): void {
	const taken = macros().some((macro) => macro.name === name.trim());
	if (taken) {
		reportProblem(t("There is already a macro named {name}.", { name: name.trim() }));
		return;
	}
	const chooseNew = () => choose(macros().length - 1);
	interfaceSession().run("macro.save", { name, steps: [] }).then(chooseNew, ignore);
}

/** The Macros list with New, Remove, Rename, Restore, Import and Export, or in the palette the list alone. */
function MacroColumn(props: {
	openware: Openware;
	palette: boolean;
	chosen: number;
	onChoose: (index: number) => void;
}) {
	const [naming, setNaming] = createSignal<Naming>();
	const builtIn = () => isBuiltIn(props.chosen);
	const chosenName = () => macros()[props.chosen]?.name ?? "";
	const named = (name: string) =>
		naming() === "New Macro" ? newMacro(name, props.onChoose) : renameMacro(props.chosen, name);
	const importFiles = () => chooseFiles(".txt", (files) => files.forEach(importMacro));
	return (
		<div class="macro-manager__column">
			<OptionList
				label={t("Macros")}
				options={macros().map((macro) => macro.name)}
				chosen={props.chosen}
				onChoose={props.onChoose}
			/>
			<Show when={!props.palette}>
				<div class="macro-manager__buttons">
					<button type="button" onClick={() => setNaming("New Macro")}>
						{t("New")}
					</button>
					<button type="button" disabled={builtIn()} onClick={() => removeMacro(props.chosen)}>
						{t("Remove")}
					</button>
					<button type="button" disabled={builtIn()} onClick={() => setNaming("Rename Macro")}>
						{t("Rename")}
					</button>
					<button type="button" disabled={!builtIn()} onClick={() => restoreMacro(props.chosen)}>
						{t("Restore")}
					</button>
					<button type="button" onClick={importFiles}>
						{t("Import")}
					</button>
					<button type="button" onClick={() => exportMacro(props.openware, props.chosen)}>
						{t("Export")}
					</button>
				</div>
			</Show>
			<Show when={naming()}>
				{(title) => (
					<NameDialog
						title={namingTitle(title())}
						label={t("Macro name")}
						value={title() === "Rename Macro" ? chosenName() : ""}
						onOk={named}
						onClose={() => setNaming()}
					/>
				)}
			</Show>
		</div>
	);
}

/** Where Select Command puts its step: at `index` in the steps, in place of the step there when `replace`. */
interface Placing {
	index: number;
	replace: boolean;
}

/** `steps` with the step at `at` moved `by` places. */
function moved(steps: readonly MacroStep[], at: number, by: number): MacroStep[] {
	const list = [...steps];
	const [step] = list.splice(at, 1);
	if (step) list.splice(at + by, 0, step);
	return list;
}
/** `steps` with `step` put where `placing` says. */
function placed(steps: readonly MacroStep[], { index, replace }: Placing, step: MacroStep) {
	const list = [...steps];
	list.splice(index, replace ? 1 : 0, step);
	return list;
}
/** The step Select Command opens on: the one it replaces, or none for a new one. */
const editedStep = (steps: readonly MacroStep[], { index, replace }: Placing) =>
	replace ? steps[index] : undefined;
/** Keeps `steps` as the steps of the macro at `index`, through the session. */
function saveSteps(index: number, steps: readonly MacroStep[]): void {
	const name = macros()[index]?.name;
	interfaceSession().run("macro.save", { name, steps }).catch(ignore);
}

/** The chosen macro's Steps with Insert, Edit, Delete, Move Up, Move Down, and Save, which keeps them. */
function StepsColumn(props: { macro: number }) {
	const [steps, setSteps] = createSignal<MacroStep[]>([]);
	const [at, setAt] = createSignal(0);
	const [placing, setPlacing] = createSignal<Placing>();
	createEffect(
		on(
			() => macros()[props.macro],
			(macro) => setSteps([...(macro?.steps ?? [])]),
		),
	);
	createEffect(
		on(
			() => props.macro,
			() => setAt(0),
		),
	);
	const labels = () =>
		steps().map((step, i) => stepLabel(i, translate(commandName(step.command)), step.args));
	const hasStep = () => steps()[at()] !== undefined;
	const changed = (list: MacroStep[], next: number) => {
		setSteps(list);
		setAt(Math.max(0, Math.min(next, list.length - 1)));
	};
	const move = (by: number) => changed(moved(steps(), at(), by), at() + by);
	const putAt = (where: Placing) => (step: MacroStep) =>
		changed(placed(steps(), where, step), where.index);
	const insert = () => setPlacing({ index: Math.min(at() + 1, steps().length), replace: false });
	return (
		<div class="macro-manager__column">
			<OptionList label={t("Steps")} options={labels()} chosen={at()} onChoose={setAt} />
			<div class="macro-manager__buttons">
				<button type="button" onClick={insert}>
					{t("Insert")}
				</button>
				<button
					type="button"
					disabled={!hasStep()}
					onClick={() => setPlacing({ index: at(), replace: true })}
				>
					{t("Edit")}
				</button>
				<button
					type="button"
					disabled={!hasStep()}
					onClick={() =>
						changed(
							steps().filter((_, i) => i !== at()),
							at(),
						)
					}
				>
					{t("Delete")}
				</button>
				<button type="button" disabled={at() <= 0} onClick={() => move(-1)}>
					{t("Move Up")}
				</button>
				<button type="button" disabled={at() >= steps().length - 1} onClick={() => move(1)}>
					{t("Move Down")}
				</button>
				<button type="button" onClick={() => saveSteps(props.macro, steps())}>
					{t("Save")}
				</button>
			</div>
			<Show when={placing()}>
				{(where) => (
					<SelectCommandDialog
						step={editedStep(steps(), where())}
						onOk={putAt(where())}
						onClose={() => setPlacing()}
					/>
				)}
			</Show>
		</div>
	);
}

/** The Macro Manager, or the Macros Palette with the list of macros alone; Apply to Project, Files, and Close or Escape. */
function MacroWindow(props: { openware: Openware; title: string }) {
	const heading = createUniqueId();
	const palette = props.title === "Macros Palette";
	const [chosen, setChosen] = createSignal(0);
	const current = () => Math.max(0, Math.min(chosen(), macros().length - 1));
	let dialog!: HTMLDialogElement;
	onMount(() => dialog.showModal());
	return (
		<dialog
			ref={dialog}
			class="macro-manager"
			aria-labelledby={heading}
			onClose={() => setMacroWindow(undefined)}
		>
			<h2 id={heading}>{translate(props.title)}</h2>
			<div class="macro-manager__columns" classList={{ "macro-manager__columns--one": palette }}>
				<MacroColumn
					openware={props.openware}
					palette={palette}
					chosen={current()}
					onChoose={setChosen}
				/>
				<Show when={!palette}>
					<StepsColumn macro={current()} />
				</Show>
			</div>
			<div class="macro-manager__row">
				<button
					type="button"
					disabled={transport.state === "Playing"}
					onClick={() => applyToProject(props.openware, current())}
				>
					{t("Apply to Project")}
				</button>
				<button
					type="button"
					disabled={transport.state === "Playing"}
					onClick={() => applyToFiles(props.openware, current())}
				>
					{t("Files")}
				</button>
				<button type="button" onClick={() => dialog.close()}>
					{t("Close")}
				</button>
			</div>
		</dialog>
	);
}

/** The Macro Manager or the Macros Palette, while Tools has opened one, downloading what macros export through `openware`. */
export function MacroManager(props: { openware: Openware }) {
	return (
		<Show when={macroWindow()} keyed>
			{(title) => <MacroWindow openware={props.openware} title={title} />}
		</Show>
	);
}
