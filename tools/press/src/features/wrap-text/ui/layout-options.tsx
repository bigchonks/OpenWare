import { TextInitial } from "lucide-solid";
import { createMemo, Show } from "solid-js";
import type { MenuAction } from "../../../model/menu-action.ts";
import { points } from "../../../shared/points.ts";
import { MenuButton } from "../../../shared/ui/menu-button.tsx";
import { t } from "../../../text.ts";
import { besideObject } from "../state.ts";
import "./layout-options.css";

/** The button beside the selected object of a page that lists how text goes round it. */
export function LayoutOptions(props: { page: number; actions: readonly MenuAction[] }) {
	const place = createMemo(() => besideObject(props.page));
	return (
		<Show when={place()}>
			{(corner) => (
				// What is pressed or typed on the button is not for the page under it.
				<div
					class="layout-options"
					role="none"
					style={{ "--layout-options-left": points(corner().left), top: points(corner().top) }}
					onMouseDown={(event) => event.stopPropagation()}
					onKeyDown={(event) => event.stopPropagation()}
					onContextMenu={(event) => event.stopPropagation()}
				>
					<MenuButton label={t("wrap-text.options")} icon={TextInitial} actions={props.actions} />
				</div>
			)}
		</Show>
	);
}
