import type { Suite } from "@suite/tool-sdk";
import { createWorkspaceActions } from "../state.ts";

export function OpenMenuItem(props: { suite: Suite }) {
	const actions = createWorkspaceActions(props.suite);
	return (
		<button type="button" role="menuitem" onClick={() => void actions.open()}>
			Open PDF
		</button>
	);
}
