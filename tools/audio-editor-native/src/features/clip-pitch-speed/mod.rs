//! Changing a clip's pitch and speed, and rendering the change (audio.clip-pitch-speed): its
//! commands, the Pitch and Speed dialog and the clip's Clip pitch and Clip speed buttons.
//!
//! A clip's audio always holds what it plays: a change stretches the audio it holds from the
//! clip's pitch and speed to the new ones, and the clip keeps them to show and to reset.

mod dialog;
#[cfg(test)]
mod tests;

pub use dialog::{begin_dialog, change_buttons, dialog_open, pitch_speed_dialog};

use crate::model::clip::{Hidden, Stretch};
use crate::model::project::{Clip, Project, Track};
use crate::model::session::Command;
use crate::shared::json::Json;
use crate::shared::time_stretch::{Grain, reshaped};

pub const COMMANDS: [Command; 4] = [
    Command::new("clip.pitch-speed", pitch_speed),
    Command::new("clip.pitch-up", pitch_up),
    Command::new("clip.pitch-down", pitch_down),
    Command::new("clip.render-pitch-speed", render),
];

/// The values each setting may take, lowest and highest.
const SEMITONES: (f64, f64) = (-12.0, 12.0);
const CENTS: (f64, f64) = (-100.0, 100.0);
const SPEED: (f64, f64) = (10.0, 1000.0);

/// How far past the next clip's start a slowed clip may reach, in seconds, which rounding to a
/// whole frame may need.
const ROOM_TOLERANCE: f64 = 1e-6;

/// The whole semitones of a change of `pitch`.
pub fn semitones_of(pitch: f64) -> f64 {
    // Adding zero turns the -0 of a change of less than a semitone down into 0.
    pitch.trunc() + 0.0
}

/// The cents of a change of `pitch` beyond its whole semitones.
pub fn cents_of(pitch: f64) -> f64 {
    ((pitch - semitones_of(pitch)) * 100.0).round()
}

/// The setting `key` of `args` when it lies from `low` to `high`, or `kept` when `args` leaves
/// it out.
fn setting(args: &Json, key: &str, (low, high): (f64, f64), kept: f64) -> Result<f64, String> {
    let Some(value) = args.get(key).filter(|value| **value != Json::Null) else {
        return Ok(kept);
    };
    let inside = value.as_f64().filter(|value| (low..=high).contains(value));
    inside.ok_or_else(|| format!("Choose {key} from {low} to {high}."))
}

/// Whether `args` asks to stretch the audio in the way suited to speech, or `kept` when it
/// leaves it out.
fn voice_setting(args: &Json, kept: bool) -> Result<bool, String> {
    match args.get("optimizeForVoice") {
        None | Some(Json::Null) => Ok(kept),
        Some(Json::Bool(on)) => Ok(*on),
        Some(_) => Err("Optimize for voice is either on or off.".to_string()),
    }
}

/// The pitch, speed and way of stretching `args` asks for a clip at `kept`, keeping what it
/// leaves out.
fn wanted(kept: Stretch, args: &Json) -> Result<Stretch, String> {
    let semitones = setting(args, "semitones", SEMITONES, semitones_of(kept.pitch))?;
    let cents = setting(args, "cents", CENTS, cents_of(kept.pitch))?;
    let speed = setting(args, "speed", SPEED, kept.speed)?;
    let voice = voice_setting(args, kept.voice)?;
    let pitch = ((semitones + cents / 100.0) * 100.0).round() / 100.0;
    Ok(Stretch {
        pitch,
        speed,
        voice,
    })
}

/// How many frames `clip` lasts once it plays at the speed of `to`.
fn length_at(clip: &Clip, to: Stretch) -> usize {
    let frames = clip.frames() as f64 * clip.stretch.speed / to.speed;
    frames.round().max(1.0) as usize
}

/// Whether the clip at `at` on `track` fits before the next clip once it plays at the speed of
/// `to`.
fn has_room(track: &Track, at: usize, to: Stretch) -> bool {
    let clip = &track.clips[at];
    let end = clip.start + length_at(clip, to) as f64 / track.rate();
    let next = track
        .clips
        .get(at + 1)
        .map_or(f64::INFINITY, |next| next.start);
    end <= next + ROOM_TOLERANCE
}

