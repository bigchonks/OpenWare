import type { HeadlessSession } from "@openware/tool-sdk/headless";
import { createEffect, createUniqueId, For, Show } from "solid-js";
import { t } from "../../../text.ts";
import { chooseNotes, closeWordCount, dialogOpen, includeNotes, wordCount } from "../state.ts";
import "./word-count-dialog.css";

/** The counts of the dialog in its order, each with the key of its name. */
const COUNTS = [
	["pages", "word-count.pages"],
	["words", "word-count.words-label"],
	["characters", "word-count.characters"],
	["charactersWithSpaces", "word-count.characters-with-spaces"],
	["paragraphs", "word-count.paragraphs"],
	["lines", "word-count.lines"],
] as const;

/** What the document or the selected text holds, each count beside its name. */
function CountList() {
	return (
		<dl>
			<For each={COUNTS}>
				{([name, label]) => (
					<div class="word-count-dialog__count">
						<dt>{t(label)}</dt>
						<dd>{wordCount()[name]}</dd>
					</div>
				)}
			</For>
		</dl>
	);
}

/** Shows how much the document or the selected text holds, and chooses whether text boxes and notes count. */
export function WordCountDialog(props: { session: HeadlessSession }) {
	const id = createUniqueId();
	let dialog: HTMLDialogElement | undefined;
	createEffect(() => {
		if (dialogOpen()) dialog?.showModal();
		else dialog?.close();
	});
	return (
		<dialog
			ref={dialog}
			class="word-count-dialog"
			aria-labelledby={id}
			onCancel={() => closeWordCount()}
		>
			<div class="word-count-dialog__content">
				<h2 id={id}>{t("word-count.title")}</h2>
				<Show when={dialogOpen()}>
					<CountList />
				</Show>
				<label>
					<input
						type="checkbox"
						checked={includeNotes()}
						onChange={(event) => void chooseNotes(props.session, event.currentTarget.checked)}
					/>
					{t("word-count.include-notes")}
				</label>
				<button type="button" onClick={() => closeWordCount()}>
					{t("word-count.close")}
				</button>
			</div>
		</dialog>
	);
}
