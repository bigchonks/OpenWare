//! The small bugs of one Rust file, of the same kinds as ../mutate.ts makes of TypeScript, with the
//! few that only Rust has. Each is text to put in place of a part of the source. Whether the result
//! compiles is for the compiler to say, as it alone knows the types: ../native.ts leaves out the
//! bugs that do not.

use crate::files::compiled;
use proc_macro2::TokenStream;
use quote::quote;
use std::collections::HashSet;
use std::ops::Range;
use syn::spanned::Spanned;
use syn::visit::{self, Visit};
use syn::{
    AngleBracketedGenericArguments, Arm, Attribute, BinOp, Block, Expr, ExprBinary, ExprCall,
    ExprClosure, ExprMethodCall, ExprRepeat, File, GenericArgument, ImplItemConst, ImplItemFn,
    ItemConst, ItemEnum, ItemFn, ItemImpl, ItemMod, ItemStatic, Lit, Macro, Pat, Path,
    PathArguments, ReturnType, Signature, Stmt, TraitItemConst, TraitItemFn, Type, UnOp, UseTree,
    parse2,
};

pub struct Bug {
    pub kind: &'static str,
    pub line: usize,
    pub column: usize,
    /// The bytes of the source it replaces.
    pub range: Range<usize>,
    pub text: String,
}

/// Every small bug of a file, in the order of the source, a bug around another one first.
pub fn of(source: &str, file: &File) -> Vec<Bug> {
    let mut finder = Finder {
        source,
        window: window_names(file),
        returns: None,
        bugs: Vec::new(),
    };
    finder.visit_file(file);
    finder
        .bugs
        .sort_by_key(|bug| (bug.range.start, usize::MAX - bug.range.end));
    finder.bugs
}

struct Finder<'a> {
    source: &'a str,
    /// The names of the interface toolkit's types in this file. A function that takes or gives one
    /// draws the window.
    window: HashSet<String>,
    /// What the function being read gives when it gives nothing, where that is known.
    returns: Option<String>,
    bugs: Vec<Bug>,
}

