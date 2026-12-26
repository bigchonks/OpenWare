/** How an object is turned out of the slide's plane: in degrees about the vertical axis, about the horizontal one, and in the plane. */
interface View {
	readonly x: number;
	readonly y: number;
	readonly z: number;
	/** How wide the camera sees, in degrees. At 0 what lies further away looks no smaller. */
	readonly fieldOfView: number;
}

/** How far a camera stands from a box that fills what it sees. */
function distanceTo(width: number, height: number, fieldOfView: number): number {
	const half = Math.max(width, height) / 2;
	return half / Math.tan((fieldOfView * Math.PI) / 360);
}

/** The CSS transform that turns a box as a view has it. */
export function viewTransform(
	{ x, y, z, fieldOfView }: View,
	{ width, height }: { readonly width: number; readonly height: number },
): string {
	const turns = `rotateZ(${-z}deg) rotateX(${-y}deg) rotateY(${-x}deg)`;
	const distance = fieldOfView === 0 ? 0 : distanceTo(width, height, fieldOfView);
	return distance === 0 ? turns : `perspective(${distance}px) ${turns}`;
}
