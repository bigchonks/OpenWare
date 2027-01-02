import { For } from "solid-js";
import { BookmarkDialog } from "../features/bookmarks/index.ts";
import { DefineBulletDialog } from "../features/bullets/index.ts";
import { ColumnsDialog } from "../features/columns/index.ts";
import { UpdateContentsDialog } from "../features/contents/index.ts";
import { CustomDictionaryDialog } from "../features/custom-dictionary/index.ts";
import { DropCapDialog } from "../features/drop-cap/index.ts";
import {
	CreateStyleDialog,
	DeleteStyleDialog,
	ModifyStyleDialog,
	RenameStyleDialog,
} from "../features/edit-styles/index.ts";
import { ExportDialog } from "../features/export-pdf/index.ts";
import { ColoursDialog } from "../features/font/index.ts";
import { FontDialog } from "../features/font-dialog/index.ts";
import { ShowNotesDialog } from "../features/footnotes/index.ts";
import { AlignmentTabDialog, HeaderPositionDialog } from "../features/header-options/index.ts";
import { LinkDialog } from "../features/links/index.ts";
import { ListIndentsDialog, ListValueDialog } from "../features/list-values/index.ts";
import { DefineNumberDialog } from "../features/numbering/index.ts";
import { OptionsDialog } from "../features/options/index.ts";
import { PageNumberFormatDialog } from "../features/page-number-formats/index.ts";
import { PageSetupDialog } from "../features/page-setup/index.ts";
import { ParagraphDialog } from "../features/paragraph-dialog/index.ts";
import { PrintDialog, PrintNotice } from "../features/print/index.ts";
import { PropertiesDialog } from "../features/properties/index.ts";
import { GridDialog } from "../features/ruler-gridlines/index.ts";
import { requestSave, SaveAsDialog } from "../features/save/index.ts";
import { SendDialog } from "../features/send-to/index.ts";
import { SortDialog } from "../features/sort/index.ts";
import { SaveStyleSetDialog } from "../features/style-sets/index.ts";
import { PaneOptionsDialog } from "../features/styles-pane/index.ts";
import { CellOptionsDialog, TableOptionsDialog } from "../features/table-alignment/index.ts";
import { SplitCellsDialog } from "../features/table-merge/index.ts";
import { TablePropertiesDialog } from "../features/table-properties/index.ts";
import { CellsDialog } from "../features/table-rows/index.ts";
import { CellSizeDialog } from "../features/table-size/index.ts";
import { InsertTableDialog } from "../features/tables/index.ts";
import { TabsDialog } from "../features/tabs/index.ts";
import { NewDocumentDialog } from "../features/templates/index.ts";
import { CreateColoursDialog, CreateFontsDialog } from "../features/theme-schemes/index.ts";
import { WatermarkDialog } from "../features/watermark/index.ts";
import { WordCountDialog } from "../features/word-count/index.ts";
import { type Host, SaveChangesDialog } from "../features/workspace/index.ts";
import { ZoomDialog } from "../features/zoom/index.ts";
import { BordersDialog } from "./borders-dialog.tsx";
import { LayoutDialog } from "./layout-dialog.tsx";
import { QuestionDialog } from "./question-dialog.tsx";

/** The dialogs that need only the session, in the order they are placed. */
const SESSION_DIALOGS = [
	DefineNumberDialog,
	ListValueDialog,
	ListIndentsDialog,
	PageNumberFormatDialog,
	HeaderPositionDialog,
	AlignmentTabDialog,
	InsertTableDialog,
	CellsDialog,
	SplitCellsDialog,
	CellSizeDialog,
	TablePropertiesDialog,
	TableOptionsDialog,
	CellOptionsDialog,
	LinkDialog,
	BookmarkDialog,
	LayoutDialog,
	CreateStyleDialog,
	ModifyStyleDialog,
	RenameStyleDialog,
	DeleteStyleDialog,
	FontDialog,
	ParagraphDialog,
	TabsDialog,
	DropCapDialog,
	ColumnsDialog,
	PageSetupDialog,
	CreateColoursDialog,
	CreateFontsDialog,
	SaveStyleSetDialog,
	BordersDialog,
	PaneOptionsDialog,
	SortDialog,
	UpdateContentsDialog,
	ShowNotesDialog,
	WordCountDialog,
	CustomDictionaryDialog,
	ZoomDialog,
	GridDialog,
	PropertiesDialog,
	OptionsDialog,
];

/** The dialogs of every feature, each shown while its feature asks for something. */
export function Dialogs(props: { host: Host }) {
	return (
		<>
			<NewDocumentDialog host={props.host} />
			<SaveChangesDialog onSave={(next) => requestSave(props.host, next)} />
			<SaveAsDialog host={props.host} />
			<PrintDialog host={props.host} />
			<PrintNotice />
			<ExportDialog host={props.host} />
			<SendDialog />
			<DefineBulletDialog openware={props.host.openware} session={props.host.session} />
			<WatermarkDialog openware={props.host.openware} session={props.host.session} />
			<For each={SESSION_DIALOGS}>{(Dialog) => <Dialog session={props.host.session} />}</For>
			<QuestionDialog />
			<ColoursDialog />
		</>
	);
}
