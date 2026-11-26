import type { Suite } from "@suite/tool-sdk";
import type { HeadlessSession, PdfState } from "@suite/tool-sdk/headless";
import { ReverseMenuItem } from "../features/reverse/index.ts";
import { RotateButtons } from "../features/rotate/index.ts";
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
			<Menu label="Document">
				<ReverseMenuItem session={props.session} />
			</Menu>
			<div class="toolbar__actions">
				<RotateButtons session={props.session} />
			</div>
			<SaveButton suite={props.suite} session={props.session} />
		</header>
	);
}
