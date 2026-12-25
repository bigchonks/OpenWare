import type { HeadlessSession } from "@openware/tool-sdk/headless";
import { createEffect, createSignal, createUniqueId, type JSX, on, Show } from "solid-js";
import { Question } from "../../../model/command.ts";
import type { CommandState } from "../../../model/command-actions.ts";
import { problem } from "../../../model/document.ts";
import { plainSearch } from "../../../model/search-pattern.ts";
import { focusDocument } from "../../../shared/focus-document.ts";
import { DialogTabs } from "../../../shared/ui/dialog-tabs.tsx";
import { SuggestBox } from "../../../shared/ui/suggest-box.tsx";
import { t } from "../../../text.ts";
import { dialogCalls, type FindTab, findTab, selectedWords, setFindTab } from "../state.ts";
import { RestDialog } from "./rest-dialog.tsx";
import "./find-dialog.css";

/** How many earlier texts a box lists. */
const MOST_EARLIER = 20;

/** The earlier texts of a box with one more, the last one used first. */
function withEarlier(earlier: readonly string[], text: string): readonly string[] {
	if (text === "") return earlier;
	return [text, ...earlier.filter((each) => each !== text)].slice(0, MOST_EARLIER);
}

/** What the dialog holds, kept while it is closed, and what its buttons do. */
function createFinding(session: () => HeadlessSession) {
	const [findWhat, setFindWhat] = createSignal("");
	const [replaceWith, setReplaceWith] = createSignal("");
	const [found, setFound] = createSignal<readonly string[]>([]);
	const [replacements, setReplacements] = createSignal<readonly string[]>([]);
	/** How many replacements Replace All made last, or null once something else is done. */
	const [replaced, setReplaced] = createSignal<number | null>(null);
	const [asking, setAsking] = createSignal(false);
	const run = async (command: string, args: Readonly<Record<string, unknown>>) => {
		setFound(withEarlier(found(), findWhat()));
		setReplaced(null);
		return await session().run(command, { findWhat: findWhat(), ...args });
	};
	const findNext = () => {
		if (findWhat() !== "") void run("edit.find", {}).catch(() => undefined);
	};
	const replace = () => {
		setReplacements(withEarlier(replacements(), replaceWith()));
		void run("edit.replace", { replaceWith: replaceWith() }).catch(() => undefined);
	};
	/** Replaces every match, asking whether to go on after a selection where `rest` does not tell. */
	const replaceAll = async (rest?: boolean) => {
		setAsking(false);
		setReplacements(withEarlier(replacements(), replaceWith()));
		try {
			const count = await run("edit.replace-all", { replaceWith: replaceWith(), rest });
			if (typeof count === "number") setReplaced(count);
		} catch (error) {
			setAsking(error instanceof Question);
		}
	};
	return {
		...{ findWhat, setFindWhat, replaceWith, setReplaceWith, found, replacements },
		...{ replaced, setReplaced, asking, setAsking, findNext, replace, replaceAll },
	};
}

type Finding = ReturnType<typeof createFinding>;

/** The boxes of a tab. */
function FindBoxes(props: {
	finding: Finding;
	tab: FindTab;
	/** Takes the Find what box once it is made. */
	onReady: (input: HTMLInputElement) => void;
}) {
	return (
		<>
			<SuggestBox
				label={t("find.what")}
				value={props.finding.findWhat()}
				suggestions={props.finding.found()}
				onReady={props.onReady}
				onType={props.finding.setFindWhat}
				onEnter={props.finding.findNext}
			/>
			<Show when={props.tab === "replace"}>
				<SuggestBox
					label={t("find.replace-with")}
					value={props.finding.replaceWith()}
					suggestions={props.finding.replacements()}
					onType={props.finding.setReplaceWith}
					onEnter={props.finding.findNext}
				/>
			</Show>
		</>
	);
}

