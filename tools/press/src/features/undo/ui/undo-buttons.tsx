import type { HeadlessSession } from "@openware/tool-sdk/headless";
import { Redo2, Repeat, Undo2 } from "lucide-solid";
import { createMemo } from "solid-js";
import { IconButton } from "../../../shared/ui/icon-button.tsx";
import { t } from "../../../text.ts";
import { type UndoState, undoActions } from "../state.ts";
import { UndoHistory } from "./undo-history.tsx";
import "./undo-buttons.css";

/** Undo with its list, and Redo, which repeats the last change while nothing can be redone. */
export function UndoButtons(props: { session: HeadlessSession; state: UndoState }) {
	const actions = createMemo(() => undoActions(props.session, props.state).run);
	const canRepeat = () => props.state.redo.length === 0 && props.state.undo.length > 0;
	const undoTo = (step: number) => void props.session.run("edit.undo-to", { step });
	return (
		<div class="undo-buttons">
			<IconButton name={t("edit.undo")} action={actions().undo} icon={Undo2} />
			<UndoHistory
				changes={props.state.undo}
				disabled={actions().undo.disabled}
				onChoose={undoTo}
			/>
			<IconButton
				name={t("edit.redo")}
				action={actions().redo}
				icon={canRepeat() ? Repeat : Redo2}
			/>
		</div>
	);
}
