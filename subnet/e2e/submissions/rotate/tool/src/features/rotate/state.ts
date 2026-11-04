import type { Suite } from "@suite/tool-sdk";
import { createSignal } from "solid-js";
import { readRotations } from "./logic/read-rotations.ts";
import { rotatePages } from "./logic/rotate-pages.ts";

interface RotateSource {
	name: string;
	data: ArrayBuffer;
	pages: number;
}

type Opened = { source: RotateSource; message: "" } | { source: null; message: string };

async function openSource(suite: Suite): Promise<Opened | null> {
	const [file] = await suite.files.open({ accept: [".pdf", "application/pdf"] });
	if (file === undefined) return null;
	const rotations = await readRotations(file.data);
	if (rotations === null) return { source: null, message: `${file.name} is not a readable PDF.` };
	return { source: { name: file.name, data: file.data, pages: rotations.length }, message: "" };
}

async function saveRotated(
	suite: Suite,
	source: RotateSource,
	indices: number[],
	angle: number,
): Promise<string> {
	const name = `${source.name.replace(/\.pdf$/i, "")}-rotated.pdf`;
	const data = await rotatePages(source.data, indices, angle);
	await suite.files.save({ name, type: "application/pdf", data });
	return `Saved ${name} with ${indices.length} of ${source.pages} pages rotated.`;
}

export function createRotateState(suite: Suite) {
	const [source, setSource] = createSignal<RotateSource | null>(null);
	const [chosen, setChosen] = createSignal<boolean[]>([]);
	const [angle, setAngle] = createSignal(90);
	const [message, setMessage] = createSignal("");

	async function open(): Promise<void> {
		const opened = await openSource(suite);
		if (opened === null) return;
		setSource(opened.source);
		setChosen(Array.from({ length: opened.source?.pages ?? 0 }, () => true));
		setMessage(opened.message);
	}

	function choose(index: number, on: boolean): void {
		setChosen(chosen().map((value, at) => (at === index ? on : value)));
	}

	async function save(): Promise<void> {
		const current = source();
		const indices = chosen().flatMap((on, index) => (on ? [index] : []));
		if (current === null) return;
		if (indices.length === 0) {
			setMessage("Choose at least one page to rotate.");
			return;
		}
		setMessage(await saveRotated(suite, current, indices, angle()));
	}

	return { source, chosen, angle, setAngle, message, open, choose, save };
}
