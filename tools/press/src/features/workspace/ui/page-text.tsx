import { createMemo, Index, Show } from "solid-js";
import type { PlacedCell, PlacedLine } from "../../../model/layout.ts";
import { pageParts } from "../../../model/page-parts.ts";
import { t } from "../../../text.ts";
import { CellView } from "./cell-view.tsx";
import { type LineLayer, LineView } from "./line-view.tsx";
import "./page-text.css";

/** The text of a page or an object in its order: lines, and tables, each a group of its cells. */
export function PageText(props: {
	placed: { readonly lines: readonly PlacedLine[]; readonly cells: readonly PlacedCell[] };
	lineLayer: LineLayer;
}) {
	const parts = createMemo(() => pageParts(props.placed));
	return (
		<Index each={parts()}>
			{(part) => (
				<>
					<Show when={part().line}>
						{(line) => <LineView placed={line()} layer={props.lineLayer} />}
					</Show>
					<Show when={part().table}>
						{(filled) => (
							<fieldset
								class="page-text__table"
								aria-label={t("tables.name", { number: filled().table.number })}
							>
								<Index each={filled().cells}>
									{(each) => (
										<CellView cell={each().cell}>
											<Index each={each().lines}>
												{(line) => <LineView placed={line()} layer={props.lineLayer} />}
											</Index>
										</CellView>
									)}
								</Index>
							</fieldset>
						)}
					</Show>
				</>
			)}
		</Index>
	);
}
