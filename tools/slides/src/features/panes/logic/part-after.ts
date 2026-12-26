/** The parts of the window in the order that the focus moves through them. */
const ORDER = [
	"slide-editor",
	"slide-sorter",
	"reading-view",
	"notes",
	"status-bar",
	"menu-bar",
	"toolbar-row",
	"thumbnails",
	"outline",
	"task-pane",
] as const;

type Part = (typeof ORDER)[number];

/** The part among those `shown` that the focus moves to from `current`: the next one, or with -1 the one before, and round again at each end. */
export function partAfter(current: Part, shown: readonly Part[], direction: 1 | -1): Part {
	const parts = ORDER.filter((part) => shown.includes(part));
	const place = parts.indexOf(current) + direction;
	return parts.at(place % parts.length) ?? current;
}
