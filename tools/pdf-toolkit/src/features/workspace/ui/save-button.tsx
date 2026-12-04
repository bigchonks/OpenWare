import type { Openware } from "@openware/tool-sdk";
import type { HeadlessSession, PdfState } from "@openware/tool-sdk/headless";
import { pages } from "../../../model/document.ts";
import { createWorkspaceActions } from "../state.ts";

export function SaveButton(props: { openware: Openware; session: HeadlessSession<PdfState> }) {
	const actions = createWorkspaceActions(props.openware, props.session);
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
