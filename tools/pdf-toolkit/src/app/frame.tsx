import type { Suite } from "@suite/tool-sdk";
import type { HeadlessSession, PdfState } from "@suite/tool-sdk/headless";
import { Workspace } from "../features/workspace/index.ts";
import { Toolbar } from "./toolbar.tsx";
import "./frame.css";

/** The whole tool: the toolbar across the top, the workspace below it. Every command the
 * interface runs goes through `session`. */
export function Frame(props: { suite: Suite; session: HeadlessSession<PdfState> }) {
	return (
		<main class="frame">
			<h1 class="visually-hidden">PDF toolkit</h1>
			<Toolbar suite={props.suite} session={props.session} />
			<Workspace suite={props.suite} session={props.session} />
		</main>
	);
}
