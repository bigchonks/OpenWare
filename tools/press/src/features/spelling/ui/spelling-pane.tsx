import type { HeadlessSession } from "@openware/tool-sdk/headless";
import { X } from "lucide-solid";
import {
	createEffect,
	createMemo,
	createSignal,
	createUniqueId,
	Match,
	on,
	onMount,
	Show,
	Switch,
} from "solid-js";
import type { CommandState } from "../../../model/command-actions.ts";
import type { MenuAction } from "../../../model/menu-action.ts";
import type { SpellingError } from "../../../model/spelling.ts";
import { focusDocument } from "../../../shared/focus-document.ts";
import { IconButton } from "../../../shared/ui/icon-button.tsx";
import { t } from "../../../text.ts";
import {
	closePane,
	errorActions,
	hasErrors,
	lacksDictionary,
	paneCalls,
	selectedError,
	sentenceOf,
} from "../state.ts";
import { SuggestionList } from "./suggestion-list.tsx";
import "./spelling-pane.css";

type Actions = ReturnType<typeof errorActions>;

function ActionButton(props: { action: MenuAction; isPrimary?: boolean; disabled?: boolean }) {
	return (
		<button
			type="button"
			classList={{ primary: props.isPrimary }}
			disabled={props.disabled || props.action.disabled}
			onClick={() => props.action.run?.()}
		>
			{props.action.label}
		</button>
	);
}

/** The kind of an error, and the sentence it is in. */
function ErrorPlace(props: { error: SpellingError }) {
	const sentence = () => sentenceOf(props.error);
	return (
		<div>
			<h3>
				{props.error.kind === "misspelt"
					? t("spelling.not-in-dictionary")
					: t("spelling.repeated-word")}
			</h3>
			<p class="spelling-pane__sentence">
				{sentence().before}
				<strong>{sentence().word}</strong>
				{sentence().after}
			</p>
		</div>
	);
}

/** What takes a misspelt word's place, and the buttons that change or ignore it. */
function Correction(props: { error: SpellingError; actions: Actions }) {
	const suggestions = createMemo(() => props.error.suggestions());
	const [typed, setTyped] = createSignal("");
	createEffect(() => setTyped(suggestions()[0] ?? props.error.word));
	const isUnchanged = () => ["", props.error.word].includes(typed().trim());
	const change = () => props.actions.change(typed());
	const accept = () => {
		if (!isUnchanged() && !change().disabled) change().run?.();
	};
	const onKeyDown = (event: KeyboardEvent) => {
		if (event.key !== "Enter" || event.isComposing) return;
		event.preventDefault();
		accept();
	};
	return (
		<>
			<SuggestionList
				suggestions={suggestions()}
				chosen={typed()}
				onChoose={setTyped}
				onAccept={accept}
			/>
			<label class="field">
				{t("spelling.change-to")}
				<input
					type="text"
					autocomplete="off"
					spellcheck={false}
					value={typed()}
					onInput={(event) => setTyped(event.currentTarget.value)}
					onKeyDown={onKeyDown}
				/>
			</label>
			<div class="spelling-pane__buttons">
				<ActionButton action={change()} isPrimary={true} disabled={isUnchanged()} />
				<ActionButton action={props.actions.changeAll(typed())} disabled={isUnchanged()} />
				<ActionButton action={props.actions.ignore} />
				<ActionButton action={props.actions.ignoreAll} />
			</div>
		</>
	);
}

/** The error at the cursor with what can be done about it. */
function ErrorView(props: { error: SpellingError; actions: Actions }) {
	return (
		<>
			<ErrorPlace error={props.error} />
			<Show
				when={props.error.kind === "misspelt"}
				fallback={
					<div class="spelling-pane__buttons">
						<ActionButton action={props.actions.deleteRepeated} isPrimary={true} />
						<ActionButton action={props.actions.ignore} />
					</div>
				}
			>
				<Correction error={props.error} actions={props.actions} />
			</Show>
		</>
	);
}

/** The Spelling pane of the side panel, which goes through the errors of the document one by one. */
export function SpellingPane(props: {
	session: HeadlessSession;
	state: CommandState;
	/** Checks the spelling from the cursor on. */
	check: MenuAction;
}) {
	const id = createUniqueId();
	let pane: HTMLElement | undefined;
	const error = createMemo(selectedError);
	const actions = createMemo(() => errorActions(props.session, props.state));
	const showPane = () => (pane?.querySelector<HTMLElement>("[role='listbox']") ?? pane)?.focus();
	onMount(() => createEffect(on(paneCalls, showPane)));
	/** Keeps the focus in the pane once the button that had it is gone with its error. */
	createEffect(
		on(error, () => {
			if (document.activeElement === document.body) showPane();
		}),
	);
	const close = () => {
		closePane();
		focusDocument();
	};
	const onKeyDown = (event: KeyboardEvent) => {
		if (event.key !== "Escape" || event.defaultPrevented) return;
		event.preventDefault();
		focusDocument();
	};
	return (
		<section
			ref={pane}
			class="spelling-pane"
			tabIndex={-1}
			aria-labelledby={`${id}-title`}
			onKeyDown={onKeyDown}
		>
			<div class="panel-header">
				<h2 id={`${id}-title`}>{t("spelling.title")}</h2>
				<IconButton
					name={t("spelling.close")}
					action={{ label: t("spelling.close"), run: close }}
					icon={X}
				/>
			</div>
			<p role="status" class="spelling-pane__status">
				<Switch>
					<Match when={!hasErrors() && !lacksDictionary()}>{t("spelling.complete")}</Match>
					<Match when={hasErrors() && error() === undefined}>{t("spelling.paused")}</Match>
				</Switch>
			</p>
			<Show when={lacksDictionary()}>
				<p class="notice notice--warning">{t("spelling.unavailable")}</p>
			</Show>
			<Show
				when={error()}
				fallback={
					<Show when={hasErrors()}>
						<ActionButton action={{ ...props.check, label: t("spelling.resume") }} />
					</Show>
				}
			>
				{(found) => <ErrorView error={found()} actions={actions()} />}
			</Show>
		</section>
	);
}
