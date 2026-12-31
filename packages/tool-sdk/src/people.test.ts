import { expect, it, vi } from "vitest";
import { createFakePlatform } from "./testing/index.ts";
import type { OtherPerson } from "./types.ts";

const GRACE: OtherPerson = { id: "1", name: "Grace", colour: "#0b7285", place: { slide: "a" } };

it("tells others where the person is, once for each place", async () => {
	const platform = createFakePlatform();
	const { session } = platform.openware;
	session.showPlace(null);
	session.showPlace({ slide: "a" });
	session.showPlace({ slide: "a" });
	expect(platform.calls).toHaveLength(1);
	await vi.waitFor(() => expect(platform.place).toEqual({ slide: "a" }));
	session.showPlace(null);
	await vi.waitFor(() => expect(platform.place).toBeNull());
});

it("tells who else is there, also a listener that comes later, until it is ended", () => {
	const platform = createFakePlatform();
	const [early, late] = [vi.fn(), vi.fn()];
	const stop = platform.openware.session.onPeople(early);
	expect(early).toHaveBeenLastCalledWith([]);
	platform.showPeople([GRACE]);
	expect(early).toHaveBeenLastCalledWith([GRACE]);
	platform.openware.session.onPeople(late);
	expect(late).toHaveBeenLastCalledWith([GRACE]);
	stop();
	platform.showPeople([]);
	expect(early).toHaveBeenCalledTimes(2);
	expect(late).toHaveBeenLastCalledWith([]);
});

it("tells where others are once the changes before that are shown", async () => {
	const platform = createFakePlatform({ sessionState: { a: "one" } });
	const { session } = platform.openware;
	let shown: unknown = { a: "one" };
	const seen: unknown[] = [];
	session.onPeople((people) => seen.push([shown, people.length]));
	session.follow({
		current: async () => ({ a: "one" }),
		async apply(state) {
			await new Promise((resolve) => setTimeout(resolve, 5));
			shown = state;
			return true;
		},
	});
	platform.othersChange(() => ({ a: "two" }));
	platform.showPeople([GRACE]);
	await vi.waitFor(() => expect(seen).toHaveLength(2));
	expect(seen).toEqual([
		[{ a: "one" }, 0],
		[{ a: "two" }, 1],
	]);
});

it("does not fail the app when the place cannot be shown", async () => {
	const platform = createFakePlatform({ capabilities: ["session.state"] });
	platform.openware.session.showPlace("a");
	platform.openware.session.showPlace("x".repeat(5_000));
	await new Promise((resolve) => setTimeout(resolve, 5));
	expect(platform.place).toBeNull();
});
