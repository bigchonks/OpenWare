import type { LucideProps } from "lucide-solid";
import { type Component, createSignal, createUniqueId } from "solid-js";
import { Dynamic } from "solid-js/web";

/** A square button, or toggle, showing only an icon, with a tooltip of its name and shortcut while pointed at or focused; `small` is the one for a crowded place, such as a track's control panel. */
export function IconButton(props: {
	label: string;
	keys?: string | undefined;
	disabled?: boolean;
	/** For a toggle, whether it is on: it then reads as pressed. */
	pressed?: boolean;
	small?: boolean;
	icon: Component<LucideProps>;
	onClick: (event: MouseEvent) => void;
}) {
	const tip = createUniqueId();
	const [shown, setShown] = createSignal(false);
	return (
		<span
			class="icon-button"
			classList={{ "icon-button--small": props.small }}
			onPointerEnter={() => setShown(true)}
			onPointerLeave={() => setShown(false)}
		>
			<button
				type="button"
				class="icon-button__control"
				aria-label={props.label}
				aria-describedby={tip}
				aria-pressed={props.pressed}
				disabled={props.disabled}
				onClick={(event) => props.onClick(event)}
				onFocus={() => setShown(true)}
				onBlur={() => setShown(false)}
				onKeyDown={(event) => event.key === "Escape" && setShown(false)}
			>
				<Dynamic
					component={props.icon}
					size={props.small ? 16 : 20}
					strokeWidth={1.5}
					aria-hidden="true"
				/>
			</button>
			<span id={tip} role="tooltip" class="icon-button__tooltip" hidden={!shown()}>
				{props.keys === undefined ? props.label : `${props.label} (${props.keys})`}
			</span>
		</span>
	);
}
