import { Eyedropper } from "../features/font/index.ts";
import { requestParagraph } from "../features/paragraph/index.ts";
import { RotationDrag } from "../features/rotate/index.ts";
import { SelectionLayer } from "../features/selection/index.ts";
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
import type { MenuAction } from "./menu-list.tsx";

/** An item whose feature Slides does not have yet, so it never applies. */
function unavailable(label: string): MenuAction {
	return { label, disabled: true, run: () => undefined };
}

/** What a right-click on text being edited offers. */
function textActions(session: Session): MenuAction[] {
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
		{ label: t("format.paragraph"), run: requestParagraph },
		unavailable(t("format.bullets")),
		unavailable(t("format.numbering")),
		unavailable(t("insert.link")),
		unavailable(t("review.new-comment")),
	];
}

/** The slide editor, where clicks, drags and keys select objects and edit their text, with the menu of the text being edited. */
export function EditorPane(props: { session: Session }) {
	const isEditedText = (target: Element) => target.closest("[contenteditable]") !== null;
	return (
		<ContextMenu
			label={t("menu.text")}
			entries={textActions(props.session)}
			opensAt={isEditedText}
			onClose={focusText}
		>
			<SlideEditor
				overlay={(scale, region) => (
					<>
						<SelectionLayer session={props.session} region={region()} scale={scale()} />
						<RotationDrag session={props.session} region={region()} scale={scale()} />
						<TextEditing session={props.session} region={region()} />
						<TextCopying session={props.session} region={region()} />
						<Eyedropper region={region()} scale={scale()} />
					</>
				)}
			/>
		</ContextMenu>
	);
}
