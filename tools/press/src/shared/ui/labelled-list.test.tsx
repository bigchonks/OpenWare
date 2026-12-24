import { fireEvent, render, screen } from "@solidjs/testing-library";
import { createSignal, Index } from "solid-js";
import { beforeEach, expect, test, vi } from "vitest";
import { LabelledList } from "./labelled-list.tsx";
import { ListOption } from "./list-option.tsx";

const WORDS = ["one", "two", "three"];
const onAccept = vi.fn();

function Words() {
	const [at, setAt] = createSignal(-1);
	return (
		<LabelledList
			label="Words"
			labelClass="words-label"
			class="words"
			count={WORDS.length}
			at={at()}
			onMove={setAt}
			onAccept={onAccept}
		>
			{(optionId) => (
				<Index each={WORDS}>
					{(word, index) => (
						<ListOption
							id={optionId(index)}
							class="word"
							isActive={index === at()}
							onChoose={() => setAt(index)}
						>
							{word()}
						</ListOption>
					)}
				</Index>
			)}
		</LabelledList>
	);
}

const list = () => screen.getByRole("listbox", { name: "Words" });
const press = (key: string) => fireEvent.keyDown(list(), { key });

function active(): string | null | undefined {
	const id = list().getAttribute("aria-activedescendant");
	return id === null ? undefined : document.getElementById(id)?.textContent;
}

beforeEach(() => {
	Element.prototype.scrollIntoView = () => undefined;
	onAccept.mockClear();
	render(() => <Words />);
});

test("Moves with the arrow keys, Home and End, and stops at the ends", () => {
	expect(active()).toBeUndefined();
	press("ArrowDown");
	expect(active()).toBe("one");
	press("End");
	press("ArrowDown");
	expect(active()).toBe("three");
	press("ArrowUp");
	expect(active()).toBe("two");
	press("Home");
	expect(active()).toBe("one");
});

test("Enter and a double-click accept the active option, and nothing while none is", () => {
	press("Enter");
	fireEvent.dblClick(list());
	expect(onAccept).not.toHaveBeenCalled();
	press("ArrowDown");
	press("Enter");
	fireEvent.dblClick(list());
	expect(onAccept).toHaveBeenCalledTimes(2);
});
