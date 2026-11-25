import type { Suite } from "@suite/tool-sdk";
import { pages } from "../../../model/document.ts";
import { createWorkspaceActions } from "../state.ts";

export function SaveButton(props: { suite: Suite }) {
	const actions = createWorkspaceActions(props.suite);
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
