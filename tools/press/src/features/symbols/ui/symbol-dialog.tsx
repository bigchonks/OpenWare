import type { HeadlessSession } from "@openware/tool-sdk/headless";
import { createEffect, createSignal, on, Show } from "solid-js";
import type { CommandState } from "../../../model/command-actions.ts";
import { problem } from "../../../model/document.ts";
import { SideDialog } from "../../../shared/ui/side-dialog.tsx";
import { t } from "../../../text.ts";
import {
	dialogCalls,
	type Insertion,
	insertChosen,
	type SymbolEntry,
	setSymbolTab,
	symbolTab,
} from "../state.ts";
import { SpecialList } from "./special-list.tsx";
import { SymbolsTab } from "./symbols-tab.tsx";
import "./symbol-dialog.css";

/** What the Symbols tab has chosen as it opens. */
const FIRST_ENTRY: SymbolEntry = { code: "20AC", from: "Unicode (hex)", font: "" };
const FIRST_SPECIAL = "Em Dash";

/** The problem met last and the buttons, which stay in view at the end of the dialog. Nothing can be typed by a text of its own yet, so AutoCorrect has nothing to open. */
function SymbolFooter(props: {
	isOff: boolean;
	hasInserted: boolean;
	onInsert: () => void;
	onClose: () => void;
}) {
	return (
		<div class="symbol-dialog__footer">
			<Show when={symbolTab() !== null && problem()}>
				{(message) => (
					<p role="alert" class="notice notice--danger">
						{message()}
					</p>
				)}
			</Show>
			<div class="symbol-dialog__buttons">
				<button type="button" disabled>
					{t("symbols.autocorrect")}
				</button>
				<button
					type="button"
					class="primary"
					disabled={props.isOff}
					onClick={() => props.onInsert()}
				>
					{t("symbols.insert-button")}
				</button>
				<button type="button" onClick={() => props.onClose()}>
					{props.hasInserted ? t("symbols.close") : t("button.cancel")}
				</button>
			</div>
		</div>
	);
}

/** Inserts symbols and special characters, staying open beside the document while the user edits it. */
export function SymbolDialog(props: { session: HeadlessSession; state: CommandState }) {
	const [entry, setEntry] = createSignal(FIRST_ENTRY);
	const [special, setSpecial] = createSignal<string>(FIRST_SPECIAL);
	const [hasInserted, setHasInserted] = createSignal(false);
	let codeBox: HTMLInputElement | undefined;
	const tab = () => symbolTab() ?? "symbols";
	const focusCode = () => {
		codeBox?.focus();
		codeBox?.scrollIntoView({ block: "nearest" });
		codeBox?.select();
	};
	createEffect(
		on(symbolTab, (shown) => {
			if (shown !== null) return;
			setEntry(FIRST_ENTRY);
			setSpecial(FIRST_SPECIAL);
			setHasInserted(false);
		}),
	);
	const isOff = () => props.state.disabled.includes("insert.symbol");
	const insert = async () => {
		if (isOff()) return;
		const chosen: Insertion = tab() === "symbols" ? entry() : { name: special() };
		if (await insertChosen(props.session, chosen)) setHasInserted(true);
		else focusCode();
	};
	const tabs = () =>
		[
			{ key: "symbols", label: t("symbols.symbols") },
			{ key: "special", label: t("symbols.special") },
		] as const;
	return (
		<SideDialog
			title={t("symbols.symbol")}
			isWide={true}
			calls={dialogCalls()}
			isOpen={symbolTab() !== null}
			tabs={{ tabs: tabs(), chosen: tab(), onChoose: setSymbolTab }}
			onShow={focusCode}
			onClose={() => setSymbolTab(null)}
		>
			<Show
				when={tab() === "symbols"}
				fallback={
					<SpecialList chosen={special()} onChoose={setSpecial} onInsert={() => void insert()} />
				}
			>
				<SymbolsTab
					entry={entry()}
					isOpen={symbolTab() !== null}
					onReady={(input) => {
						codeBox = input;
					}}
					onChange={(changed) => setEntry({ ...entry(), ...changed })}
					onInsert={() => void insert()}
				/>
			</Show>
			<SymbolFooter
				isOff={isOff()}
				hasInserted={hasInserted()}
				onInsert={() => void insert()}
				onClose={() => setSymbolTab(null)}
			/>
		</SideDialog>
	);
}
