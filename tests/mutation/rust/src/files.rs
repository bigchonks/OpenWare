//! The files of a native tool that its headless session runs: the modules of its library on this
//! system, without its tests and without the window in src/app.

use std::error::Error;
use std::fs::read_to_string;
use std::path::{Path, PathBuf};
use syn::punctuated::Punctuated;
use syn::{Attribute, Expr, ExprLit, File, Item, Lit, Meta, Token};

pub struct Source {
    pub path: PathBuf,
    pub source: String,
    pub syntax: File,
}

pub fn of_session(tool: &Path) -> Result<Vec<Source>, Box<dyn Error>> {
    let src = tool.join("src");
    let mut found = Vec::new();
    let mut waiting = vec![src.join("lib.rs")];
    while let Some(path) = waiting.pop() {
        if path.starts_with(src.join("app")) {
            continue;
        }
        let read = || -> Result<(String, File), Box<dyn Error>> {
            let source = read_to_string(&path)?;
            let syntax = syn::parse_file(&source)?;
            Ok((source, syntax))
        };
        let (source, syntax) = read().map_err(|error| format!("{}: {error}", path.display()))?;
        let folder = path.parent().unwrap_or(&src);
        waiting.extend(modules(&syntax.items, folder, &own_folder(&path)));
        found.push(Source {
            path,
            source,
            syntax,
        });
    }
    found.sort_by(|a, b| a.path.cmp(&b.path));
    Ok(found)
}

/// The folder the modules a file declares are in.
fn own_folder(path: &Path) -> PathBuf {
    let is_root = ["lib.rs", "mod.rs"].iter().any(|name| path.ends_with(name));
    if is_root {
        path.with_file_name("")
    } else {
        path.with_extension("")
    }
}

/// The files of the modules `items` declares. A module's own path attribute starts from `beside`,
/// and its name from `inside`, which are the same within a module that has its items in place.
fn modules(items: &[Item], beside: &Path, inside: &Path) -> Vec<PathBuf> {
    let mut files = Vec::new();
    for item in items {
        let Item::Mod(module) = item else { continue };
        if !compiled(&module.attrs) {
            continue;
        }
        let name = inside.join(module.ident.to_string());
        if let Some((_, items)) = &module.content {
            files.extend(modules(items, &name, &name));
        } else if let Some(path) = module.attrs.iter().find_map(path_of) {
            files.push(beside.join(path));
        } else if name.with_extension("rs").exists() {
            files.push(name.with_extension("rs"));
        } else {
            files.push(name.join("mod.rs"));
        }
    }
    files
}

fn path_of(attribute: &Attribute) -> Option<String> {
    match &attribute.meta {
        Meta::NameValue(meta) if meta.path.is_ident("path") => text_of(&meta.value),
        _ => None,
    }
}

fn text_of(value: &Expr) -> Option<String> {
    match value {
        Expr::Lit(ExprLit {
            lit: Lit::Str(text),
            ..
        }) => Some(text.value()),
        _ => None,
    }
}

/// Whether an item with these attributes is in a build of the headless binary on this system.
pub fn compiled(attributes: &[Attribute]) -> bool {
    let conditions = attributes.iter().filter(|each| each.path().is_ident("cfg"));
    conditions
        .flat_map(Attribute::parse_args)
        .all(|condition: Meta| holds(&condition))
}

/// Whether a condition of `cfg` holds. One this program does not know does not.
fn holds(condition: &Meta) -> bool {
    match condition {
        Meta::Path(name) => {
            name.is_ident(std::env::consts::FAMILY) || name.is_ident("debug_assertions")
        }
        Meta::NameValue(given) => {
            let value = text_of(&given.value).unwrap_or_default();
            (given.path.is_ident("target_os") && value == std::env::consts::OS)
                || (given.path.is_ident("target_arch") && value == std::env::consts::ARCH)
        }
        Meta::List(list) => {
            let parts = list.parse_args_with(Punctuated::<Meta, Token![,]>::parse_terminated);
            let mut parts = parts.iter().flatten();
            if list.path.is_ident("not") {
                !parts.any(holds)
            } else if list.path.is_ident("any") {
                parts.any(holds)
            } else {
                list.path.is_ident("all") && parts.all(holds)
            }
        }
    }
}
