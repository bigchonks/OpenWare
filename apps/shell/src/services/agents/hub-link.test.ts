import type { FromHub } from "@openware/platform/agent-messages";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { HubLink, type Line } from "./hub-link.ts";

const lines: (Line & { sent: string[]; ended: boolean })[] = [];
const connect = () => {
	const line = {
		...{ onopen: null, onmessage: null, onclose: null, sent: [] as string[], ended: false },
		send: (message: string) => void line.sent.push(message),
		close: () => {
			line.ended = true;
		},
	};
	lines.push(line);
	return line as Line;
};
const say = (message: FromHub, line = lines.at(-1)) =>
	line?.onmessage?.({ data: JSON.stringify(message) });

beforeEach(() => {
	lines.length = 0;
	vi.useFakeTimers();
});
afterEach(() => vi.useRealTimers());

it("connects again after the connection was lost, and not when no app is let in", () => {
	const [hear, lost] = [vi.fn(), vi.fn()];
	const link = new HubLink({ hear, lost, connect });
	link.open();
	link.open();
	expect(lines).toHaveLength(1);
	say({ type: "apps", names: ["Claude Code"], paused: false });
	expect(hear).toHaveBeenCalledTimes(1);
	lines[0]?.onclose?.({ code: 1006 });
	expect(lost).toHaveBeenCalledTimes(1);
	vi.advanceTimersByTime(1_000);
	expect(lines).toHaveLength(2);
	// What an old connection still says is nothing to this page.
	say({ type: "who", id: "1" }, lines[0]);
	expect(hear).toHaveBeenCalledTimes(1);
	lines[1]?.onclose?.({ code: 4010 });
	vi.advanceTimersByTime(600_000);
	expect(lines).toHaveLength(2);
	link.open();
	expect(lines).toHaveLength(3);
	link.close();
	expect(lines[2]?.ended).toBe(true);
});
