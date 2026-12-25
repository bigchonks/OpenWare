import type { HeadlessSession } from "@openware/tool-sdk/headless";
import { For, Show } from "solid-js";
import { TaskPane } from "../../../shared/ui/task-pane.tsx";
import { t } from "../../../text.ts";
import { closeComments, draftStart, threadIds, threadWithId } from "../state.ts";
import { CommentBox } from "./comment-box.tsx";
import { ThreadCard } from "./thread-card.tsx";
import "./comments-pane.css";

/** The Comments pane of the side panel: every thread in the order of the text, each with what it is on. */
export function CommentsPane(props: { session: HeadlessSession }) {
	return (
		<TaskPane
			class="comments-pane"
			title={t("comments.menu")}
			closeName={t("comments.close")}
			onClose={() => closeComments(props.session)}
		>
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
		</TaskPane>
	);
}
