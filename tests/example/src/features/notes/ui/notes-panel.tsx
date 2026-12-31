import type { Openware } from "@openware/tool-sdk";
import { createEffect, Index, onMount, Show } from "solid-js";
import { movedCaret } from "../logic/moved-caret.ts";
import { createNotesState } from "../state.ts";
import "./notes-panel.css";

/** Notes in the document, which people who share it write together. */
export function NotesPanel(props: { openware: Openware }) {
	const state = createNotesState(props.openware);
	let field: HTMLTextAreaElement | undefined;
	onMount(() => void state.load());
	// Another person's change leaves the caret by the words it was at.
	createEffect(() => {
		const next = state.notes();
		if (field === undefined || field.value === next) return;
		const { value, selectionStart, selectionEnd } = field;
		field.value = next;
		field.setSelectionRange(
			movedCaret(value, next, selectionStart),
			movedCaret(value, next, selectionEnd),
		);
	});
	return (
		<section class="notes-panel" aria-labelledby="notes-heading">
			<div class="panel-header">
				<h2 id="notes-heading">Notes</h2>
				<button type="button" disabled={!state.canUndo()} onClick={() => void state.undo()}>
					Undo
				</button>
			</div>
			<div class="notes-panel__field">
				<textarea
					ref={field}
					aria-label="Notes"
					rows="5"
					onInput={(event) => void state.write(event.currentTarget.value)}
					onFocus={() => state.enter(true)}
					onBlur={() => state.enter(false)}
				/>
				<Index each={state.writers()}>
					{(person) => (
						<div class="other-frame" style={{ "--person": person().colour }}>
							<span class="other-name">{person().name}</span>
						</div>
					)}
				</Index>
			</div>
			<Show when={state.error()}>
				{(message) => (
					<p role="alert" class="notice notice--danger">
						{message()}
					</p>
				)}
			</Show>
		</section>
	);
}