/** The buttons at the end of the dialog, those of the Replace tab first. */
function FindButtons(props: {
	finding: Finding;
	tab: FindTab;
	state: CommandState;
	onClose: () => void;
}) {
	const isEmpty = () => props.finding.findWhat() === "";
	const isOff = (command: string) => isEmpty() || props.state.disabled.includes(command);
	return (
		<div class="find-dialog__buttons">
			<Show when={props.tab === "replace"}>
				<button
					type="button"
					disabled={isOff("edit.replace")}
					onClick={() => props.finding.replace()}
				>
					{t("find.replace")}
				</button>
				<button
					type="button"
					disabled={isOff("edit.replace-all")}
					onClick={() => void props.finding.replaceAll()}
				>
					{t("find.replace-all")}
				</button>
			</Show>
			<button
				type="button"
				class="primary"
				disabled={isEmpty()}
				onClick={() => props.finding.findNext()}
			>
				{t("find.next")}
			</button>
			<button type="button" onClick={() => props.onClose()}>
				{t("button.cancel")}
			</button>
		</div>
	);
}

/** What the last search met: a problem, or how many replacements it made. */
function Outcome(props: { finding: Finding }) {
	return (
		<>
			<Show when={findTab() !== null && problem()}>
				{(message) => (
					<p role="alert" class="notice notice--danger">
						{message()}
					</p>
				)}
			</Show>
			<p role="status" class="find-dialog__replaced">
				<Show when={props.finding.replaced()}>
					{(count) => t("find.replaced", { count: count() })}
				</Show>
			</p>
		</>
	);
}

/** What the dialog gives the panel of its Go To tab. */
interface GoToParts {
	/** The problem that the last command met. */
	readonly notice: JSX.Element;
	/** Takes the box that gets the focus once it is made. */
	readonly onReady: (input: HTMLInputElement) => void;
	readonly onClose: () => void;
}

/** Finds and replaces text and goes to places, staying open beside the document while the user edits it. */
export function FindDialog(props: {
	session: HeadlessSession;
	state: CommandState;
	goTo: (parts: GoToParts) => JSX.Element;
}) {
	const id = createUniqueId();
	const finding = createFinding(() => props.session);
	let dialog: HTMLDialogElement | undefined;
	let firstBox: HTMLInputElement | undefined;
	const tab = () => findTab() ?? "find";
	const show = () => {
		const words = selectedWords();
		if (words !== "") finding.setFindWhat(plainSearch(words));
		finding.setReplaced(null);
		dialog?.show();
		firstBox?.focus();
		firstBox?.select();
	};
	createEffect(on(dialogCalls, show, { defer: true }));
	const takeBox = (input: HTMLInputElement) => {
		firstBox = input;
	};
	const close = () => {
		setFindTab(null);
		dialog?.close();
		focusDocument();
	};
	const onKeyDown = (event: KeyboardEvent) => {
		if (event.key !== "Escape" || event.defaultPrevented) return;
		event.preventDefault();
		close();
	};
	const tabs = () =>
		[
			{ key: "find", label: t("find.find") },
			{ key: "replace", label: t("find.replace") },
			{ key: "go-to", label: t("find.go-to") },
		] as const;
	return (
		<>
			<dialog
				ref={dialog}
				class="find-dialog"
				aria-modal="false"
				aria-labelledby={`${id}-title`}
				onKeyDown={onKeyDown}
			>
				<h2 id={`${id}-title`}>{t("find.dialog")}</h2>
				<DialogTabs
					id={id}
					labelledBy={`${id}-title`}
					tabs={tabs()}
					chosen={tab()}
					onChoose={setFindTab}
				/>
				<div
					id={`${id}-panel`}
					class="find-dialog__panel"
					role="tabpanel"
					aria-labelledby={`${id}-${tab()}`}
				>
					<Show
						when={tab() !== "go-to"}
						fallback={props.goTo({
							notice: <Outcome finding={finding} />,
							onReady: takeBox,
							onClose: close,
						})}
					>
						<FindBoxes finding={finding} tab={tab()} onReady={takeBox} />
						<Outcome finding={finding} />
						<FindButtons finding={finding} tab={tab()} state={props.state} onClose={close} />
					</Show>
				</div>
			</dialog>
			<RestDialog
				open={finding.asking()}
				onAnswer={(rest) => void finding.replaceAll(rest)}
				onCancel={() => finding.setAsking(false)}
			/>
		</>
	);
}
