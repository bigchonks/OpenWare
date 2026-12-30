import type { JsonValue } from "@openware/tool-sdk";
import { createFakePlatform } from "@openware/tool-sdk/testing";
import { fireEvent, render, screen, waitFor } from "@solidjs/testing-library";
import { expect, it } from "vitest";
import { NotesPanel } from "./notes-panel.tsx";

function open(notes: string) {
	const platform = createFakePlatform({ sessionState: { inspected: [], notes } });
	render(() => <NotesPanel openware={platform.openware} />);
	const field = screen.getByRole<HTMLTextAreaElement>("textbox", { name: "Notes" });
	const type = (text: string) => fireEvent.input(field, { target: { value: text } });
	const others = (change: (notes: string) => string) =>
		platform.othersChange((state) => {
			const held = state as { [key: string]: JsonValue };
			return { ...held, notes: change(String(held.notes)) };
		});
	return { platform, field, type, others };
}

it("takes in what others write and keeps the caret by its words", async () => {
	const { platform, field, type, others } = open("eggs milk");
	await waitFor(() => expect(field.value).toBe("eggs milk"));
	field.setSelectionRange(4, 4);
	others((notes) => `bread ${notes}`);
	await waitFor(() => expect(field.value).toBe("bread eggs milk"));
	expect(field.selectionStart).toBe(10);
	type("bread eggs milk tea");
	await waitFor(() =>
		expect(platform.sessionState).toMatchObject({ notes: "bread eggs milk tea" }),
	);
});

it("undoes this person's changes and nobody else's", async () => {
	const { platform, field, type, others } = open("eggs milk");
	await waitFor(() => expect(field.value).toBe("eggs milk"));
	const undo = screen.getByRole<HTMLButtonElement>("button", { name: "Undo" });
	expect(undo.disabled).toBe(true);
	type("eggs milk tea");
	others((notes) => `bread ${notes}`);
	await waitFor(() => expect(field.value).toBe("bread eggs milk tea"));
	fireEvent.click(undo);
	await waitFor(() => expect(field.value).toBe("bread eggs milk"));
	await waitFor(() => expect(platform.sessionState).toMatchObject({ notes: "bread eggs milk" }));
	expect(undo.disabled).toBe(true);
});
