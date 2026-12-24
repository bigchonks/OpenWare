import { DefineBulletDialog } from "../features/bullets/index.ts";
import { UpdateContentsDialog } from "../features/contents/index.ts";
import { ColoursDialog } from "../features/font/index.ts";
import { LinkDialog } from "../features/links/index.ts";
import { DefineNumberDialog } from "../features/numbering/index.ts";
import { requestSave, SaveAsDialog } from "../features/save/index.ts";
import { CellsDialog } from "../features/table-rows/index.ts";
import { InsertTableDialog } from "../features/tables/index.ts";
import { WordCountDialog } from "../features/word-count/index.ts";
import { type Host, SaveChangesDialog } from "../features/workspace/index.ts";

/** The dialogs of every feature, each shown while its feature asks for something. */
export function Dialogs(props: { host: Host }) {
	return (
		<>
			<SaveChangesDialog onSave={(next) => requestSave(props.host, next)} />
			<SaveAsDialog host={props.host} />
			<ColoursDialog />
			<DefineBulletDialog openware={props.host.openware} session={props.host.session} />
			<DefineNumberDialog session={props.host.session} />
			<InsertTableDialog session={props.host.session} />
			<CellsDialog session={props.host.session} />
			<LinkDialog session={props.host.session} />
			<UpdateContentsDialog session={props.host.session} />
			<WordCountDialog session={props.host.session} />
		</>
	);
}
