import type { LucideProps } from "lucide-solid";
import { type Component, createSignal, createUniqueId } from "solid-js";
import { Dynamic } from "solid-js/web";
import { t } from "../text.ts";
import type { MenuAction } from "./menu-button.tsx";

/** A toolbar button showing an action's icon, with a tooltip giving its name and shortcut. */
export function IconButton(props: { action: MenuAction; icon: Component<LucideProps> }) {
	const [shown, setShown] = createSignal(false);
	const tip = createUniqueId();
	const tipText = () => {
		const { label: name, shortcut } = props.action;
		return shortcut === undefined ? name : t("button.tip", { name, shortcut });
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
				aria-label={props.action.label}
				aria-describedby={tip}
				disabled={props.action.disabled}
				onClick={() => props.action.run()}
				onFocus={() => setShown(true)}
				onBlur={() => setShown(false)}
				onKeyDown={(event) => event.key === "Escape" && setShown(false)}
			>
				<Dynamic component={props.icon} size={20} strokeWidth={1.5} aria-hidden="true" />
			</button>
			<span id={tip} role="tooltip" class="icon-button__tooltip" hidden={!shown()}>
				{tipText()}
			</span>
		</span>
	);
}
