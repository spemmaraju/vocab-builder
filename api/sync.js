// VocabForge: keeps every device's words and progress in one private GitHub Gist.
// Runs on Vercel. The GitHub token lives only in Vercel's environment variables
// (VF_GIST_TOKEN, with the gist scope alone), so a device needs just the passcode
// (VF_PASSCODE) that Claude entries already use. VF_GIST_ID is optional: without
// it, the function finds the Gist that holds vocabforge-sync.json.
import { createHash, timingSafeEqual } from "node:crypto";

const FILENAME = "vocabforge-sync.json";
const MAX_BYTES = 900_000; // GitHub shows a Gist file in full up to 1 MB

// Tests replace fetch so no real request is sent.
export const deps = { fetch: (...args) => fetch(...args) };

function samePasscode(given, expected) {
  const a = createHash("sha256").update(String(given)).digest();
  const b = createHash("sha256").update(String(expected)).digest();
  return timingSafeEqual(a, b);
}

function github(path, token, init = {}) {
  return deps.fetch(`https://api.github.com${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: "application/vnd.github+json",
      "User-Agent": "vocabforge-sync",
      ...(init.body ? { "Content-Type": "application/json" } : {}),
    },
  });
}

async function findGistId(token) {
  if (process.env.VF_GIST_ID) return process.env.VF_GIST_ID;
  for (let page = 1; page <= 5; page++) {
    const resp = await github(`/gists?per_page=100&page=${page}`, token);
    if (!resp.ok) throw new Error(`list ${resp.status}`);
    const gists = await resp.json();
    const found = gists.find((g) => g.files?.[FILENAME]);
    if (found) return found.id;
    if (gists.length < 100) return null;
  }
  return null;
}

export default async function handler(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "Use POST." });
  }
  const { VF_GIST_TOKEN, VF_PASSCODE } = process.env;
  if (!VF_GIST_TOKEN || !VF_PASSCODE) {
    return res.status(503).json({ error: "Sync isn't set up on the server yet." });
  }
  const body = typeof req.body === "string" ? safeJson(req.body) : req.body || {};
  if (!body.passcode || !samePasscode(body.passcode, VF_PASSCODE)) {
    return res.status(401).json({ error: "The passcode was refused. Check it in Settings." });
  }

  try {
    const gistId = await findGistId(VF_GIST_TOKEN);

    if (body.action === "pull") {
      if (!gistId) return res.status(200).json({ data: null });
      const resp = await github(`/gists/${gistId}`, VF_GIST_TOKEN);
      if (!resp.ok) throw new Error(`read ${resp.status}`);
      const gist = await resp.json();
      const file = gist.files?.[FILENAME];
      let content = file?.content || null;
      if (file?.truncated && file.raw_url) content = await (await deps.fetch(file.raw_url)).text();
      return res.status(200).json({ data: content ? safeJson(content) : null });
    }

    if (body.action === "push") {
      if (!body.data || typeof body.data !== "object" || Array.isArray(body.data)) {
        return res.status(400).json({ error: "Nothing to save." });
      }
      const content = JSON.stringify(body.data, null, 2);
      if (Buffer.byteLength(content) > MAX_BYTES) {
        return res.status(413).json({ error: "Your sync data is too large to save." });
      }
      const payload = JSON.stringify({
        description: "VocabForge sync data",
        files: { [FILENAME]: { content } },
        ...(gistId ? {} : { public: false }),
      });
      const resp = gistId
        ? await github(`/gists/${gistId}`, VF_GIST_TOKEN, { method: "PATCH", body: payload })
        : await github("/gists", VF_GIST_TOKEN, { method: "POST", body: payload });
      if (!resp.ok) throw new Error(`write ${resp.status}`);
      return res.status(200).json({ ok: true });
    }

    return res.status(400).json({ error: "Unknown sync action." });
  } catch (err) {
    console.error("Gist sync failed", err?.message);
    return res.status(502).json({ error: "Sync couldn't reach GitHub right now." });
  }
}

function safeJson(text) {
  try { return JSON.parse(text); } catch { return null; }
}
