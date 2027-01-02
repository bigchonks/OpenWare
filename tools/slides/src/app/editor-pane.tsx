import type { Openware } from "@openware/tool-sdk";
import { createSignal } from "solid-js";
import { EffectsPreview } from "../features/animations/index.ts";
import { ChangeShapeLayer } from "../features/change-shape/index.ts";
import { CropKeys, CropLayer } from "../features/crop/index.ts";
import { Eyedropper } from "../features/font/index.ts";
import { PainterCursor } from "../features/format-painter/index.ts";
import { LinesLayer } from "../features/lines/index.ts";
import { hasLink } from "../features/links/index.ts";
import { MoveResize } from "../features/move-resize/index.ts";
import { OthersLayer } from "../features/others/index.ts";
import { paragraphDialog } from "../features/paragraph/index.ts";
import { TransparentColourLayer } from "../features/picture-adjust/index.ts";
import { PlaceholderPictures } from "../features/pictures/index.ts";
import { RotationDrag } from "../features/rotate/index.ts";
import { GridLines, GuideLayer, SlideCorner, SlideRulers } from "../features/ruler-grid/index.ts";
import { SelectionLayer } from "../features/selection/index.ts";
import { ShapeDrawing } from "../features/shapes/index.ts";
import { CellKeys, CellSelecting } from "../features/tables/index.ts";
import { focusText, TextEditing } from "../features/text/index.ts";
import { TransitionPreview } from "../features/transitions/index.ts";
import { SlideEditor, SlideView } from "../features/workspace/index.ts";
import {
	editedCell,
	editedTable,
	isPictureSelection,
	selectedCells,
	selectedObjects,
} from "../model/object-selection.ts";
import { runCommand, type Session } from "../model/session.ts";
import { cellPlaceAt } from "../shared/cell-place-at.ts";
import { objectNamesAt } from "../shared/object-names-at.ts";
import { t } from "../text.ts";
import { ContextMenu } from "./context-menu.tsx";
import type { MenuAction, MenuEntry } from "./menu-list.tsx";

/** The actions that move the selected objects in the drawing order. */
export type OrderActions = Readonly<
	Record<"toFront" | "forward" | "toBack" | "backward", MenuAction>
>;

/** The actions that cut, copy and paste, in the order of the menus. */
export type ClipboardActions = Readonly<Record<"cut" | "copy" | "paste", MenuAction>>;

/** What a right-click in the slide editor falls on. */
type Place = "text" | "cell" | "object" | "point" | "guide" | "slide";

/** An item whose feature Slides does not have yet, so it never applies. */
function unavailable(label: string): MenuAction {
	return { label, disabled: true, run: () => undefined };
}

/** What a right-click on text being edited offers after Cut, Copy and Paste. `more` is what it offers for the object that holds the text. */
function textActions(
	lists: readonly MenuEntry[],
	links: readonly MenuEntry[],
	more: readonly MenuEntry[] = [],
): MenuEntry[] {
	return [
		unavailable(t("format.font")),
		{ label: t("format.paragraph"), run: paragraphDialog.open },
		...lists,
		// Text without a link is linked from the Insert menu or with Ctrl+K.
		...(hasLink() ? links : [unavailable(t("insert.link"))]),
		...more,
		unavailable(t("review.new-comment")),
	];
}

/** Selects the object a right-click falls on, or the group around it, unless it is selected. Gives whether it falls on one. */
function pickObject(session: Session, target: Element): boolean {
	const under = objectNamesAt(target);
	const selected = new Set(selectedObjects().map(({ name }) => name));
	if (under.length === 0) return false;
	if (!under.some((name) => selected.has(name))) {
		runCommand(session, "object.select", { objects: under.slice(-1) });
	}
	return true;
}

/** The drawing guide that a right-click falls on, by its place among those shown, or null where it falls on none. */
function guideUnder(target: Element): number | null {
	const guide = target.closest<HTMLElement>("[data-guide]");
	return guide === null ? null : Number(guide.dataset.guide);
}

/** Puts the text cursor in the table's cell that a right-click falls on, unless it is there or the cell is among those selected. Gives whether it falls on one. */
function pickCell(session: Session, target: Element): boolean {
	const [cell, [table]] = [cellPlaceAt(target), objectNamesAt(target)];
	if (cell === undefined || table === undefined) return false;
	const [cursor, selected] = [editedCell(), selectedCells()];
	const acted = selected.length === 0 && cursor !== undefined ? [cursor] : selected;
	const isActedOn = acted.some(({ row, column }) => row === cell[0] && column === cell[1]);
	if (editedTable()?.object.name !== table || !isActedOn) {
		runCommand(session, "text.edit", { object: table, cell });
	}
	return true;
}

