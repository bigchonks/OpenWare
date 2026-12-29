import type { HeadlessSession } from "@openware/tool-sdk/headless";
import { type Accessor, createMemo, Index, type JSX } from "solid-js";
import { cursorPage } from "../../../model/cursor-page.ts";
import type { LaidPage } from "../../../model/layout.ts";
import { currentLayout } from "../../../model/state.ts";
import { LabelledList } from "../../../shared/ui/labelled-list.tsx";
import { ListOption } from "../../../shared/ui/list-option.tsx";
import { t } from "../../../text.ts";
import { goToPageNumbered } from "../state.ts";
import "./page-list.css";

/** Draws a small picture of a page, given its place from 0. */
export type PagePictures = (page: Accessor<LaidPage>, number: number) => JSX.Element;

/** The Pages tab: a picture of each page over its number, the cursor's page chosen. */
export function PageList(props: { session: HeadlessSession; picture: PagePictures }) {
	const pages = createMemo(() => currentLayout().pages);
	const chosen = createMemo(cursorPage);
	const goTo = (index: number) => goToPageNumbered(props.session, index + 1);
	return (
		<div class="page-list">
			<LabelledList
				label={t("navigation.pages")}
				labelClass="visually-hidden"
				class="page-list__pages"
				count={pages().length}
				at={chosen()}
				onMove={goTo}
			>
				{(optionId) => (
					<Index each={pages()}>
						{(page, index) => (
							<ListOption
								id={optionId(index)}
								class="page-list__page"
								isActive={index === chosen()}
								onChoose={() => goTo(index)}
							>
								{props.picture(page, index)}
								{index + 1}
							</ListOption>
						)}
					</Index>
				)}
			</LabelledList>
		</div>
	);
}
