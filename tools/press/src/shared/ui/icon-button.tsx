import type { LucideProps } from "lucide-solid";
import { type Component, createSignal, createUniqueId, Show } from "solid-js";
import { Dynamic } from "solid-js/web";
import type { MenuAction } from "../../model/menu-action.ts";
import { t } from "../../text.ts";
import "./icon-button.css";

/** A toolbar button showing an icon, with a tooltip telling what its action does now and its shortcut. It reads as pressed while its action is on, and shows the colour it applies, if any. */
export function IconButton(props: {
	name: string;
	action: MenuAction;
	icon: Component<LucideProps>;
}) {
	const [shown, setShown] = createSignal(false);
	const tip = createUniqueId();
	const tipText = () => {
		const { label, shortcuts } = props.action;
		const [shortcut] = shortcuts ?? [];
		return shortcut === undefined ? label : t("button.tip", { label, shortcut });
	};
	return (
		<span
			class="icon-button"
			onPointerEnter={() => setShown(true)}
			onPointerLeave={() => setShown(false)}
		>
			<button
				type="button"
				class="icon-button__control"
				aria-label={props.name}
				aria-describedby={tip}
				aria-pressed={props.action.checked}
				disabled={props.action.disabled}
				onMouseDown={(event) => event.preventDefault()}
				onClick={() => props.action.run?.()}
				onFocus={() => setShown(true)}
				onBlur={() => setShown(false)}
				onKeyDown={(event) => event.key === "Escape" && setShown(false)}
			>
				<Dynamic component={props.icon} size={20} strokeWidth={1.5} aria-hidden="true" />
				<Show when={props.action.colour}>
					{(colour) => (
						<span class="icon-button__colour" style={{ "background-color": colour() }} />
					)}
				</Show>
			</button>
			<span id={tip} role="tooltip" class="icon-button__tooltip" hidden={!shown()}>
				{tipText()}
			</span>
		</span>
	);
}
