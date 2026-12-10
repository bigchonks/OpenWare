//! Note tracks: MIDI notes on the timeline, read from and written as Standard MIDI Files
//! (audio.note-tracks).

use crate::model::project::{Project, Track};
use crate::shared::json::Json::{self, Number};
use midly::num::{u4, u7, u15, u24, u28};
use midly::{Format, Header, MetaMessage, MidiMessage, Smf, Timing, TrackEvent, TrackEventKind};

/// A note: its MIDI number, where it starts and ends in seconds, and how hard it is struck.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Note {
    /// The MIDI note number: 60 is middle C, C4.
    pub pitch: u8,
    pub start: f64,
    pub end: f64,
    /// From 1 to 127.
    pub velocity: u8,
}

/// The names of the notes of an octave, from C.
const NAMES: [&str; 12] = [
    "C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B",
];

/// The highest MIDI note number.
pub const HIGHEST_PITCH: u8 = 127;

/// How hard a note is struck when its file does not say.
const VELOCITY: u8 = 100;

/// The tempo a file plays at until it sets one, and the one Export MIDI writes, in microseconds
/// per quarter note: 120 beats a minute.
const TEMPO: u32 = 500_000;

/// The ticks per quarter note of the files Export MIDI writes.
const TICKS_PER_QUARTER: u16 = 480;

/// The ticks per second of the files Export MIDI writes, at TEMPO.
const TICKS_PER_SECOND: f64 = TICKS_PER_QUARTER as f64 * 1e6 / TEMPO as f64;

/// The name and octave of the MIDI note `pitch`, such as C4 for middle C, 60.
pub fn pitch_name(pitch: u8) -> String {
    let octave = i32::from(pitch / 12) - 1;
    format!("{}{octave}", NAMES[usize::from(pitch % 12)])
}

impl Note {
    /// Its name and octave, such as C4 for middle C, 60.
    pub fn name(&self) -> String {
        pitch_name(self.pitch)
    }

    /// The note as the session's state and the project file give it.
    pub fn to_json(&self) -> Json {
        Json::object([
            ("pitch", Number(f64::from(self.pitch))),
            ("start", Number(self.start)),
            ("end", Number(self.end)),
            ("velocity", Number(f64::from(self.velocity))),
        ])
    }

    /// The note `json` gives as to_json writes it, or None where it is not one.
    pub fn read(json: &Json) -> Option<Note> {
        let byte = |name: &str| {
            json.get(name)?
                .as_index()
                .and_then(|at| u8::try_from(at).ok())
        };
        let velocity = json
            .get("velocity")
            .map_or(Some(VELOCITY), |_| byte("velocity"));
        Some(Note {
            pitch: byte("pitch").filter(|pitch| *pitch <= HIGHEST_PITCH)?,
            start: json.get("start")?.as_f64()?,
            end: json.get("end")?.as_f64()?,
            velocity: velocity?,
        })
    }
}

impl Track {
    /// A note track named `name` holding `notes`, at the project rate `rate`.
    pub fn note_track(name: &str, rate: u32, notes: Vec<Note>) -> Track {
        let mut track = Track::empty(name, rate, 1);
        track.notes = Some(notes);
        track
    }

    /// Moves every note of a note track by `semitones`; the problem when a note would leave
    /// MIDI's notes, and then none moves.
    pub fn transpose(&mut self, semitones: i16) -> Result<(), String> {
        let notes = self
            .notes
            .as_mut()
            .ok_or("Only a note track has notes to move.")?;
        let moved = |note: &Note| u8::try_from(i16::from(note.pitch) + semitones).ok();
        let pitches: Option<Vec<u8>> = notes.iter().map(moved).collect();
        let pitches = pitches.filter(|pitches| pitches.iter().all(|pitch| *pitch <= HIGHEST_PITCH));
        let pitches = pitches.ok_or("A note would go beyond the notes MIDI has, so none moves.")?;
        for (note, pitch) in notes.iter_mut().zip(pitches) {
            note.pitch = pitch;
        }
        Ok(())
    }
}

impl Project {
    /// The note tracks as a Standard MIDI File, as Export MIDI saves them; the problem while there
    /// are none.
    pub fn midi_file(&self) -> Result<Vec<u8>, String> {
        let tracks: Vec<&[Note]> = self
            .tracks
            .iter()
            .filter_map(|track| track.notes.as_deref())
            .collect();
        if tracks.is_empty() {
            return Err("There are no note tracks to export as MIDI.".into());
        }
        Ok(write_midi(&tracks))
    }
}

/// The notes of the Standard MIDI File `bytes`, in time order; the problem when it is not one.
pub fn read_midi(bytes: &[u8]) -> Result<Vec<Note>, String> {
    let smf =
        Smf::parse(bytes).map_err(|error| format!("it is not a Standard MIDI File ({error})"))?;
    let clock = Clock::of(&smf);
    let mut notes: Vec<Note> = smf
        .tracks
        .iter()
        .flat_map(|track| track_notes(track, &clock))
        .collect();
    notes.sort_by(|one, other| {
        one.start
            .total_cmp(&other.start)
            .then(one.pitch.cmp(&other.pitch))
    });
    Ok(notes)
}

/// How a file's ticks become seconds: its timing and its tempo changes, by tick.
struct Clock {
    timing: Timing,
    tempos: Vec<(u64, u32)>,
}

impl Clock {
    fn of(smf: &Smf) -> Clock {
        let tempo = |(tick, kind): (u64, TrackEventKind)| match kind {
            TrackEventKind::Meta(MetaMessage::Tempo(tempo)) => Some((tick, tempo.as_int())),
            _ => None,
        };
        let mut tempos: Vec<(u64, u32)> = smf
            .tracks
            .iter()
            .flat_map(|track| ticked(track).filter_map(tempo))
            .collect();
        tempos.sort_by_key(|(tick, _)| *tick);
        Clock {
            timing: smf.header.timing,
            tempos,
        }
    }

