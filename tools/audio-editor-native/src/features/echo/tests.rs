use super::{COMMANDS, ECHO};
use crate::model::project::{Clip, Track};
use crate::model::session::Session;
use crate::shared::json::Json;

/// A clip of the track "pulse" at 4 Hz: its start in seconds and its one channel.
fn clip(start: f64, samples: &[f32]) -> Clip {
    let channels = vec![samples.to_vec()];
    let name = "pulse".to_string();
    Clip::new(name, start, channels)
}

/// The clips, as start and samples, of a selected track at 4 Hz holding `clips` after Echo with
/// `delay` and `decay` has been applied from `from` to `to`.
fn echoed(
    clips: Vec<Clip>,
    (from, to): (f64, f64),
    delay: f64,
    decay: f64,
) -> Vec<(f64, Vec<f32>)> {
    let mut track = Track::empty("pulse", 4, 1);
    (track.clips, track.selected) = (clips, true);
    let mut session = Session::new(COMMANDS.to_vec(), None);
    session.project.tracks.push(track);
    let selection = &mut session.project.selection;
    (selection.start, selection.end) = (from, to);
    let args = [("delayTime", delay), ("decayFactor", decay)];
    let args = Json::object(args.map(|(arg, value)| (arg, Json::Number(value))));
    assert_eq!(session.run("effect.echo", &args), Ok(Json::Null));
    let step = session.project.history.steps.last();
    assert_eq!(step.map(|step| step.name.as_str()), Some("Echo"));
    let track = session.project.tracks.remove(0);
    let pair = |clip: Clip| (clip.start, clip.channels[0].clone());
    track.clips.into_iter().map(pair).collect()
}

#[test]
fn each_echo_is_the_one_before_times_the_decay_factor_and_the_length_stays() {
    let pulse = clip(0.0, &[1.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0]);
    let clips = echoed(vec![pulse], (0.0, 2.0), 0.5, 0.5);
    let echoes = vec![1.0, 0.0, 0.5, 0.0, 0.25, 0.0, 0.125, 0.0];
    assert_eq!(clips, [(0.0, echoes)]);
}

#[test]
fn echoes_cross_empty_time_into_later_clips_but_leave_audio_outside_the_selection() {
    let clips = vec![clip(0.0, &[1.0, 1.0]), clip(1.0, &[0.0, 0.0, 0.0])];
    let clips = echoed(clips, (0.25, 1.5), 1.0, 0.5);
    assert_eq!(clips, [(0.0, vec![1.0, 1.0]), (1.0, vec![0.0, 0.5, 0.0])]);
}

#[test]
fn the_dialog_opens_with_a_one_second_delay_and_a_decay_factor_of_a_half() {
    let defaults = ECHO.defaults();
    assert_eq!(defaults.get("delayTime"), Some(&Json::Number(1.0)));
    assert_eq!(defaults.get("decayFactor"), Some(&Json::Number(0.5)));
    let labels: Vec<&str> = ECHO.fields.iter().map(|field| field.label).collect();
    assert_eq!(labels, ["Delay time (seconds)", "Decay factor"]);
    assert!(ECHO.fields.iter().all(|field| !field.slider));
    assert_eq!(ECHO.group, "Delay and Reverb");
}
