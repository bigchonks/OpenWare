import { t } from "../text.ts";
import type { Layout } from "./presentation.ts";

/** The one of `layouts` named `name`. Throws when there is none. */
export function namedLayout(layouts: readonly Layout[], name: string): Layout {
	const layout = layouts.find((each) => each.name === name);
	if (layout === undefined) throw new Error(t("problem.no-layout", { name }));
	return layout;
}
