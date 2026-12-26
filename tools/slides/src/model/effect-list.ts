import { element, withElements, type XmlElement } from "./xml.ts";

/** What a:effectLst may hold, in the order Office Open XML wants it. */
const ORDER = [
	"a:blur",
	"a:fillOverlay",
	"a:glow",
	"a:innerShdw",
	"a:outerShdw",
	"a:prstShdw",
	"a:reflection",
	"a:softEdge",
];

/** An a:effectLst, or a new one, with `effect` in place of those named in `replaced`, or with none of them. Its other effects stay. */
export function withEffect(
	list: XmlElement | undefined,
	replaced: readonly string[],
	effect: XmlElement | null,
): XmlElement {
	const added = effect === null ? [] : [effect];
	return withElements(list ?? element("a:effectLst"), { order: ORDER, replaced, added });
}
