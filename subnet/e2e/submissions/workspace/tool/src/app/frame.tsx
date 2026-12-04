import type { Openware } from "@openware/tool-sdk";
import type { HeadlessSession, PdfState } from "@openware/tool-sdk/headless";
import { Workspace } from "../features/workspace/index.ts";
import { Toolbar } from "./toolbar.tsx";
import "./frame.css";

/** The whole tool: the toolbar across the top, the workspace below it. Every command the
 * interface runs goes through `session`. */
export function Frame(props: { openware: Openware; session: HeadlessSession<PdfState> }) {
	return (
		<main class="frame">
			<h1 class="visually-hidden">PDF toolkit</h1>
			<Toolbar openware={props.openware} session={props.session} />
			<Workspace openware={props.openware} session={props.session} />
		</main>
	);
}
