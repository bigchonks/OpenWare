import { Show } from "solid-js";
import { FillSection } from "../features/fill/index.ts";
import { SizeSection } from "../features/format-pane/index.ts";
import { OutlineSection } from "../features/outline/index.ts";
import { focusText } from "../features/text/index.ts";
import type { Session } from "../model/session.ts";
import { closeTaskPane, taskPane } from "../model/task-pane.ts";
import { t } from "../text.ts";
import { MenuButton } from "./menu-button.tsx";
import type { MenuEntry } from "./menu-list.tsx";
import { TaskPane } from "./task-pane.tsx";

/** Closes the pane and puts the focus, which its Close button had, on the slide editor or the text being edited. */
function close(): void {
	closeTaskPane();
	document.querySelector<HTMLElement>(".slide-editor")?.focus({ preventScroll: true });
	focusText();
}

/** The Format Shape pane, while it is open: how the selected shapes look. `fillColours` and `lineColours` are what the Colour of a solid fill and of a solid line offers. */
export function FormatShapePane(props: {
	session: Session;
	fillColours: readonly MenuEntry[];
	lineColours: readonly MenuEntry[];
}) {
	return (
		<Show when={taskPane() === "format-shape"}>
			<TaskPane title={t("format-shape.title")} onClose={close}>
				<FillSection
					session={props.session}
					colourMenu={<MenuButton label={t("fill.colour")} hasArrow entries={props.fillColours} />}
				/>
				<OutlineSection
					session={props.session}
					colourMenu={<MenuButton label={t("fill.colour")} hasArrow entries={props.lineColours} />}
				/>
				<SizeSection session={props.session} />
			</TaskPane>
		</Show>
	);
}
