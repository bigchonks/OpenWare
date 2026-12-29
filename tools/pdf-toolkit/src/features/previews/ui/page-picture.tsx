import { GlobalWorkerOptions } from "pdfjs-dist";
import PdfWorker from "pdfjs-dist/build/pdf.worker.min.mjs?worker&inline";
import { createEffect, onCleanup } from "solid-js";
import { buildPdf, type PageItem } from "../../../model/document.ts";
import { pictureSize } from "../logic/picture-size.ts";
import { renderPage } from "../logic/render-page.ts";
import { thumbnailSize } from "../state.ts";
import "./page-picture.css";

// pdf.js reads pages in a worker built into the bundle, so it loads from a blob in the sandboxed frame.
GlobalWorkerOptions.workerPort = new PdfWorker();

/** A picture of `page`'s content, with its shape and rotation, at the chosen thumbnail size. It is
 * drawn left to right in every language, as the page itself is. */
export function PagePicture(props: { page: PageItem }) {
	let canvas: HTMLCanvasElement | undefined;
	createEffect(() => {
		const page = props.page;
		let current = true;
		onCleanup(() => {
			current = false;
		});
		void buildPdf([page]).then((data) =>
			current && canvas !== undefined ? renderPage(data, canvas) : undefined,
		);
	});
	const size = () =>
		pictureSize(props.page.width, props.page.height, props.page.rotation, thumbnailSize());
	return (
		<canvas
			ref={canvas}
			class="page-picture"
			dir="ltr"
			style={{ width: `${size().width}px`, "aspect-ratio": `${size().width} / ${size().height}` }}
		/>
	);
}
