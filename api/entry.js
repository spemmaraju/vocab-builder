// VocabForge: Claude writes a full vocabulary entry for one word.
// Runs on Vercel. The API key and the passcode live only in Vercel's
// environment variables (ANTHROPIC_API_KEY, VF_PASSCODE), never in the app.
import Anthropic from "@anthropic-ai/sdk";
import { createHash, timingSafeEqual } from "node:crypto";

const MODEL = "claude-opus-5-5";

const SYSTEM = `You write entries for a GRE vocabulary builder.
For the word you are given, return:
- pronunciation: a simple respelling with the stressed syllable in capitals, like "MAV-er-ik"
- partOfSpeech: the word's parts of speech, lowercase
- definition: one or two clear sentences
- forms: the word's main forms, one per part of speech, like {"partOfSpeech": "adverb", "form": "phlegmatically"}
- etymology: the real origin with its roots (language, root word and meaning) and how the meaning developed. Never invent an origin; if it is uncertain, say so.
- mnemonic: a vivid, concrete memory hook, ideally a little story or image built on the word's sound or its real origin, in the style of: "Samuel MAVERICK refused to brand his cows when every rancher in Texas did. An unbranded calf became a 'maverick.'"
- examples: exactly two natural sentences, each using a different form of the word (for example the adjective in one and the adverb in the other). If the word has only one form, use it in two different ways.
If the input is not a real English word, set notAWord to true and leave the other fields empty.`;

const SCHEMA = {
  type: "object",
  properties: {
    notAWord: { type: "boolean" },
    pronunciation: { type: "string" },
    partOfSpeech: { type: "array", items: { type: "string" } },
    definition: { type: "string" },
    forms: {
      type: "array",
      items: {
        type: "object",
        properties: { partOfSpeech: { type: "string" }, form: { type: "string" } },
        required: ["partOfSpeech", "form"],
        additionalProperties: false,
      },
    },
    etymology: { type: "string" },
    mnemonic: { type: "string" },
    examples: { type: "array", items: { type: "string" } },
  },
  required: ["notAWord", "pronunciation", "partOfSpeech", "definition", "forms", "etymology", "mnemonic", "examples"],
  additionalProperties: false,
};

// Tests replace makeClient so no real request is sent.
export const deps = { makeClient: (apiKey) => new Anthropic({ apiKey }) };

function samePasscode(given, expected) {
  const a = createHash("sha256").update(String(given)).digest();
  const b = createHash("sha256").update(String(expected)).digest();
  return timingSafeEqual(a, b);
}

export default async function handler(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "Use POST." });
  }
  const { ANTHROPIC_API_KEY, VF_PASSCODE } = process.env;
  if (!ANTHROPIC_API_KEY || !VF_PASSCODE) {
    return res.status(503).json({ error: "Claude entries aren't set up on the server yet." });
  }

  const body = typeof req.body === "string" ? safeJson(req.body) : req.body || {};
  if (!body.passcode || !samePasscode(body.passcode, VF_PASSCODE)) {
    return res.status(401).json({ error: "The passcode was refused. Check it in Settings." });
  }
  const word = typeof body.word === "string" ? body.word.trim() : "";
  if (!/^[A-Za-z][A-Za-z' -]{0,39}$/.test(word)) {
    return res.status(400).json({ error: "Send one English word or short phrase." });
  }

  try {
    const response = await deps.makeClient(ANTHROPIC_API_KEY).beta.messages.create({
      model: MODEL,
      max_tokens: 8000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default", // if Claude declines, the API retries on its recommended fallback model
      output_config: { effort: "low", format: { type: "json_schema", schema: SCHEMA } },
      system: SYSTEM,
      messages: [{ role: "user", content: `Word: ${word}` }],
    });

    if (response.stop_reason === "refusal") {
      return res.status(422).json({ error: "Claude declined to write this entry." });
    }
    if (response.stop_reason === "max_tokens") {
      return res.status(502).json({ error: "Claude's entry was cut off. Try again." });
    }
    const text = response.content.filter((b) => b.type === "text").map((b) => b.text).join("");
    const entry = safeJson(text);
    if (!entry) return res.status(502).json({ error: "Claude's entry couldn't be read. Try again." });
    if (entry.notAWord) return res.status(404).json({ error: `"${word}" doesn't look like an English word.` });
    return res.status(200).json({ entry });
  } catch (err) {
    const status = err instanceof Anthropic.APIError ? err.status : undefined;
    if (status === 429) return res.status(429).json({ error: "Too many lookups right now. Try again in a minute." });
    console.error("Claude request failed", status, err?.message);
    return res.status(502).json({ error: "Claude couldn't write this entry right now." });
  }
}

function safeJson(text) {
  try { return JSON.parse(text); } catch { return null; }
}
