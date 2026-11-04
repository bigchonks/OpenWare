import type { Suite } from "@suite/tool-sdk";
import { createSignal } from "solid-js";
import { reversePages } from "./logic/reverse-pages.ts";

export function createReverseState(suite: Suite) {
	const [file, setFile] = createSignal<{ name: string; data: ArrayBuffer } | null>(null);
	const [message, setMessage] = createSignal("");

	return {
		file,
		message,
		async open(): Promise<void> {
			const [chosen] = await suite.files.open({ accept: [".pdf", "application/pdf"] });
			if (chosen !== undefined) setFile({ name: chosen.name, data: chosen.data });
			setMessage("");
		},
		async save(): Promise<void> {
			const current = file();
			if (current === null) return;
			const name = `${current.name.replace(/\.pdf$/i, "")}-reversed.pdf`;
			try {
				const result = await reversePages(current.data);
				await suite.files.save({ name, type: "application/pdf", data: result.data });
				setMessage(`Saved ${name}: the last of its ${result.pages} pages now comes first.`);
			} catch {
				setMessage(`${current.name} is not a readable PDF.`);
			}
		},
	};
}
