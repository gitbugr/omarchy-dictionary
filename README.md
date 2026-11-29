# Omarchy Dictionary

A Quickshell bar widget for Omarchy that looks up word definitions, with
support for 24 language editions, fuzzy "did you mean?" suggestions, and a
global hotkey for looking up highlighted text anywhere on your system.

English works fully offline via a bundled Webster's 1913 dictionary; other
editions use Wiktionary over the network. Dictionary sources are pluggable
adapters tried in order — English resolves to
`[Webster's 1913 → Wiktionary]`, so a word missing from the 1913 text (or
any local miss) falls back to the network when you're online.

Click the bar icon to open a search field. Type a word and press Enter to
look it up. Use the language dropdown in the panel header to switch editions
between [supported languages](#supported-languages). When no match exists,
up to three similar words are suggested as clickable chips.

![Dictionary preview](preview.png)

## Requirements

- Omarchy (uses the Quickshell bar plugin system)
- `wl-clipboard` for the global selection hotkey — preinstalled on Omarchy
- Network access to `*.wiktionary.org` — only needed for non-English
  editions and as a fallback when a word isn't in the offline dictionary;
  English lookups work with no network at all

## Offline support

English definitions ship with the plugin: 108,181 headwords from
Webster's New International Dictionary (1913), via the GCIDE XML dataset,
compressed into per-letter files under `data/webster/` (~6 MB total).
Lookups read the one relevant letter file with `gzip` — no new runtime
dependencies.

Dictionary sources are adapters (`Model.js`: `ADAPTERS`). Each adapter
declares the languages it serves plus an `argsFor`/`parse` pair, and the
panel tries them in order until one succeeds. Adding a future source is a
new adapter object and one line in the registry.

To rebuild the data files from the upstream source:

```sh
scripts/build-webster.py   # downloads GCIDE XML, writes data/webster/*.json.gz
```

The raw XML is gitignored; only the generated files are committed.
Licensing: the 1913 Webster's core text is public domain, but GCIDE's
markup and additions are GPL — see `data/webster/LICENSE-DATA.txt`.

## Install

```sh
omarchy plugin add https://github.com/tristonarmstrong/omarchy-dictionary.git --enable
```

Optionally place it in the center section after the clock:

```sh
omarchy bar move tristonarmstrong.dictionary --section center --after omarchy.clock
```

## Usage

### Bar search

- Click the bar icon to open the search panel
- Type a word and press Enter to look it up
- Use the language dropdown in the panel header to switch editions
- When no match exists, up to three similar words appear as chips you can
  click to retry (English only: the bundled word list is English, so other
  languages just report "no definition found")
- Each IPA transcription appears as a chip under the headword, labelled by
  accent or region where the dictionary gives one (General American,
  Received Pronunciation; Welsh *North Wales* / *South Wales*, *yn y
  Gogledd* / *yn y De*). With no region but both kinds of transcription,
  they're labelled *phonemic* (`/.../`) and *phonetic* (`[...]`). Click a
  chip to copy that transcription
- Press Esc to close the panel

### Global selection hotkey

Bind `SUPER + D` in `~/.config/hypr/bindings.lua` to look up the highlighted
word in any application:

```lua
o.bind("SUPER + D", "Look up selection in dictionary", "omarchy-dictionary-lookup")
```

The plugin bundles `scripts/omarchy-dictionary-lookup` but never installs
it on its own. Open the dictionary panel and use the
**Install hotkey script** section at the bottom (border-separated footer
with an Install button) to copy it to `~/.local/bin/` (idempotent —
re-runs only when the bundled copy changes). Once installed, the footer
dismisses itself — the plugin re-verifies the installed copy against the
bundled script at startup (via `cmp`) and keeps the footer hidden while
they match, so the prompt doesn't reappear after a shell restart. If the
bundled script ever changes, the footer returns to offer the update.
The script reads the
Wayland primary selection (highlighted text), falls back to the clipboard
if empty, and opens the dictionary panel with the selection pre-filled.
Short phrases are looked up whole, so idioms like `yak shaving` or
`kick the bucket` resolve. Surrounding quotes and punctuation are trimmed,
and anything longer than six words or containing inner punctuation falls
back to its first word. With nothing selected it just opens the empty panel.

Word extraction is script-agnostic — Chinese, Japanese, Korean, Greek,
Cyrillic, Arabic, Devanagari and accented Latin all work. Note that CJK and Thai have no
word delimiters, so a selection spanning several terms is sent as one string
and will miss; highlight the single term you want.

> **Note:** A desktop notification confirms when the script is installed.
> You may want to inspect it before use — review
> `scripts/omarchy-dictionary-lookup` in the plugin repo, or run
> `cat ~/.local/bin/omarchy-dictionary-lookup` to see what was installed.

### IPC

External callers can drive the plugin via `omarchy-shell`:

```sh
omarchy-shell tristonarmstrong.dictionary search <word>   # search and open
omarchy-shell tristonarmstrong.dictionary open           # open empty panel
omarchy-shell tristonarmstrong.dictionary toggle         # toggle panel
omarchy-shell tristonarmstrong.dictionary close          # close panel
```

## Validate

```sh
omarchy plugin validate ~/.config/omarchy/plugins/tristonarmstrong.dictionary
qmllint -I "$OMARCHY_PATH/shell" \
  ~/.config/omarchy/plugins/tristonarmstrong.dictionary/BarWidget.qml \
  ~/.config/omarchy/plugins/tristonarmstrong.dictionary/Panel.qml
```

## Tests

```sh
bash tests/run.sh
```

Runs four suites — QML lint checks (2), Model.js unit tests (352),
the lookup-script tests (53), and the install-stage tests (25) — 432 tests
total. Model.js is parsed
in-process; the lookup script's pure functions are exercised in a
subprocess with stubbed `wl-paste` and `omarchy-shell` so the suite
needs no Wayland session or running shell.

## Troubleshooting

If a word that exists comes back "no definition" or "Wiktionary is limiting
requests", Wiktionary is briefly throttling your connection (HTTP 429);
wait a few seconds and press Enter again. Each failed lookup logs one line,
with the query quoted so invisible characters show:

```sh
quickshell log -p "$OMARCHY_PATH/shell" --any-display | grep omarchy-dictionary
```

## Remove

```sh
omarchy plugin remove tristonarmstrong.dictionary --yes
rm ~/.local/bin/omarchy-dictionary-lookup
```

`omarchy plugin remove` drops the plugin files; the lookup script at
`~/.local/bin/omarchy-dictionary-lookup` stays (the plugin doesn't know
when it's being removed). Remove it manually with the second command.

## Supported languages

24 Wiktionary editions, alphabetically by English label:

| Language | Code |
|---|---|
| Arabic | `ar` |
| Bengali | `bn` |
| Chinese | `zh` |
| Dutch | `nl` |
| English | `en` |
| French | `fr` |
| German | `de` |
| Hindi | `hi` |
| Indonesian | `id` |
| Italian | `it` |
| Japanese | `ja` |
| Korean | `ko` |
| Malay | `ms` |
| Persian | `fa` |
| Polish | `pl` |
| Portuguese | `pt` |
| Russian | `ru` |
| Spanish | `es` |
| Swahili | `sw` |
| Swedish | `sv` |
| Thai | `th` |
| Turkish | `tr` |
| Vietnamese | `vi` |
| Welsh (Cymraeg) | `cy` |

Welsh definitions are in English: Welsh lookups read English Wiktionary's
Welsh section first (marked "Wiktionary (English)") and, in the same request,
Welsh Wiktionary (cy.wiktionary.org), whose Welsh-language entry is used when
English Wiktionary has none. Whichever gives the entry, the other fills in
pronunciations it lacks. Other languages use their own edition only. A
language's `editions` list in `Model.js` sets this order.

To add another edition, append it to the `LANGUAGES` array in `Model.js`.
If the edition titles its sections in its own language (as Welsh
Wiktionary does: *Enw* for Noun, *Cynaniad* for Pronunciation), give the
entry a `sectionNames` map from those titles to the English section keys
the parser knows, and `bareIpa: true` if pronunciations appear without an
`IPA:` label; see the `cy` entry.

## License

MIT.