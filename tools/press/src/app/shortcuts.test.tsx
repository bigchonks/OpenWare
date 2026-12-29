import { render } from "@solidjs/testing-library";
import { expect, test, vi } from "vitest";
import type { MenuAction } from "../model/menu-action.ts";
import { Shortcuts } from "./shortcuts.tsx";

function action(shortcut: string) {
	return { label: shortcut, shortcuts: [shortcut], run: vi.fn() } satisfies MenuAction;
}

function press(init: KeyboardEventInit): void {
	document.dispatchEvent(new KeyboardEvent("keydown", { ...init, cancelable: true }));
}

test("A digit's shortcut answers whatever sign the keyboard types with Shift", () => {
	const marks = action("Ctrl+Shift+8");
	render(() => <Shortcuts actions={[marks]} />);
	for (const key of ["*", "(", "8"]) press({ key, code: "Digit8", ctrlKey: true, shiftKey: true });
	expect(marks.run).toHaveBeenCalledTimes(3);
	press({ key: "[", code: "Digit8", ctrlKey: true, altKey: true, shiftKey: true });
	expect(marks.run).toHaveBeenCalledTimes(3);
});

test("The sign that is typed comes before the digit on its key", () => {
	const digit = action("Ctrl+Shift+0");
	const sign = action("Ctrl+Shift+=");
	render(() => <Shortcuts actions={[digit, sign]} />);
	press({ key: "=", code: "Digit0", ctrlKey: true, shiftKey: true });
	expect(sign.run).toHaveBeenCalledOnce();
	expect(digit.run).not.toHaveBeenCalled();
});

test("The plus of the number pad and the key that types = with Shift have shortcuts of their own", () => {
	const pad = action("Alt+Shift+Plus");
	const equals = action("Alt+Shift+=");
	render(() => <Shortcuts actions={[pad, equals]} />);
	press({ key: "+", code: "NumpadAdd", altKey: true, shiftKey: true });
	expect(pad.run).toHaveBeenCalledOnce();
	expect(equals.run).not.toHaveBeenCalled();
	press({ key: "+", code: "Equal", altKey: true, shiftKey: true });
	expect(equals.run).toHaveBeenCalledOnce();
});
