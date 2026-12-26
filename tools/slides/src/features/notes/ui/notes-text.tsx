import {
	type Component,
	createEffect,
	createMemo,
	createSignal,
	For,
	type JSX,
	on,
	Show,
} from "solid-js";
import { currentSlide, notesSelection, selectInNotes } from "../../../model/document.ts";
import { listen } from "../../../model/listen.ts";
import { notesBody } from "../../../model/notes-page.ts";
import type { Session } from "../../../model/session.ts";
import type { DrawnParagraph, DrawnText } from "../../../model/text.ts";
import { deletedRange } from "../../../shared/deleted-range.ts";
import { markBeside } from "../../../shared/mark-beside.ts";
import { showRange } from "../../../shared/show-range.ts";
import { type EditedText, TextInput } from "../../../shared/ui/text-input.tsx";
import { t } from "../../../text.ts";
import { notesPrompt, selectedNotes, typeNotes } from "../state.ts";
import "./notes-text.css";

/** Draws the notes as they are on the notes page, in a textbox named `label`. */
type PageText = Component<{
	text: DrawnText;
	/** The size of the notes' place on the page. */
	room: { readonly width: number; readonly height: number };
	prompt: undefined;
	label: string;
	isEdited: true;
	isUpsideDown: false;
}>;

/** The size of a place that a page without notes does not have. */
const NO_ROOM = { width: 0, height: 0 };

/** What the notes pane shows of a paragraph: its text, with only the styles that need no room. */
function NotesParagraph(props: { runs: DrawnParagraph["runs"] }) {
	const endsInEmptyLine = () => props.runs.at(-1)?.text.endsWith("\v") ?? true;
	return (
		<p>
			<For each={props.runs}>
				{(run) => (
					<span
						classList={{
							"notes-text__run--bold": run.bold,
							"notes-text__run--italic": run.italic,
							"notes-text__run--underlined": run.underline !== "none",
							"notes-text__run--struck": run.strike !== "noStrike",
						}}
					>
						{run.text.replaceAll("\v", "\n")}
					</span>
				)}
			</For>
			<Show when={endsInEmptyLine()}>
				<br />
			</Show>
		</p>
	);
}

/** The notes as the pane below the slide editor shows them, in the interface's own font. */
function PaneText(props: { text: DrawnText | undefined }): JSX.Element {
	const paragraphs = () => props.text?.paragraphs.map(({ runs }) => runs) ?? [[]];
	const editing = (): JSX.HTMLAttributes<HTMLDivElement> => ({
		contenteditable: "true",
		role: "textbox",
		"aria-multiline": "true",
		"aria-label": t("notes.name"),
		"aria-placeholder": notesPrompt() || undefined,
	});
	return (
		<div class="notes-text__pane" {...editing()}>
			<For each={paragraphs()}>{(runs) => <NotesParagraph runs={runs} />}</For>
		</div>
	);
}

/** The keys and copying of the notes that the browser would do otherwise: Ctrl+A stays in them, and what is copied is plain text. */
function NotesKeys(props: { session: Session; region: HTMLElement | undefined }) {
	const selectAll = (event: KeyboardEvent) => {
		const isAll = (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "a";
		if (!isAll) return;
		event.preventDefault();
		selectInNotes({ start: 0, end: currentSlide()?.notes.length ?? 0 });
	};
	const copy = (event: ClipboardEvent) => {
		const text = selectedNotes();
		if (text === "") return;
		event.preventDefault();
		event.clipboardData?.setData("text/plain", text.replaceAll("\v", "\n"));
		if (event.type === "cut") typeNotes(props.session, "");
	};
	listen(() => props.region, "keydown", selectAll);
	listen(() => props.region, "copy", copy);
	listen(() => props.region, "cut", copy);
	return null;
}

/** The current slide's speaker notes, to read and type in: as plain lines in the notes pane, or with `pageText` as the notes page has them. */
export function NotesText(props: { session: Session; pageText?: PageText }) {
	const [region, setRegion] = createSignal<HTMLElement>();
	const element = () => region()?.querySelector<HTMLElement>("[contenteditable]") ?? undefined;
	const body = createMemo(() => notesBody(currentSlide()?.notesPage));
	const text = () => body()?.text ?? undefined;
	const edited: EditedText = {
		element,
		selection: notesSelection,
		select: selectInNotes,
		type: (typed) => typeNotes(props.session, typed),
		remove: (deletion) => {
			const [notes, selection] = [currentSlide()?.notes ?? "", notesSelection()];
			if (selection === null) return;
			typeNotes(props.session, "", deletedRange(notes, selection, deletion));
		},
	};
	const showSelection = () => {
		const [range, shown] = [notesSelection(), element()];
		if (markBeside("notes-text", shown, range)) return;
		if (range === null || shown === undefined || document.activeElement !== shown) return;
		showRange(shown, range);
	};
	// Follows the text too, as each change draws it again, which loses the browser's selection.
	createEffect(on([notesSelection, text], showSelection));
	// A dialog beside the slide may have changed the selection while it had the focus.
	listen(region, "focusin", showSelection);
	return (
		<div
			ref={setRegion}
			class="notes-text"
			classList={{ "notes-text--page": props.pageText !== undefined }}
			data-prompt={notesPrompt()}
		>
			<Show when={props.pageText} fallback={<PaneText text={text()} />}>
				{(pageText) => (
					<Show when={text()}>
						{(shown) => {
							const Text = pageText();
							return (
								<Text
									text={shown()}
									room={body() ?? NO_ROOM}
									prompt={undefined}
									label={t("notes.name")}
									isEdited={true}
									isUpsideDown={false}
								/>
							);
						}}
					</Show>
				)}
			</Show>
			<TextInput region={region()} edited={edited} />
			<NotesKeys session={props.session} region={region()} />
		</div>
	);
}
