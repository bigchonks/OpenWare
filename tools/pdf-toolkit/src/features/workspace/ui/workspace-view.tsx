import type { HeadlessSession, PdfState } from "@openware/tool-sdk/headless";
import { For, type JSX, Show } from "solid-js";
import {
	documentName,
	type PageItem,
	pages,
	problem,
	type SelectMode,
	selection,
} from "../../../model/document.ts";
import { readFiles } from "../../../shared/read-files.ts";
import { t } from "../../../text.ts";
import { requestOpen, setChooser, several, toggleSeveral } from "../state.ts";
import { PageTile } from "./page-tile.tsx";
import "./workspace-view.css";

/** Handlers another feature adds to the Pages list, such as reordering pages. */
interface PageListHandlers {
	onDragStart: (event: DragEvent) => void;
	onDragOver: (event: DragEvent) => void;
	onDrop: (event: DragEvent) => void;
	onKeyDown: (event: KeyboardEvent) => void;
	onFocusIn: (event: FocusEvent) => void;
	onFocusOut: (event: FocusEvent) => void;
}

/** What another feature shows in the workspace: each page's picture, the controls above the
 * pages and the width of a tile in pixels. */
interface PageListView {
	picture: (page: PageItem) => JSX.Element;
	controls: JSX.Element;
	tileSize: number;
}

/** The props of the workspace: the session that runs its commands, and what other features add. */
interface WorkspaceProps {
	session: HeadlessSession<PdfState>;
	handlers: PageListHandlers;
	view: PageListView;
}

/** Opens the chosen file through the session; a file it cannot read shows as an alert. */
async function openChosen(input: HTMLInputElement, session: HeadlessSession<PdfState>) {
	const [file] = await readFiles(input);
	if (file !== undefined) await session.open([file]).catch(() => undefined);
}

/** How a click changes the selection: a plain one is a toggle while Select Several is on. */
function selectMode(clicked: SelectMode): SelectMode {
	return clicked === "single" && several() ? "toggle" : clicked;
}

/** The toggle that lets a finger, which holds no Control, pick several pages. */
function SelectSeveral() {
	return (
		<button type="button" class="touch-only" aria-pressed={several()} onClick={toggleSeveral}>
			{t("workspace.select-several")}
		</button>
	);
}

function PageList(props: WorkspaceProps) {
	return (
		<div
			class="workspace__pages"
			role="listbox"
			aria-label={t("workspace.pages")}
			aria-multiselectable="true"
			tabIndex={-1}
			style={{ "--tile-size": `${props.view.tileSize}px` }}
			onDragStart={(event) => props.handlers.onDragStart(event)}
			onDragOver={(event) => props.handlers.onDragOver(event)}
			onDrop={(event) => props.handlers.onDrop(event)}
			onKeyDown={(event) => props.handlers.onKeyDown(event)}
			onFocusIn={(event) => props.handlers.onFocusIn(event)}
			onFocusOut={(event) => props.handlers.onFocusOut(event)}
		>
			<For each={pages()}>
				{(page, index) => (
					<PageTile
						page={page}
						position={index() + 1}
						selected={selection().has(page.id)}
						onSelect={(mode) =>
							void props.session.run("pages.select", {
								position: index() + 1,
								mode: selectMode(mode),
							})
						}
					>
						{props.view.picture(page)}
					</PageTile>
				)}
			</For>
		</div>
	);
}

/** The workspace: the open document's pages as a grid of tiles, or how to start. */
export function WorkspaceView(props: WorkspaceProps) {
	return (
		<main class="workspace" aria-label={t("workspace.name")}>
			<input
				ref={setChooser}
				type="file"
				accept="application/pdf,.pdf"
				class="workspace__chooser"
				tabIndex={-1}
				aria-hidden="true"
				onChange={(event) => void openChosen(event.currentTarget, props.session)}
			/>
			<Show when={problem()}>
				{(message) => (
					<p class="notice notice--danger" role="alert">
						{message()}
					</p>
				)}
			</Show>
			<Show
				when={documentName()}
				fallback={
					<div class="workspace__empty">
						<p>{t("workspace.start")}</p>
						<button type="button" class="primary" onClick={requestOpen}>
							{t("file.open")}
						</button>
					</div>
				}
			>
				{(name) => (
					<>
						<p class="workspace__status" role="status" aria-label={t("workspace.document")}>
							{t("workspace.status", { name: name(), count: pages().length })}
						</p>
						<div class="workspace__controls">
							{props.view.controls}
							<SelectSeveral />
						</div>
						<PageList {...props} />
					</>
				)}
			</Show>
		</main>
	);
}
