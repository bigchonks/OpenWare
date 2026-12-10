import { type Args, type Command, command, runCommand } from "../../model/command.ts";
import { setTransport, transport } from "../../model/transport.ts";
/** Plays at `speed` times the normal rate, ignoring the loop region when `once`, or stops while playing. */
export type Player = (speed: number, once?: boolean) => void;
/** Sets the Playback speed, kept from 0.01 to 3. */
const setSpeed = ({ speed }: Args) =>
	setTransport("speed", Math.min(3, Math.max(0.01, Number(speed ?? transport.speed))));
const speedCommand = command(
	"transport.playback-speed",
	"Adjust Playback Speed",
	undefined,
	setSpeed,
);
/** Playback speed, then Play-at-Speed and Play-at-Speed Once, which play through `play` at that speed. */
export function playAtSpeedCommands(play: Player): Command[] {
	const playAt = (once: boolean) => () => play(transport.speed, once);
	return [
		speedCommand,
		command("transport.play-at-speed", "Play-at-Speed", undefined, playAt(false)),
		command("transport.play-at-speed-once", "Play-at-Speed Once", undefined, playAt(true)),
	];
}

/** An item moving the Playback speed by `by`. */
const stepSpeed = (name: string, by: number): Command => ({
	name,
	run: () => runCommand(speedCommand, { speed: Math.round((transport.speed + by) * 100) / 100 }),
});
/** Extra > Play-at-Speed: playing at the Playback speed, and steps of it. */
export const playAtSpeedItems = (play: Player): Command[] => [
	...playAtSpeedCommands(play).slice(1),
	stepSpeed("Increase Playback Speed", 0.1),
	stepSpeed("Decrease Playback Speed", -0.1),
];
