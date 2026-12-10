import {
	createSignal,
	createUniqueId,
	For,
	type JSX,
	Match,
	onMount,
	Show,
	Switch,
} from "solid-js";
import { createStore } from "solid-js/store";
import { runCommand } from "../../../model/command.ts";
import { type Preferences, preferences } from "../../../model/preferences.ts";
import { ChoiceField } from "../../../shared/ui/choice-field.tsx";
import { t, translate } from "../../../text.ts";
import { preferencesOpen, setPreferencesCommand, setPreferencesOpen } from "../state.ts";
import "./preferences-dialog.css";

type Setting = [key: keyof Preferences, label: string, options?: () => [string, string][]];
type Page = [name: string, content: () => JSX.Element];

const meterRanges = () =>
	[-36, -48, -60, -72, -84, -96, -120, -145].map((db): [string, string] => [
		String(db),
		t("{range} dB (PCM range of {bits} bit samples)", { range: -db, bits: Math.round(-db / 6) }),
	]);
const soloButtons = (): [string, string][] => [
	["multi", t("Multi-track")],
	["simple", t("Simple")],
];
const PAGES: { name: string; settings: Setting[] }[] = [
	{
		name: "Playback",
		settings: [
			["effectsPreviewLength", "Effects preview length (seconds)"],
			["shortSeekPeriod", "Short seek period (seconds)"],
			["longSeekPeriod", "Long seek period (seconds)"],
		],
	},
	{
		name: "Interface",
		settings: [
			["meterDbRange", "Meter dB range", meterRanges],
			["showExtraMenus", "Show extra menus"],
		],
	},
	{ name: "Tracks", settings: [["defaultAudioTrackName", "Default audio track name"]] },
	{
		name: "Tracks Behaviors",
		settings: [
			["selectAllAudioIfSelectionRequired", "Select all audio if selection required"],
			["enableCutLines", "Enable cut lines"],
			["editingAClipCanMoveOtherClips", "Editing a clip can move other clips"],
			["alwaysPasteAudioAsNewClips", "Always paste audio as new clips"],
			["moveTrackFocusCycles", "Move track focus cycles"],
			["typeToCreateALabel", "Type to create a label"],
			["soloButton", "Solo button", soloButtons],
		],
	},
];

function SettingField(props: {
	setting: Setting;
	draft: Preferences;
	onChange: (value: unknown) => void;
}) {
	const [key, label, options] = props.setting;
	const value = () => props.draft[key];
	return (
		<Switch>
			<Match when={options !== undefined}>
				<ChoiceField
					label={translate(label)}
					options={options?.() ?? []}
					value={String(value())}
					onChange={(chosen) =>
						props.onChange(typeof value() === "number" ? Number(chosen) : chosen)
					}
				/>
			</Match>
			<Match when={typeof value() === "boolean"}>
				<label class="preferences__check">
					<input
						type="checkbox"
						checked={value() === true}
						onChange={(event) => props.onChange(event.currentTarget.checked)}
					/>
					{translate(label)}
				</label>
			</Match>
			<Match when={typeof value() === "number"}>
				<label class="field">
					{translate(label)}
					<input
						type="number"
						min="0"
						step="0.1"
						value={Number(value())}
						onChange={(event) => props.onChange(event.currentTarget.valueAsNumber)}
					/>
				</label>
			</Match>
			<Match when={typeof value() === "string"}>
				<label class="field">
					{translate(label)}
					<input
						value={String(value())}
						onChange={(event) => props.onChange(event.currentTarget.value)}
					/>
				</label>
			</Match>
		</Switch>
	);
}

function PageTabs(props: {
	id: string;
	names: string[];
	chosen: number;
	choose: (index: number) => void;
}) {
	const onKeyDown = (event: KeyboardEvent) => {
		const step = { ArrowUp: -1, ArrowDown: 1 }[event.key];
		if (step === undefined) return;
		event.preventDefault();
		const next = (props.chosen + step + props.names.length) % props.names.length;
		props.choose(next);
		document.getElementById(`${props.id}-tab-${next}`)?.focus();
	};
	return (
		<div
			role="tablist"
			aria-label={t("Pages")}
			aria-orientation="vertical"
			class="preferences__tabs"
			onKeyDown={onKeyDown}
		>
			<For each={props.names}>
				{(name, i) => (
					<button
						type="button"
						role="tab"
						id={`${props.id}-tab-${i()}`}
						aria-selected={i() === props.chosen}
						aria-controls={`${props.id}-page`}
						tabindex={i() === props.chosen ? 0 : -1}
						onClick={() => props.choose(i())}
					>
						{translate(name)}
					</button>
				)}
			</For>
		</div>
	);
}

function PreferencesWindow(props: { pages: Page[] }) {
	let dialog!: HTMLDialogElement;
	const id = createUniqueId();
	const [chosen, setChosen] = createSignal(0);
	const [draft, setDraft] = createStore<Preferences>({ ...preferences });
	onMount(() => dialog.showModal());
	const keep = () => {
		runCommand(setPreferencesCommand, { ...draft });
		dialog.close();
	};
	return (
		<dialog
			ref={dialog}
			class="preferences"
			aria-labelledby={`${id}-heading`}
			onClose={() => setPreferencesOpen(false)}
		>
			<h2 id={`${id}-heading`}>{t("Preferences")}</h2>
			<div class="preferences__body">
				<PageTabs
					id={id}
					names={[...PAGES, ...props.pages].map((page) => ("name" in page ? page.name : page[0]))}
					chosen={chosen()}
					choose={setChosen}
				/>
				<div
					role="tabpanel"
					id={`${id}-page`}
					aria-labelledby={`${id}-tab-${chosen()}`}
					class="preferences__page"
				>
					{props.pages[chosen() - PAGES.length]?.[1]()}
					<For each={PAGES[chosen()]?.settings}>
						{(setting) => (
							<SettingField
								setting={setting}
								draft={draft}
								onChange={(value) => setDraft({ [setting[0]]: value } as Partial<Preferences>)}
							/>
						)}
					</For>
				</div>
			</div>
			<div class="preferences__actions">
				<button type="button" onClick={keep}>
					{t("OK")}
				</button>
				<button type="button" onClick={() => dialog.close()}>
					{t("Cancel")}
				</button>
			</div>
		</dialog>
	);
}

/** Edit > Preferences, with `pages` after its own. */
export function PreferencesDialog(props: { pages: Page[] }) {
	return (
		<Show when={preferencesOpen()}>
			<PreferencesWindow pages={props.pages} />
		</Show>
	);
}
