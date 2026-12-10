//! Editing a track's audio by stretches of time: splitting its clips, and copying, removing and
//! inserting the audio of a stretch, which the clipboard holds between a cut or copy and a paste.
//! On a label track the same edits copy, remove and move its labels instead.

use crate::model::label::{copied, inserted, lifted, removed};
use crate::model::{clip::joined_envelope, project::Clip, project::Track};

/// What was last cut or copied: the time it came from, and a track of its audio, at that time, for
/// each selected track it came from.
#[derive(Clone, Debug, PartialEq)]
pub struct Clipboard {
    pub start: f64,
    pub end: f64,
    pub tracks: Vec<Track>,
}

impl Track {
    /// Splits the clip that `time` falls inside into two clips of the same name.
    pub fn split_at(&mut self, time: f64) {
        let rate = self.rate();
        let inside = |clip: &Clip| clip.start < time && time < clip.end(rate);
        let Some(at) = self.clips.iter().position(inside) else {
            return;
        };
        let clip = &self.clips[at];
        let frame = ((time - clip.start) * rate).round() as usize;
        if frame == 0 || frame >= clip.frames() {
            return;
        }
        let parts = [
            clip.part(0, frame, rate),
            clip.part(frame, clip.frames(), rate),
        ];
        self.clips.splice(at..=at, parts);
    }

    /// Changes the audio from `start` to `end` in place with `change`, one channel of one clip at a
    /// time, given the frames from `start` to those samples and the channel's index.
    pub fn change_samples(
        &mut self,
        start: f64,
        end: f64,
        mut change: impl FnMut(&mut [f32], usize, usize),
    ) {
        let rate = self.rate();
        for clip in &mut self.clips {
            let frame = |time: f64| ((time - clip.start) * rate).round().max(0.0) as usize;
            let (from, to) = (frame(start), frame(end));
            let before = ((clip.start - start) * rate).round() + from as f64;
            let before = before.max(0.0) as usize;
            for (channel, samples) in clip.channels.iter_mut().enumerate() {
                let to = to.min(samples.len());
                change(&mut samples[from.min(to)..to], before, channel);
            }
        }
    }

    /// The track, unselected, with only its audio or labels from `start` to `end`, still at that
    /// time.
    pub fn copy(&self, start: f64, end: f64) -> Track {
        let mut copy = self.clone();
        copy.split_at(start);
        copy.split_at(end);
        let rate = self.rate();
        copy.clips
            .retain(|clip| (start..end).contains(&clip.middle(rate)));
        copy.labels = copy.labels.map(|labels| copied(&labels, (start, end)));
        copy.selected = false;
        copy
    }

    /// Removes the audio from `start` to `end`, leaving empty time where it was; a clip cut
    /// through is split around it. On a label track it removes the labels there, as `lifted` does.
    pub fn lift(&mut self, start: f64, end: f64) {
        if let Some(labels) = &mut self.labels {
            return lifted(labels, (start, end));
        }
        self.split_at(start);
        self.split_at(end);
        let rate = self.rate();
        self.clips
            .retain(|clip| !(start..end).contains(&clip.middle(rate)));
    }

    /// Removes the audio from `start` to `end`; the rest of a clip that the end cuts through moves
    /// left to close up, keeping a boundary at the cut, while other clips stay where they are. On a
    /// label track the labels after it move left to close up, as `removed` does.
    pub fn remove(&mut self, start: f64, end: f64) {
        if let Some(labels) = &mut self.labels {
            return removed(labels, (start, end));
        }
        let rate = self.rate();
        let cut = |clip: &Clip| clip.start < end && end < clip.end(rate);
        let through = self.clips.iter().any(cut);
        self.lift(start, end);
        let rest = |clip: &&mut Clip| through && (clip.start - end).abs() < 0.5 / rate;
        let rest = self.clips.iter_mut().find(rest);
        rest.into_iter().for_each(|clip| clip.start -= end - start);
    }

    /// Removes the audio from `start` to `end` as `remove` does, then closes up behind it, as
    /// Editing a clip can move other clips asks for: the first clip after it moves to `start`,
    /// and the clips after that keep their distance from it. On a label track it is `remove`.
    pub fn remove_closing_up(&mut self, start: f64, end: f64) {
        let (rate, near) = (self.rate(), 0.5 / self.rate());
        let after = self.clips.iter().filter(|clip| clip.end(rate) > end + near);
        let next = after.map(|clip| clip.start.max(end)).reduce(f64::min);
        self.remove(start, end);
        let Some(next) = next.filter(|_| self.labels.is_none()) else {
            return;
        };
        let later = self
            .clips
            .iter_mut()
            .filter(|clip| clip.start >= end - near);
        later.for_each(|clip| clip.start -= next - start);
    }

