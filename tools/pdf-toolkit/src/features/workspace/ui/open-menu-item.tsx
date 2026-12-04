import type { Openware } from "@openware/tool-sdk";
import type { HeadlessSession, PdfState } from "@openware/tool-sdk/headless";
import { createWorkspaceActions } from "../state.ts";

export function OpenMenuItem(props: { openware: Openware; session: HeadlessSession<PdfState> }) {
	const actions = createWorkspaceActions(props.openware, props.session);
	return (
		<button type="button" role="menuitem" onClick={() => void actions.open()}>
			Open PDF
		</button>
	);
}
