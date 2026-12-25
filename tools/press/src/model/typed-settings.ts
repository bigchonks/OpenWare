import { type Accessor, createMemo } from "solid-js";

type Typed = Readonly<Record<string, unknown>>;

/** What a tab shows once `typed` is set in it: while `read` throws, as something typed cannot be had, all but that as it was before. */
export function typedSettings<Settings extends object>(
	read: (typed: Typed) => Settings,
	typed: () => Typed,
): Accessor<Settings> {
	const settings = createMemo<Settings>((before) => {
		try {
			return read(typed());
		} catch {
			return before;
		}
	}, read({}));
	return createMemo<Settings>(() => ({ ...settings(), ...typed() }));
}
