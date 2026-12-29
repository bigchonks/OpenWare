import type { Openware } from "@openware/tool-sdk";
import type { HeadlessSession, PdfState } from "@openware/tool-sdk/headless";
import { arrangeHandlers, FingerDrag } from "../features/arrange/index.ts";
import { BlankButton } from "../features/blank/index.ts";
import { BookmarksPanel } from "../features/bookmarks/index.ts";
import { DeleteButton } from "../features/delete/index.ts";
import { DuplicateButton } from "../features/duplicate/index.ts";
import { HistoryButtons } from "../features/history/index.ts";
import { ImagesChooser, requestImages } from "../features/images/index.ts";
import { InterleaveChooser, requestInterleave } from "../features/interleave/index.ts";
import { MergePicker, requestMerge } from "../features/merge/index.ts";
import { PropertiesPanel } from "../features/metadata/index.ts";
import { openPagesPerSheetDialog, PagesPerSheetDialog } from "../features/n-up/index.ts";
import { PagePicture, ThumbnailSlider, thumbnailSize } from "../features/previews/index.ts";
import { openResizeDialog, ResizeDialog } from "../features/resize/index.ts";
import { RotateButtons } from "../features/rotate/index.ts";
import { downloadResult } from "../features/split/index.ts";
import { requestText, TextChooser } from "../features/text/index.ts";
import { openWatermarkDialog, WatermarkDialog } from "../features/watermark/index.ts";
import { requestOpen, saveDocument, WorkspaceView } from "../features/workspace/index.ts";
import { documentName, type PageItem } from "../model/document.ts";
import { t } from "../text.ts";
import { MenuButton } from "./menu-button.tsx";
import { Shortcuts } from "./shortcuts.tsx";
import "./frame.css";

/** The File menu items. */
function fileEntries(openware: Openware, session: HeadlessSession<PdfState>) {
	const download = (id: string) => () => void downloadResult(openware, session, id);
	return [
		{ label: t("file.open"), onSelect: requestOpen },
		{ label: t("file.add-pdfs"), onSelect: requestMerge },
		{ label: t("file.interleave"), onSelect: requestInterleave },
		{ label: t("file.add-images"), onSelect: requestImages },
		{ label: t("file.add-text"), onSelect: requestText },
		{ label: t("file.extract"), onSelect: download("file.extract") },
		{ label: t("file.split"), onSelect: download("file.split") },
		{ label: t("file.save-per-sheet"), onSelect: openPagesPerSheetDialog },
	];
}

/** The Document menu items. */
function documentEntries(session: HeadlessSession<PdfState>) {
	const run = (id: string) => () => void session.run(id);
	return [
		{
			label: t("document.select-all"),
			onSelect: run("pages.select-all"),
			get disabled() {
				return documentName() === null;
			},
		},
		{ label: t("document.reverse"), onSelect: run("document.reverse") },
		{ label: t("document.page-numbers"), onSelect: run("document.page-numbers") },
		{ label: t("document.resize"), onSelect: openResizeDialog },
		{ label: t("document.watermark"), onSelect: openWatermarkDialog },
	];
}

/** Runs file.save-per-sheet with `pages` on each sheet and downloads the PDF it makes. */
function savePerSheet(openware: Openware, session: HeadlessSession<PdfState>) {
	return (pages: number) => downloadResult(openware, session, "file.save-per-sheet", { pages });
}

/** What the workspace shows of each page, and the controls above the pages. */
function pageView(session: HeadlessSession<PdfState>) {
	return {
		picture: (page: PageItem) => <PagePicture page={page} />,
		controls: <ThumbnailSlider session={session} />,
		get tileSize() {
			return thumbnailSize();
		},
	};
}

/** The commands each shortcut runs anywhere in the tool. */
const SHORTCUTS = {
	"Ctrl+A": "pages.select-all",
	"Ctrl+Z": "history.undo",
	"Ctrl+Shift+Z": "history.redo",
	Delete: "pages.delete",
	"Alt+ArrowRight": "pages.move-later",
};

/** The whole tool: the toolbar across the top, the pages as the workspace, and the document's
 * details in the side panel. Every command it runs goes through `session`. */
export function Frame(props: { openware: Openware; session: HeadlessSession<PdfState> }) {
	return (
		<div class="frame">
			<header class="toolbar">
				<h1 class="visually-hidden">{t("tool.name")}</h1>
				<button type="button" class="menu-bar__open quiet" popovertarget="menus">
					{t("menu.open")}
				</button>
				<nav id="menus" class="menu-bar" popover aria-label={t("menu.bar")}>
					<MenuButton label={t("menu.file")} entries={fileEntries(props.openware, props.session)} />
					<MenuButton label={t("menu.document")} entries={documentEntries(props.session)} />
				</nav>
				<HistoryButtons session={props.session} />
				<RotateButtons session={props.session} />
				<DeleteButton session={props.session} />
				<DuplicateButton session={props.session} />
				<BlankButton session={props.session} />
				<button
					type="button"
					class="primary toolbar__end"
					disabled={documentName() === null}
					onClick={() => void saveDocument(props.openware, props.session)}
				>
					{t("file.save")}
				</button>
			</header>
			<WorkspaceView
				session={props.session}
				view={pageView(props.session)}
				handlers={arrangeHandlers(props.session)}
			/>
			<aside class="side-panel" aria-label={t("panel.details")}>
				<h2>{t("panel.details")}</h2>
				<p>{documentName() ?? t("panel.no-document")}</p>
				<PropertiesPanel session={props.session} />
				<BookmarksPanel session={props.session} />
			</aside>
			<FingerDrag session={props.session} picture={(page) => <PagePicture page={page} />} />
			<ResizeDialog session={props.session} />
			<WatermarkDialog session={props.session} />
			<MergePicker session={props.session} />
			<InterleaveChooser session={props.session} />
			<ImagesChooser session={props.session} />
			<TextChooser session={props.session} />
			<PagesPerSheetDialog save={savePerSheet(props.openware, props.session)} />
			<Shortcuts session={props.session} keys={SHORTCUTS} />
		</div>
	);
}
