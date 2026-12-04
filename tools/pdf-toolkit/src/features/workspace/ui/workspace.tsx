import type { Openware } from "@openware/tool-sdk";
import type { HeadlessSession, PdfState } from "@openware/tool-sdk/headless";
import { Show } from "solid-js";
import { documentName, pages } from "../../../model/document.ts";
import { problem } from "../../../model/problem.ts";
import { selected } from "../../../model/selection.ts";
import { documentLabel } from "../logic/document-label.ts";
import { createWorkspaceActions } from "../state.ts";
import { PageGrid } from "./page-grid.tsx";
import "./workspace.css";

/** The open document's pages, or a way to start when no document is open. */
export function Workspace(props: { openware: Openware; session: HeadlessSession<PdfState> }) {
	const actions = createWorkspaceActions(props.openware, props.session);
	return (
		<section class="workspace" aria-label="Workspace">
			<Show when={problem()}>
				{(message) => (
					<p role="alert" class="notice notice--danger">
						{message()}
					</p>
				)}
			</Show>
			<Show
				when={pages().length > 0}
				fallback={
					<div class="workspace__empty">
						<p>Open a PDF to see its pages here.</p>
						<button type="button" class="primary" onClick={() => void actions.open()}>
							Open PDF
						</button>
					</div>
				}
			>
				<p role="status" aria-label="Document" class="workspace__status">
					{documentLabel(documentName(), pages().length, selected().size)}
				</p>
				<PageGrid session={props.session} />
			</Show>
		</section>
	);
}
