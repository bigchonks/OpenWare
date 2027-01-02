import type { HeadlessSession } from "@openware/tool-sdk/headless";
import { createMemo, onCleanup, onMount } from "solid-js";
import { ReadingMarks } from "../features/advanced-find/index.ts";
import { TypingAim, typeWhereClicked } from "../features/click-and-type/index.ts";
import { clipboardHandlers, grabText, noteLeaving } from "../features/clipboard/index.ts";
import { CommentMargin, CommentMarks, showsCards } from "../features/comments/index.ts";
import { ContentsFrame, type contentsActions } from "../features/contents/index.ts";
import { CropFrame, pressCrop } from "../features/crop/index.ts";
import { SearchMarks } from "../features/find/index.ts";
import { NoteAreas, showNotes } from "../features/footnotes/index.ts";
import { isPainting } from "../features/format-painter/index.ts";
import { LineMarks } from "../features/formatting-marks/index.ts";
import { editHeader, setPointedHeader, shownHeader } from "../features/headers/index.ts";
import { isHighlighting } from "../features/highlight/index.ts";
import { followLink, LinkAreas } from "../features/links/index.ts";
import { grabObject, ObjectHandles, pressHandle } from "../features/move-resize/index.ts";
import { ContentMarks } from "../features/options/index.ts";
import { OthersLayer } from "../features/others/index.ts";
import { HeadingTriangles, OutlineMarker } from "../features/outline/index.ts";
import { pressColour } from "../features/picture-adjust/index.ts";
import { pressPicture, RemovalFrame } from "../features/remove-background/index.ts";
import { pressRotation, RotationHandles } from "../features/rotate/index.ts";
import { DrawingGrid } from "../features/ruler-gridlines/index.ts";
import { PointerSurface, SelectionLayer } from "../features/selection/index.ts";
import { ShapeDrawing } from "../features/shapes/index.ts";
import { SpellingMarks } from "../features/spelling/index.ts";
import { pressBorder } from "../features/table-borders/index.ts";
import { pressTable, TableSizing } from "../features/table-handles/index.ts";
import { askWhatToDelete, InsertButtons } from "../features/table-rows/index.ts";
import { TableHandles } from "../features/table-select/index.ts";
import { DocumentInput } from "../features/text/index.ts";
import { ChangeMarks } from "../features/track-changes/index.ts";
import { onlyPage } from "../features/views/index.ts";
import { DocumentPages } from "../features/workspace/index.ts";
import { LayoutOptions } from "../features/wrap-text/index.ts";
import { pinchZoom, wheelZoom } from "../features/zoom/index.ts";
import { isPickingColour } from "../model/colour-picking.ts";
import type { MenuAction } from "../model/menu-action.ts";
import { borderTool } from "../model/table-pen.ts";

/** The document's pages with what the features draw on them and do there. */
export function Workspace(props: {
	session: HeadlessSession;
	/** What a right-click offers alone, on a header or footer while the body is edited. */
	onHeader: readonly MenuAction[];
	/** What a right-click offers before Cut. */
	proofing: readonly MenuAction[];
	/** What a right-click offers to cut, copy and paste. */
	clipboard: readonly MenuAction[];
	/** What a right-click offers after Paste. */
	menu: readonly MenuAction[];
	/** What the buttons above a table of contents do. */
	contents: ReturnType<typeof contentsActions>;
	/** What the button beside a selected object lists. */
	wrapping: readonly MenuAction[];
}) {
	onMount(() => window.addEventListener("blur", noteLeaving));
	onCleanup(() => window.removeEventListener("blur", noteLeaving));
	const hasCards = createMemo(showsCards);
	const pinch = pinchZoom(props.session);
	const cards = () => <CommentMargin session={props.session} />;
	return (
		<div
			class="press-frame__workspace"
			classList={{
				"press-frame__workspace--painting": isPainting(),
				"press-frame__workspace--highlighting": isHighlighting(),
				"press-frame__workspace--bordering": borderTool() === "painter",
				"press-frame__workspace--sampling": borderTool() === "sampler" || isPickingColour(),
			}}
			on:wheel={wheelZoom(props.session)}
			on:touchstart={pinch.press}
			on:touchend={pinch.press}
			on:touchmove={pinch.move}
		>
			<DocumentInput
				session={props.session}
				aloneInMenu={props.onHeader}
				firstInMenu={props.proofing}
				clipboard={props.clipboard}
				onClipboard={clipboardHandlers(props.session)}
				menu={props.menu}
				onMenuClose={() => setPointedHeader(null)}
				onDeleteCells={askWhatToDelete}
			>
				<PointerSurface
					session={props.session}
					onFollowLink={() => void followLink(props.session)}
					onShowNote={(kind) => showNotes(props.session, kind)}
					onEditHeader={(place) => editHeader(props.session, place)}
					onPointHeader={setPointedHeader}
					onClickEmpty={(point) => typeWhereClicked(props.session, point)}
					onPressHandle={(event, point) =>
						pressPicture(props.session, event, point) ??
						pressColour(props.session, event, point) ??
						pressCrop(props.session, event, point) ??
						pressRotation(props.session, event) ??
						pressHandle(props.session, event, point) ??
						pressBorder(props.session, event, point) ??
						pressTable(props.session, event, point)
					}
					onGrabText={(event, place, placeAt) => grabText(props.session, event, { place, placeAt })}
					onGrabObject={(event, point) => grabObject(props.session, event, point)}
				>
					<DocumentPages
						edited={shownHeader()}
						only={onlyPage()}
						beside={hasCards() ? cards : undefined}
						layer={(page) => (
							<>
								<DrawingGrid page={page} />
								<OthersLayer page={page} />
								<SelectionLayer page={page} />
								<TableSizing page={page} />
								<RemovalFrame page={page} />
								<CropFrame page={page} />
								<ObjectHandles page={page} />
								<RotationHandles page={page} />
								<LayoutOptions page={page} actions={props.wrapping} />
								<TableHandles session={props.session} page={page} />
								<InsertButtons session={props.session} page={page} />
								<ContentsFrame
									page={page}
									designs={props.contents.designs}
									updateTable={props.contents.updateTable}
								/>
								<HeadingTriangles session={props.session} page={page} />
								<ShapeDrawing session={props.session} page={page} />
								<TypingAim page={page} />
							</>
						)}
						lineLayer={(placed) => (
							<>
								<OutlineMarker session={props.session} placed={placed()} />
								<LineMarks placed={placed()} />
								<ContentMarks placed={placed()} />
								<LinkAreas placed={placed()} />
								<NoteAreas placed={placed()} />
								<ReadingMarks placed={placed()} />
								<SearchMarks placed={placed()} />
								<SpellingMarks placed={placed()} />
								<CommentMarks session={props.session} placed={placed()} />
								<ChangeMarks placed={placed()} />
							</>
						)}
					/>
				</PointerSurface>
			</DocumentInput>
		</div>
	);
}
