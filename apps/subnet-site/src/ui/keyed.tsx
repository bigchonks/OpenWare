import { createMemo, For, type JSX } from "solid-js";

/**
 * `<For>` for items that are parsed afresh on every refresh. A row follows its `key`, not its
 * item's identity, so it keeps its elements, with focus and any open disclosure, while the item
 * is replaced by a newer copy. Items sharing a key share one row.
 */
export function Keyed<T>(props: {
	each: readonly T[];
	key: (item: T) => string | number;
	children: (item: () => T, index: () => number) => JSX.Element;
}) {
	const byKey = createMemo(() => new Map(props.each.map((item) => [props.key(item), item])));
	const keys = createMemo(() => [...byKey().keys()]);
	return (
		<For each={keys()}>
			{(key, index) => {
				const first = byKey().get(key) as T;
				const item = createMemo<T>((previous) => byKey().get(key) ?? previous, first);
				return props.children(item, index);
			}}
		</For>
	);
}
