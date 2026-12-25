import { createSignal, createUniqueId, Show } from "solid-js";
import { t } from "../../../text.ts";
import "./comment-field.css";

/** What a key does in the field, or undefined for one that types. */
function keyOf(event: KeyboardEvent): "submit" | "cancel" | undefined {
	if (event.key === "Escape") return "cancel";
	return event.key === "Enter" && (event.ctrlKey || event.metaKey) ? "submit" : undefined;
}

/** Handles the keys that submit or cancel, and leaves the others to the field. */
function fieldKeys(submit: () => void, cancel: () => void) {
	return (event: KeyboardEvent) => {
		const key = event.isComposing ? undefined : keyOf(event);
		if (key === undefined) return;
		event.preventDefault();
		if (key === "submit") submit();
		else cancel();
	};
}

function Buttons(props: {
	submitLabel: string;
	isEmpty: boolean;
	onSubmit: () => void;
	onCancel: () => void;
}) {
	return (
		<div class="comment-field__buttons">
			<button type="button" class="quiet" onClick={() => props.onCancel()}>
				{t("comments.cancel")}
			</button>
			<button
				type="button"
				class="primary"
				disabled={props.isEmpty}
				onClick={() => props.onSubmit()}
			>
				{props.submitLabel}
			</button>
		</div>
	);
}

/** A text field for a comment, which Ctrl+Enter or its button submits and Escape empties or closes. */
export function CommentField(props: {
	label: string;
	/** What it holds at first. */
	text?: string;
	submitLabel: string;
	/** Submits the text, and resolves with whether that worked. */
	onSubmit: (text: string) => Promise<boolean>;
	/** Closes the field. One that stays open has none, and shows its buttons only once it holds text. */
	onCancel?: () => void;
	/** Takes the field once it is made. */
	onReady: (field: HTMLTextAreaElement) => void;
}) {
	const id = createUniqueId();
	const [text, setText] = createSignal(props.text ?? "");
	const isEmpty = () => text().trim() === "";
	const submit = async () => {
		if (!isEmpty() && (await props.onSubmit(text()))) setText("");
	};
	const cancel = () => {
		setText("");
		props.onCancel?.();
	};
	const isLasting = () => props.onCancel === undefined;
	return (
		<div class="comment-field">
			<label class="visually-hidden" for={id}>
				{props.label}
			</label>
			<textarea
				ref={(field) => props.onReady(field)}
				id={id}
				class="comment-field__text"
				rows={isLasting() ? 1 : 3}
				placeholder={props.label}
				value={text()}
				onInput={(event) => setText(event.currentTarget.value)}
				onKeyDown={fieldKeys(() => void submit(), cancel)}
			/>
			<Show when={!isLasting() || !isEmpty()}>
				<Buttons
					submitLabel={props.submitLabel}
					isEmpty={isEmpty()}
					onSubmit={() => void submit()}
					onCancel={cancel}
				/>
			</Show>
		</div>
	);
}
