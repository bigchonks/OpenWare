import type { HeadlessSession } from "@openware/tool-sdk/headless";
import { ListIndentDecrease, ListIndentIncrease } from "lucide-solid";
import { createMemo, For } from "solid-js";
import type { CommandState } from "../../../model/command-actions.ts";
import { IconButton } from "../../../shared/ui/icon-button.tsx";
import { indentActions } from "../state.ts";

const BUTTONS = [
	{ action: "decrease", icon: ListIndentDecrease },
	{ action: "increase", icon: ListIndentIncrease },
] as const;

/** The indent buttons of the Paragraph toolbar. */
export function IndentButtons(props: { session: HeadlessSession; state: CommandState }) {
	const actions = createMemo(() => indentActions(props.session, props.state));
	return (
		<For each={BUTTONS}>
			{({ action, icon }) => (
				<IconButton name={actions()[action].label} action={actions()[action]} icon={icon} />
			)}
		</For>
	);
}
