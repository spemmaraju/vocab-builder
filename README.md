# ⚡ VocabForge — Vocabulary Builder

An interactive vocabulary builder with mnemonics, etymology, and spaced-practice quizzes.

## Quick Start

Open **https://vocab-builder-swart-pi.vercel.app** on any device: Mac, iPhone or iPad. There's nothing to run locally.

To work on the app itself:

```bash
cd vocab-builder
python3 -m http.server 5000   # then open http://localhost:5000
npm install && npm test        # run the tests
```

The local server serves everything except Claude entries, which need the Vercel function.

## On your phone (Home Screen app)

VocabForge installs as a Home Screen app once it's served over https (for example from Vercel):

1. Open the app's address in Safari on your iPhone.
2. Tap **Share → Add to Home Screen**.
3. Open it from the new icon: it runs full screen, and Learn, Quiz and Ledger work offline.

**Live address:** https://vocab-builder-swart-pi.vercel.app (Vercel republishes it whenever `main` changes).

**iOS / macOS Shortcut:** point the Shortcut's URL at `https://vocab-builder-swart-pi.vercel.app/?lookup=WORD`, with the word in place of `WORD`. It opens straight into Lookup.

The Home Screen app keeps its own saved data, separate from Safari, so paste your GitHub sync token into **Settings → Cross-Device Sync** inside the app once to pull your words.

---

## Features

### Learn Mode
- One word at a time with full definition, pronunciation, and part of speech
- **Memory Hook** — vivid mnemonic story or etymology-based image for each word
- Collapsible etymology showing Latin/Greek roots and related words
- Word forms (noun, verb, adjective, adverb variants)
- 3 example sentences with the word highlighted
- Mark words as **Known** to track progress
- Progress bar + keyboard navigation (`→` next, `←` prev, `k` toggle known)

### Quiz Mode — 4 Types
| Type | Description |
|------|-------------|
| **Word → Definition** | See the word, pick the correct definition (multiple choice) |
| **Definition → Word** | Read the definition, pick or identify the word |
| **Fill in the Blank** | Sentence with the word removed — pick which word fits |
| **✨ Story Time** | The mnemonic is shown with the word masked — type the word |

**Timer:** 30-second countdown (adjustable in Settings)
**Progressive hints** appear automatically:
- At 67% time remaining → first letter
- At 50% → etymology/root clue
- At 27% → fragment of the mnemonic hook

**Scoring:** 100 pts (no hints) → 70 (1 hint) → 50 (2 hints) → 10 (3 hints)
**Streak bonus:** ×1.5 XP every 3 correct in a row

### Word Ledger
- Every word you've seen or looked up, in a searchable/filterable grid
- Status badges: Known / Learning / Unseen / Lookup
- Click any word to jump straight to its full card in Learn mode

### Word Lookup
- Type any English word → Claude generates a full vocabulary card:
  - Definition, pronunciation, word forms
  - Real etymology with root breakdown
  - Custom mnemonic story (in the style of the Maverick example)
  - 3 example sentences
- Looked-up words are saved to your collection and appear in the Ledger

### Settings
- Passcode for Claude word entries (the API key itself stays on the server)
- Adjustable quiz timer (15–60 seconds)
- Keyboard shortcuts reference
- Reset all progress

---

## Claude Word Entries Setup

With this set up, Lookup asks Claude Opus 5.5 for the full entry: definition, origin, pronunciation, a memory hook and two example sentences in different word forms. Without it, Lookup uses the free dictionary and Wiktionary as before.

1. In Vercel, open the project's **Settings → Environment Variables** and add:
   - `ANTHROPIC_API_KEY`: your key from the Anthropic Console
   - `VF_PASSCODE`: any passcode you choose
2. Redeploy once so the function picks them up.
3. In the app, open **Settings → Claude Word Entries**, type the same passcode and tap Save. Do this once on each device.

The key never reaches the browser. The function at `api/entry.js` checks the passcode on every request, so nobody else can spend your credits. Each entry costs about 2 cents of API credit.

## Sync Setup

Sync also runs through the server, so the passcode above is all a device needs.

1. In Vercel, add one more environment variable:
   - `VF_GIST_TOKEN`: a GitHub token with only the `gist` scope
2. Redeploy once.

`api/sync.js` checks the passcode, then reads and writes the private Gist that holds `vocabforge-sync.json` (it creates one if none exists). The GitHub token never reaches the browser. A copy of VocabForge without a passcode can still sync with its own token in Settings, as before.

---

## Pre-loaded Words (43)

Maverick · Abscond · Acrimony · Alacrity · Ambivalent · Ameliorate · Anachronism · Anomaly · Antipathy · Arduous · Astute · Audacious · Austere · Banal · Bellicose · Benevolent · Cacophony · Capricious · Cogent · Complacent · Copious · Credulous · Dauntless · Debacle · Deleterious · Didactic · Ebullient · Egregious · Ephemeral · Equanimity · Equivocate · Erudite · Euphemism · Exacerbate · Gregarious · Impecunious · Loquacious · Mendacious · Obsequious · Perfidious · Phlegmatic · Sanguine · Temerity

---

## File Structure

```
vocab-builder/
├── index.html       # App shell
├── styles.css       # Dark theme styles
├── api/entry.js     # Vercel function: asks Claude for a full word entry
├── package.json     # Anthropic SDK for the function, and the test command
├── vercel.json      # Gives the function up to 60 seconds
├── tests/           # Tests for the function, sync merging and Lookup
├── manifest.webmanifest  # Home Screen app name, icon and full-screen setting
├── sw.js            # Service worker: offline copy of the app
├── icons/           # App icons (Home Screen, 192px, 512px)
├── js/
│   ├── data.js      # 35 pre-built words with mnemonics
│   └── app.js       # All application logic
└── README.md
```

## Keyboard Shortcuts

| Key | Action |
|-----|--------|
| `→` or `n` | Next word |
| `←` or `p` | Previous word |
| `k` | Toggle Known status |
| `Enter` | Submit quiz answer (text input) |
