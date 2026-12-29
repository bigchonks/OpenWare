import type { HeadlessSession } from "@openware/tool-sdk/headless";
import { ChevronDown, ChevronRight } from "lucide-solid";
import { createEffect, createMemo, createSignal, createUniqueId, Index, Show } from "solid-js";
import { menuPlace, type Point } from "../../../shared/menu-place.ts";
import { PointerMenu } from "../../../shared/ui/pointer-menu.tsx";
import { t } from "../../../text.ts";
import type { ListedHeading } from "../logic/listed-headings.ts";
import {
	collapsed,
	currentHeading,
	expandHeading,
	followPress,
	headingMenu,
	pressTreeKey,
	shownHeadings,
} from "../state.ts";
import "./heading-tree.css";

/** A heading of the tree. Its arrow shows and hides those below it, which is no press on the heading itself. */
function HeadingItem(props: {
	id: string;
	heading: ListedHeading;
	isCurrent: boolean;
	/** The side of it that a dragged heading would be dropped at, if any. */
	dropSide: "before" | "after" | undefined;
	onExpand: (on: boolean) => void;
}) {
	let item: HTMLDivElement | undefined;
	const hasLower = () => props.heading.lower.length > 0;
	const isExpanded = () => !collapsed().has(props.heading.key);
	createEffect(() => {
		if (props.isCurrent) item?.scrollIntoView({ block: "nearest" });
	});
	const onArrow = (event: PointerEvent) => {
		if (event.button !== 0) return;
		event.stopPropagation();
		props.onExpand(!isExpanded());
	};
	return (
		<div
			ref={item}
			id={props.id}
			role="treeitem"
			tabIndex={-1}
			class="heading-tree__item"
			classList={{
				"heading-tree__item--before": props.dropSide === "before",
				"heading-tree__item--after": props.dropSide === "after",
			}}
			style={{ "--heading-tree-depth": props.heading.level - 1 }}
			aria-level={props.heading.level}
			aria-selected={props.isCurrent}
			aria-expanded={hasLower() ? isExpanded() : undefined}
			onMouseDown={(event) => event.preventDefault()}
		>
			<Show when={hasLower()} fallback={<span class="heading-tree__arrow" />}>
				<span class="heading-tree__arrow" aria-hidden="true" onPointerDown={onArrow}>
					<Show when={isExpanded()} fallback={<ChevronRight size={16} strokeWidth={1.5} />}>
						<ChevronDown size={16} strokeWidth={1.5} />
					</Show>
				</span>
			</Show>
			<span class="heading-tree__text">{props.heading.text}</span>
		</div>
	);
}

/** The menu of a heading, and where it is open. */
interface OpenMenu {
	readonly heading: ListedHeading;
	readonly at: Point;
}

function menuActions(session: HeadlessSession, heading: ListedHeading | undefined) {
	return heading === undefined ? [] : headingMenu(session, heading.number);
}

/** The side of an item, among `count` of them, that a gap being dragged to is at. */
function dropSide(index: number, count: number, gap: number | undefined) {
	if (gap === index) return "before";
	return index === count - 1 && gap === count ? "after" : undefined;
}

/** The headings of the document as a tree with the cursor's own marked, which the arrow keys move along. */
function Tree(props: { session: HeadlessSession; shown: readonly ListedHeading[] }) {
	const id = createUniqueId();
	const [menu, setMenu] = createSignal<OpenMenu | null>(null);
	let tree: HTMLDivElement | undefined;
	const items = () => [...(tree?.querySelectorAll("[role='treeitem']") ?? [])];
	const current = createMemo(() => currentHeading(props.shown));
	const drag = followPress(props.session, { items, shown: () => props.shown });
	const onContextMenu = (event: MouseEvent) => {
		event.preventDefault();
		const place = menuPlace(event, items(), current());
		const heading = props.shown[place?.index ?? -1];
		if (place !== undefined && heading !== undefined) setMenu({ heading, at: place.at });
	};
	const onKeyDown = (event: KeyboardEvent) => {
		const place = { shown: props.shown, current: current() };
		if (pressTreeKey(props.session, event.key, place)) event.preventDefault();
	};
	return (
		<>
			<div
				ref={tree}
				class="heading-tree"
				classList={{ "heading-tree--dragging": drag.gap() !== undefined }}
				role="tree"
				tabIndex={0}
				aria-label={t("navigation.headings")}
				aria-activedescendant={current() < 0 ? undefined : `${id}-${current()}`}
				onKeyDown={onKeyDown}
				onContextMenu={onContextMenu}
				onPointerDown={drag.press}
				onPointerMove={drag.move}
				onPointerUp={drag.release}
				onPointerCancel={drag.cancel}
			>
				<Index each={props.shown}>
					{(heading, index) => (
						<HeadingItem
							id={`${id}-${index}`}
							heading={heading()}
							isCurrent={index === current()}
							dropSide={dropSide(index, props.shown.length, drag.gap())}
							onExpand={(on) => expandHeading(props.session, heading().number, on)}
						/>
					)}
				</Index>
			</div>
			<PointerMenu
				label={menu()?.heading.text ?? ""}
				at={menu()?.at ?? null}
				actions={menuActions(props.session, menu()?.heading)}
				onClose={() => setMenu(null)}
				onLeave={() => tree?.focus()}
			/>
		</>
	);
}

/** The Headings tab: the tree, or what it is for while the document has no headings. */
export function HeadingTree(props: { session: HeadlessSession }) {
	const shown = createMemo(shownHeadings);
	return (
		<Show
			when={shown().length > 0}
			fallback={<p class="heading-tree__empty">{t("navigation.no-headings")}</p>}
		>
			<Tree session={props.session} shown={shown()} />
		</Show>
	);
}
