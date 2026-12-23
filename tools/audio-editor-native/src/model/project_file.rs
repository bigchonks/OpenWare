//! The project file Save Project writes and Open reads, named with .audioproj: a line naming the
//! format, a line of JSON describing the tracks with their clips or labels, and then the samples of
//! every clip as 32-bit floats, little-endian, one channel after another in the order the JSON
//! lists.

use crate::model::clip::Stretch;
use crate::model::project::{Clip, Project, Track};
use crate::model::sample_format::{FLOAT32, SampleFormat};
use crate::model::spectrogram::{TrackView, changed_settings};
use crate::model::{history::History, label::Label, mixing::Mix, note::Note};
use crate::shared::json::Json::{self, Bool, Number};
use openware_native::files;

/// The first line of every project file.
const FORMAT: &[u8] = b"audioproj 1\n";

impl Project {
    /// What the project is called: its file's name, else its first track's, else untitled.
    pub fn title(&self) -> &str {
        let first = self.tracks.first();
        let track = first.map_or("untitled", |track| track.name.as_str());
        Some(self.name.as_str())
            .filter(|name| !name.is_empty())
            .unwrap_or(track)
    }

    /// The project file holding the project as it is now.
    pub fn to_file(&self) -> Vec<u8> {
        let tracks = ("tracks", self.tracks.iter().map(describe).collect());
        let tags = ("tags", self.tags.to_json());
        let header = Json::object([("rate", Number(self.rate.into())), tracks, tags]);
        let mut bytes = [FORMAT, header.to_string().as_bytes(), b"\n"].concat();
        let clips = self.tracks.iter().flat_map(|track| &track.clips);
        for sample in clips.flat_map(|clip| &clip.channels).flatten() {
            bytes.extend(sample.to_le_bytes());
        }
        bytes
    }

    /// Saves the project file to `path` as Save Project does, named `name` or else after the
    /// project, which then takes the file's name and path; resolves with the file's name.
    pub fn save_file(&mut self, path: &str, name: Option<&str>) -> Result<Json, String> {
        let name = name.map_or_else(|| format!("{}.audioproj", self.title()), str::to_string);
        let written = files::write(path, &self.to_file());
        written.map_err(|error| format!("{path} cannot be written: {error}"))?;
        self.name = name.trim_end_matches(".audioproj").to_string();
        (self.path, self.modified) = (Some(path.to_string()), false);
        Ok(name.as_str().into())
    }

    /// The project a project file holds, as it was saved, with nothing modified since; None for
    /// a file of another kind or one cut short.
    pub fn from_file(bytes: &[u8]) -> Option<Project> {
        let rest = bytes.strip_prefix(FORMAT)?;
        let (line, samples) = rest.split_at(rest.iter().position(|&byte| byte == b'\n')?);
        let header = Json::parse(std::str::from_utf8(line).ok()?).ok()?;
        let samples = samples[1..].as_chunks::<4>().0;
        let mut samples = samples.iter().map(|bytes| f32::from_le_bytes(*bytes));
        let mut project = Project::default();
        for track in header.get("tracks")?.as_array() {
            project.add_track(read_track(track, &mut samples)?);
        }
        project.rate = header.get("rate")?.as_index()? as u32;
        project.tags.set(header.get("tags").unwrap_or(&Json::Null));
        project.history = History::starting_with(&project.tracks);
        project.modified = false;
        Some(project)
    }
}

/// What the JSON line says of a track and its clips, or its labels.
fn describe(track: &Track) -> Json {
    let clip = |clip: &Clip| {
        let frames = ("frames", Number(clip.frames() as f64));
        Json::object([
            ("name", clip.name.as_str().into()),
            ("start", Number(clip.start)),
            frames,
            ("envelope", pairs(&clip.envelope)),
            ("pitch", Number(clip.stretch.pitch)),
            ("speed", Number(clip.stretch.speed)),
            ("voice", Bool(clip.stretch.voice)),
        ])
    };
    let members = [
        ("name", track.name.as_str().into()),
        ("rate", Number(track.rate.into())),
        ("channels", Number(track.channels as f64)),
        ("format", track.format.id.into()),
        ("color", Number(track.color as f64)),
        ("height", Number(track.height)),
        ("collapsed", Bool(track.collapsed)),
        ("mix", Json::object(track.mix.members())),
        ("clips", track.clips.iter().map(clip).collect()),
    ];
    let members = members.into_iter().chain(track.view_members());
    let labels = track
        .labels
        .as_ref()
        .map(|labels| labels.iter().map(Label::to_json));
    let labels = labels.map(|labels| ("labels", labels.collect()));
    let speed = track.speed.as_ref().map(|points| ("speed", pairs(points)));
    let notes = track
        .notes
        .as_ref()
        .map(|notes| notes.iter().map(Note::to_json));
    let notes = notes.map(|notes| ("notes", notes.collect()));
    Json::object(members.chain(labels).chain(speed).chain(notes))
}

