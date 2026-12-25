import type { HeadlessSession } from "@openware/tool-sdk/headless";
import { focusDocument } from "../../../shared/focus-document.ts";
import { t } from "../../../text.ts";
import { discardDraft, postNew } from "../state.ts";
import { CommentField } from "./comment-field.tsx";
import "./comment-box.css";

/** The box that a new comment is typed into, which takes the focus as it opens. */
export function CommentBox(props: { session: HeadlessSession }) {
	const post = async (text: string) => {
		const isPosted = await postNew(props.session, text);
		if (isPosted) focusDocument();
		return isPosted;
	};
	const discard = () => {
		discardDraft();
		focusDocument();
	};
	return (
		<div class="comment-box">
			<CommentField
				label={t("comments.new-text")}
				submitLabel={t("comments.post")}
				onSubmit={post}
				onCancel={discard}
				onReady={(field) => queueMicrotask(() => field.focus())}
			/>
		</div>
	);
}
