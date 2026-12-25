import type { HeadlessSession } from "@openware/tool-sdk/headless";
import { X } from "lucide-solid";
import { createUniqueId, For, Show } from "solid-js";
import { focusDocument } from "../../../shared/focus-document.ts";
import { IconButton } from "../../../shared/ui/icon-button.tsx";
import { t } from "../../../text.ts";
import { closeComments, draftStart, threadIds, threadWithId } from "../state.ts";
import { CommentBox } from "./comment-box.tsx";
import { ThreadCard } from "./thread-card.tsx";
import "./comments-pane.css";

/** The Comments pane of the side panel: every thread in the order of the text, each with what it is on. */
export function CommentsPane(props: { session: HeadlessSession }) {
	const id = createUniqueId();
	const close = () => {
		closeComments(props.session);
		focusDocument();
	};
	const onKeyDown = (event: KeyboardEvent) => {
		if (event.key !== "Escape" || event.defaultPrevented) return;
		event.preventDefault();
		focusDocument();
	};
	return (
		<section class="comments-pane" aria-labelledby={`${id}-title`} onKeyDown={onKeyDown}>
			<div class="panel-header">
				<h2 id={`${id}-title`}>{t("comments.menu")}</h2>
				<IconButton
					name={t("comments.close")}
					action={{ label: t("comments.close"), run: close }}
					icon={X}
				/>
			</div>
			<Show when={draftStart()}>
				<CommentBox session={props.session} />
			</Show>
			<Show when={threadIds().length === 0 && draftStart() === undefined}>
				<p class="comments-pane__none">{t("comments.none")}</p>
			</Show>
			<For each={[...new Set(threadIds())]}>
				{(thread) => (
					<Show when={threadWithId(thread)}>
						{(found) => <ThreadCard session={props.session} thread={found()} quotes={true} />}
					</Show>
				)}
			</For>
		</section>
	);
}
