import { createSignal, createUniqueId, For, type JSX, onMount, Show } from "solid-js";
import { type Args, type Command, interfaceSession, type Submenu } from "../../../model/command.ts";
import {
	dialogFor,
	type Effect,
	type EffectField,
	effectSettings,
	setDialogFor,
} from "../../../model/effect.ts";
import { transport } from "../../../model/transport.ts";
import { ChoiceField } from "../../../shared/ui/choice-field.tsx";
import { NameDialog } from "../../../shared/ui/name-dialog.tsx";
import { t, translate } from "../../../text.ts";
import { deletePreset, presets } from "../state.ts";
import { NoticeDialog } from "./notice-dialog.tsx";
import { RadioField } from "./radio-field.tsx";
import "./effect-dialogs.css";

/** Draws a menu button named `name` holding the commands it is given, as the frame's menus do. */
type MenuButton = (name: string, commands: () => (Command | Submenu)[]) => JSX.Element;
/** Draws a generator's Duration textbox, showing a time in seconds and passing on the time typed. */
type DurationField = (seconds: () => number, onCommit: (seconds: number) => void) => JSX.Element;
/** Draws an effect's own settings beside its fields, such as Graphic EQ's sliders. */
type EffectPanel = (values: () => Args, onChange: (typed: Args) => void) => JSX.Element;
/** Leaves a refused command to the problem the session shows. */
const ignore = () => undefined;
const NONE: Command = { name: "None", enabled: () => false, run: () => undefined };
/** A submenu of `items`, which holds a disabled None while there are none. */
const submenu = (name: string, items: Command[]): Submenu => ({
	name,
	items: items.length > 0 ? items : [NONE],
});
/** A number as a spinbutton shows it, to three decimals at most. */
const shown = (value: unknown) => String(Math.round(Number(value) * 1000) / 1000);
/** A spinbutton, with a slider of the same name beside it when the field has one; each passes on the numbers typed. */
function NumberField(props: {
	field: EffectField;
	value: unknown;
	onChange: (value: number) => void;
}) {
	const change = (input: HTMLInputElement) =>
		Number.isFinite(input.valueAsNumber) && props.onChange(input.valueAsNumber);
	const range = { min: props.field.min, max: props.field.max, step: props.field.step ?? "any" };
	return (
		<div class="effect-dialog__number">
			<label class="field">
				{translate(props.field.label)}
				<input
					type="number"
					{...range}
					value={shown(props.value)}
					onChange={(event) => change(event.currentTarget)}
				/>
			</label>
			<Show when={props.field.slider}>
				<input
					type="range"
					aria-label={translate(props.field.label)}
					{...range}
					value={Number(props.value)}
					onInput={(event) => change(event.currentTarget)}
				/>
			</Show>
		</div>
	);
}
/** One setting of an effect's dialog: radio buttons or a combobox of options, a textbox for text, a checkbox for a switch, else a number. */
function Field(props: { field: EffectField; value: unknown; onChange: (value: unknown) => void }) {
	const options = props.field.options;
	if (props.field.radio) return <RadioField {...props} />;
	if (options !== undefined) {
		return (
			<ChoiceField
				label={translate(props.field.label)}
				options={options}
				value={String(props.value)}
				onChange={props.onChange}
			/>
		);
	}
	if (typeof props.value === "string") {
		return (
			<label class="field">
				{translate(props.field.label)}
				<input
					value={props.value}
					onChange={(event) => props.onChange(event.currentTarget.value)}
				/>
			</label>
		);
	}
	if (typeof props.value !== "boolean") return <NumberField {...props} />;
	return (
		<label class="effect-dialog__check">
			<input
				type="checkbox"
				checked={props.value}
				onChange={(event) => props.onChange(event.currentTarget.checked)}
			/>
			{translate(props.field.label)}
		</label>
	);
}
/** The settings an effect's dialog passes on when `value` is typed into `arg`: the others, less those linked to it. */
function retyped(effect: Effect, values: Args, arg: string, value: unknown): Args {
	const linked = effect.linked?.find((group) => group.includes(arg)) ?? [];
	const kept = Object.entries(values).filter(([key]) => !linked.includes(key));
	return { ...Object.fromEntries(kept), [arg]: value };
}
/** Presets and settings: the user presets to load or delete, Save Preset, Defaults and Factory Presets. */
function presetCommands(effect: Effect, load: (typed: Args) => void, save: () => void) {
	const saved = Object.entries(presets()[effect.id] ?? {});
	const loads = saved.map(([name, settings]) => ({ name, run: () => load(settings) }));
	const removals = saved.map(([name]) => ({ name, run: () => deletePreset(effect.id, name) }));
	const factory = Object.entries(effect.factoryPresets ?? {}).map(([name, settings]) => ({
		name,
		run: () => load(settings),
	}));
	return [
		submenu("User Presets", loads),
		{ name: "Save Preset", run: save },
		submenu("Delete Preset", removals),
		{ name: "Defaults", run: () => load({}) },
		submenu("Factory Presets", factory),
	];
}
/** An effect's settings, each passing on the settings typed into it, and a generator's Duration. */
function Settings(props: {
	effect: Effect;
	values: Args;
	duration: DurationField;
	onChange: (typed: Args) => void;
}) {
	const typed = (arg: string, value: unknown) => retyped(props.effect, props.values, arg, value);
	return (
		<>
			<For each={props.effect.fields}>
				{(field) => (
					<Field
						field={field}
						value={props.values[field.arg]}
						onChange={(value) => props.onChange(typed(field.arg, value))}
					/>
				)}
			</For>
			<Show when={props.effect.generator}>
				{props.duration(
					() => Number(props.values.duration),
					(duration) => props.onChange(typed("duration", duration)),
				)}
			</Show>
		</>
	);
}
/** The buttons of an effect's own commands, such as Get Noise Profile, each closing its dialog once its command has run. */
function ActionButtons(props: { actions: Command[] | undefined; onDone: () => void }) {
	const act = (action: Command) =>
		interfaceSession().run(String(action.id)).then(props.onDone, ignore);
	return (
		<For each={props.actions}>
			{(action) => (
				<button type="button" onClick={() => act(action)}>
					{translate(action.name)}
				</button>
			)}
		</For>
	);
}
/** What the frame gives the effects' dialogs: its menu button and Duration, and each effect's panel. */
interface DialogProps {
	menu: MenuButton;
	duration: DurationField;
	panels: Record<string, EffectPanel>;
}
/** An effect's dialog: its settings, Presets and settings, Preview, Cancel and Apply, or for a generator, Duration and Generate; Escape cancels. */
function EffectWindow(props: DialogProps & { effect: Effect }) {
	const { effect } = props;
	const heading = createUniqueId();
	const [values, setValues] = createSignal(effectSettings(effect, {}));
	const [naming, setNaming] = createSignal(false);
	const [failure, setFailure] = createSignal("");
	const problem = () => failure() || effect.refusal?.(values());
	let dialog!: HTMLDialogElement;
	onMount(() => dialog.showModal());
	const load = (typed: Args) => setValues(effectSettings(effect, typed));
	const session = interfaceSession();
	const run = (preview: boolean) => session.run(effect.id, { ...values(), preview });
	const savePreset = (name: string) =>
		name && session.run("effect.save-preset", { effect: effect.id, name, settings: values() });
	const fail = (error: Error) => setFailure(error.message);
	const apply = () => (effect.apply?.(values()) ?? run(false)).then(() => dialog.close(), fail);
	return (
		<dialog ref={dialog} aria-labelledby={heading} onClose={() => setDialogFor(undefined)}>
			<div class="effect-dialog">
				<h2 id={heading}>{translate(effect.name)}</h2>
				{props.menu("Presets and settings", () =>
					presetCommands(effect, load, () => setNaming(true)),
				)}
				<Settings effect={effect} values={values()} duration={props.duration} onChange={load} />
				{props.panels[effect.id]?.(values, load)}
				<Show when={problem()}>
					{(text) => (
						<p class="notice notice--danger" role="alert">
							{translate(text())}
						</p>
					)}
				</Show>
				<div class="effect-dialog__actions">
					<ActionButtons actions={effect.actions} onDone={() => dialog.close()} />
					<button type="button" onClick={() => run(true).catch(ignore)}>
						{t("Preview")}
					</button>
					<button type="button" onClick={() => dialog.close()}>
						{t("Cancel")}
					</button>
					<button
						type="button"
						class="primary"
						disabled={effect.refusal?.(values()) !== undefined || transport.state === "Playing"}
						onClick={apply}
					>
						{effect.generator ? t("Generate") : t("Apply")}
					</button>
				</div>
			</div>
			<Show when={naming()}>
				<NameDialog
					title={t("Save Preset")}
					label={t("Preset name")}
					value=""
					onOk={savePreset}
					onClose={() => setNaming(false)}
				/>
			</Show>
		</dialog>
	);
}
/** The open effect's dialog, with its panel from `panels`, and a message with OK. */
export function EffectDialogs(props: DialogProps) {
	return (
		<>
			<Show when={dialogFor()} keyed>
				{(effect) => <EffectWindow {...props} effect={effect} />}
			</Show>
			<NoticeDialog />
		</>
	);
}
