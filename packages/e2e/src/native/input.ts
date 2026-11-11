import { execFile } from "node:child_process";
import { promisify } from "node:util";

const run = promisify(execFile);

const KEYS: Record<string, string> = {
	Control: "ctrl",
	ControlOrMeta: process.platform === "darwin" ? "super" : "ctrl",
	Meta: "super",
	Shift: "shift",
	Alt: "alt",
	Enter: "Return",
	Escape: "Escape",
	Space: "space",
	" ": "space",
	Tab: "Tab",
	Backspace: "BackSpace",
	Delete: "Delete",
	Home: "Home",
	End: "End",
	PageUp: "Prior",
	PageDown: "Next",
	ArrowLeft: "Left",
	ArrowRight: "Right",
	ArrowUp: "Up",
	ArrowDown: "Down",
	",": "comma",
	".": "period",
	"[": "bracketleft",
	"]": "bracketright",
	"-": "minus",
	"=": "equal",
};

/** An xdotool key name for a Playwright-style key, such as ControlOrMeta+K becoming ctrl+k. */
export function xdotoolKey(key: string): string {
	return key
		.split(/\+(?!$)/)
		.map((part) => KEYS[part] ?? (part.length === 1 ? part.toLowerCase() : part))
		.join("+");
}

async function xdotool(...args: string[]): Promise<void> {
	await run("xdotool", args);
}

export type Modifier = "Alt" | "Control" | "ControlOrMeta" | "Meta" | "Shift";
export type MouseButton = "left" | "middle" | "right";
const BUTTONS: Record<MouseButton, string> = { left: "1", middle: "2", right: "3" };

async function withModifiers(modifiers: Modifier[], action: () => Promise<void>): Promise<void> {
	const keys = modifiers.map(xdotoolKey);
	if (keys.length > 0) await xdotool("keydown", ...keys);
	try {
		await action();
	} finally {
		if (keys.length > 0) await xdotool("keyup", ...keys.reverse());
	}
}

/** Mouse and keyboard input to the session's display, as a person gives it. */
export const input = {
	async press(key: string): Promise<void> {
		await xdotool("key", "--clearmodifiers", xdotoolKey(key));
	},
	async keyDown(key: string): Promise<void> {
		await xdotool("keydown", xdotoolKey(key));
	},
	async keyUp(key: string): Promise<void> {
		await xdotool("keyup", xdotoolKey(key));
	},
	async type(text: string): Promise<void> {
		await xdotool("type", "--delay", "10", text);
	},
	async click(
		point: { x: number; y: number },
		options: { button?: MouseButton; clickCount?: number; modifiers?: Modifier[] } = {},
	): Promise<void> {
		await withModifiers(options.modifiers ?? [], async () => {
			await xdotool(
				"mousemove",
				"--sync",
				String(Math.round(point.x)),
				String(Math.round(point.y)),
			);
			await xdotool(
				"click",
				"--repeat",
				String(options.clickCount ?? 1),
				BUTTONS[options.button ?? "left"],
			);
		});
	},
	/** Moves the pointer without a button held, as when scrubbing. */
	async move(point: { x: number; y: number }, modifiers: Modifier[] = []): Promise<void> {
		await withModifiers(modifiers, async () => {
			await xdotool(
				"mousemove",
				"--sync",
				String(Math.round(point.x)),
				String(Math.round(point.y)),
			);
		});
	},
	async drag(
		start: { x: number; y: number },
		end: { x: number; y: number },
		modifiers: Modifier[] = [],
	): Promise<void> {
		await withModifiers(modifiers, async () => {
			await xdotool(
				"mousemove",
				"--sync",
				String(Math.round(start.x)),
				String(Math.round(start.y)),
			);
			await xdotool("mousedown", "1");
			const steps = 12;
			for (let step = 1; step <= steps; step++) {
				const x = start.x + ((end.x - start.x) * step) / steps;
				const y = start.y + ((end.y - start.y) * step) / steps;
				await xdotool("mousemove", "--sync", String(Math.round(x)), String(Math.round(y)));
			}
			await xdotool("mouseup", "1");
		});
	},
	async wheel(
		point: { x: number; y: number },
		notches: number,
		modifiers: Modifier[] = [],
	): Promise<void> {
		await withModifiers(modifiers, async () => {
			await xdotool(
				"mousemove",
				"--sync",
				String(Math.round(point.x)),
				String(Math.round(point.y)),
			);
			await xdotool("click", "--repeat", String(Math.abs(notches)), notches < 0 ? "4" : "5");
		});
	},
};