    /// The second `tick` falls on.
    fn seconds(&self, tick: u64) -> f64 {
        match self.timing {
            Timing::Timecode(fps, per_frame) => {
                let per_second = f64::from(fps.as_f32()) * f64::from(per_frame.max(1));
                tick as f64 / per_second
            }
            Timing::Metrical(per_quarter) => {
                let per_quarter = f64::from(per_quarter.as_int().max(1));
                self.metrical(tick, per_quarter)
            }
        }
    }

    /// The second `tick` falls on at `per_quarter` ticks per quarter note, through the tempo
    /// changes before it.
    fn metrical(&self, tick: u64, per_quarter: f64) -> f64 {
        let span = |ticks: u64, tempo: u32| ticks as f64 * f64::from(tempo) / 1e6 / per_quarter;
        let (mut seconds, mut from, mut tempo) = (0.0, 0, TEMPO);
        for &(at, next) in self.tempos.iter().take_while(|(at, _)| *at < tick) {
            seconds += span(at - from, tempo);
            (from, tempo) = (at, next);
        }
        seconds + span(tick - from, tempo)
    }
}

/// Each event of `track` with the tick it falls on.
fn ticked<'a>(track: &'a [TrackEvent<'a>]) -> impl Iterator<Item = (u64, TrackEventKind<'a>)> {
    track.iter().scan(0, |tick: &mut u64, event| {
        *tick += u64::from(event.delta.as_int());
        Some((*tick, event.kind))
    })
}

/// A note struck and not yet ended: its channel and key, the tick it started on and its
/// velocity.
type Struck = (u4, u8, u64, u8);

/// The notes of one track of a file, each from its Note On to the Note Off, or the Note On with
/// no velocity, that ends it.
fn track_notes(track: &[TrackEvent], clock: &Clock) -> Vec<Note> {
    let mut struck: Vec<Struck> = Vec::new();
    let mut notes = Vec::new();
    for (tick, kind) in ticked(track) {
        let TrackEventKind::Midi { channel, message } = kind else {
            continue;
        };
        match message {
            MidiMessage::NoteOn { key, vel } if vel > 0 => {
                struck.push((channel, key.as_int(), tick, vel.as_int()));
            }
            MidiMessage::NoteOn { key, .. } | MidiMessage::NoteOff { key, .. } => {
                let ended = end(&mut struck, (channel, key.as_int()), tick);
                notes.extend(ended.map(|(pitch, start, end, velocity)| Note {
                    pitch,
                    start: clock.seconds(start),
                    end: clock.seconds(end),
                    velocity,
                }));
            }
            _ => {}
        }
    }
    notes
}

/// Ends the earliest note struck on `channel` with `key` at `tick`: its key, start and end ticks
/// and velocity, if one was struck.
fn end(
    struck: &mut Vec<Struck>,
    (channel, key): (u4, u8),
    tick: u64,
) -> Option<(u8, u64, u64, u8)> {
    let at = struck
        .iter()
        .position(|note| (note.0, note.1) == (channel, key))?;
    let (_, pitch, start, velocity) = struck.remove(at);
    Some((pitch, start, tick, velocity))
}

/// The note tracks `tracks` as a Standard MIDI File: a tempo track at 120 beats a minute, then a
/// track of each one's notes.
fn write_midi(tracks: &[&[Note]]) -> Vec<u8> {
    let timing = Timing::Metrical(u15::new(TICKS_PER_QUARTER));
    let mut smf = Smf::new(Header::new(Format::Parallel, timing));
    let tempo = TrackEventKind::Meta(MetaMessage::Tempo(u24::new(TEMPO)));
    smf.tracks.push(vec![event(0, tempo), end_of_track()]);
    smf.tracks
        .extend(tracks.iter().map(|notes| note_events(notes)));
    let mut bytes = Vec::new();
    let _ = smf.write(&mut bytes);
    bytes
}

/// The events of `notes` on channel 1, in time order with each Note Off before a Note On at the
/// same tick, then End of Track.
fn note_events(notes: &[Note]) -> Vec<TrackEvent<'static>> {
    let ticks = |seconds: f64| (seconds.max(0.0) * TICKS_PER_SECOND).round() as u64;
    let mut timed: Vec<(u64, MidiMessage)> = notes
        .iter()
        .flat_map(|note| {
            let key = u7::new(note.pitch);
            let on = MidiMessage::NoteOn {
                key,
                vel: u7::new(note.velocity.max(1)),
            };
            let off = MidiMessage::NoteOff {
                key,
                vel: u7::new(0),
            };
            [(ticks(note.start), on), (ticks(note.end), off)]
        })
        .collect();
    timed.sort_by_key(|(tick, message)| (*tick, matches!(message, MidiMessage::NoteOn { .. })));
    let mut last = 0;
    let mut events: Vec<TrackEvent> = Vec::new();
    for (tick, message) in timed {
        let midi = TrackEventKind::Midi {
            channel: u4::new(0),
            message,
        };
        events.push(event(tick - last, midi));
        last = tick;
    }
    events.push(end_of_track());
    events
}

/// The event `kind`, `delta` ticks after the one before it.
fn event(delta: u64, kind: TrackEventKind<'static>) -> TrackEvent<'static> {
    let delta = u28::new(
        u32::try_from(delta)
            .unwrap_or(u32::MAX)
            .min(u28::max_value().as_int()),
    );
    TrackEvent { delta, kind }
}

/// The event that ends a track.
fn end_of_track() -> TrackEvent<'static> {
    event(0, TrackEventKind::Meta(MetaMessage::EndOfTrack))
}
