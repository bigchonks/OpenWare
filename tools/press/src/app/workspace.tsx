import type { HeadlessSession } from "@openware/tool-sdk/headless";
import { SearchMarks } from "../features/find/index.ts";
import { LineMarks } from "../features/formatting-marks/index.ts";
import { followLink, LinkAreas } from "../features/links/index.ts";
import { PointerSurface, SelectionLayer } from "../features/selection/index.ts";
import { SpellingMarks } from "../features/spelling/index.ts";
import { askWhatToDelete, InsertButtons } from "../features/table-rows/index.ts";
import { TableHandles } from "../features/table-select/index.ts";
import { DocumentInput } from "../features/text/index.ts";
import { DocumentPages } from "../features/workspace/index.ts";
import type { MenuAction } from "../model/menu-action.ts";

/** The document's pages with what the features draw on them and do there. */
export function Workspace(props: {
	session: HeadlessSession;
	/** What a right-click offers before Cut. */
	proofing: readonly MenuAction[];
	/** What a right-click offers after Paste. */
	menu: readonly MenuAction[];
}) {
	return (
		<div class="press-frame__workspace">
			<DocumentInput
				session={props.session}
				firstInMenu={props.proofing}
				menu={props.menu}
				onDeleteCells={askWhatToDelete}
			>
				<PointerSurface session={props.session} onFollowLink={() => void followLink(props.session)}>
					<DocumentPages
						layer={(page) => (
							<>
								<SelectionLayer page={page} />
								<TableHandles session={props.session} page={page} />
								<InsertButtons session={props.session} page={page} />
							</>
						)}
						lineLayer={(placed) => (
							<>
								<LineMarks placed={placed()} />
								<LinkAreas placed={placed()} />
								<SearchMarks placed={placed()} />
								<SpellingMarks placed={placed()} />
							</>
						)}
					/>
				</PointerSurface>
			</DocumentInput>
		</div>
	);
}
