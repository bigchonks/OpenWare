import type { LucideProps } from "lucide-solid";
import { type Component, Show } from "solid-js";
import { Dynamic } from "solid-js/web";
import { Tooltip } from "../shared/ui/tooltip.tsx";
import { t } from "../text.ts";
import type { MenuAction } from "./menu-list.tsx";
import "./icon-button.css";

/** A toolbar button showing an action's icon, with a tooltip giving its name and shortcut. One that switches something reads as pressed while it is on. */
export function IconButton(props: {
	action: MenuAction;
	icon: Component<LucideProps>;
	/** What the tooltip calls the action, where that tells more than the button's name. */
	tip?: string;
	/** What a click with Ctrl held, or Command on macOS, does instead of the action. */
	onCtrlClick?: () => void;
	/** The colour the action applies, as #RRGGBB, drawn under the icon. */
	colour?: string;
}) {
	const tipText = () => {
		const { label, shortcut } = props.action;
		const name = props.tip ?? label;
		return shortcut === undefined ? name : t("button.tip", { name, shortcut });
	};
	const onClick = ({ ctrlKey, metaKey }: MouseEvent) => {
		if ((ctrlKey || metaKey) && props.onCtrlClick !== undefined) props.onCtrlClick();
		else props.action.run();
	};
	return (
		<Tooltip text={tipText()}>
			{(tip) => (
				<button
					type="button"
					class="icon-button__control"
					aria-label={props.action.label}
					aria-describedby={tip}
					aria-pressed={props.action.checked}
					disabled={props.action.disabled}
					onClick={onClick}
				>
					<Dynamic component={props.icon} size={20} strokeWidth={1.5} aria-hidden="true" />
					<Show when={props.colour}>
						{(colour) => (
							<span class="icon-button__colour" style={{ "background-color": colour() }} />
						)}
					</Show>
				</button>
			)}
		</Tooltip>
	);
}
