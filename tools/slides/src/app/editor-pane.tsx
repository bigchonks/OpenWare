import type { Openware } from "@openware/tool-sdk";
import { createSignal } from "solid-js";
import { Eyedropper } from "../features/font/index.ts";
import { hasLink } from "../features/links/index.ts";
import { MoveResize } from "../features/move-resize/index.ts";
import { paragraphDialog } from "../features/paragraph/index.ts";
import { PlaceholderPictures } from "../features/pictures/index.ts";
import { RotationDrag } from "../features/rotate/index.ts";
import { SelectionLayer } from "../features/selection/index.ts";
import { ShapeDrawing } from "../features/shapes/index.ts";
import { CellKeys, CellSelecting } from "../features/tables/index.ts";
import { focusText, TextEditing } from "../features/text/index.ts";
import { SlideEditor } from "../features/workspace/index.ts";
import { selectedObjects, selectedPictures } from "../model/object-selection.ts";
import { runCommand, type Session } from "../model/session.ts";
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
type Place = "text" | "object" | "slide";

/** Whether pictures are selected, and nothing else. */
function isPictureSelection(): boolean {
	const count = selectedPictures().length;
	return count > 0 && count === selectedObjects().length;
}

/** An item whose feature Slides does not have yet, so it never applies. */
function unavailable(label: string): MenuAction {
	return { label, disabled: true, run: () => undefined };
}

/** What a right-click on text being edited offers. */
function textActions(
	clipboard: ClipboardActions,
	lists: readonly MenuEntry[],
	links: readonly MenuEntry[],
): MenuEntry[] {
	return [
		...Object.values(clipboard),
		unavailable(t("format.font")),
		{ label: t("format.paragraph"), run: paragraphDialog.open },
		...lists,
		// Text without a link is linked from the Insert menu or with Ctrl+K.
		...(hasLink() ? links : [unavailable(t("insert.link"))]),
		unavailable(t("review.new-comment")),
	];
}

/** What a right-click on an object offers. */
function objectActions(
	clipboard: ClipboardActions,
	{ toFront, forward, toBack, backward }: OrderActions,
	links: readonly MenuEntry[],
): MenuEntry[] {
	return [
		...Object.values(clipboard),
		{ label: toFront.label, items: [toFront, forward] },
		{ label: toBack.label, items: [toBack, backward] },
		...links,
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

/**
 * The slide editor, where clicks, drags and keys select objects and edit their text, with the menus
 * of the text being edited, of objects and of an empty part of the slide. `clipboard` is what they start with, `lists` what the text's menu offers for bullets
 * and numbering, `order` what an object's does for the drawing order, `links` what both do for links, and `picture` what a picture's holds.
 */
export function EditorPane(props: {
	openware: Openware;
	session: Session;
	clipboard: ClipboardActions;
	lists: readonly MenuEntry[];
	order: OrderActions;
	links: readonly MenuEntry[];
	picture: readonly MenuEntry[];
}) {
	const [place, setPlace] = createSignal<Place>("slide");
	let editor: HTMLElement | null = null;
	const opensAt = (target: Element) => {
		editor = target.closest("section");
		if (target.closest("[contenteditable]") !== null) setPlace("text");
		else if (pickObject(props.session, target)) setPlace("object");
		else {
			runCommand(props.session, "select.none");
			setPlace("slide");
		}
		return true;
	};
	const focus = () => {
		if (place() === "text") focusText();
		else editor?.focus({ preventScroll: true });
	};
	const entries = (): readonly MenuEntry[] => {
		if (place() === "text") return textActions(props.clipboard, props.lists, props.links);
		if (place() === "slide") return [props.clipboard.paste];
		if (isPictureSelection()) return props.picture;
		return objectActions(props.clipboard, props.order, props.links);
	};
	return (
		<ContextMenu label={t(`menu.${place()}`)} entries={entries()} opensAt={opensAt} onClose={focus}>
			<SlideEditor
				offers={(object) => (
					<PlaceholderPictures openware={props.openware} session={props.session} object={object} />
				)}
				overlay={(scale, region) => (
					<>
						{/* First, as the keys of the others act at the text cursor it follows. */}
						<TextEditing session={props.session} region={region()} />
						<SelectionLayer session={props.session} region={region()} scale={scale()} />
						<CellSelecting session={props.session} region={region()} />
						<CellKeys session={props.session} region={region()} />
						<MoveResize session={props.session} region={region()} scale={scale()} />
						<RotationDrag session={props.session} region={region()} scale={scale()} />
						<ShapeDrawing session={props.session} region={region()} scale={scale()} />
						<Eyedropper region={region()} scale={scale()} />
					</>
				)}
			/>
		</ContextMenu>
	);
}
