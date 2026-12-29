import { expect, test, vi } from "vitest";
import { followDrag, grabReach } from "./pointer-drag.ts";

type Init = PointerEventInit;

const pointer = (type: string, init: Init) =>
	new PointerEvent(type, {
		bubbles: true,
		pointerId: 1,
		pointerType: "touch",
		isPrimary: true,
		...init,
	});
const send = (type: string, init: Init = {}) => document.dispatchEvent(pointer(type, init));

function drag(init: Init = {}, sideways = false) {
	const spies = { during: vi.fn(), drop: vi.fn(), abandon: vi.fn() };
	const down = pointer("pointerdown", { clientX: 100, clientY: 100, ...init });
	followDrag(down, { ...spies, sideways });
	return { ...spies, down };
}

test("a mouse drags from its first move and lets go where it is", () => {
	const { during, drop } = drag({ pointerType: "mouse" });
	send("pointermove", { pointerType: "mouse", clientX: 101, clientY: 100 });
	send("pointerup", { pointerType: "mouse", clientX: 101, clientY: 100 });
	send("pointermove", { pointerType: "mouse", clientX: 150, clientY: 100 });
	expect(during).toHaveBeenCalledTimes(1);
	expect(drop.mock.calls[0]?.[0].clientX).toBe(101);
});

test("a finger that slips a little taps where it pressed", () => {
	const { during, drop, down } = drag();
	send("pointermove", { clientX: 104, clientY: 103 });
	send("pointerup", { clientX: 104, clientY: 103 });
	expect(during).not.toHaveBeenCalled();
	expect(drop).toHaveBeenCalledExactlyOnceWith(down);
});

test("a finger that moved drags", () => {
	const { during, drop } = drag();
	send("pointermove", { clientX: 140, clientY: 100 });
	send("pointerup", { clientX: 145, clientY: 100 });
	expect(during).toHaveBeenCalledTimes(1);
	expect(drop.mock.calls[0]?.[0].clientX).toBe(145);
});

test("a sideways drag leaves a finger moved up or down to the page", () => {
	const { during, drop, abandon } = drag({}, true);
	send("pointermove", { clientX: 102, clientY: 160 });
	send("pointerup", { clientX: 102, clientY: 160 });
	expect(during).not.toHaveBeenCalled();
	expect(drop).not.toHaveBeenCalled();
	expect(abandon).toHaveBeenCalledOnce();
});

test.each([
	["the page scrolls", "pointercancel", {}],
	["a second finger joins", "pointerdown", { pointerId: 2 }],
	["a long press opens a menu", "contextmenu", {}],
])("a finger's drag comes to nothing when %s", (_, type, init) => {
	const { drop, abandon } = drag();
	send(type, init);
	send("pointerup", { clientX: 100, clientY: 100 });
	expect(abandon).toHaveBeenCalledOnce();
	expect(drop).not.toHaveBeenCalled();
});

test("a second finger drags nothing", () => {
	const { during, drop } = drag({ isPrimary: false });
	send("pointermove", { clientX: 140, clientY: 100 });
	send("pointerup", { clientX: 140, clientY: 100 });
	expect(during).not.toHaveBeenCalled();
	expect(drop).not.toHaveBeenCalled();
});

test("a finger reaches farther than a mouse", () => {
	expect(grabReach(pointer("pointerdown", {}), 6)).toBe(20);
	expect(grabReach(pointer("pointerdown", { pointerType: "mouse" }), 6)).toBe(6);
});
