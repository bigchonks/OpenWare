import { ChevronDown, ChevronRight, Eye, EyeOff } from "lucide-solid";
import { Show } from "solid-js";
import { Dynamic } from "solid-js/web";
import { objectSelection } from "../../../model/document.ts";
import { runCommand, type Session } from "../../../model/session.ts";
import { clickMode } from "../../../shared/click-mode.ts";
import { Tooltip } from "../../../shared/ui/tooltip.tsx";
import { t } from "../../../text.ts";
import { isCollapsed, type PaneItem, toggleGroup } from "../state.ts";
import { RenameBox } from "./rename-box.tsx";

/** The arrow that shows or leaves out what a group holds. */
function GroupArrow(props: { item: PaneItem }) {
	const isOpen = () => !isCollapsed(props.item.object);
	return (
		<button
			type="button"
			class="object-list__arrow"
			aria-label={t("selection-pane.members", { name: props.item.name })}
			aria-expanded={isOpen()}
			onClick={() => toggleGroup(props.item.object)}
		>
			<Dynamic
				component={isOpen() ? ChevronDown : ChevronRight}
				size={16}
				strokeWidth={1.5}
				aria-hidden="true"
			/>
		</button>
	);
}

/** The button that shows or hides an object: an open eye while it is drawn. */
function EyeButton(props: { session: Session; item: PaneItem; disabled: boolean }) {
	const label = () => t(props.item.isShown ? "selection-pane.hide" : "selection-pane.show");
	const flip = () =>
		runCommand(props.session, "object.visible", {
			object: props.item.name,
			on: !props.item.isShown,
		});
	return (
		<Tooltip text={label()}>
			{(tip) => (
				<button
					type="button"
					class="icon-button__control"
					aria-label={label()}
					aria-describedby={tip}
					disabled={props.disabled}
					onClick={flip}
				>
					<Dynamic
						component={props.item.isShown ? Eye : EyeOff}
						size={16}
						strokeWidth={1.5}
						aria-hidden="true"
					/>
				</button>
			)}
		</Tooltip>
	);
}

/** The button with an object's name, which selects it. A double-click or F2 asks for another name. */
function NameButton(props: {
	session: Session;
	item: PaneItem;
	disabled: boolean;
	onRename: () => void;
}) {
	const select = (event: MouseEvent & { currentTarget: HTMLElement }) => {
		// Not every browser gives a button the focus on a click.
		event.currentTarget.focus();
		const mode = clickMode(event);
		runCommand(props.session, "object.select", { objects: [props.item.name], mode });
	};
	const onKeyDown = (event: KeyboardEvent) => {
		if (event.key !== "F2") return;
		event.preventDefault();
		props.onRename();
	};
	return (
		<button
			type="button"
			class="object-list__name"
			aria-pressed={objectSelection().names.has(props.item.name)}
			disabled={props.disabled}
			title={props.item.name}
			onClick={select}
			onDblClick={() => props.onRename()}
			onKeyDown={onKeyDown}
		>
			{props.item.name}
		</button>
	);
}

/** An object in the Selection pane's list: its name, or the box that renames it, and its eye button. */
export function ObjectRow(props: {
	session: Session;
	item: PaneItem;
	disabled: boolean;
	isRenaming: boolean;
	onRename: () => void;
	onRenamed: Parameters<typeof RenameBox>[0]["onEnd"];
}) {
	return (
		<li
			class="object-list__item icon-button--small"
			classList={{ "object-list__item--hidden": !props.item.isShown }}
			aria-label={props.item.name}
			data-listed={props.item.name}
			draggable={!props.disabled && !props.isRenaming}
			style={{ "--depth": props.item.depth }}
		>
			<Show
				when={props.item.object.kind === "group"}
				fallback={<span class="object-list__no-arrow" />}
			>
				<GroupArrow item={props.item} />
			</Show>
			<Show
				when={props.isRenaming}
				fallback={
					<NameButton
						session={props.session}
						item={props.item}
						disabled={props.disabled}
						onRename={props.onRename}
					/>
				}
			>
				<RenameBox name={props.item.name} onEnd={props.onRenamed} />
			</Show>
			<EyeButton session={props.session} item={props.item} disabled={props.disabled} />
		</li>
	);
}
