//! A setting of an effect's dialog, the control it has there, and reading and changing the values
//! of settings.

use crate::shared::json::Json;
pub use crate::shared::json::{checked, number, set};

/// The options of a combobox or of radio buttons, each the text it shows and the value its arg
/// takes, as text.
pub type Choices = &'static [(&'static str, &'static str)];

/// The longest time a field takes, in seconds: an hour, the longest sound a generator makes.
pub const LONGEST_TIME: f64 = 3600.0;

/// The control a setting has in its effect's dialog.
#[derive(Clone, Copy, Debug)]
pub enum Kind {
    /// A spinbutton from the lowest value to the highest.
    Number(f64, f64),
    /// A checkbox.
    Switch,
    /// A combobox of (text, arg value) options; numeric or bool-like values become those.
    Choice(Choices),
    /// Radio buttons of options, as Choice has them.
    Radio(Choices),
    /// A textbox of seconds shown as hh:mm:ss.mmm, such as Duration.
    Time,
    /// A textbox of text, holding the text given until the selection or a preset sets it.
    Text(&'static str),
    /// A vertical slider per key of an object of dB gains, each from the lowest to the highest.
    Bands(&'static [&'static str], (f64, f64)),
    /// A drawn curve of {frequency (Hz), gain (dB)} points.
    Curve,
}

/// A setting of an effect's dialog.
#[derive(Clone, Copy, Debug)]
pub struct Field {
    /// Its arg name: its label in camelCase without the unit, such as amplification.
    pub arg: &'static str,
    /// Its label, which names its control, such as Amplification (dB).
    pub label: &'static str,
    pub kind: Kind,
    /// Value until the selection or a preset sets it; 1 = checked, an option = its index.
    pub default: f64,
    /// True when a slider of the same name sits beside its spinbutton.
    pub slider: bool,
    /// True when it only follows other fields, so presets and Repeat Last Effect leave it out.
    pub follows: bool,
    /// True when it takes only whole numbers, such as a count.
    pub whole: bool,
}

impl Field {
    /// A spinbutton from `low` to `high` that starts at `default`, with a slider beside it.
    pub const fn number(arg: &'static str, label: &'static str, range: (f64, f64)) -> Field {
        let (kind, default) = (Kind::Number(range.0, range.1), 0.0);
        let (slider, follows, whole) = (true, false, false);
        Field {
            arg,
            label,
            kind,
            default,
            slider,
            follows,
            whole,
        }
    }

    /// A checkbox, unchecked until the selection or a preset checks it.
    pub const fn switch(arg: &'static str, label: &'static str) -> Field {
        let number = Field::number(arg, label, (0.0, 1.0));
        let (kind, slider) = (Kind::Switch, false);
        Field {
            kind,
            slider,
            ..number
        }
    }

    /// A combobox of `options`, each the text it shows and the value its arg takes, showing the
    /// first until the selection or a preset chooses another.
    pub const fn choice(arg: &'static str, label: &'static str, options: Choices) -> Field {
        let kind = Kind::Choice(options);
        Field {
            kind,
            ..Field::switch(arg, label)
        }
    }

    /// Radio buttons of `options`, as a combobox has them, choosing the first until the selection
    /// or a preset chooses another.
    pub const fn radio(arg: &'static str, label: &'static str, options: Choices) -> Field {
        let kind = Kind::Radio(options);
        Field {
            kind,
            ..Field::switch(arg, label)
        }
    }

    /// A textbox of a length of time in seconds, shown as hh:mm:ss.mmm.
    pub const fn time(arg: &'static str, label: &'static str) -> Field {
        let kind = Kind::Time;
        Field {
            kind,
            ..Field::switch(arg, label)
        }
    }

    /// A textbox of text, holding `text` until the selection or a preset sets it.
    pub const fn text(arg: &'static str, label: &'static str, text: &'static str) -> Field {
        let kind = Kind::Text(text);
        Field {
            kind,
            ..Field::switch(arg, label)
        }
    }

