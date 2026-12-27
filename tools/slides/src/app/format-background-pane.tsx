import { Show } from "solid-js";
import { BackgroundActions, BackgroundSection } from "../features/background/index.ts";
import type { Session } from "../model/session.ts";
import { taskPane } from "../model/task-pane.ts";
import { t } from "../text.ts";
import type { FillEffectMenus } from "./format-shape-pane.tsx";
import { MenuButton } from "./menu-button.tsx";
import type { MenuEntry } from "./menu-list.tsx";
import { TaskPane } from "./task-pane.tsx";

/** What the buttons of the pane that open menus offer. */
export interface BackgroundMenus {
	/** The Colour of a solid background. */
	readonly colours: readonly MenuEntry[];
	readonly effects: FillEffectMenus;
}

/** The Format Background pane, while it is open: what fills the background of the selected slides. */
export function FormatBackgroundPane(props: {
	session: Session;
	menus: BackgroundMenus;
	isDisabled: (command: string) => boolean;
}) {
	return (
		<Show when={taskPane() === "format-background"}>
			<TaskPane title={t("format-background.title")}>
				<BackgroundSection
					session={props.session}
					disabled={props.isDisabled("design.background-fill")}
					colourMenu={
						<MenuButton label={t("fill.colour")} hasArrow entries={props.menus.colours} />
					}
					menu={(name, label) => (
						<MenuButton label={label} hasArrow entries={props.menus.effects[name]} />
					)}
					onInsert={() => props.menus.effects.insertPicture()}
				/>
				<BackgroundActions
					session={props.session}
					canReset={!props.isDisabled("design.reset-background")}
				/>
			</TaskPane>
		</Show>
	);
}