/** What a right-click falls on, once what is there is selected, or the cursor is in it. */
function placeUnder(session: Session, target: Element): Place {
	if (guideUnder(target) !== null) return "guide";
	if (target.closest("[data-outline]") !== null) return "point";
	if (pickCell(session, target)) return "cell";
	if (target.closest("[contenteditable]") !== null) return "text";
	if (pickObject(session, target)) return "object";
	runCommand(session, "select.none");
	return "slide";
}

/**
 * The slide editor, where clicks, drags and keys select objects and edit their text, with the menus
 * of the text being edited, of a table's cells, of objects and of an empty part of the slide. `clipboard` is what they start with, `lists` what the text's menu offers for bullets
 * and numbering and `links` for links, `setDefault` what makes the object with the text the default, `picture` what a picture's menu holds, `cell` what a cell's
 * does before what is for its text, `object` what any other object's does, `point` what that of an
 * outline whose points are edited does, `guide` what that of the drawing guide at a place among those
 * shown does and `slide` what that of an empty part of the slide does after Paste.
 */
export function EditorPane(props: {
	openware: Openware;
	session: Session;
	clipboard: ClipboardActions;
	lists: readonly MenuEntry[];
	links: readonly MenuEntry[];
	setDefault: MenuAction;
	picture: readonly MenuEntry[];
	object: readonly MenuEntry[];
	cell: readonly MenuEntry[];
	point: readonly MenuEntry[];
	guide: (index: number) => readonly MenuEntry[];
	slide: readonly MenuEntry[];
}) {
	const [place, setPlace] = createSignal<Place>("slide");
	const [guide, setGuide] = createSignal(0);
	let editor: HTMLElement | null = null;
	const opensAt = (target: Element) => {
		editor = target.closest("section");
		setGuide(guideUnder(target) ?? 0);
		setPlace(placeUnder(props.session, target));
		return true;
	};
	const focus = () => {
		if (place() === "text" || place() === "cell") focusText();
		else editor?.focus({ preventScroll: true });
	};
	const entries = (): readonly MenuEntry[] => {
		const clipboard = Object.values(props.clipboard);
		switch (place()) {
			case "text":
				return [...clipboard, ...textActions(props.lists, props.links, [props.setDefault])];
			case "cell":
				return [...clipboard, ...props.cell, ...textActions(props.lists, props.links)];
			case "point":
				return props.point;
			case "guide":
				return props.guide(guide());
			case "slide":
				return [props.clipboard.paste, ...props.slide];
			default:
				return isPictureSelection() ? props.picture : props.object;
		}
	};
	return (
		<SlideRulers>
			<ContextMenu
				label={t(`menu.${place()}`)}
				entries={entries()}
				opensAt={opensAt}
				onClose={focus}
			>
				<SlideEditor
					offers={(object) => (
						<PlaceholderPictures
							openware={props.openware}
							session={props.session}
							object={object}
						/>
					)}
					overlay={(scale, region) => (
						<>
							<SlideCorner region={region()} scale={scale()} />
							<GridLines scale={scale()} />
							{/* Under the handles of what is selected. */}
							<GuideLayer session={props.session} region={region()} scale={scale()} />
							<CropKeys session={props.session} region={region()} />
							{/* First of what acts on text, as the keys of the others act at the text cursor it follows. */}
							<TextEditing session={props.session} region={region()} />
							<OthersLayer scale={scale()} />
							<SelectionLayer session={props.session} region={region()} scale={scale()} />
							<CellSelecting session={props.session} region={region()} />
							<CellKeys session={props.session} region={region()} />
							<MoveResize session={props.session} region={region()} scale={scale()} />
							<RotationDrag session={props.session} region={region()} scale={scale()} />
							<CropLayer session={props.session} region={region()} scale={scale()} />
							<ChangeShapeLayer session={props.session} region={region()} scale={scale()} />
							<ShapeDrawing session={props.session} region={region()} scale={scale()} />
							<LinesLayer session={props.session} region={region()} scale={scale()} />
							<PainterCursor />
							<TransparentColourLayer session={props.session} region={region()} scale={scale()} />
							<Eyedropper region={region()} scale={scale()} />
							<TransitionPreview scale={scale()} slideView={SlideView} />
							<EffectsPreview scale={scale()} slideView={SlideView} />
						</>
					)}
				/>
			</ContextMenu>
		</SlideRulers>
	);
}
