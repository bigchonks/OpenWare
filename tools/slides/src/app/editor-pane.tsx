import { createSignal } from "solid-js";
import { Eyedropper } from "../features/font/index.ts";
import { MoveResize } from "../features/move-resize/index.ts";
import { paragraphDialog } from "../features/paragraph/index.ts";
import { RotationDrag } from "../features/rotate/index.ts";
import { SelectionLayer } from "../features/selection/index.ts";
import { ShapeDrawing } from "../features/shapes/index.ts";
import {
	copySelected,
	focusText,
	hasSelectedText,
	pasteCopied,
	TextCopying,
	TextEditing,
} from "../features/text/index.ts";
import { SlideEditor } from "../features/workspace/index.ts";
import { selectedObjects } from "../model/object-selection.ts";
import { runCommand, type Session } from "../model/session.ts";
import { objectNamesAt } from "../shared/object-names-at.ts";
import { t } from "../text.ts";
import { ContextMenu } from "./context-menu.tsx";
import type { MenuAction, MenuEntry } from "./menu-list.tsx";

/** The actions that move the selected objects in the drawing order. */
export type OrderActions = Readonly<
	Record<"toFront" | "forward" | "toBack" | "backward", MenuAction>
>;

/** An item whose feature Slides does not have yet, so it never applies. */
function unavailable(label: string): MenuAction {
	return { label, disabled: true, run: () => undefined };
}

/** What a right-click on text being edited offers. */
function textActions(session: Session, lists: readonly MenuEntry[]): MenuEntry[] {
	const isEmpty = !hasSelectedText();
	return [
		{
			label: t("edit.cut"),
			shortcut: "Ctrl+X",
			disabled: isEmpty,
			run: () => copySelected("cut"),
		},
		{
			label: t("edit.copy"),
			shortcut: "Ctrl+C",
			disabled: isEmpty,
			run: () => copySelected("copy"),
		},
		{ label: t("edit.paste"), shortcut: "Ctrl+V", run: () => pasteCopied(session) },
		unavailable(t("format.font")),
		{ label: t("format.paragraph"), run: paragraphDialog.open },
		...lists,
		unavailable(t("insert.link")),
		unavailable(t("review.new-comment")),
	];
}

/** What a right-click on an object offers. */
function objectActions({ toFront, forward, toBack, backward }: OrderActions): MenuEntry[] {
	return [
		{ label: toFront.label, items: [toFront, forward] },
		{ label: toBack.label, items: [toBack, backward] },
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
 * of the text being edited and of objects. `lists` are what the text's menu offers for bullets and
 * numbering, and `order` what an object's does for the drawing order.
 */
export function EditorPane(props: {
	session: Session;
	lists: readonly MenuEntry[];
	order: OrderActions;
}) {
	const [isOnText, setIsOnText] = createSignal(false);
	let editor: HTMLElement | null = null;
	const opensAt = (target: Element) => {
		editor = target.closest("section");
		setIsOnText(target.closest("[contenteditable]") !== null);
		return isOnText() || pickObject(props.session, target);
	};
	const focus = () => {
		if (isOnText()) focusText();
		else editor?.focus({ preventScroll: true });
	};
	const entries = () =>
		isOnText() ? textActions(props.session, props.lists) : objectActions(props.order);
	return (
		<ContextMenu
			label={isOnText() ? t("menu.text") : t("menu.object")}
			entries={entries()}
			opensAt={opensAt}
			onClose={focus}
		>
			<SlideEditor
				overlay={(scale, region) => (
					<>
						{/* First, as the keys of the others act at the text cursor it follows. */}
						<TextEditing session={props.session} region={region()} />
						<SelectionLayer session={props.session} region={region()} scale={scale()} />
						<MoveResize session={props.session} region={region()} scale={scale()} />
						<RotationDrag session={props.session} region={region()} scale={scale()} />
						<TextCopying session={props.session} region={region()} />
						<ShapeDrawing session={props.session} region={region()} scale={scale()} />
						<Eyedropper region={region()} scale={scale()} />
					</>
				)}
			/>
		</ContextMenu>
	);
}
