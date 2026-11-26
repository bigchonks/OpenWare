import type { Suite } from "@suite/tool-sdk";
import type { HeadlessSession, PdfState } from "@suite/tool-sdk/headless";
import { OpenMenuItem, SaveButton } from "../features/workspace/index.ts";
import { Menu } from "./menu.tsx";
import "./toolbar.css";

/** The menus, then the page actions, then Save PDF. Features put their items here. */
export function Toolbar(props: { suite: Suite; session: HeadlessSession<PdfState> }) {
	return (
		<header class="toolbar">
			<Menu label="File">
				<OpenMenuItem suite={props.suite} session={props.session} />
			</Menu>
			<Menu label="Document"></Menu>
			<div class="toolbar__actions"></div>
			<SaveButton suite={props.suite} session={props.session} />
		</header>
	);
}