impl Finder<'_> {
    fn text(&self, node: &impl Spanned) -> &str {
        &self.source[node.span().byte_range()]
    }

    fn add(&mut self, kind: &'static str, target: &impl Spanned, text: impl Into<String>) {
        let span = target.span();
        let (at, range, text) = (span.start(), span.byte_range(), text.into());
        self.bugs.push(Bug {
            kind,
            line: at.line,
            column: at.column + 1,
            range,
            text,
        });
    }

    fn operators(&mut self, node: &ExprBinary) {
        for (kind, operator) in swaps(&node.op) {
            let [left, given, right] =
                [node.left.span(), node.op.span(), node.right.span()].map(|span| span.byte_range());
            // `a as usize < b` would start a type's arguments.
            let (open, close) = if operator == "<" {
                ("(", ")")
            } else {
                ("", "")
            };
            let text = [
                open,
                &self.source[left.clone()],
                close,
                &self.source[left.end..given.start],
                operator,
                &self.source[given.end..right.start],
                &self.source[right],
            ];
            self.add(kind, node, text.concat());
        }
    }

    /// `a || b` with `&&`, or the reverse. A part that is itself an `||` needs brackets beside `&&`.
    fn logic(&mut self, node: &ExprBinary) {
        let is_or = matches!(node.op, BinOp::Or(_));
        if !is_or && !matches!(node.op, BinOp::And(_)) || binds(&node.left) || binds(&node.right) {
            return;
        }
        let part = |side: &Expr| match side {
            Expr::Binary(inner) if is_or && matches!(inner.op, BinOp::Or(_)) => {
                format!("({})", self.text(side))
            }
            _ => self.text(side).to_owned(),
        };
        let operator = if is_or { "&&" } else { "||" };
        let text = format!("{} {operator} {}", part(&node.left), part(&node.right));
        self.add("and and or swapped", node, text);
    }

    /// A condition that always holds or never does. A loop is only given the second: the first would never end.
    fn condition(&mut self, target: &Expr, is_loop: bool) {
        if binds(target) || is_boolean(target) {
            return;
        }
        if !is_loop {
            self.add("condition always holds", target, "true");
        }
        self.add("condition never holds", target, "false");
    }

    fn method(&mut self, node: &ExprMethodCall) {
        let arguments: Vec<&Expr> = node.args.iter().collect();
        let name = node.method.to_string();
        let otherwise = match (name.as_str(), arguments.as_slice()) {
            ("unwrap_or", [value]) | ("map_or", [value, _]) => self.text(value),
            ("unwrap_or_else", [Expr::Closure(make)])
            | ("map_or_else", [Expr::Closure(make), _])
                if make.inputs.is_empty() =>
            {
                self.text(&make.body)
            }
            ("unwrap_or_default", []) => "Default::default()",
            ("min" | "max", [_]) | ("clamp", [_, _]) => {
                let unlimited = self.text(&node.receiver).to_owned();
                return self.add("limit dropped", node, unlimited);
            }
            _ => return,
        };
        let otherwise = otherwise.to_owned();
        self.add("fallback always used", node, otherwise);
    }

    /// A number, with its `sign`: `-128_i8` is one, as 128 alone does not fit its type.
    fn number(&mut self, node: &Expr, sign: &str, literal: &Lit) {
        let next = match literal {
            Lit::Int(number) => {
                let value = number
                    .base10_parse::<u64>()
                    .ok()
                    .and_then(|value| value.checked_add(1));
                value.map(|value| format!("{sign}{value}{}", number.suffix()))
            }
            Lit::Float(number) => number.base10_parse::<f64>().ok().and_then(|value| {
                let next = value + 1.0;
                (next != value).then(|| format!("{sign}{next:?}{}", number.suffix()))
            }),
            _ => None,
        };
        if let Some(next) = next {
            self.add("number off by one", node, next);
        }
    }

    /// A returned value that is nothing instead. Problems, true, false and nothing itself are not tried.
    fn returned(&mut self, value: &Expr) {
        let Some(nothing) = self.returns.clone() else {
            return;
        };
        let given = self.text(value);
        let is_nothing = ["None", "()", "Vec::new()", "String::new()", "0", "0.0"].contains(&given);
        let is_problem = matches!(value, Expr::Call(call) if ends_in(&call.func, &["Err"]));
        if !is_nothing && !is_problem && !is_boolean(value) && given != nothing {
            self.add("returned value dropped", value, nothing);
        }
    }

    /// An assignment that is a value, as in a closure without a block.
    fn assignment(&mut self, value: &Expr) {
        if assigns(value) {
            self.add("statement skipped", value, "()");
        }
    }

    fn function(&mut self, attributes: &[Attribute], signature: &Signature, block: &Block) {
        let mut names = Names {
            wanted: &self.window,
            found: false,
        };
        names.visit_signature(signature);
        // A constant function may run while the tool is compiled, where nothing can be asked.
        if names.found || signature.constness.is_some() || !compiled(attributes) {
            return;
        }
        let returns = match &signature.output {
            ReturnType::Type(_, given) => nothing(given),
            ReturnType::Default => None,
        };
        let outer = std::mem::replace(&mut self.returns, returns);
        if let Some(Stmt::Expr(value, None)) = block.stmts.last() {
            self.returned(value);
        }
        self.visit_block(block);
        self.returns = outer;
    }
}

