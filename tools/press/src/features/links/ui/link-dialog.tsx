import type { HeadlessSession } from "@openware/tool-sdk/headless";
import { createEffect, createSignal, createUniqueId, Match, onMount, Show, Switch } from "solid-js";
import { problem } from "../../../model/document.ts";
import { DialogButtons } from "../../../shared/ui/dialog-buttons.tsx";
import { DialogTabs } from "../../../shared/ui/dialog-tabs.tsx";
import { t } from "../../../text.ts";
import {
	acceptLink,
	closeLinkDialog,
	dropLink,
	isTextFixed,
	type LinkSettings,
	linking,
	openingSettings,
	type PlaceChoice,
	placeChoices,
} from "../state.ts";
import { PlaceList } from "./place-list.tsx";
import { ScreenTipDialog } from "./screen-tip-dialog.tsx";
import "./link-dialog.css";

type Kind = "web" | "place" | "email";

/** What the user has chosen and typed, each tab's kept while another one shows. */
interface Entries {
	readonly kind: Kind;
	readonly address: string;
	readonly place: PlaceChoice | undefined;
	readonly email: string;
	readonly subject: string;
	/** The text to display as it was typed, or undefined while it follows the rest. */
	readonly text: string | undefined;
	readonly screenTip: string;
}

/** What the dialog shows as it opens. */
interface Opening {
	readonly entries: Entries;
	readonly choices: ReturnType<typeof placeChoices>;
	/** The text that the link goes on, empty where none is selected. */
	readonly text: string;
	readonly isTextFixed: boolean;
	/** Whether it changes a link that is there. */
	readonly isEdit: boolean;
}

function kindOf({ place, heading, email }: LinkSettings): Kind {
	if (place !== undefined || heading !== undefined) return "place";
	return email === undefined ? "web" : "email";
}

/** The place in the list that a link leads to. */
function chosenPlace(choices: Opening["choices"], { place, heading }: LinkSettings) {
	if (heading !== undefined) return choices.headings[heading - 1];
	return [choices.top, ...choices.bookmarks].find(
		({ args }) => "place" in args && args.place === place,
	);
}

function readOpening(isEdit: boolean): Opening {
	const settings = openingSettings();
	const choices = placeChoices();
	const { address = "", email = "", subject = "", screenTip, text } = settings;
	const place = chosenPlace(choices, settings);
	const entries = {
		...{ kind: kindOf(settings), address, place, email, subject },
		...{ text: undefined, screenTip },
	};
	return { entries, choices, text, isTextFixed: isTextFixed(), isEdit };
}

/** The arguments of insert.link that the chosen tab stands for, or undefined while it names nothing. */
function goalArguments({ kind, address, place, email, subject }: Entries) {
	if (kind === "place") return place?.args;
	if (kind === "email") return email.trim() === "" ? undefined : { email, subject };
	return address.trim() === "" ? undefined : { address };
}

/** What a link shows where no text is selected and none is typed. */
function followedText({ kind, address, place, email }: Entries): string {
	if (kind === "place") return place?.label ?? "";
	return kind === "email" ? email : address;
}

function TextField(props: { label: string; value: string; onType: (value: string) => void }) {
	return (
		<label class="field">
			{props.label}
			<input
				type="text"
				autocomplete="off"
				spellcheck={false}
				value={props.value}
				onInput={(event) => props.onType(event.currentTarget.value)}
			/>
		</label>
	);
}

type Change = (changed: Partial<Entries>) => void;

/** What the chosen tab asks for. */
function GoalFields(props: { entries: Entries; choices: Opening["choices"]; onChange: Change }) {
	return (
		<Switch>
			<Match when={props.entries.kind === "web"}>
				<TextField
					label={t("links.address")}
					value={props.entries.address}
					onType={(address) => props.onChange({ address })}
				/>
			</Match>
			<Match when={props.entries.kind === "place"}>
				<PlaceList
					choices={props.choices}
					chosen={props.entries.place}
					onChoose={(place) => props.onChange({ place })}
				/>
			</Match>
			<Match when={props.entries.kind === "email"}>
				<TextField
					label={t("links.email-address")}
					value={props.entries.email}
					onType={(email) => props.onChange({ email })}
				/>
				<TextField
					label={t("links.subject")}
					value={props.entries.subject}
					onType={(subject) => props.onChange({ subject })}
				/>
			</Match>
		</Switch>
	);
}

