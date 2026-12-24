import { Show } from "solid-js";
import type { MenuAction } from "../../../model/menu-action.ts";
import { focusDocument } from "../../../shared/focus-document.ts";
import { points } from "../../../shared/points.ts";
import { MenuButton } from "../../../shared/ui/menu-button.tsx";
import { t } from "../../../text.ts";
import { contentsArea } from "../state.ts";
import "./contents-frame.css";

/** The frame of the table of contents that the cursor is in, on the page it starts on, with the buttons that change it above. */
export function ContentsFrame(props: {
	page: number;
	/** What the Table of Contents button lists. */
	designs: readonly MenuAction[];
	updateTable: MenuAction;
}) {
	const update = () => {
		focusDocument();
		props.updateTable.run?.();
	};
	return (
		<Show when={contentsArea(props.page)}>
			{(area) => (
				<fieldset
					class="contents-frame"
					aria-label={t("contents.table")}
					style={{
						left: points(area().left),
						top: points(area().top),
						width: points(area().width),
						height: points(area().height),
					}}
				>
					{/* What is pressed or typed on the buttons is not for the text under them. */}
					<div
						class="contents-frame__buttons"
						role="none"
						onMouseDown={(event) => event.stopPropagation()}
						onKeyDown={(event) => event.stopPropagation()}
						onContextMenu={(event) => event.stopPropagation()}
					>
						<MenuButton label={t("contents.table")} actions={props.designs} />
						<button
							type="button"
							class="quiet"
							disabled={props.updateTable.disabled}
							onClick={update}
						>
							{props.updateTable.label}
						</button>
					</div>
				</fieldset>
			)}
		</Show>
	);
}
