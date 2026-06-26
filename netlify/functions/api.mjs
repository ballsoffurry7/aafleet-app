// A&A Fleet Painting — shared backend
// One Netlify Function serves every /api/* route the app calls, storing data in
// Netlify Blobs (built into Netlify, no separate database or server to keep alive).
//
// Collections: jobs, mfg, estimates, requests
//  - jobs & mfg each hold an array of records; each record has a `parts` array.
//  - estimates & requests each hold a flat array of records.
//
// Routes (all under /api, rewritten here to start after the function name):
//   GET    /api/<col>                       -> array
//   POST   /api/<col>                        -> create, returns saved record
//   PUT    /api/<col>/<id>                   -> replace fields, returns saved record
//   DELETE /api/<col>/<id>                   -> remove
//   PATCH  /api/estimates/<id>               -> toggle `sent`
//   PATCH  /api/requests/<id>                -> cycle status not_ordered->ordered->received
//   POST   /api/<jobs|mfg>/<id>/parts        -> add part, returns saved part
//   PUT    /api/<jobs|mfg>/<id>/parts/<pid>  -> update part fields
//   PATCH  /api/<jobs|mfg>/<id>/parts/<pid>  -> toggle `ordered`
//   DELETE /api/<jobs|mfg>/<id>/parts/<pid>  -> remove part

import { getStore } from "@netlify/blobs";

const COLLECTIONS = ["jobs", "mfg", "estimates", "requests"];
const PART_COLLECTIONS = ["jobs", "mfg"];

const json = (body, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
    },
  });

const uid = () =>
  Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

function store() {
  return getStore({ name: "aafleet", consistency: "strong" });
}

async function readCol(s, col) {
  const data = await s.get(col, { type: "json" });
  return Array.isArray(data) ? data : [];
}
async function writeCol(s, col, arr) {
  await s.setJSON(col, arr);
}

export default async (request) => {
  try {
    const url = new URL(request.url);
    // Path arrives as /.netlify/functions/api/<col>/...  OR  /api/<col>/...
    // Normalize to the segments after the function/api prefix.
    let path = url.pathname
      .replace(/^\/\.netlify\/functions\/api/, "")
      .replace(/^\/api/, "");
    const parts = path.split("/").filter(Boolean); // e.g. ["jobs","<id>","parts","<pid>"]
    const method = request.method.toUpperCase();
    const col = parts[0];

    if (!col || !COLLECTIONS.includes(col)) {
      return json({ error: "Unknown collection" }, 404);
    }

    const s = store();
    let arr = await readCol(s, col);

    const id = parts[1];
    const sub = parts[2]; // "parts"
    const partId = parts[3];

    // ---------- Collection-level ----------
    if (!id) {
      if (method === "GET") return json(arr);

      if (method === "POST") {
        const body = await request.json().catch(() => ({}));
        const now = new Date().toISOString();
        const record = { ...body };
        if (!record.id) record.id = uid();
        if (!record.createdAt) record.createdAt = now;
        if (PART_COLLECTIONS.includes(col) && !Array.isArray(record.parts)) {
          record.parts = [];
        }
        arr.unshift(record);
        await writeCol(s, col, arr);
        return json(record);
      }
      return json({ error: "Method not allowed" }, 405);
    }

    // ---------- Record-level ----------
    const idx = arr.findIndex((r) => String(r.id) === String(id));

    // ----- Parts sub-routes (jobs / mfg only) -----
    if (sub === "parts") {
      if (!PART_COLLECTIONS.includes(col)) {
        return json({ error: "No parts on this collection" }, 404);
      }
      if (idx === -1) return json({ error: "Job not found" }, 404);
      const rec = arr[idx];
      if (!Array.isArray(rec.parts)) rec.parts = [];

      // POST /<col>/<id>/parts  -> add part
      if (!partId && method === "POST") {
        const body = await request.json().catch(() => ({}));
        const part = { ...body };
        if (!part.id) part.id = uid();
        if (typeof part.ordered !== "boolean") part.ordered = !!part.ordered;
        rec.parts.push(part);
        await writeCol(s, col, arr);
        return json(part);
      }

      if (partId) {
        const pidx = rec.parts.findIndex(
          (p) => String(p.id) === String(partId)
        );
        if (pidx === -1) return json({ error: "Part not found" }, 404);

        if (method === "PUT") {
          const body = await request.json().catch(() => ({}));
          rec.parts[pidx] = { ...rec.parts[pidx], ...body, id: rec.parts[pidx].id };
          await writeCol(s, col, arr);
          return json(rec.parts[pidx]);
        }
        if (method === "PATCH") {
          // toggle ordered
          rec.parts[pidx].ordered = !rec.parts[pidx].ordered;
          await writeCol(s, col, arr);
          return json(rec.parts[pidx]);
        }
        if (method === "DELETE") {
          rec.parts.splice(pidx, 1);
          await writeCol(s, col, arr);
          return json({ ok: true });
        }
      }
      return json({ error: "Method not allowed" }, 405);
    }

    // ----- Record-level jobs/mfg/estimates/requests -----
    if (idx === -1 && method !== "PUT") {
      return json({ error: "Not found" }, 404);
    }

    if (method === "PUT") {
      const body = await request.json().catch(() => ({}));
      if (idx === -1) {
        // Upsert safety: if it vanished, recreate it.
        const record = { id, createdAt: new Date().toISOString(), ...body };
        if (PART_COLLECTIONS.includes(col) && !Array.isArray(record.parts)) {
          record.parts = [];
        }
        arr.unshift(record);
        await writeCol(s, col, arr);
        return json(record);
      }
      // Preserve id, createdAt, and existing parts unless explicitly provided.
      const existing = arr[idx];
      const merged = {
        ...existing,
        ...body,
        id: existing.id,
        createdAt: existing.createdAt,
      };
      if (PART_COLLECTIONS.includes(col) && body.parts === undefined) {
        merged.parts = existing.parts || [];
      }
      arr[idx] = merged;
      await writeCol(s, col, arr);
      return json(merged);
    }

    if (method === "PATCH") {
      const rec = arr[idx];
      if (col === "estimates") {
        rec.sent = !rec.sent;
      } else if (col === "requests") {
        const order = ["not_ordered", "ordered", "received"];
        const cur = order.indexOf(rec.status);
        rec.status = order[(cur + 1) % order.length];
      }
      await writeCol(s, col, arr);
      return json(rec);
    }

    if (method === "DELETE") {
      arr.splice(idx, 1);
      await writeCol(s, col, arr);
      return json({ ok: true });
    }

    if (method === "GET") {
      return json(arr[idx]);
    }

    return json({ error: "Method not allowed" }, 405);
  } catch (err) {
    return json({ error: "Server error", detail: String(err) }, 500);
  }
};

export const config = {
  path: "/api/*",
};
