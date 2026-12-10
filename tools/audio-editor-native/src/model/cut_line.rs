//! Cut lines: the audio Cut removed while Enable cut lines is checked, kept where it was so that
//! it can be put back (audio.cut-lines).

use crate::model::project::Track;
use crate::shared::json::Json;

/// Audio a cut removed from a track, kept behind a line where the cut closed up.
#[derive(Clone, Debug, PartialEq)]
pub struct CutLine {
    /// Where the line is on the track's timeline, in seconds.
    pub at: f64,
    /// The audio removed, at the time it had before the cut.
    pub piece: Track,
    /// The time the audio removed spanned before the cut.
    pub span: (f64, f64),
}

impl CutLine {
    /// How long the audio it holds is, in seconds.
    fn length(&self) -> f64 {
        self.span.1 - self.span.0
    }
}

impl Track {
    /// Leaves a cut line at `start` holding `piece`, the audio from `start` to `end` that a cut
    /// just removed: the lines after the cut move up with the audio, and those inside it go.
    pub fn leave_cut_line(&mut self, piece: Track, (start, end): (f64, f64)) {
        self.cut_lines
            .retain(|line| line.at <= start || line.at >= end);
        for line in &mut self.cut_lines {
            if line.at >= end {
                line.at -= end - start;
            }
        }
        let piece = Track {
            cut_lines: Vec::new(),
            ..piece
        };
        let span = (start, end);
        let line = CutLine {
            at: start,
            piece,
            span,
        };
        let place = self.cut_lines.partition_point(|other| other.at <= start);
        self.cut_lines.insert(place, line);
    }

    /// Puts back the audio the cut line at `index` holds where it was removed, moving the audio
    /// and the lines after it right, and removes the line.
    pub fn restore_cut_line(&mut self, index: usize) {
        let line = self.cut_lines.remove(index);
        self.insert(line.at, &line.piece, line.span);
        for other in &mut self.cut_lines {
            if other.at > line.at {
                other.at += line.length();
            }
        }
    }

    /// Where the track's cut lines are, in time order, as the session's state gives them.
    pub fn cut_line_times(&self) -> Json {
        let times = self.cut_lines.iter().map(|line| Json::Number(line.at));
        times.collect()
    }
}
