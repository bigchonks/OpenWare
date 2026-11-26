import type { Suite } from "@suite/tool-sdk";
import type { HeadlessSession, PdfState } from "@suite/tool-sdk/headless";
import { pages } from "../../../model/document.ts";
import { createWorkspaceActions } from "../state.ts";

export function SaveButton(props: { suite: Suite; session: HeadlessSession<PdfState> }) {
	const actions = createWorkspaceActions(props.suite, props.session);
	return (
		<button
			type="button"
			class="primary"
			disabled={pages().length === 0}
			onClick={() => void actions.save()}
		>
			Save PDF
		</button>
	);
}
