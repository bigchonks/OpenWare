import {
	List,
	ListIndentDecrease,
	ListIndentIncrease,
	ListOrdered,
	TextAlignCenter,
	TextAlignEnd,
	TextAlignJustify,
	TextAlignStart,
} from "lucide-solid";
import { For } from "solid-js";
import { t } from "../text.ts";
import { IconButton } from "./icon-button.tsx";
import type { MenuAction } from "./menu-list.tsx";

const LISTS = [
	["bullets", List],
	["numbering", ListOrdered],
	["decrease", ListIndentDecrease],
	["increase", ListIndentIncrease],
] as const;

const ALIGNMENTS = [
	["left", TextAlignStart],
	["centre", TextAlignCenter],
	["right", TextAlignEnd],
	["justify", TextAlignJustify],
] as const;

/** The Paragraph toolbar: the lists, list levels and alignment of the paragraphs that paragraph commands act on. */
export function ParagraphToolbar(props: {
	lists: Readonly<Record<(typeof LISTS)[number][0], MenuAction>>;
	alignments: Readonly<Record<(typeof ALIGNMENTS)[number][0], MenuAction>>;
}) {
	return (
		<div role="toolbar" aria-label={t("toolbar.paragraph")} class="slides-frame__toolbar">
			<For each={LISTS}>
				{([name, icon]) => <IconButton action={props.lists[name]} icon={icon} />}
			</For>
			<For each={ALIGNMENTS}>
				{([name, icon]) => <IconButton action={props.alignments[name]} icon={icon} />}
			</For>
		</div>
	);
}
