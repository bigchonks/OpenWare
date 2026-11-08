import type { Suite } from "@suite/tool-sdk";
import { Workspace } from "../features/workspace/index.ts";
import { Toolbar } from "./toolbar.tsx";
import "./frame.css";

/** The whole tool: the toolbar across the top, the workspace below it. */
export function Frame(props: { suite: Suite }) {
	return (
		<main class="frame">
			<h1 class="visually-hidden">PDF toolkit</h1>
			<Toolbar suite={props.suite} />
			<Workspace suite={props.suite} />
		</main>
	);
}
