import type { Suite } from "@suite/tool-sdk";
import type { HeadlessSession, PdfState } from "@suite/tool-sdk/headless";
import { createWorkspaceActions } from "../state.ts";

export function OpenMenuItem(props: { suite: Suite; session: HeadlessSession<PdfState> }) {
	const actions = createWorkspaceActions(props.suite, props.session);
	return (
		<button type="button" role="menuitem" onClick={() => void actions.open()}>
			Open PDF
		</button>
	);
}
