# gametesting823032

Play: `https://<owner>.github.io/<repo>/` → https://ossigalkin.github.io/gametesting823032/

Hot-swap: the page polls `version.json` every 3 s; when the number changes it re-imports `logic.js` and `config.json` and swaps them in between frames, keeping the in-memory game state, so no reload is needed.

Phone: open the same URL in landscape. Touch buttons (left/right, jump, throw, aim up/down) appear after the first touch; multitouch works. Changes to `main.js` (input plumbing) need one manual reload; everything else hot-swaps.

Current game on `main`: **Frends Process Rally** (desktop). Drive a kart through Frends Processes built from the FrendsTemplates examples; pick the track whose parameters are right. Questions live in `config.json` (`questions`, d = 1 easy … 3 hard). The earlier Tonttu escape game is on branch `game/tonttu-pakoon`.
