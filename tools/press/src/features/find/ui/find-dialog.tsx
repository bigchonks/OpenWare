import type { HeadlessSession } from "@openware/tool-sdk/headless";
import { createSignal, type JSX, Show } from "solid-js";
import { chosenFormats, type FormatBox, isPlain } from "../../../model/chosen-format.ts";
import { Question } from "../../../model/command.ts";
import type { CommandState } from "../../../model/command-actions.ts";
import { problem } from "../../../model/document.ts";
import { searchOptions } from "../../../model/search-options.ts";
import { plainSearch } from "../../../model/search-pattern.ts";
import { SideDialog } from "../../../shared/ui/side-dialog.tsx";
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
	/** What the last command did, or "" once something else is done. */
	const [outcome, setOutcome] = createSignal("");
	const [asking, setAsking] = createSignal(false);
	const canSearch = () => findWhat() !== "" || !isPlain(chosenFormats().find);
	const run = async (command: string, args: Readonly<Record<string, unknown>>) => {
		setFound(withEarlier(found(), findWhat()));
		setOutcome("");
		return await session().run(command, { findWhat: findWhat(), ...args });
	};
	const findNext = () => {
		if (canSearch()) void run("edit.find", {}).catch(() => undefined);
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
			if (typeof count === "number") setOutcome(t("find.replaced", { count }));
		} catch (error) {
			setAsking(error instanceof Question);
		}
	};
	/** Runs a command on every match and tells how many there are. */
	const runOnAll = async (
		command: string,
		args: Readonly<Record<string, unknown>>,
		describe: (count: number) => string,
	) => {
		const count = await run(command, args).catch(() => undefined);
		if (typeof count === "number") setOutcome(describe(count));
	};
	return {
		...{ findWhat, setFindWhat, replaceWith, setReplaceWith, found, replacements },
		...{ outcome, setOutcome, asking, setAsking, canSearch },
		...{ findNext, replace, replaceAll, runOnAll },
	};
}

type Finding = ReturnType<typeof createFinding>;

/** The boxes of a tab. */
function FindBoxes(props: {
	finding: Finding;
	tab: FindTab;
	/** Takes a box once it is made. */
	onReady: (box: FormatBox, input: HTMLInputElement) => void;
	/** Runs as the cursor goes to a box. */
	onFocus: (box: FormatBox) => void;
	formatOf: (box: FormatBox) => JSX.Element;
}) {
	return (
		<>
			<SuggestBox
				label={t("find.what")}
				value={props.finding.findWhat()}
				suggestions={props.finding.found()}
				onReady={(input) => props.onReady("find", input)}
				onFocus={() => props.onFocus("find")}
				onType={props.finding.setFindWhat}
				onEnter={props.finding.findNext}
			/>
			{props.formatOf("find")}
			<Show when={props.tab === "replace"}>
				<SuggestBox
					label={t("find.replace-with")}
					value={props.finding.replaceWith()}
					suggestions={props.finding.replacements()}
					onReady={(input) => props.onReady("replace", input)}
					onFocus={() => props.onFocus("replace")}
					onType={props.finding.setReplaceWith}
					onEnter={props.finding.findNext}
				/>
				{props.formatOf("replace")}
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
	const isEmpty = () => !props.finding.canSearch();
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

/** What the last search met: a problem, or how many matches it changed or marked. */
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
			<p role="status" class="find-dialog__outcome">
				{props.finding.outcome()}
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

/** What the dialog gives its advanced part. */
interface AdvancedParts {
	readonly isFindTab: boolean;
	/** The box that the cursor was in last. */
	readonly box: FormatBox;
	readonly canSearch: boolean;
	/** Puts a code in that box where its cursor is. */
	readonly onInsert: (code: string) => void;
	/** Puts the focus back in that box. */
	readonly onLeave: () => void;
	readonly run: Finding["runOnAll"];
}

/** The boxes of the dialog, and which of them the cursor was in last. */
function createBoxes(finding: Finding) {
	const inputs = new Map<FormatBox, HTMLInputElement>();
	const [last, setLast] = createSignal<FormatBox>("find");
	const box = () => (findTab() === "replace" ? last() : "find");
	const focus = () => inputs.get(box())?.focus();
	const insert = (code: string) => {
		const input = inputs.get(box());
		if (input === undefined) return;
		const { selectionStart, selectionEnd, value } = input;
		input.setRangeText(code, selectionStart ?? value.length, selectionEnd ?? value.length, "end");
		const setText = box() === "find" ? finding.setFindWhat : finding.setReplaceWith;
		setText(input.value);
		input.focus();
	};
	return { inputs, box, setLast, focus, insert };
}

/** Finds and replaces text and goes to places, staying open beside the document while the user edits it. */
export function FindDialog(props: {
	session: HeadlessSession;
	state: CommandState;
	goTo: (parts: GoToParts) => JSX.Element;
	/** The options of the search and what finds every match. */
	advanced: (parts: AdvancedParts) => JSX.Element;
	/** The formatting chosen for a box. */
	formatOf: (box: FormatBox) => JSX.Element;
}) {
	const finding = createFinding(() => props.session);
	const boxes = createBoxes(finding);
	let firstBox: HTMLInputElement | undefined;
	const tab = () => findTab() ?? "find";
	const fill = () => {
		const words = selectedWords();
		if (words !== "") finding.setFindWhat(plainSearch(words, searchOptions()));
		finding.setOutcome("");
		firstBox?.focus();
		firstBox?.select();
	};
	const takeBox = (input: HTMLInputElement) => {
		firstBox = input;
	};
	const takeInput = (box: FormatBox, input: HTMLInputElement) => {
		boxes.inputs.set(box, input);
		if (box === "find") takeBox(input);
	};
	const close = () => setFindTab(null);
	const tabs = () =>
		[
			{ key: "find", label: t("find.find") },
			{ key: "replace", label: t("find.replace") },
			{ key: "go-to", label: t("find.go-to") },
		] as const;
	return (
		<>
			<SideDialog
				title={t("find.dialog")}
				calls={dialogCalls()}
				isOpen={findTab() !== null}
				tabs={{ tabs: tabs(), chosen: tab(), onChoose: setFindTab }}
				onShow={fill}
				onClose={close}
			>
				<Show
					when={tab() !== "go-to"}
					fallback={props.goTo({
						notice: <Outcome finding={finding} />,
						onReady: takeBox,
						onClose: close,
					})}
				>
					<FindBoxes
						finding={finding}
						tab={tab()}
						onReady={takeInput}
						onFocus={boxes.setLast}
						formatOf={props.formatOf}
					/>
					<Outcome finding={finding} />
					{props.advanced({
						get isFindTab() {
							return tab() === "find";
						},
						get box() {
							return boxes.box();
						},
						get canSearch() {
							return finding.canSearch();
						},
						onInsert: boxes.insert,
						onLeave: boxes.focus,
						run: finding.runOnAll,
					})}
					<FindButtons finding={finding} tab={tab()} state={props.state} onClose={close} />
				</Show>
			</SideDialog>
			<RestDialog
				open={finding.asking()}
				onAnswer={(rest) => void finding.replaceAll(rest)}
				onCancel={() => finding.setAsking(false)}
			/>
		</>
	);
}