    /// The same field starting at `default`; for a checkbox, 1 is checked, and for a combobox, it
    /// is the index of the option.
    pub const fn at(self, default: f64) -> Field {
        Field { default, ..self }
    }

    /// The same field without a slider beside its spinbutton.
    pub const fn plain(self) -> Field {
        let slider = false;
        Field { slider, ..self }
    }

    /// The same field without a slider, following other fields.
    pub const fn following(self) -> Field {
        let follows = true;
        Field {
            follows,
            ..self.plain()
        }
    }

    /// The same field taking only whole numbers: what is typed rounds to the nearest.
    pub const fn whole(self) -> Field {
        let whole = true;
        Field { whole, ..self }
    }

    /// Why the field cannot take `value`, if it cannot: a number outside its range, or a time
    /// below 0 s or above LONGEST_TIME. A value of another kind is left out, as accepts does.
    pub fn refusal(&self, value: &Json) -> Option<String> {
        let (low, high) = match self.kind {
            Kind::Number(low, high) => (low, high),
            Kind::Time => (0.0, LONGEST_TIME),
            _ => return None,
        };
        let number = value.as_f64()?;
        let outside = !(low..=high).contains(&number);
        let label = self.label;
        outside.then(|| format!("{label} cannot be {value}: it goes from {low} to {high}."))
    }

    /// The value typing `value` into the field gives, kept to its range; None when it is not one.
    pub fn accepts(&self, value: &Json) -> Option<Json> {
        match (self.kind, value) {
            (Kind::Number(low, high), Json::Number(number)) => {
                let number = if self.whole { number.round() } else { *number };
                Some(Json::Number(number.clamp(low, high)))
            }
            (Kind::Switch, Json::Bool(_)) | (Kind::Curve, Json::Array(_)) => Some(value.clone()),
            (Kind::Time, Json::Number(seconds)) => Some(Json::Number(seconds.max(0.0))),
            (Kind::Text(_), Json::String(_)) => Some(value.clone()),
            (Kind::Bands(_, range), Json::Object(_)) => Some(value.clamped(range)),
            (Kind::Choice(_) | Kind::Radio(_), _) => {
                self.option_index(value).map(|index| self.option(index))
            }
            _ => None,
        }
    }

    /// Its value until the selection or a preset sets it, as the dialog shows it.
    pub fn default_value(&self) -> Json {
        match self.kind {
            Kind::Number(..) | Kind::Time => Json::Number(self.default),
            Kind::Switch => Json::Bool(self.default != 0.0),
            Kind::Choice(_) | Kind::Radio(_) => self.option(self.default as usize),
            Kind::Text(text) => Json::from(text),
            Kind::Curve => Json::Array(Vec::new()),
            Kind::Bands(bands, _) => {
                Json::object(bands.iter().map(|band| (*band, Json::Number(0.0))))
            }
        }
    }

    /// The options of a combobox or of radio buttons, or none.
    fn options(&self) -> Choices {
        match self.kind {
            Kind::Choice(options) | Kind::Radio(options) => options,
            _ => &[],
        }
    }

    /// The value the option at `index` gives its arg, or null when it has none.
    pub fn option(&self, index: usize) -> Json {
        self.options().get(index).map_or(Json::Null, |(_, value)| {
            let number = value.parse().map(Json::Number);
            let truth = || value.parse().map(Json::Bool);
            number
                .or_else(|_| truth())
                .unwrap_or_else(|_| Json::from(*value))
        })
    }

    /// The index of the option that gives its arg `value`, if one does.
    pub fn option_index(&self, value: &Json) -> Option<usize> {
        let options = self.options();
        let given =
            |index: usize| self.option(index) == *value || value.as_str() == Some(options[index].1);
        (0..options.len()).find(|index| given(*index))
    }
}
