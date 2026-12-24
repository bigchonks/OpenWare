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

/** Closes an open menu on Tab, which moves the focus on by itself, or on Escape, where `close` puts it back on the button. */
function closeOnKey(event: KeyboardEvent, leave: () => void, close: () => void): void {
	if (event.key === "Tab") leave();
	if (event.key !== "Escape") return;
	event.preventDefault();
	close();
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
	const show = () => {
		// Not every browser focuses a clicked button, and a menu whose items are all disabled leaves the focus here.
		trigger?.focus();
		setOpen(true);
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
			onClick={() => (open() ? close() : show())}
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
			onKeyDown={(event) => open() && closeOnKey(event, () => setOpen(false), close)}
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
