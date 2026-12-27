import { revealClip } from "./reveal-clip.ts";

/** How effects draw an object, or a part of it: moved by points, turned by degrees, and with what of it shows. */
interface Look {
	readonly opacity: number;
	readonly moveX: number;
	readonly moveY: number;
	readonly scaleX: number;
	readonly scaleY: number;
	readonly turn: number;
	readonly reveal: Parameters<typeof revealClip>[0] | null;
}

/** What the look is of. */
interface Drawn {
	/** Its size in points, or null where only the browser knows it. */
	readonly size: Parameters<typeof revealClip>[1];
	/** The CSS transform that it has without effects. */
	readonly transform?: string;
}

/** The transform of a look, or undefined where it leaves everything in its place. */
function lookTransform(look: Look, own: string): string | undefined {
	const { moveX, moveY, scaleX, scaleY, turn } = look;
	const parts = [
		moveX === 0 && moveY === 0 ? "" : `translate(${moveX}px, ${moveY}px)`,
		own,
		turn === 0 ? "" : `rotate(${turn}deg)`,
		scaleX === 1 && scaleY === 1 ? "" : `scale(${scaleX}, ${scaleY})`,
	];
	return parts.filter((part) => part !== "").join(" ") || undefined;
}

/** A look as CSS properties, at one pixel per point. What is not drawn at all takes no clicks, and is not read out. */
export function lookStyle(
	look: Look | undefined,
	{ size, transform = "" }: Drawn,
): Record<string, string | undefined> {
	if (look === undefined) return { transform: transform || undefined };
	const { opacity, reveal } = look;
	return {
		transform: lookTransform(look, transform),
		opacity: opacity === 1 ? undefined : String(opacity),
		visibility: opacity === 0 ? "hidden" : undefined,
		"clip-path": reveal === null ? undefined : revealClip(reveal, size),
	};
}
