import { ChevronDown, type LucideProps } from "lucide-solid";
import {
	type Component,
	createSignal,
	createUniqueId,
	type JSX,
	onCleanup,
	onMount,
	Show,
} from "solid-js";
import { Dynamic } from "solid-js/web";
import { type MenuAction, type MenuEntry, MenuList } from "./menu-list.tsx";
import { Tooltip } from "./tooltip.tsx";
import "./menu-button.css";

/** What a menu's button shows: its icon, or its name without one, then the arrow it may have. */
function ButtonFace(props: {
	label: string;
	icon: Component<LucideProps> | undefined;
	hasArrow: boolean | undefined;
}) {
	return (
		<>
			<Show when={props.icon} fallback={props.label}>
				{(icon) => (
					<Dynamic
						component={icon()}
						size={props.hasArrow ? 20 : 16}
						strokeWidth={1.5}
						aria-hidden="true"
					/>
				)}
			</Show>
			<Show when={props.hasArrow}>
				<ChevronDown size={12} strokeWidth={1.5} aria-hidden="true" />
			</Show>
		</>
	);
}

/** A menu of the menu bar, or with `icon` of a toolbar: a button that opens a list of actions (the WAI-ARIA menu button). */
export function MenuButton(props: {
	label: string;
	icon?: Component<LucideProps>;
	/** Whether an arrow follows the icon or name, for a button outside the menu bar that does no more than open its menu. */
	hasArrow?: boolean;
	disabled?: boolean;
	entries: readonly MenuEntry[];
}) {
	const [open, setOpen] = createSignal(false);
	const id = createUniqueId();
	let root: HTMLDivElement | undefined;
	let trigger: HTMLButtonElement | undefined;

	const close = () => {
		setOpen(false);
		trigger?.focus();
	};
	const choose = (action: MenuAction) => {
		close();
		action.run();
	};
	const onOutside = (event: PointerEvent) => {
		if (!root?.contains(event.target as Node)) setOpen(false);
	};
	onMount(() => document.addEventListener("pointerdown", onOutside));
	onCleanup(() => document.removeEventListener("pointerdown", onOutside));

	const button = (own: JSX.ButtonHTMLAttributes<HTMLButtonElement>) => (
		<button
			ref={trigger}
			type="button"
			disabled={props.disabled}
			aria-haspopup="menu"
			aria-expanded={open()}
			aria-controls={open() ? id : undefined}
			onClick={() => (open() ? close() : setOpen(true))}
			{...own}
		>
			<ButtonFace label={props.label} icon={props.icon} hasArrow={props.hasArrow} />
		</button>
	);
	return (
		<div
			ref={root}
			class="menu"
			role="none"
			onKeyDown={(event) => event.key === "Tab" && setOpen(false)}
		>
			<Show
				when={props.icon}
				fallback={button({ class: `menu-button ${props.hasArrow ? "" : "quiet"}` })}
			>
				<Tooltip text={props.label}>
					{(tip) =>
						button({
							class: `icon-button__control menu-button menu-button--${props.hasArrow ? "icon" : "arrow"}`,
							"aria-label": props.label,
							"aria-describedby": tip,
						})
					}
				</Tooltip>
			</Show>
			<Show when={open()}>
				<MenuList
					id={id}
					label={props.label}
					entries={props.entries}
					open
					onChoose={choose}
					onClose={close}
				/>
			</Show>
		</div>
	);
}
