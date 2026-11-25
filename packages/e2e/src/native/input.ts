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

/** Where the pointer is, or nothing when xdotool does not say. */
async function pointer(): Promise<{ x: number; y: number } | undefined> {
	const { stdout } = await run("xdotool", ["getmouselocation", "--shell"]);
	const [, x] = /^X=(-?\d+)$/m.exec(stdout) ?? [];
	const [, y] = /^Y=(-?\d+)$/m.exec(stdout) ?? [];
	return x === undefined || y === undefined ? undefined : { x: Number(x), y: Number(y) };
}

/**
 * Moves the pointer. The coordinates follow `--`, so a negative one is not read as an option. A
 * pointer already there is left alone: with `--sync`, xdotool waits about half a minute for a move
 * that changes nothing, as on a second click on the same control.
 */
async function moveTo(point: { x: number; y: number }): Promise<void> {
	const [x, y] = [Math.round(point.x), Math.round(point.y)];
	const at = await pointer();
	if (at?.x === x && at.y === y) return;
	await xdotool("mousemove", "--sync", "--", String(x), String(y));
}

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
		await xdotool("type", "--delay", "10", "--", text);
	},
	async click(
		point: { x: number; y: number },
		options: { button?: MouseButton; clickCount?: number; modifiers?: Modifier[] } = {},
	): Promise<void> {
		await withModifiers(options.modifiers ?? [], async () => {
			await moveTo(point);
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
			await moveTo(point);
		});
	},
	async drag(
		start: { x: number; y: number },
		end: { x: number; y: number },
		modifiers: Modifier[] = [],
	): Promise<void> {
		await withModifiers(modifiers, async () => {
			await moveTo(start);
			await xdotool("mousedown", "1");
			const steps = 12;
			for (let step = 1; step <= steps; step++) {
				await moveTo({
					x: start.x + ((end.x - start.x) * step) / steps,
					y: start.y + ((end.y - start.y) * step) / steps,
				});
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
			await moveTo(point);
			await xdotool("click", "--repeat", String(Math.abs(notches)), notches < 0 ? "4" : "5");
		});
	},
};
