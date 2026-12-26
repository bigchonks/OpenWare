import type { HeadlessSession } from "@openware/tool-sdk/headless";
import { createSignal, Show } from "solid-js";
import { DefineDialog } from "../../../shared/ui/define-dialog.tsx";
import { RadioChoices } from "../../../shared/ui/radio-choices.tsx";
import { t } from "../../../text.ts";
import {
	acceptSort,
	closeSortDialog,
	HEADERS,
	HEADINGS,
	isSorting,
	type KeySettings,
	PARAGRAPHS,
	type SortSettings,
	selectedColumn,
	shownSort,
	sortChoices,
} from "../state.ts";
import { SortKey } from "./sort-key.tsx";
import { SortOptionsDialog } from "./sort-options-dialog.tsx";
import "./sort-dialog.css";

/** Whether other keys can follow one, which nothing does while whole paragraphs or headings are compared. */
function takesMoreKeys({ sortBy }: KeySettings): boolean {
	return sortBy !== PARAGRAPHS && sortBy !== HEADINGS;
}

/** The settings with their first key changed, and those after it only where they can follow it. */
function withFirstKey(settings: SortSettings, key: KeySettings): SortSettings {
	return { ...settings, ...key, thenBy: takesMoreKeys(key) ? settings.thenBy : [] };
}

/** The settings with one of the keys after the first changed, or left out with those after it. */
function withLaterKey(
	settings: SortSettings,
	index: number,
	key: KeySettings | undefined,
): SortSettings {
	const before = settings.thenBy.slice(0, index);
	const thenBy = key === undefined ? before : [...before, key, ...settings.thenBy.slice(index + 1)];
	return { ...settings, thenBy };
}

/** The settings as the options leave them: sorted by what there still is to sort by, and by the column that is sorted alone. */
function withOptions(before: SortSettings, options: SortSettings): SortSettings {
	const column = options.columnOnly && !before.columnOnly ? selectedColumn() : undefined;
	const choices = sortChoices(options).map(({ value }) => value);
	const [usual = PARAGRAPHS] = choices;
	const wanted = column ?? options.sortBy;
	const sortBy = choices.includes(wanted) ? wanted : usual;
	const thenBy = options.thenBy.filter((key) => choices.includes(key.sortBy));
	const { type, order } = options;
	return withFirstKey({ ...options, thenBy }, { sortBy, type, order });
}

/** The keys to sort by, the button for the options, and whether the first row is a header. */
function SortForm(props: {
	settings: SortSettings;
	onChange: (settings: SortSettings) => void;
	onOptions: () => void;
}) {
	const choices = () => sortChoices(props.settings);
	const laterChoices = () => choices().filter(({ value }) => value !== HEADINGS);
	const change = (index: number) => (key: KeySettings | undefined) =>
		props.onChange(withLaterKey(props.settings, index, key));
	return (
		<div class="sort-dialog">
			<SortKey
				label={t("sort.sort-by")}
				choices={choices()}
				settings={props.settings}
				onChange={(key) => key && props.onChange(withFirstKey(props.settings, key))}
			/>
			<SortKey
				label={t("sort.then-by")}
				choices={laterChoices()}
				settings={props.settings.thenBy[0]}
				isOptional={true}
				disabled={!takesMoreKeys(props.settings)}
				onChange={change(0)}
			/>
			<SortKey
				label={t("sort.then-by-third")}
				choices={laterChoices()}
				settings={props.settings.thenBy[1]}
				isOptional={true}
				disabled={props.settings.thenBy.length === 0}
				onChange={change(1)}
			/>
			<div class="sort-dialog__end">
				<RadioChoices
					label={t("sort.header")}
					hasHeading={true}
					choices={HEADERS.map((each) => [each, t(`sort.header-${each}`)] as const)}
					chosen={props.settings.header}
					onChoose={(header) => props.onChange({ ...props.settings, header })}
				/>
				<button type="button" onClick={() => props.onOptions()}>
					{t("sort.options")}
				</button>
			</div>
		</div>
	);
}

/** Asks how the selected paragraphs or rows are sorted, and stays open on a problem with it. */
export function SortDialog(props: { session: HeadlessSession }) {
	const [settings, setSettings] = createSignal<SortSettings | null>(null);
	const [hasOptions, setHasOptions] = createSignal(false);
	const open = () => {
		setSettings(shownSort({}));
		setHasOptions(false);
	};
	const accept = () => {
		const chosen = settings();
		if (chosen !== null) void acceptSort(props.session, chosen);
	};
	return (
		<DefineDialog
			open={isSorting()}
			title={t("sort.title")}
			onOpen={open}
			onAccept={accept}
			onClose={closeSortDialog}
			nested={
				<Show when={settings()}>
					{(shown) => (
						<SortOptionsDialog
							open={hasOptions()}
							settings={shown()}
							onAccept={(options) => setSettings(withOptions(shown(), options))}
							onClose={() => setHasOptions(false)}
						/>
					)}
				</Show>
			}
		>
			<Show when={settings()}>
				{(shown) => (
					<SortForm
						settings={shown()}
						onChange={setSettings}
						onOptions={() => setHasOptions(true)}
					/>
				)}
			</Show>
		</DefineDialog>
	);
}
