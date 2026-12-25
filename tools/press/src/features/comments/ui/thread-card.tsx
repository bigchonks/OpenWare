import type { HeadlessSession } from "@openware/tool-sdk/headless";
import { Ellipsis } from "lucide-solid";
import { createEffect, For, type JSX, on, Show } from "solid-js";
import type { CommentThread, Remark } from "../../../model/comments.ts";
import type { MenuAction } from "../../../model/menu-action.ts";
import { focusDocument } from "../../../shared/focus-document.ts";
import { MenuButton } from "../../../shared/ui/menu-button.tsx";
import { t } from "../../../text.ts";
import {
	chooseCard,
	closeEditor,
	colourOf,
	currentThread,
	isEdited,
	isLocked,
	postReply,
	quotedText,
	replyActions,
	replyCall,
	saveEdit,
	threadActions,
} from "../state.ts";
import { CommentField } from "./comment-field.tsx";
import { CommentText } from "./comment-text.tsx";
import "./thread-card.css";

/** What a press on a card leaves to do what it does by itself. */
const CONTROLS = "button, textarea, label, [role='menu']";

/** A date and time in the reader's own way, or nothing for a comment without one. */
function shownDate(date: string): string {
	const time = new Date(date);
	if (Number.isNaN(time.getTime())) return "";
	return time.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}

/** A comment or reply: who wrote it and when, its menu, and its text or the field that edits it. */
function RemarkView(props: {
	session: HeadlessSession;
	thread: CommentThread;
	remark: Remark;
	actions: readonly MenuAction[];
	/** Its text. */
	children: JSX.Element;
}) {
	const save = async (text: string) => {
		const { session, thread, remark } = props;
		const isSaved = await saveEdit(session, thread, { remark, text });
		if (isSaved) focusDocument();
		return isSaved;
	};
	const cancel = () => {
		closeEditor();
		focusDocument();
	};
	return (
		<div class="thread-card__remark">
			<div class="thread-card__header">
				<span
					class="thread-card__initials"
					aria-hidden="true"
					style={{ "border-color": `var(--openware-${colourOf(props.remark.author)})` }}
				>
					{props.remark.initials}
				</span>
				<div class="thread-card__who">
					<strong>{props.remark.author}</strong>
					<time dateTime={props.remark.date}>{shownDate(props.remark.date)}</time>
				</div>
				<Show when={!isLocked()}>
					<MenuButton label={t("comments.more")} actions={props.actions} icon={Ellipsis} />
				</Show>
			</div>
			<Show when={isEdited(props.remark)} fallback={props.children}>
				<CommentField
					label={t("comments.edit-text")}
					text={props.remark.text}
					submitLabel={t("comments.save-edit")}
					onSubmit={save}
					onCancel={cancel}
					onReady={(field) => queueMicrotask(() => field.focus())}
				/>
			</Show>
		</div>
	);
}

/** The field at the foot of an open thread, which Reply To Comment gives the focus. */
function ReplyField(props: { session: HeadlessSession; thread: CommentThread }) {
	let field: HTMLTextAreaElement | undefined;
	const takeFocus = () => {
		if (replyCall()?.id === props.thread.first.id) queueMicrotask(() => field?.focus());
	};
	createEffect(on(replyCall, takeFocus, { defer: true }));
	return (
		<CommentField
			label={t("comments.reply")}
			submitLabel={t("comments.post-reply")}
			onSubmit={(text) => postReply(props.session, props.thread, text)}
			onReady={(made) => {
				field = made;
			}}
		/>
	);
}

/** A thread: its first comment, the replies and a field for another. One that is resolved shows them only while it is selected. */
export function ThreadCard(props: {
	session: HeadlessSession;
	thread: CommentThread;
	/** Whether it shows the text that the thread is on too. */
	quotes?: boolean;
}) {
	const isCurrent = () => currentThread()?.first.id === props.thread.first.id;
	const isEditing = () => [props.thread.first, ...props.thread.replies].some(isEdited);
	const isOpen = () => !props.thread.resolved || isCurrent() || isEditing();
	const onMouseDown = (event: MouseEvent) => {
		const { target } = event;
		if (event.button !== 0 || (target instanceof Element && target.closest(CONTROLS))) return;
		event.preventDefault();
		focusDocument();
		chooseCard(props.session, props.thread);
	};
	return (
		<div role="none" onMouseDown={onMouseDown}>
			<fieldset
				class="thread-card"
				classList={{ "thread-card--current": isCurrent() }}
				aria-label={t("comments.thread", { author: props.thread.first.author })}
			>
				<Show when={props.quotes}>
					<p class="thread-card__quote">{quotedText(props.thread)}</p>
				</Show>
				<RemarkView
					session={props.session}
					thread={props.thread}
					remark={props.thread.first}
					actions={threadActions(props.session, props.thread)}
				>
					<Show when={isOpen()}>
						<CommentText session={props.session} thread={props.thread} />
					</Show>
				</RemarkView>
				<Show when={props.thread.resolved}>
					<p class="thread-card__resolved">{t("comments.resolved")}</p>
				</Show>
				<Show when={isOpen()}>
					<For each={props.thread.replies}>
						{(reply) => (
							<RemarkView
								session={props.session}
								thread={props.thread}
								remark={reply}
								actions={replyActions(props.session, props.thread, reply)}
							>
								<p class="thread-card__reply">{reply.text}</p>
							</RemarkView>
						)}
					</For>
				</Show>
				<Show when={!props.thread.resolved && !isLocked()}>
					<ReplyField session={props.session} thread={props.thread} />
				</Show>
			</fieldset>
		</div>
	);
}
