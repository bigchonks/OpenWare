import { afterEach, expect, test } from "vitest";
import { DEFAULT_SEED, random, seed } from "./seed.ts";

const before = process.env.OPENWARE_SEED;
afterEach(() => {
	if (before === undefined) delete process.env.OPENWARE_SEED;
	else process.env.OPENWARE_SEED = before;
});

test("the seed is OPENWARE_SEED, or the public default when it is not set", () => {
	delete process.env.OPENWARE_SEED;
	expect(seed()).toBe(DEFAULT_SEED);
	process.env.OPENWARE_SEED = "";
	expect(seed()).toBe(DEFAULT_SEED);
	process.env.OPENWARE_SEED = "4711";
	expect(seed()).toBe("4711");
	expect(random("a").next()).toBe(random("a", "4711").next());
});

test("a label's values are the same for the same seed and differ for another", () => {
	const draw = (label: string, from: string) => {
		const values = random(label, from);
		return Array.from({ length: 8 }, () => values.next());
	};
	expect(draw("pdf.arrange.drag", "1")).toEqual(draw("pdf.arrange.drag", "1"));
	expect(draw("pdf.arrange.drag", "1")).not.toEqual(draw("pdf.arrange.drag", "2"));
	expect(draw("pdf.arrange.drag", "1")).not.toEqual(draw("pdf.arrange.keyboard", "1"));
});

test("values stay in their ranges and cover them", () => {
	const values = random("ranges", "1");
	const ints = Array.from({ length: 2000 }, () => values.int(3, 7));
	expect(new Set(ints)).toEqual(new Set([3, 4, 5, 6, 7]));
	for (let i = 0; i < 2000; i++) {
		const value = values.float(-2, 5);
		expect(value).toBeGreaterThanOrEqual(-2);
		expect(value).toBeLessThan(5);
	}
	const picked = new Set(Array.from({ length: 200 }, () => values.pick(["a", "b", "c"])));
	expect(picked).toEqual(new Set(["a", "b", "c"]));
	expect(() => values.pick([])).toThrow();
});

test("a shuffle keeps every item and leaves its input as it was", () => {
	const items = [1, 2, 3, 4, 5, 6, 7, 8];
	const orders = new Set<string>();
	const values = random("shuffle", "1");
	for (let i = 0; i < 50; i++) {
		const shuffled = values.shuffle(items);
		expect([...shuffled].sort((a, b) => a - b)).toEqual(items);
		orders.add(shuffled.join(","));
	}
	expect(items).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
	expect(orders.size).toBeGreaterThan(40);
});