/// Points as a JSON line list of [time, value].
fn pairs(points: &[(f64, f64)]) -> Json {
    let pair = |&(at, value): &(f64, f64)| Json::Array(vec![Number(at), Number(value)]);
    points.iter().map(pair).collect()
}

/// The JSON line's points, or None if one is unreadable.
fn read_pairs(json: &Json) -> Option<Vec<(f64, f64)>> {
    let pair = |pair: &Json| match pair.as_array() {
        [at, value] => Some((at.as_f64()?, value.as_f64()?)),
        _ => None,
    };
    json.as_array().iter().map(pair).collect()
}

/// The track the JSON line describes, taking its clips' samples from `samples`.
fn read_track(json: &Json, samples: &mut impl Iterator<Item = f32>) -> Option<Track> {
    let field = |name: &str| json.get(name);
    let channels = field("channels")?.as_index()?;
    let clips = field("clips")?.as_array().iter();
    let clips = clips.map(|clip| read_clip(clip, channels, samples));
    let format = field("format").and_then(Json::as_str);
    let labels = match field("labels") {
        Some(labels) => Some(read_labels(labels)?),
        None => None,
    };
    let track = Track::new(
        field("name")?.as_str()?,
        field("rate")?.as_index()? as u32,
        vec![],
    );
    Some(Track {
        channels,
        format: format.and_then(SampleFormat::find).unwrap_or(FLOAT32),
        color: field("color").and_then(Json::as_index).unwrap_or(0).min(3),
        clips: clips.collect::<Option<_>>()?,
        height: field("height")?.as_f64()?,
        collapsed: field("collapsed") == Some(&Bool(true)),
        mix: field("mix").map_or_else(Mix::default, Mix::read),
        labels,
        speed: field("speed").and_then(read_pairs),
        notes: field("notes").and_then(read_notes),
        view: field("view")
            .and_then(Json::as_str)
            .and_then(TrackView::named)
            .unwrap_or_default(),
        spectrogram: read_spectrogram(field("spectrogram"), &track.spectrogram),
        ..track
    })
}

/// The spectrogram settings the JSON line gives, else `defaults`: those of a file saved before
/// tracks had them.
fn read_spectrogram(json: Option<&Json>, defaults: &Json) -> Json {
    let read = json.map(|json| changed_settings(defaults, json));
    read.and_then(Result::ok)
        .unwrap_or_else(|| defaults.clone())
}

/// The notes the JSON line lists, or None when one cannot be read.
fn read_notes(json: &Json) -> Option<Vec<Note>> {
    json.as_array().iter().map(Note::read).collect()
}

/// The labels the JSON line lists, or None when one cannot be read.
fn read_labels(json: &Json) -> Option<Vec<Label>> {
    json.as_array().iter().map(Label::read).collect()
}

/// The pitch and speed of the clip the JSON line describes: unchanged when a file from before
/// them leaves them out, None when they cannot be read.
fn read_stretch(json: &Json) -> Option<Stretch> {
    let kept = Stretch::default();
    let number = |key, kept| json.get(key).map_or(Some(kept), Json::as_f64);
    let voice = match json.get("voice") {
        None => Some(kept.voice),
        Some(Bool(on)) => Some(*on),
        Some(_) => None,
    };
    Some(Stretch {
        pitch: number("pitch", kept.pitch)?,
        speed: number("speed", kept.speed).filter(|speed| *speed > 0.0)?,
        voice: voice?,
    })
}

/// The clip the JSON line describes, with its `channels` taken from `samples`.
fn read_clip(
    json: &Json,
    channels: usize,
    samples: &mut impl Iterator<Item = f32>,
) -> Option<Clip> {
    let frames = json.get("frames")?.as_index()?;
    let read = |_| samples.by_ref().take(frames).collect::<Vec<f32>>();
    let audio: Vec<Vec<f32>> = (0..channels).map(read).collect();
    let name = json.get("name")?.as_str()?.to_string();
    let envelope = json.get("envelope").map_or(Some(vec![]), read_pairs)?;
    let stretch = read_stretch(json)?;
    let clip = Clip::new(name, json.get("start")?.as_f64()?, audio);
    Some(Clip {
        envelope,
        stretch,
        ..clip
    })
    .filter(|clip| clip.channels.iter().all(|channel| channel.len() == frames))
}