impl<'ast> Visit<'ast> for Finder<'_> {
    fn visit_expr(&mut self, node: &'ast Expr) {
        match node {
            Expr::Binary(binary) => {
                self.operators(binary);
                self.logic(binary);
            }
            Expr::If(branch) => self.condition(&branch.cond, false),
            Expr::While(repeated) => self.condition(&repeated.cond, true),
            Expr::MethodCall(call) => self.method(call),
            Expr::Unary(unary) => {
                let operand = self.text(&unary.expr).to_owned();
                match unary.op {
                    UnOp::Neg(_) => self.add("minus sign dropped", node, operand),
                    UnOp::Not(_) => self.add("not dropped", node, operand),
                    _ => {}
                }
                if let (UnOp::Neg(_), Expr::Lit(literal)) = (&unary.op, &*unary.expr) {
                    return self.number(node, "-", &literal.lit);
                }
            }
            Expr::Lit(literal) => match &literal.lit {
                Lit::Bool(is) => {
                    self.add("true and false swapped", node, (!is.value).to_string());
                }
                number => self.number(node, "", number),
            },
            Expr::Return(returned) => {
                if let Some(value) = &returned.expr {
                    self.returned(value);
                }
            }
            _ => {}
        }
        visit::visit_expr(self, node);
    }

    fn visit_stmt(&mut self, node: &'ast Stmt) {
        if matches!(node, Stmt::Expr(value, Some(_)) if acts(value)) {
            self.add("statement skipped", node, "");
        }
        visit::visit_stmt(self, node);
    }

    fn visit_block(&mut self, node: &'ast Block) {
        if let Some(Stmt::Expr(value, None)) = node.stmts.last() {
            self.assignment(value);
        }
        visit::visit_block(self, node);
    }

    fn visit_arm(&mut self, node: &'ast Arm) {
        self.assignment(&node.body);
        visit::visit_arm(self, node);
    }

    fn visit_expr_closure(&mut self, node: &'ast ExprClosure) {
        let mut names = Names {
            wanted: &self.window,
            found: false,
        };
        node.inputs.iter().for_each(|input| names.visit_pat(input));
        if names.found {
            return;
        }
        self.assignment(&node.body);
        let outer = self.returns.take();
        self.visit_expr(&node.body);
        self.returns = outer;
    }

    /// The words of a problem or of the interface, which no test should hold.
    fn visit_expr_call(&mut self, node: &'ast ExprCall) {
        if !ends_in(&node.func, &["Err", "t", "t_with", "translate"]) {
            visit::visit_expr_call(self, node);
        }
    }

    /// A pattern holds constants, but its condition is code.
    fn visit_pat(&mut self, node: &'ast Pat) {
        if let Pat::Guard(guarded) = node {
            self.condition(&guarded.guard, false);
            self.visit_expr(&guarded.guard);
        }
    }

    /// `vec!` holds expressions, each of which runs once. Other macros are left alone.
    fn visit_macro(&mut self, node: &'ast Macro) {
        if !node.path.is_ident("vec") {
            return;
        }
        let tokens: &TokenStream = &node.tokens;
        match parse2::<Expr>(quote!([#tokens])) {
            Ok(Expr::Array(list)) => list.elems.iter().for_each(|each| self.visit_expr(each)),
            Ok(Expr::Repeat(repeat)) => {
                self.visit_expr(&repeat.expr);
                self.visit_expr(&repeat.len);
            }
            _ => {}
        }
    }

    /// An array's length is a constant.
    fn visit_expr_repeat(&mut self, node: &'ast ExprRepeat) {
        self.visit_expr(&node.expr);
    }

    fn visit_item_fn(&mut self, node: &'ast ItemFn) {
        self.function(&node.attrs, &node.sig, &node.block);
    }

    fn visit_impl_item_fn(&mut self, node: &'ast ImplItemFn) {
        self.function(&node.attrs, &node.sig, &node.block);
    }

    fn visit_trait_item_fn(&mut self, node: &'ast TraitItemFn) {
        if let Some(block) = &node.default {
            self.function(&node.attrs, &node.sig, block);
        }
    }

    fn visit_item_impl(&mut self, node: &'ast ItemImpl) {
        if compiled(&node.attrs) {
            visit::visit_item_impl(self, node);
        }
    }

    fn visit_item_mod(&mut self, node: &'ast ItemMod) {
        if compiled(&node.attrs) {
            visit::visit_item_mod(self, node);
        }
    }

    // Types and constants, which are worked out while the tool is compiled.
    fn visit_type(&mut self, _: &'ast Type) {}
    fn visit_angle_bracketed_generic_arguments(&mut self, _: &'ast AngleBracketedGenericArguments) {
    }
    fn visit_attribute(&mut self, _: &'ast Attribute) {}
    fn visit_item_const(&mut self, _: &'ast ItemConst) {}
    fn visit_item_static(&mut self, _: &'ast ItemStatic) {}
    fn visit_item_enum(&mut self, _: &'ast ItemEnum) {}
    fn visit_impl_item_const(&mut self, _: &'ast ImplItemConst) {}
    fn visit_trait_item_const(&mut self, _: &'ast TraitItemConst) {}
    fn visit_expr_const(&mut self, _: &'ast syn::ExprConst) {}
}

fn swaps(operator: &BinOp) -> Vec<(&'static str, &'static str)> {
    let boundary = "comparison off at the boundary";
    let reversed = "comparison reversed";
    let arithmetic = "arithmetic swapped";
    match operator {
        BinOp::Lt(_) => vec![(boundary, "<="), (reversed, ">=")],
        BinOp::Le(_) => vec![(boundary, "<"), (reversed, ">")],
        BinOp::Gt(_) => vec![(boundary, ">="), (reversed, "<=")],
        BinOp::Ge(_) => vec![(boundary, ">"), (reversed, "<")],
        BinOp::Eq(_) => vec![(reversed, "!=")],
        BinOp::Ne(_) => vec![(reversed, "==")],
        BinOp::Add(_) => vec![(arithmetic, "-")],
        BinOp::Sub(_) => vec![(arithmetic, "+")],
        BinOp::Mul(_) => vec![(arithmetic, "/")],
        BinOp::Div(_) | BinOp::Rem(_) => vec![(arithmetic, "*")],
        BinOp::AddAssign(_) => vec![(arithmetic, "-=")],
        BinOp::SubAssign(_) => vec![(arithmetic, "+=")],
        BinOp::MulAssign(_) => vec![(arithmetic, "/=")],
        BinOp::DivAssign(_) => vec![(arithmetic, "*=")],
        _ => Vec::new(),
    }
}

/// What a function that gives a `given` gives when it gives nothing. A type without such a value
/// leaves a bug that does not compile, and a reference or a trait has none to name.
fn nothing(given: &Type) -> Option<String> {
    match given {
        Type::Tuple(parts) if parts.elems.is_empty() => Some("()".to_owned()),
        Type::Path(path) => {
            let last = path.path.segments.last()?;
            match last.ident.to_string().as_str() {
                "Option" => Some("None".to_owned()),
                "Result" => {
                    let PathArguments::AngleBracketed(list) = &last.arguments else {
                        return None;
                    };
                    let Some(GenericArgument::Type(value)) = list.args.first() else {
                        return None;
                    };
                    Some(format!("Ok({})", nothing(value)?))
                }
                _ => Some("Default::default()".to_owned()),
            }
        }
        Type::Tuple(_) | Type::Array(_) => Some("Default::default()".to_owned()),
        _ => None,
    }
}

/// Whether `if` or `while` cannot have `condition` inside brackets, as it names a value with `let`.
fn binds(condition: &Expr) -> bool {
    match condition {
        Expr::Let(_) => true,
        Expr::Binary(both) => binds(&both.left) || binds(&both.right),
        _ => false,
    }
}

fn is_boolean(value: &Expr) -> bool {
    matches!(value, Expr::Lit(literal) if matches!(literal.lit, Lit::Bool(_)))
}

fn ends_in(function: &Expr, names: &[&str]) -> bool {
    let Expr::Path(path) = function else {
        return false;
    };
    let last = path.path.segments.last();
    last.is_some_and(|last| names.iter().any(|name| last.ident == name))
}

fn assigns(value: &Expr) -> bool {
    match value {
        Expr::Assign(_) => true,
        Expr::Binary(binary) => matches!(
            binary.op,
            BinOp::AddAssign(_)
                | BinOp::SubAssign(_)
                | BinOp::MulAssign(_)
                | BinOp::DivAssign(_)
                | BinOp::RemAssign(_)
                | BinOp::BitXorAssign(_)
                | BinOp::BitAndAssign(_)
                | BinOp::BitOrAssign(_)
                | BinOp::ShlAssign(_)
                | BinOp::ShrAssign(_)
        ),
        _ => false,
    }
}

/// Whether a statement of `value` alone does something: a call or an assignment.
fn acts(value: &Expr) -> bool {
    match value {
        Expr::Call(_) | Expr::MethodCall(_) => true,
        Expr::Try(tried) => acts(&tried.expr),
        _ => assigns(value),
    }
}

/// The names a file imports from the interface toolkit, and the modules that hold it.
fn window_names(file: &File) -> HashSet<String> {
    fn gather(tree: &UseTree, inside: bool, names: &mut HashSet<String>) {
        match tree {
            UseTree::Path(path) => {
                let inside = inside
                    || ["eframe", "egui", "ui"]
                        .iter()
                        .any(|name| path.ident == name);
                gather(&path.tree, inside, names);
            }
            UseTree::Group(group) => {
                group
                    .items
                    .iter()
                    .for_each(|item| gather(item, inside, names));
            }
            UseTree::Name(name) if inside && name.ident != "self" => {
                names.insert(name.ident.to_string());
            }
            UseTree::Rename(name) if inside => {
                names.insert(name.rename.to_string());
            }
            _ => {}
        }
    }
    struct Uses(HashSet<String>);
    impl<'ast> Visit<'ast> for Uses {
        fn visit_item_use(&mut self, node: &'ast syn::ItemUse) {
            gather(&node.tree, false, &mut self.0);
        }
    }
    let mut uses = Uses(["eframe", "egui", "ui"].map(String::from).into());
    uses.visit_file(file);
    uses.0
}

/// Looks for a type or module by one of the wanted names.
struct Names<'a> {
    wanted: &'a HashSet<String>,
    found: bool,
}

impl<'ast> Visit<'ast> for Names<'_> {
    fn visit_path(&mut self, node: &'ast Path) {
        self.found |= node
            .segments
            .iter()
            .any(|each| self.wanted.contains(&each.ident.to_string()));
        visit::visit_path(self, node);
    }
}
