import { createEffect, createSignal, createUniqueId, on, Show } from "solid-js";
import type { Session } from "../../../model/session.ts";
import { CheckField } from "../../../shared/ui/check-field.tsx";
import { DialogButtons } from "../../../shared/ui/dialog-buttons.tsx";
import { DialogProblem } from "../../../shared/ui/dialog-problem.tsx";
import { t } from "../../../text.ts";
import {
	asksToReplace,
	type FindSettings,
	findDialog,
	openings,
	replaceSettings,
	selectedWords,
	setAsksToReplace,
} from "../state.ts";
import "./find-dialog.css";

/** What the dialog holds, and what its buttons do with it. */
function createFinding(session: () => Session) {
	const [settings, setSettings] = createSignal<FindSettings>(replaceSettings({}));
	/** How many replacements Replace All made last, or null once something else is done. */
	const [replaced, setReplaced] = createSignal<number | null>(null);
	const run = (command: string, onDone: (result: unknown) => void = () => undefined) => {
		setReplaced(null);
		const { replaceWith, ...search } = settings();
		const args = command === "edit.find" ? search : { ...search, replaceWith };
		void findDialog.runInPlace(session(), command, { args, onDone });
	};
	return {
		settings,
		replaced,
		type(typed: Partial<FindSettings>): void {
			setSettings((before) => ({ ...before, ...typed }));
		},
		/** Starts anew with the selected text to find. */
		start(): void {
			setReplaced(null);
			setSettings(replaceSettings({}));
		},
		findNext(): void {
			if (settings().findWhat !== "") run("edit.find");
		},
		replace: () => run("edit.replace"),
		replaceAll: () => {
			run("edit.replace-all", (count) => typeof count === "number" && setReplaced(count));
		},
	};
}

type Finding = ReturnType<typeof createFinding>;

/** A box for a text, where Enter finds the next match. */
function TextField(props: {
	label: string;
	value: string;
	onType: (text: string) => void;
	onEnter: () => void;
}) {
	const press = (event: KeyboardEvent) => {
		if (event.key !== "Enter" || event.isComposing) return;
		event.preventDefault();
		props.onEnter();
	};
	return (
		<label class="field">
			{props.label}
			<input
				type="text"
				autocomplete="off"
				spellcheck={false}
				value={props.value}
				onInput={(event) => props.onType(event.currentTarget.value)}
				onKeyDown={press}
			/>
		</label>
	);
}

/** What to find, what to put in its place, and what counts as a match. */
function Settings(props: { finding: Finding }) {
	return (
		<>
			<TextField
				label={t("find.what")}
				value={props.finding.settings().findWhat}
				onType={(findWhat) => props.finding.type({ findWhat })}
				onEnter={props.finding.findNext}
			/>
			<Show when={asksToReplace()}>
				<TextField
					label={t("find.replace-with")}
					value={props.finding.settings().replaceWith}
					onType={(replaceWith) => props.finding.type({ replaceWith })}
					onEnter={props.finding.findNext}
				/>
			</Show>
			<CheckField
				label={t("find.match-case")}
				checked={props.finding.settings().matchCase}
				onChange={(matchCase) => props.finding.type({ matchCase })}
			/>
			<CheckField
				label={t("find.whole-words")}
				checked={props.finding.settings().wholeWords}
				onChange={(wholeWords) => props.finding.type({ wholeWords })}
			/>
		</>
	);
}

/** The buttons of the dialog. Replace first turns the Find dialog into the Replace dialog. */
function Buttons(props: {
	finding: Finding;
	isDisabled: (command: string) => boolean;
	onClose: () => void;
}) {
	const isOff = (command: string) =>
		props.finding.settings().findWhat === "" || props.isDisabled(command);
	return (
		<DialogButtons>
			<button
				type="button"
				class="primary"
				disabled={isOff("edit.find")}
				onClick={() => props.finding.findNext()}
			>
				{t("find.next")}
			</button>
			<button
				type="button"
				disabled={asksToReplace() ? isOff("edit.replace") : props.isDisabled("edit.replace")}
				onClick={() => (asksToReplace() ? props.finding.replace() : setAsksToReplace(true))}
			>
				{t("edit.replace")}
			</button>
			<Show when={asksToReplace()}>
				<button
					type="button"
					disabled={isOff("edit.replace-all")}
					onClick={() => props.finding.replaceAll()}
				>
					{t("find.replace-all")}
				</button>
			</Show>
			<button type="button" onClick={() => props.onClose()}>
				{t("pane.close")}
			</button>
		</DialogButtons>
	);
}

/** Finds text, and replaces it in its other form, staying open beside the slide while the user edits it. `onClosed` puts the focus back in what is edited. */
export function FindDialog(props: {
	session: Session;
	isDisabled: (command: string) => boolean;
	onClosed: () => void;
}) {
	const id = createUniqueId();
	const finding = createFinding(() => props.session);
	let dialog: HTMLDialogElement | undefined;
	const show = () => {
		const isNew = dialog?.open === false;
		if (isNew) {
			finding.start();
			dialog?.show();
		} else if (selectedWords() !== "") {
			finding.type({ findWhat: selectedWords() });
		}
		dialog?.querySelector("input")?.select();
	};
	createEffect(on(openings, show, { defer: true }));
	const close = () => {
		findDialog.close();
		dialog?.close();
		props.onClosed();
	};
	const press = (event: KeyboardEvent) => {
		if (event.key !== "Escape" || event.defaultPrevented) return;
		event.preventDefault();
		close();
	};
	return (
		<dialog
			ref={dialog}
			class="find-dialog"
			aria-modal="false"
			aria-labelledby={id}
			onKeyDown={press}
		>
			<h2 id={id}>{asksToReplace() ? t("edit.replace") : t("edit.find")}</h2>
			<div class="find-dialog__settings">
				<Settings finding={finding} />
				<DialogProblem text={findDialog.problem()} />
				<p role="status" class="find-dialog__replaced">
					<Show when={finding.replaced()}>{(count) => t("find.replaced", { count: count() })}</Show>
				</p>
				<Buttons finding={finding} isDisabled={props.isDisabled} onClose={close} />
			</div>
		</dialog>
	);
}
