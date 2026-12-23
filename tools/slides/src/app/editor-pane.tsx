import { Eyedropper } from "../features/font/index.ts";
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
import type { Session } from "../model/session.ts";
import { t } from "../text.ts";
import { ContextMenu } from "./context-menu.tsx";
import type { MenuAction, MenuEntry } from "./menu-list.tsx";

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

/** The slide editor, where clicks, drags and keys select objects and edit their text, with the menu of the text being edited. `lists` are what that menu offers for bullets and numbering. */
export function EditorPane(props: { session: Session; lists: readonly MenuEntry[] }) {
	const isEditedText = (target: Element) => target.closest("[contenteditable]") !== null;
	return (
		<ContextMenu
			label={t("menu.text")}
			entries={textActions(props.session, props.lists)}
			opensAt={isEditedText}
			onClose={focusText}
		>
			<SlideEditor
				overlay={(scale, region) => (
					<>
						{/* First, as the keys of the others act at the text cursor it follows. */}
						<TextEditing session={props.session} region={region()} />
						<SelectionLayer session={props.session} region={region()} scale={scale()} />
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
