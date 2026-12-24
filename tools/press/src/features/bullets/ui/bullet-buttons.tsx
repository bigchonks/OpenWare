import type { HeadlessSession } from "@openware/tool-sdk/headless";
import { List } from "lucide-solid";
import { createMemo } from "solid-js";
import type { CommandState } from "../../../model/command-actions.ts";
import { IconButton } from "../../../shared/ui/icon-button.tsx";
import { MenuButton } from "../../../shared/ui/menu-button.tsx";
import { t } from "../../../text.ts";
import { bulletActions } from "../state.ts";
import "./bullet-buttons.css";

/** The Bullets button of the Paragraph toolbar, and the arrow beside it that opens the bullets to choose from. */
export function BulletButtons(props: { session: HeadlessSession; state: CommandState }) {
	const actions = createMemo(() => bulletActions(props.session, props.state));
	return (
		<span class="bullet-buttons">
			<IconButton name={actions().button.label} action={actions().button} icon={List} />
			<MenuButton
				label={t("bullets.choose")}
				actions={actions().menu.submenu}
				disabled={actions().button.disabled}
				isArrow={true}
			/>
		</span>
	);
}
