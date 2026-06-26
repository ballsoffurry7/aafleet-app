# A&A Fleet Painting — Shared Backend Setup

This makes your job tracker save to a **shared online store** so David, Sebastian,
Lorena, and the owner all see the same jobs, parts, requests, and estimates —
across every phone and computer.

It uses **Netlify Blobs**, which is built into Netlify. There's no separate
server to keep alive (that's what broke before), no database signup, and no
monthly cost on the free tier.

---

## What's in this folder

```
aafleet-backend/
├── netlify.toml                  ← tells Netlify how to route /api/* 
├── package.json                  ← lists the one dependency (Netlify Blobs)
├── public/
│   └── index.html                ← your app (the current version)
└── netlify/
    └── functions/
        └── api.mjs               ← the backend that handles saving
```

Your `index.html` is unchanged — it already calls `/api/...`. This just makes
those endpoints exist again.

---

## Easiest way to deploy: connect a GitHub repo (recommended)

This gives you a setup where future edits redeploy automatically.

1. Go to https://github.com/new and create a new repository (e.g.
   `aafleet-app`). You can keep it private.
2. Upload **all the files in this folder**, keeping the folder structure
   exactly as shown above. (On GitHub you can drag the whole folder contents
   into the "uploading an existing file" page, or use GitHub Desktop.)
3. Go to https://app.netlify.com → **Add new site** → **Import an existing
   project** → pick GitHub → choose your `aafleet-app` repo.
4. On the build settings screen, leave everything as detected and click
   **Deploy**. (The `netlify.toml` already sets publish = `public` and the
   functions folder, so you don't need to type anything.)
5. Wait ~1 minute for the build to finish.

That's it. Netlify installs the dependency, publishes your app, and turns
`api.mjs` into the live `/api/*` endpoints automatically.

---

## Alternative: drag-and-drop deploy

Netlify's drag-and-drop uploader does **not** install dependencies or build
functions reliably, so it's **not recommended** for this. Use the GitHub method
above. If you must drag-and-drop, you'd have to pre-install dependencies and
zip them, which is more fiddly than just connecting GitHub.

---

## Pointing your existing address at it

If you deploy as a brand-new Netlify site, it'll get a new address like
`some-name-123.netlify.app`. To keep using **aafleetpaintingapp.netlify.app**:

- In your **old** site: Site configuration → Change site name (frees the name), OR
- In your **new** site: Site configuration → Change site name → set it to
  `aafleetpaintingapp`.

(Only one site can hold that name at a time.)

The cleanest path is actually to deploy this into the **same** Netlify site you
already have, by connecting that existing site to the new GitHub repo:
Site configuration → Build & deploy → link repository.

---

## How to know it worked

1. Open `https://<your-site>.netlify.app/api/jobs` in a browser.
   - You should see `[]` (an empty list) or your jobs — **not** a 404.
2. Open the app, add a job, then **refresh the page**. The job should still be
   there. Open it on a second phone — it should appear there too (give it up to
   20 seconds; the app auto-refreshes in the background).

---

## Your old data

The old backend is returning 404, so its data isn't reachable from here. When
the new backend is live and empty, anything still saved in a phone's local
browser storage will **automatically upload itself** the first time that phone
opens the app (the app has a built-in one-time migration for exactly this).
If nothing migrates, you'll start fresh — just re-add the active jobs.

---

## Notes

- **Free tier** covers this use easily (a handful of users, small data).
- **Backups:** Netlify Blobs is durable, but if you want periodic exports, the
  `GET /api/jobs` (and `/mfg`, `/estimates`, `/requests`) endpoints return plain
  JSON you can save. Ask and I can add a one-tap "Export all" button to the app.
- If you ever see "Failed to save" again, open `/api/jobs` in a browser first —
  that instantly tells you whether it's the backend (404/error) or something
  else.