/** The text to display, which follows where the link leads while no text is selected and none is typed. */
function DisplayField(props: { entries: Entries; opening: Opening; onChange: Change }) {
	const shown = () => {
		if (props.opening.isTextFixed) return t("links.fixed-text");
		return props.entries.text ?? (props.opening.text || followedText(props.entries));
	};
	return (
		<label class="field">
			{t("links.text")}
			<input
				type="text"
				autocomplete="off"
				disabled={props.opening.isTextFixed}
				value={shown()}
				onInput={(event) => props.onChange({ text: event.currentTarget.value })}
			/>
		</label>
	);
}

/** Whether Enter in an element is OK: in a text field and in the list of places. */
function takesEnter(target: EventTarget | null): boolean {
	if (target instanceof HTMLInputElement) return true;
	return target instanceof HTMLElement && target.getAttribute("role") === "listbox";
}

function kindTabs() {
	return [
		{ key: "web", label: t("links.web") },
		{ key: "place", label: t("links.place") },
		{ key: "email", label: t("links.email") },
	] as const;
}

/** The dialog's settings and buttons, from what it opens with. */
function LinkForm(props: { session: HeadlessSession; opening: Opening; titleId: string }) {
	const [entries, setEntries] = createSignal(props.opening.entries);
	const [settingTip, setSettingTip] = createSignal(false);
	const id = createUniqueId();
	let panel: HTMLDivElement | undefined;
	onMount(() => panel?.querySelector<HTMLElement>("input, [role='listbox']")?.focus());
	const change: Change = (changed) => setEntries({ ...entries(), ...changed });
	const goal = () => goalArguments(entries());
	const accept = () => {
		const { text, screenTip } = entries();
		if (goal() !== undefined) void acceptLink(props.session, { ...goal(), text, screenTip });
	};
	const onKeyDown = (event: KeyboardEvent) => {
		if (event.key !== "Enter" || event.isComposing || !takesEnter(event.target)) return;
		event.preventDefault();
		accept();
	};
	return (
		<>
			<div class="link-dialog__form" role="none" onKeyDown={onKeyDown}>
				<h2 id={props.titleId}>{props.opening.isEdit ? t("links.edit") : t("links.insert")}</h2>
				<Show when={linking() !== null && problem()}>
					{(message) => (
						<p role="alert" class="notice notice--danger">
							{message()}
						</p>
					)}
				</Show>
				<span id={`${id}-kinds`} class="visually-hidden">
					{t("links.kinds")}
				</span>
				<DialogTabs
					id={id}
					labelledBy={`${id}-kinds`}
					tabs={kindTabs()}
					chosen={entries().kind}
					onChoose={(kind) => change({ kind })}
				/>
				<div
					ref={panel}
					id={`${id}-panel`}
					class="link-dialog__panel"
					role="tabpanel"
					aria-labelledby={`${id}-${entries().kind}`}
				>
					<GoalFields entries={entries()} choices={props.opening.choices} onChange={change} />
				</div>
				<div class="link-dialog__text">
					<DisplayField entries={entries()} opening={props.opening} onChange={change} />
					<button type="button" onClick={() => setSettingTip(true)}>
						{t("links.screen-tip")}
					</button>
				</div>
				<div class="link-dialog__end">
					<Show when={props.opening.isEdit}>
						<button type="button" onClick={() => void dropLink(props.session)}>
							{t("links.remove")}
						</button>
					</Show>
					<DialogButtons
						isIncomplete={goal() === undefined}
						onAccept={accept}
						onCancel={closeLinkDialog}
					/>
				</div>
			</div>
			<ScreenTipDialog
				open={settingTip()}
				screenTip={entries().screenTip}
				onAccept={(screenTip) => change({ screenTip })}
				onClose={() => setSettingTip(false)}
			/>
		</>
	);
}

/** Asks where a link leads and what it shows. With the cursor in a link it is Edit Link, with that link's own values. */
export function LinkDialog(props: { session: HeadlessSession }) {
	const [opening, setOpening] = createSignal<Opening>();
	const id = createUniqueId();
	let dialog: HTMLDialogElement | undefined;
	createEffect(() => {
		const opened = linking();
		if (opened === null) {
			dialog?.close();
			return;
		}
		setOpening(readOpening(opened === "edit"));
		dialog?.showModal();
	});
	return (
		<dialog
			ref={dialog}
			class="link-dialog"
			aria-labelledby={`${id}-title`}
			onCancel={() => closeLinkDialog()}
		>
			<Show when={opening()} keyed>
				{(opened) => <LinkForm session={props.session} opening={opened} titleId={`${id}-title`} />}
			</Show>
		</dialog>
	);
}
