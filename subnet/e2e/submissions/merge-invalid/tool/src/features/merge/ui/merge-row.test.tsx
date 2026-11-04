import { fireEvent, render, screen } from "@solidjs/testing-library";
import { describe, expect, it, vi } from "vitest";
import { MergeRow } from "./merge-row.tsx";

const item = { name: "beta.pdf", pages: 2, data: new ArrayBuffer(0) };

describe("MergeRow", () => {
	it("names every control after the file", () => {
		const onMove = vi.fn();
		const onRemove = vi.fn();
		render(() => (
			<ol>
				<MergeRow item={item} first={false} last={false} onMove={onMove} onRemove={onRemove} />
			</ol>
		));
		fireEvent.click(screen.getByRole("button", { name: "Move beta.pdf up" }));
		fireEvent.click(screen.getByRole("button", { name: "Move beta.pdf down" }));
		fireEvent.click(screen.getByRole("button", { name: "Remove beta.pdf" }));
		expect(onMove.mock.calls).toEqual([[-1], [1]]);
		expect(onRemove).toHaveBeenCalledOnce();
		expect(screen.getByRole("listitem").textContent).toBe("beta.pdf, 2 pages");
	});

	it("turns off moves past the ends of the list", () => {
		render(() => (
			<ol>
				<MergeRow item={item} first={true} last={true} onMove={vi.fn()} onRemove={vi.fn()} />
			</ol>
		));
		expect(screen.getByRole("button", { name: "Move beta.pdf up" }).hasAttribute("disabled")).toBe(
			true,
		);
		expect(
			screen.getByRole("button", { name: "Move beta.pdf down" }).hasAttribute("disabled"),
		).toBe(true);
	});
});
