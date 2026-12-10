/** Copies of the channels with the samples from index `first` up to `last` set to digital silence. */
export function silenceSpan(channels: Float32Array[], first: number, last: number): Float32Array[] {
	return channels.map((samples) => samples.slice().fill(0, first, last));
}
