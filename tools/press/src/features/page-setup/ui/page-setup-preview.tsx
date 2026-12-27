import { For } from "solid-js";
import { facesPages, pageOn, sharesSheet } from "../../../model/multiple-pages.ts";
import type { PageLook } from "../../../model/page-settings.ts";
import { t } from "../../../text.ts";
import { previewPages } from "../logic/preview-pages.ts";
import "./page-setup-preview.css";

/** The room round the pages, in points of those. */
const EDGE = 20;

/** The pages that a look draws in the picture. */
function drawnPages(look: PageLook) {
	const { top, bottom, left, right, gutter, multiplePages } = look;
	const isLandscape = look.orientation === "Landscape";
	const isAtTop = look.gutterPosition === "Top";
	return previewPages({
		...pageOn(look, { isLandscape, multiplePages }),
		margins: {
			top: isAtTop ? top + gutter : top,
			bottom,
			left: isAtTop ? left : left + gutter,
			right,
		},
		count: multiplePages === "Normal" ? 1 : 2,
		isBeside: isLandscape || !sharesSheet(multiplePages),
		isMirrored: facesPages(multiplePages),
		alignment: look.verticalAlignment,
	});
}

/** The part of the drawing that shows: all the pages with some room round them. */
function shownArea(pages: ReturnType<typeof drawnPages>): string {
	const width = Math.max(...pages.map((page) => page.left + page.width));
	const height = Math.max(...pages.map((page) => page.top + page.height));
	return `${-EDGE} ${-EDGE} ${width + 2 * EDGE} ${height + 2 * EDGE}`;
}

/** A picture of pages set up as the dialog says. */
export function PageSetupPreview(props: { look: PageLook }) {
	const pages = () => drawnPages(props.look);
	return (
		<svg
			class="page-setup-preview"
			viewBox={shownArea(pages())}
			role="img"
			aria-label={t("page-setup.preview")}
		>
			<For each={pages()}>
				{(page) => (
					<g>
						<rect
							class="page-setup-preview__page"
							x={page.left}
							y={page.top}
							width={page.width}
							height={page.height}
						/>
						<For each={page.lines}>
							{(line) => (
								<rect
									class="page-setup-preview__line"
									x={line.left}
									y={line.top}
									width={line.width}
									height={line.height}
								/>
							)}
						</For>
					</g>
				)}
			</For>
		</svg>
	);
}