    /// Removes the audio from `start` to `end` as `remove` does, but a clip that held all of it
    /// stays one clip.
    pub fn clear(&mut self, start: f64, end: f64) {
        let rate = self.rate();
        let holds = |clip: &Clip| clip.start <= start && end <= clip.end(rate);
        let whole = self.clips.iter().any(holds);
        self.remove(start, end);
        if whole {
            self.join_at(start);
        }
    }

    /// Joins the clip that ends at `time` with the clip that starts there.
    pub fn join_at(&mut self, time: f64) {
        let (rate, near) = (self.rate(), 0.5 / self.rate());
        let at = |when: f64| (when - time).abs() < near;
        let meet = |pair: &[Clip]| at(pair[0].end(rate)) && at(pair[1].start);
        let Some(first) = self.clips.windows(2).position(meet) else {
            return;
        };
        let start = self.clips[first].start;
        let envelope = joined_envelope(&self.clips[first..=first + 1], start, rate);
        self.clips[first].envelope = envelope;
        let second = self.clips.remove(first + 1);
        let joined = self.clips[first].channels.iter_mut().zip(second.channels);
        joined.for_each(|(samples, more)| samples.extend(more));
    }

    /// Inserts at `at` the audio `piece` holds from `from` to `to`, moving the audio after `at`
    /// right. Inside or at the edge of a clip it joins that clip; elsewhere its clips are new. On a
    /// label track it moves the labels and adds the piece's, as `inserted` does.
    pub fn insert(&mut self, at: f64, piece: &Track, (from, to): (f64, f64)) {
        if let Some(labels) = &mut self.labels {
            return inserted(labels, at, piece.labels.as_deref(), (from, to));
        }
        let (rate, near) = (self.rate(), 0.5 / self.rate());
        let touches = |clip: &Clip| clip.start - near <= at && at <= clip.end(rate) + near;
        let joined = self.clips.iter().position(touches);
        for (index, clip) in self.clips.iter_mut().enumerate() {
            if clip.start >= at && Some(index) != joined {
                clip.start += to - from;
            }
        }
        let channels = self.channels;
        let Some(clip) = joined.and_then(|index| self.clips.get_mut(index)) else {
            return self.add_clips(piece, at - from);
        };
        let frame = ((at - clip.start) * rate).round().max(0.0) as usize;
        let audio = render(&piece.clips, piece.rate(), (from, to), channels);
        for (samples, inserted) in clip.channels.iter_mut().zip(audio) {
            let frame = frame.min(samples.len());
            samples.splice(frame..frame, inserted);
        }
        let offset = at - clip.start;
        let later = clip.envelope.iter_mut().filter(|(time, _)| *time > offset);
        later.for_each(|(time, _)| *time += to - from);
    }

    /// Inserts at `at` the audio `piece` holds from `from` to `to` as clips of their own, as
    /// Always paste audio as new clips asks for, moving the audio after `at` right; a clip that
    /// `at` falls inside is split there. On a label track it is `insert`.
    pub fn insert_clips(&mut self, at: f64, piece: &Track, (from, to): (f64, f64)) {
        if self.labels.is_some() {
            return self.insert(at, piece, (from, to));
        }
        self.split_at(at);
        let near = 0.5 / self.rate();
        let later = self.clips.iter_mut().filter(|clip| clip.start >= at - near);
        later.for_each(|clip| clip.start += to - from);
        self.add_clips(piece, at - from);
    }

    /// Adds the clips of `piece`, `offset` seconds later and in the track's channels, keeping
    /// the clips in time order.
    fn add_clips(&mut self, piece: &Track, offset: f64) {
        let channels = self.channels;
        let pasted = piece.clips.iter().map(|clip| Clip {
            start: clip.start + offset,
            channels: fit(&clip.channels, channels),
            ..clip.clone()
        });
        self.clips.extend(pasted);
        self.clips.sort_by(|a, b| a.start.total_cmp(&b.start));
    }
}

/// `channels` laid out as `count` channels: a mono source sounds in every channel.
fn fit(channels: &[Vec<f32>], count: usize) -> Vec<Vec<f32>> {
    let channel = |index: usize| channels.get(index).or(channels.last()).cloned();
    (0..count)
        .map(|index| channel(index).unwrap_or_default())
        .collect()
}

/// The audio of `clips` at `rate` from `from` to `to` in `count` channels, silent where there
/// is no clip.
pub fn render(clips: &[Clip], rate: f64, (from, to): (f64, f64), count: usize) -> Vec<Vec<f32>> {
    let mut audio = vec![vec![0.0; ((to - from) * rate).round() as usize]; count];
    for clip in clips {
        let offset = ((clip.start - from) * rate).round().max(0.0) as usize;
        for (out, samples) in audio.iter_mut().zip(fit(&clip.channels, count)) {
            let place = out.iter_mut().skip(offset);
            place.zip(samples).for_each(|(out, sample)| *out = sample);
        }
    }
    audio
}
