import type { Openware } from "@openware/tool-sdk";
import { createSignal, createUniqueId, For, Show } from "solid-js";
import { interfaceSession } from "../../../model/command.ts";
import { chooseFiles } from "../../../model/files.ts";
import { spellKeys } from "../../../shared/spell-keys.ts";
import { t, translate } from "../../../text.ts";
import { commandRows, importShortcuts, shortcutsXml } from "../state.ts";
import "./shortcuts-page.css";

type Row = ReturnType<typeof commandRows>[number];

const VIEWS = ["tree", "name", "key"] as const;
const MODIFIER_KEYS = ["Control", "Alt", "Shift", "Meta"];

function keysTyped(event: KeyboardEvent): string | undefined {
	if (event.key === "Tab" || event.key === "Escape") return undefined;
	event.preventDefault();
	return MODIFIER_KEYS.includes(event.key) ? undefined : spellKeys(event);
}

/** A row's option, "Menu > Command, keys", with the menu and command names in the shown language. */
function optionText(row: Row): string {
	const menu = row.option.slice(0, row.option.indexOf(" > "));
	return [`${translate(menu)} > ${translate(row.name)}`, ...row.keys].join(", ");
}

function CommandList(props: { rows: Row[]; chosen: string; choose: (row?: Row) => void }) {
	const id = createUniqueId();
	const moveChoice = (event: KeyboardEvent) => {
		const step = { ArrowUp: -1, ArrowDown: 1 }[event.key];
		if (step === undefined) return;
		event.preventDefault();
		const at = props.rows.findIndex((row) => row.id === props.chosen);
		const next = props.rows[Math.min(props.rows.length - 1, Math.max(0, at + step))];
		props.choose(next);
		document.getElementById(`${id}-${next?.id}`)?.focus();
	};
	const focusable = (row: Row, i: number) =>
		row.id === props.chosen || (i === 0 && !props.rows.some((each) => each.id === props.chosen));
	return (
		<div role="listbox" aria-label={t("Commands")} class="shortcuts__list" onKeyDown={moveChoice}>
			<For each={props.rows}>
				{(row, i) => (
					<button
						type="button"
						role="option"
						id={`${id}-${row.id}`}
						aria-selected={row.id === props.chosen}
						tabindex={focusable(row, i()) ? 0 : -1}
						onClick={() => props.choose(row)}
					>
						{optionText(row)}
					</button>
				)}
			</For>
		</div>
	);
}

function ShortcutInUse(props: { text: string; answer: (move: boolean) => void }) {
	const heading = createUniqueId();
	return (
		<dialog
			ref={(dialog) => queueMicrotask(() => dialog.showModal())}
			aria-labelledby={heading}
			onClose={() => props.answer(false)}
		>
			<h2 id={heading}>{t("Shortcut in use")}</h2>
			<p>{props.text}</p>
			<div class="shortcuts__row">
				<button type="button" class="primary" onClick={() => props.answer(true)}>
					{t("OK")}
				</button>
				<button type="button" onClick={() => props.answer(false)}>
					{t("Cancel")}
				</button>
			</div>
		</dialog>
	);
}

const viewName = (view: (typeof VIEWS)[number]) =>
	({ tree: t("Tree"), name: t("Name"), key: t("Key") })[view];

function ViewChoice(props: { view: string; choose: (view: string) => void }) {
	return (
		<fieldset class="shortcuts__row">
			<legend>{t("View by")}</legend>
			<For each={VIEWS}>
				{(view) => (
					<label>
						<input
							type="radio"
							name="shortcuts-view"
							checked={props.view === view}
							onChange={() => props.choose(view)}
						/>
						{viewName(view)}
					</label>
				)}
			</For>
		</fieldset>
	);
}

function FileButtons(props: { openware: Openware }) {
	const exportXml = () => {
		const data = new TextEncoder().encode(shortcutsXml());
		void props.openware.files.save({ name: "shortcuts.xml", data, type: "application/xml" });
	};
	const importXml = () =>
		chooseFiles(".xml", ([file]) => file && importShortcuts(new TextDecoder().decode(file.bytes)));
	return (
		<>
			<button type="button" onClick={exportXml}>
				{t("Export")}
			</button>
			<button type="button" onClick={importXml}>
				{t("Import")}
			</button>
		</>
	);
}

/** Commands by menu, name or key, narrowed by Search; Shortcut with Set and Clear; Defaults, Export, Import. */
export function ShortcutsPage(props: { openware: Openware }) {
	const [view, setView] = createSignal("tree");
	const [search, setSearch] = createSignal("");
	const [chosen, setChosen] = createSignal("");
	const [typed, setTyped] = createSignal("");
	const [question, setQuestion] = createSignal("");
	const run = (command: string, args = {}) => interfaceSession().run(command, args);
	const set = (inUse?: string) => {
		setQuestion("");
		run("shortcut.set", { command: chosen(), shortcut: typed(), inUse }).catch((error: Error) =>
			setQuestion(error.message),
		);
	};
	const choose = (row?: Row) => {
		setChosen(row?.id ?? "");
		setTyped(row?.keys[0] ?? "");
	};
	return (
		<div class="shortcuts">
			<ViewChoice view={view()} choose={setView} />
			<label class="field">
				{t("Search")}
				<input value={search()} onInput={(event) => setSearch(event.currentTarget.value)} />
			</label>
			<CommandList rows={commandRows(view(), search())} chosen={chosen()} choose={choose} />
			<div class="shortcuts__row">
				<label class="field">
					{t("Shortcut")}
					<input
						value={typed()}
						onKeyDown={(event) => setTyped((now) => keysTyped(event) ?? now)}
					/>
				</label>
				<button type="button" disabled={!chosen() || !typed()} onClick={() => set()}>
					{t("Set")}
				</button>
				<button
					type="button"
					disabled={!chosen()}
					onClick={() => run("shortcut.clear", { command: chosen() })}
				>
					{t("Clear")}
				</button>
				<button type="button" onClick={() => run("shortcuts.defaults")}>
					{t("Defaults")}
				</button>
				<FileButtons openware={props.openware} />
			</div>
			<Show when={question()}>
				{(text) => (
					<ShortcutInUse text={text()} answer={(move) => (move ? set("move") : setQuestion(""))} />
				)}
			</Show>
		</div>
	);
}
