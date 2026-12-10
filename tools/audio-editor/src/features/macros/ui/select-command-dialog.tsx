import { createSignal, createUniqueId, onMount, Show } from "solid-js";
import type { Args } from "../../../model/command.ts";
import { effectSettings, findEffect, setDialogFor } from "../../../model/effect.ts";
import { CancelOk } from "../../../shared/ui/cancel-ok.tsx";
import { t, translate } from "../../../text.ts";
import { parametersText } from "../logic/parameters-text.ts";
import { parseParameters } from "../logic/parse-parameters.ts";
import { type MacroStep, stepCommands } from "../state.ts";
import { OptionList } from "./option-list.tsx";

const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error));

/** The commands a step can run, by name, each with its id. */
const byName = () => [...stepCommands()].sort(([, a], [, b]) => a.localeCompare(b));
/** Where in `commands` the command of `step` is, or the first without one. */
const startingChoice = (commands: [string, string][], step: MacroStep | undefined) =>
	Math.max(
		0,
		commands.findIndex(([id]) => id === step?.command),
	);
/**
 * Opens the dialog of the effect `id` with `parameters` typed in, its Apply writing the settings
 * back through `write` in place of applying them; throws when the parameters do not suit it.
 */
function openOwnDialog(id: string, parameters: string, write: (text: string) => void): void {
	const effect = findEffect(id);
	if (effect === undefined) return;
	const typed = parseParameters(parameters);
	const editing = {
		...effect,
		settings: (more: Args) => effectSettings(effect, { ...typed, ...more }),
		apply: (settings: Args) => Promise.resolve(write(parametersText(settings))),
	};
	effectSettings(editing, {});
	setDialogFor(editing);
}

/**
 * Select Command, from Insert or Edit in the Macro Manager: the Commands list of every command a
 * step can run, by name, and its Parameters. Edit Parameters opens the command's own dialog, whose
 * Apply writes the settings into Parameters. OK passes the step on; Cancel or Escape drops it.
 */
export function SelectCommandDialog(props: {
	step: MacroStep | undefined;
	onOk: (step: MacroStep) => void;
	onClose: () => void;
}) {
	const heading = createUniqueId();
	const commands = byName();
	const named = () => commands.map(([id, name]) => `${translate(name)} (${id})`);
	const [chosen, setChosen] = createSignal(startingChoice(commands, props.step));
	const [parameters, setParameters] = createSignal(parametersText(props.step?.args ?? {}));
	const [problem, setProblem] = createSignal("");
	let dialog!: HTMLDialogElement;
	onMount(() => dialog.showModal());
	const chosenId = () => commands[chosen()]?.[0] ?? "";
	const ownDialog = () => findEffect(chosenId())?.fields !== undefined;
	const choose = (index: number) => {
		if (index !== chosen()) setParameters("");
		setChosen(index);
	};
	/** Runs `action`, showing the problem it meets in the dialog. */
	const attempt = (action: () => void) => {
		try {
			action();
		} catch (error) {
			setProblem(translate(messageOf(error)));
		}
	};
	const ok = () =>
		attempt(() => {
			props.onOk({ command: chosenId(), args: parseParameters(parameters()) });
			dialog.close();
		});
	const editParameters = () =>
		attempt(() => openOwnDialog(chosenId(), parameters(), setParameters));
	return (
		<dialog ref={dialog} aria-labelledby={heading} onClose={() => props.onClose()}>
			<div class="macro-manager__select">
				<h2 id={heading}>{t("Select Command")}</h2>
				<OptionList label={t("Commands")} options={named()} chosen={chosen()} onChoose={choose} />
				<label class="field">
					{t("Parameters")}
					<input
						type="text"
						value={parameters()}
						onInput={(event) => setParameters(event.currentTarget.value)}
					/>
				</label>
				<Show when={problem()}>
					<p class="notice notice--danger" role="alert">
						{problem()}
					</p>
				</Show>
				<div class="macro-manager__row">
					<button type="button" disabled={!ownDialog()} onClick={editParameters}>
						{t("Edit Parameters")}
					</button>
					<CancelOk onCancel={() => dialog.close()} onOk={ok} />
				</div>
			</div>
		</dialog>
	);
}
