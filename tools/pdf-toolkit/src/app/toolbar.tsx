import type { Suite } from "@suite/tool-sdk";
import { RotateButtons } from "../features/rotate/index.ts";
import { OpenMenuItem, SaveButton } from "../features/workspace/index.ts";
import { Menu } from "./menu.tsx";
import "./toolbar.css";

/** The menus, then the page actions, then Save PDF. Features put their items here. */
export function Toolbar(props: { suite: Suite }) {
	return (
		<header class="toolbar">
			<Menu label="File">
				<OpenMenuItem suite={props.suite} />
			</Menu>
			<Menu label="Document"></Menu>
			<div class="toolbar__actions">
				<RotateButtons />
			</div>
			<SaveButton suite={props.suite} />
		</header>
	);
}
