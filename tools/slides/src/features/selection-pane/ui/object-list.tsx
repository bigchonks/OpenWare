import { createMemo, createSignal, For, Show } from "solid-js";
import { runCommand, type Session } from "../../../model/session.ts";
import { t } from "../../../text.ts";
import { shownItems } from "../state.ts";
import { ObjectDragging } from "./object-dragging.tsx";
import { ObjectRow } from "./object-row.tsx";
import "./object-list.css";

/** The objects of the current slide from the front to the back, those of a group indented below it. `disabled` is on in a view that shows no objects to change. */
export function ObjectList(props: { session: Session; disabled: boolean }) {
	const items = createMemo(() => new Map(shownItems().map((item) => [item.name, item])));
	// By name, so that a row stays, and keeps the focus, while its object changes or moves.
	const names = createMemo(() => [...items().keys()]);
	/** The object whose name is being typed. */
	const [renamed, setRenamed] = createSignal<string | null>(null);
	let list: HTMLUListElement | undefined;
	const focusName = (place: number) =>
		list?.children[place]?.querySelector<HTMLElement>(".object-list__name")?.focus();
	const finish = (typed: string, how: "enter" | "leave" | "give-up") => {
		const object = renamed();
		// The box also loses the focus as it goes.
		if (object === null) return;
		const place = names().indexOf(object);
		setRenamed(null);
		if (how !== "give-up") runCommand(props.session, "object.rename", { object, name: typed });
		if (how !== "leave") focusName(place);
	};
	return (
		<Show
			when={names().length > 0}
			fallback={<p class="object-list__empty">{t("selection-pane.empty")}</p>}
		>
			<ObjectDragging session={props.session}>
				<ul ref={list} class="object-list" aria-label={t("selection-pane.objects")}>
					<For each={names()}>
						{(name) => (
							<Show when={items().get(name)}>
								{(item) => (
									<ObjectRow
										session={props.session}
										item={item()}
										disabled={props.disabled}
										isRenaming={renamed() === name}
										onRename={() => setRenamed(name)}
										onRenamed={finish}
									/>
								)}
							</Show>
						)}
					</For>
				</ul>
			</ObjectDragging>
		</Show>
	);
}
