import { createSignal, createUniqueId, For } from "solid-js";
import { moveInRows } from "../../../shared/move-in-rows.ts";
import { t } from "../../../text.ts";
import { MOST_ACROSS, MOST_DOWN } from "../state.ts";
import "./pages-grid.css";

/** How many pages a zoom shows beside each other, and in how many rows. */
interface Pages {
	readonly across: number;
	readonly down: number;
}

const CHOICES: readonly Pages[] = Array.from({ length: MOST_ACROSS * MOST_DOWN }, (_, at) => ({
	across: (at % MOST_ACROSS) + 1,
	down: Math.floor(at / MOST_ACROSS) + 1,
}));

function pagesName({ across, down }: Pages): string {
	return t("zoom.pages", { across, down });
}

/** The numbers of pages that Many pages shows, as a grid of pages: the one chosen or pointed at lights those that it shows. */
export function PagesGrid(props: { chosen: Pages; onChoose: (pages: Pages) => void }) {
	const name = createUniqueId();
	const [pointed, setPointed] = createSignal<Pages>();
	const shown = () => pointed() ?? props.chosen;
	const isChosen = ({ across, down }: Pages) =>
		across === props.chosen.across && down === props.chosen.down;
	const isLit = ({ across, down }: Pages) => across <= shown().across && down <= shown().down;
	const onKeyDown = (event: KeyboardEvent & { currentTarget: HTMLElement }) => {
		const pages = [...event.currentTarget.querySelectorAll("input")];
		if (!moveInRows(pages, event.key)) return;
		event.preventDefault();
		const next = CHOICES[pages.findIndex((page) => page.matches(":focus"))];
		if (next !== undefined) props.onChoose(next);
	};
	return (
		<div>
			<p class="pages-grid__heading" aria-hidden="true">
				{pagesName(shown())}
			</p>
			<fieldset
				class="pages-grid"
				aria-label={t("zoom.number-of-pages")}
				onKeyDown={onKeyDown}
				onPointerLeave={() => setPointed(undefined)}
			>
				<For each={CHOICES}>
					{(pages) => (
						<input
							type="radio"
							name={name}
							class="pages-grid__page"
							classList={{ "pages-grid__page--lit": isLit(pages) }}
							aria-label={pagesName(pages)}
							checked={isChosen(pages)}
							onPointerEnter={() => setPointed(pages)}
							onClick={() => props.onChoose(pages)}
						/>
					)}
				</For>
			</fieldset>
		</div>
	);
}
