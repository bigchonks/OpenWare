import { createSignal } from "solid-js";
import { render } from "solid-js/web";
import { afterEach, expect, it } from "vitest";
import { Keyed } from "./keyed.tsx";

interface Row {
	seq: number;
	text: string;
}

let dispose = () => {};

function mount(rows: () => Row[]): HTMLElement {
	const host = document.createElement("div");
	document.body.append(host);
	dispose = render(
		() => (
			<ul>
				<Keyed each={rows()} key={(row) => row.seq}>
					{(row, index) => (
						<li>
							<details>
								<summary>
									{index() + 1}. {row().text}
								</summary>
							</details>
						</li>
					)}
				</Keyed>
			</ul>
		),
		host,
	);
	return host;
}

const summaries = (host: HTMLElement) =>
	[...host.querySelectorAll("summary")].map((summary) => summary.textContent);

afterEach(() => {
	dispose();
	document.body.replaceChildren();
});

it("keeps a row's elements when its item is replaced by a new copy", () => {
	const [rows, setRows] = createSignal<Row[]>([
		{ seq: 2, text: "merge" },
		{ seq: 1, text: "submission" },
	]);
	const host = mount(rows);
	const opened = host.querySelector("details") as HTMLDetailsElement;
	opened.open = true;

	setRows([
		{ seq: 3, text: "round" },
		{ seq: 2, text: "merge, reverted" },
		{ seq: 1, text: "submission" },
	]);
	expect(summaries(host)).toEqual(["1. round", "2. merge, reverted", "3. submission"]);
	expect(host.querySelectorAll("details")[1]).toBe(opened);
	expect(opened.open).toBe(true);
});

it("removes the rows whose items are gone", () => {
	const [rows, setRows] = createSignal<Row[]>([
		{ seq: 2, text: "merge" },
		{ seq: 1, text: "submission" },
	]);
	const host = mount(rows);
	setRows([{ seq: 1, text: "submission" }]);
	expect(summaries(host)).toEqual(["1. submission"]);
});
