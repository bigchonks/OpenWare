import { render, screen, waitFor } from "@solidjs/testing-library";
import { createMemo, Show } from "solid-js";
import { beforeEach, expect, test } from "vitest";
import { createSession } from "../../../headless.ts";
import { isPaneOpen, spellingActions } from "../state.ts";
import { SpellingPane } from "./spelling-pane.tsx";

type Session = Awaited<ReturnType<typeof createSession>>;

let session: Session;

function text(): string {
	const [block] = session.state().body;
	return block?.kind === "paragraph" ? block.runs.map((run) => run.text).join("") : "";
}

/** Waits for what a command that a button runs changes. */
const shows = (check: () => void) => waitFor(check, { timeout: 4000 });

/** The pane as the frame shows it. */
function Panel() {
	const state = createMemo(() => session.state());
	const actions = createMemo(() => spellingActions(session, state()));
	return (
		<Show when={isPaneOpen()}>
			<SpellingPane session={session} state={state()} check={actions().keys.checkAll} />
		</Show>
	);
}

const button = (name: string) => screen.getByRole("button", { name });
const changeTo = () => screen.getByRole<HTMLInputElement>("textbox", { name: "Change to" });

beforeEach(async () => {
	Element.prototype.scrollIntoView = () => undefined;
	session = await createSession();
	await session.run("text.type", { text: "An alfabet and an elefant ran ran home." });
	await session.run("text.place");
	await session.run("review.spelling");
	render(() => <Panel />);
});

test("Goes through the errors, changing each to a suggestion or to a word typed", async () => {
	expect(screen.getByRole("option", { selected: true }).textContent).toBe("alphabet");
	expect(changeTo().value).toBe("alphabet");
	button("Change").click();
	await shows(() => expect(changeTo().value).toBe("elephant"));
	changeTo().value = "tiger";
	changeTo().dispatchEvent(new InputEvent("input", { bubbles: true }));
	button("Change").click();
	await shows(() => screen.getByRole("heading", { name: "Repeated Word" }));
	expect(screen.queryByRole("textbox", { name: "Change to" })).toBeNull();
	button("Delete Repeated Word").click();
	await shows(() =>
		expect(screen.getByRole("status").textContent).toBe("Spelling check is complete."),
	);
	expect(text()).toBe("An alphabet and an tiger ran home.");
});

test("Tells when the cursor is at no error, and goes on from there", async () => {
	await session.run("text.place", { paragraph: 1, offset: 12 });
	expect(screen.getByRole("status").textContent).toBe("The cursor is not at a spelling error.");
	button("Resume").click();
	await shows(() => expect(changeTo().value).toBe("elephant"));
});

test("Close takes the pane away", () => {
	button("Close").click();
	expect(screen.queryByRole("region", { name: "Spelling" })).toBeNull();
});

test("Add to Dictionary stops flagging the word and goes on to the next error", async () => {
	button("Add to Dictionary").click();
	await shows(() => expect(changeTo().value).toBe("elephant"));
	expect(session.state().misspellings.map(({ word }) => word)).toEqual(["elefant", "ran"]);
	expect(text()).toContain("An alfabet");
});
