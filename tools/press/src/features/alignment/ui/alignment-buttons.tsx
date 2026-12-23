import type { HeadlessSession } from "@openware/tool-sdk/headless";
import { TextAlignCenter, TextAlignEnd, TextAlignJustify, TextAlignStart } from "lucide-solid";
import { createMemo } from "solid-js";
import type { CommandState } from "../../../model/command-actions.ts";
import { IconButton } from "../../../shared/ui/icon-button.tsx";
import { t } from "../../../text.ts";
import { alignmentActions } from "../state.ts";

/** The alignment buttons of the Paragraph toolbar. */
export function AlignmentButtons(props: { session: HeadlessSession; state: CommandState }) {
	const actions = createMemo(() => alignmentActions(props.session, props.state));
	return (
		<>
			<IconButton name={t("align.left")} action={actions().left} icon={TextAlignStart} />
			<IconButton name={t("align.centre")} action={actions().centre} icon={TextAlignCenter} />
			<IconButton name={t("align.right")} action={actions().right} icon={TextAlignEnd} />
			<IconButton name={t("align.justify")} action={actions().justify} icon={TextAlignJustify} />
		</>
	);
}
