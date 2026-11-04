import type { Suite } from "@suite/tool-sdk";
import { createSignal } from "solid-js";
import { extractPages } from "./logic/extract-pages.ts";
import { pageCountOf } from "./logic/page-count-of.ts";
import { parsePageList } from "./logic/parse-page-list.ts";

interface SplitSource {
	name: string;
	pages: number;
	data: ArrayBuffer;
}

export function createSplitState(suite: Suite) {
	const [source, setSource] = createSignal<SplitSource | null>(null);
	const [message, setMessage] = createSignal("");

	async function open(): Promise<void> {
		const [file] = await suite.files.open({ accept: [".pdf", "application/pdf"] });
		if (file === undefined) return;
		const pages = await pageCountOf(file.data);
		setSource(pages === null ? null : { name: file.name, pages, data: file.data });
		setMessage(pages === null ? `${file.name} is not a readable PDF.` : "");
	}

	async function extract(list: string): Promise<void> {
		const current = source();
		if (current === null) return;
		const indices = parsePageList(list, current.pages);
		if (indices === null) {
			setMessage(`Enter pages between 1 and ${current.pages}, such as 1,3 or 2-${current.pages}.`);
			return;
		}
		const name = `${current.name.replace(/\.pdf$/i, "")}-pages.pdf`;
		const data = await extractPages(current.data, indices);
		await suite.files.save({ name, type: "application/pdf", data });
		setMessage(`Saved ${name} with ${indices.length} ${indices.length === 1 ? "page" : "pages"}.`);
	}

	return { source, message, open, extract };
}
