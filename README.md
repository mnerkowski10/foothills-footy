# Foothills Skills & Drills

The Foothills Futsal at-home skills app. Players sign in, pick who's practicing, and do short sessions
with Coach's videos: the 4-week plan, coach playlists, or one move at a time. Progress (sessions,
minutes, streaks, badges, every move practiced) is saved for each player.

Built like Make 24: plain HTML, CSS and JavaScript with no build step, hosted on GitHub Pages,
installable from the browser as a phone app, with Firebase for accounts and saved progress.

## Files

| File | What it is |
| --- | --- |
| `index.html`, `style.css`, `app.js` | The app: loading screen, sign-in, players, home, plan, moves, progress, settings, session player |
| `data.js` | The 22 moves (44 levels) with steps and tips, the 4-week plan, the coach playlists and the badges |
| `firebase/config.js` | Public Firebase web config for the `foothills-skills` project |
| `firebase/firestore.rules` | Database rules: each family account can only read and write its own players |
| `sw.js`, `manifest.webmanifest`, icons | Install as an app and open offline |
| `tests/` | Browser tests with a fake Firebase (`pytest tests -q`) |

Videos, posters, Coach's voice and the logo load from the Foothills Futsal site's CDN, so the app
always shows the same clips as the Skill Library page.

## Accounts and data

- **Create an account** (email and password), **Sign in**, or **Try it as a guest**. A guest can save
  their account later and keeps everything.
- Each account has players: `users/{uid}/players/{playerId}` holds name, color, stats, plan weeks,
  moves practiced, badges and the last 60 sessions.
- If Firebase can't be reached the app still works, and saves on the device.

## Firebase setup (already done for `foothills-skills`)

1. Authentication: Email/Password and Anonymous sign-in turned on.
2. Firestore (Standard, nam5): publish `firebase/firestore.rules` in Firestore > Rules.
3. Free Spark plan: no billing needed.

## Run the tests

```
pip install pytest playwright
python -m playwright install chromium
python -m pytest tests -q
```