/// The frames to stretch in for `to`: shorter ones for speech.
fn grain(to: Stretch) -> Grain {
    match to.voice {
        true => Grain::voice(),
        false => Grain::music(false),
    }
}

/// Sets `clip`'s pitch and speed to `to`, stretching the audio it holds from its own pitch and
/// speed to them, its start kept. The audio hidden beyond its edges no longer lines up, so it is
/// dropped, and its envelope keeps its shape along the clip.
fn restretch(clip: &mut Clip, to: Stretch) {
    let length = length_at(clip, to);
    let factor = 2f64.powf((to.pitch - clip.stretch.pitch) / 12.0);
    if length != clip.frames() || factor != 1.0 {
        let along = length as f64 / clip.frames().max(1) as f64;
        clip.channels = reshaped(&clip.channels, (length, factor), grain(to));
        clip.hidden = Hidden::default();
        clip.envelope.iter_mut().for_each(|(at, _)| *at *= along);
    }
    clip.stretch = to;
}

/// Why a command of the feature cannot run without a clip to change.
const NO_CLIP: &str = "Select a clip to change its pitch and speed.";

/// The clip `args` names by its track and index, else the first the selection is in.
fn target(project: &Project, args: &Json) -> Result<(usize, usize), String> {
    let named = project.named_clip(args)?;
    let first = || project.selected_clips().first().copied();
    let found = named.or_else(first);
    found.ok_or_else(|| NO_CLIP.to_string())
}

/// Sets the pitch and speed of the clip `args` names, or the first the selection is in, as the
/// Pitch and Speed dialog does while its values are typed. A slower clip has to fit before the
/// next one.
fn pitch_speed(project: &mut Project, args: &Json) -> Result<Json, String> {
    let (track, at) = target(project, args)?;
    let kept = project.clip((track, at)).stretch;
    let to = wanted(kept, args)?;
    if to == kept {
        return Ok(Json::Null);
    }
    if !has_room(&project.tracks[track], at, to) {
        return Err("There is not enough room before the next clip to slow this clip down.".into());
    }
    restretch(&mut project.tracks[track].clips[at], to);
    let description = format!(
        "Set the clip's pitch to {} and its speed to {}%",
        to.pitch, to.speed
    );
    project.push_step("Pitch and Speed", description);
    Ok(Json::Null)
}

/// Raises the selected clips by one semitone.
fn pitch_up(project: &mut Project, _: &Json) -> Result<Json, String> {
    shift(
        project,
        1.0,
        ("Pitch Up", "Raised the clip pitch by a semitone"),
    )
}

/// Lowers the selected clips by one semitone.
fn pitch_down(project: &mut Project, _: &Json) -> Result<Json, String> {
    shift(
        project,
        -1.0,
        ("Pitch Down", "Lowered the clip pitch by a semitone"),
    )
}

/// Moves the pitch of the selected clips `by` semitones as one step of the history of `name`
/// and `description`; a clip it would take beyond 12 semitones stays as it is.
fn shift(
    project: &mut Project,
    by: f64,
    (name, description): (&str, &str),
) -> Result<Json, String> {
    let clips = project.selected_clips();
    if clips.is_empty() {
        return Err(NO_CLIP.to_string());
    }
    for (track, at) in clips {
        let clip = &mut project.tracks[track].clips[at];
        let to = Stretch {
            pitch: clip.stretch.pitch + by,
            ..clip.stretch
        };
        if semitones_of(to.pitch).abs() <= SEMITONES.1 {
            restretch(clip, to);
        }
    }
    project.push_step(name, description.to_string());
    Ok(Json::Null)
}

/// Resets the pitch and speed of the selected clips that have one; their audio holds the change
/// already, so it stays as it sounds.
fn render(project: &mut Project, _: &Json) -> Result<Json, String> {
    if !project.selected_stretched() {
        return Err("No selected clip has its pitch or speed changed.".to_string());
    }
    for (track, at) in project.selected_clips() {
        project.tracks[track].clips[at].stretch = Stretch::default();
    }
    let description = "Rendered the clip's pitch and speed".to_string();
    project.push_step("Render Pitch and Speed", description);
    Ok(Json::Null)
}
