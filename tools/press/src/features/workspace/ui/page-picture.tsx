import type { LaidPage } from "../../../model/layout.ts";
import { PageView } from "./page-view.tsx";
import "./page-picture.css";

/** The width of a picture of a page, in CSS pixels. */
const WIDTH = 144;

/** A small picture of a page as it prints. */
export function PagePicture(props: {
	page: LaidPage;
	/** The place of the page, from 0. */
	number: number;
}) {
	return (
		<div
			class="page-picture"
			aria-hidden="true"
			style={{ "--press-point": `${WIDTH / props.page.width}px` }}
		>
			<PageView
				page={props.page}
				number={props.number}
				isEndless={false}
				lineLayer={() => undefined}
				edited={undefined}
				paper={undefined}
			/>
		</div>
	);
}
