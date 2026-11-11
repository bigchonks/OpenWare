import {
	type App,
	background,
	expect,
	expectNear,
	importAudio,
	type Picture,
	picture,
	pixel,
	reach,
	settle,
	test,
	track,
	visibleRange,
	waveform,
} from "./support.ts";

/** The picture of a track's waveform, once it is on the screen and drawn. */
async function drawnWaveform(app: App, name: string): Promise<Picture> {
	await waveform(app, name).waitFor("visible");
	await settle();
	return picture(waveform(app, name));
}

/** The top and bottom of what is drawn within shares of a picture's width and height, as shares of its height. */
function drawnExtent(
	image: Picture,
	[left, right]: [number, number],
	[upper, lower]: [number, number],
): { top: number; bottom: number } | undefined {
	const back = background(image);
	let top = image.height;
	let bottom = -1;
	for (let x = Math.round(left * image.width); x < Math.round(right * image.width); x++) {
		for (let y = Math.round(upper * image.height); y < Math.round(lower * image.height); y++) {
			const colour = pixel(image, x, y);
			if (Math.hypot(...colour.map((value, i) => value - (back[i] ?? 0))) > 60) {
				top = Math.min(top, y);
				bottom = Math.max(bottom, y);
			}
		}
	}
	return bottom < 0 ? undefined : { top: top / image.height, bottom: bottom / image.height };
}

/** The columns of `columns` between two shares of its width. */
function slice<T>(columns: T[], from: number, to: number): T[] {
	return columns.slice(Math.round(from * columns.length), Math.round(to * columns.length));
}

function expectExtent(
	extent: { top: number; bottom: number } | undefined,
	[top, bottom]: [number, number],
	tolerance: number,
	what: string,
): void {
	expect(extent, `${what} is drawn`).toBeDefined();
	expectNear(extent?.top ?? 0, top, tolerance, `top of ${what}`);
	expectNear(extent?.bottom ?? 0, bottom, tolerance, `bottom of ${what}`);
}

test("audio.waveform.tone", async ({ app }) => {
	await importAudio(app, "tone.wav");
	const columns = reach(await drawnWaveform(app, "tone"));
	for (let i = 0; i < 20; i++) {
		const share = 0.01 + i * 0.049;
		const part = slice(columns, share, share + 0.049);
		const where = `the waveform from ${Math.round(share * 100)} % of its width`;
		expectNear(Math.max(...part.map(({ above }) => above)), 0.5, 0.1, `reach above in ${where}`);
		expectNear(Math.max(...part.map(({ below }) => below)), 0.5, 0.1, `reach below in ${where}`);
	}
	const scale = track(app, "tone").getByRole("region", { name: "Vertical scale, -1.0 to 1.0" });
	await expect.poll(() => scale.isVisible()).toBe(true);
});

test("audio.waveform.shape", async ({ app }) => {
	await importAudio(app, "ramp.wav");
	const columns = reach(await drawnWaveform(app, "ramp"));
	const levels = columns.map(({ above, below }) => above - below);
	const mean = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;
	let previous = Number.NEGATIVE_INFINITY;
	for (let i = 0; i < 10; i++) {
		const share = i / 10;
		const level = mean(slice(levels, share + 0.01, share + 0.09));
		expectNear(level, share + 0.05 - 0.5, 0.1, `level at ${Math.round((share + 0.05) * 100)} %`);
		expect(level, "the waveform rises from left to right").toBeGreaterThan(previous);
		previous = level;
	}
});

test("audio.waveform.gaps", async ({ app }) => {
	await importAudio(app, "gap.wav", "stereo.wav");
	const [start, end] = await visibleRange(app);
	const at = (seconds: number) => (seconds - start) / (end - start);
	const gap = await drawnWaveform(app, "gap");
	const whole: [number, number] = [0.02, 0.98];
	expectExtent(drawnExtent(gap, [at(0.05), at(0.45)], whole), [0.25, 0.75], 0.06, "gap from 0 s");
	expectExtent(drawnExtent(gap, [at(0.6), at(2.4)], whole), [0.5, 0.5], 0.03, "gap's silence");
	expectExtent(drawnExtent(gap, [at(2.55), at(2.95)], whole), [0.25, 0.75], 0.06, "gap from 2.5 s");
	const stereo = await drawnWaveform(app, "stereo");
	const tone: [number, number] = [at(0.1), at(0.9)];
	expectExtent(drawnExtent(stereo, tone, [0.02, 0.45]), [0.125, 0.375], 0.06, "stereo's upper row");
	expectExtent(drawnExtent(stereo, tone, [0.55, 0.98]), [0.75, 0.75], 0.03, "stereo's lower row");
});
