/** Tells where on an element the pointer moves with no button held, in CSS pixels from its top-left corner, and undefined as it leaves. Returns what stops it. */
export function followPointer(
	element: HTMLElement | null | undefined,
	onMove: (place: { readonly x: number; readonly y: number } | undefined) => void,
): () => void {
	const listening = new AbortController();
	const { signal } = listening;
	const follow = (event: PointerEvent) => {
		if (event.buttons !== 0) return;
		const area = element?.getBoundingClientRect();
		if (area !== undefined) onMove({ x: event.clientX - area.left, y: event.clientY - area.top });
	};
	element?.addEventListener("pointermove", follow, { signal });
	element?.addEventListener("pointerleave", () => onMove(undefined), { signal });
	return () => listening.abort();
}
