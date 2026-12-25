import type { HeadlessSession } from "@openware/tool-sdk/headless";
import { Show } from "solid-js";
import type { contentsActions } from "../features/contents/index.ts";
import { FindDialog, NavigationPane, paneOpen } from "../features/find/index.ts";
import { IndentMarkers } from "../features/indents/index.ts";
import { HorizontalRuler, rulerShown } from "../features/ruler-gridlines/index.ts";
import type { PressSessionState } from "../headless.ts";
import type { MenuAction } from "../model/menu-action.ts";
import { Workspace } from "./workspace.tsx";
import "./document-area.css";

/** The document under its ruler, between the Navigation pane and the dialog that stays open beside it. */
export function DocumentArea(props: {
	session: HeadlessSession;
	state: PressSessionState;
	/** What a right-click offers alone, on a header or footer while the body is edited. */
	onHeader: readonly MenuAction[];
	/** What a right-click offers before Cut. */
	proofing: readonly MenuAction[];
	/** What a right-click offers after Paste. */
	menu: readonly MenuAction[];
	/** What the buttons above a table of contents do. */
	contents: ReturnType<typeof contentsActions>;
	/** What the button beside a selected object lists. */
	wrapping: readonly MenuAction[];
}) {
	return (
		<div class="document-area">
			<Show when={paneOpen()}>
				<NavigationPane session={props.session} state={props.state} />
			</Show>
			<div class="document-area__document">
				<Show when={rulerShown()}>
					<HorizontalRuler>
						<IndentMarkers session={props.session} />
					</HorizontalRuler>
				</Show>
				<Workspace
					session={props.session}
					onHeader={props.onHeader}
					proofing={props.proofing}
					menu={props.menu}
					contents={props.contents}
					wrapping={props.wrapping}
				/>
			</div>
			<FindDialog session={props.session} state={props.state} />
		</div>
	);
}
