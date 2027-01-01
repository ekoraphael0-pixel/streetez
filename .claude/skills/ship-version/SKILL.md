---
name: ship-version
description: Publishes a new version of StreetEZ - checks the app on a phone screen in French and English, lists everything that changed, proposes the version name, updates README.md, asks for the OK, then pushes to main (the live site). Use it when the user wants to ship, release, publish, deploy or put online the app or the robot code, or asks if it is ready ("sors la v11", "mets en ligne", "on publie ?", "is it ready to go live?"), even if they only say "push it". Not for building the feature itself, not for a robot or data problem (check-robot), not for social posts (weekend-post).
---

# Ship a version

Pushing to main changes the live site within about two minutes. So the user sees everything before, and nothing goes out without their yes.

## Steps

1. Write down what the user asked for in this version, one line each. Use the conversation. If you don't know, ask.
2. Run `node .claude/skills/ship-version/scripts/preflight.mjs --shots <scratch folder>` (about 15 s). It changes nothing.
3. Open the screenshots, French and English. The script finds crashes, not ugly screens. Report cut text, overlaps, empty areas. The map is always empty here (no network).
4. Compare the CHANGED list with step 1. Read every line under SETTINGS: one changed word there can switch off a whole feature. Each setting, file, function or text that matches no request goes under "Not asked for" on the card: settings first, then removed items.
5. If the version changes something README.md describes, or adds a robot file or a list, update README.md, in French like the rest.
6. Show the release card below and stop. Wait for the yes.
7. After the yes: commit, `git fetch origin main`, `git merge --no-edit origin/main` (the robot pushes up to 8 times a day), then `git push origin HEAD:main`. If the push is refused, fetch and merge again. Never force.
8. Check that the "pages build and deployment" run for your commit ends in success, and say so. If you can't see it, say that.

## Release card

```
v10 Pour toi, 20 interests, prices and fixes
Asked for: ... (done / not done)
Not asked for: ... (or "nothing")
Checks: OK, or each FAIL and LOOK in plain words
Seen on the screenshots: ... (or "nothing odd")
README: updated (what) / not needed (why)
Publish this to the live site?
```

## Rules

- The yes counts for the version shown on the card. If anything changes after it, show the card again. (user)
- Don't undo or "clean up" what was not asked for. Name it and let the user choose. (user)
- Touch the app code only to fix a FAIL that this version caused. Anything else you notice, like an odd sentence or an ugly screen, goes on the card as a question, even if the fix is one word. (user)
- Never commit `docs/data` or `docs/ambiance`: the robot owns them. (README, publier.sh)
- Name: version number, then 1 to 4 things a visitor would notice, in English, no full stop. Propose the number, the user decides. (21 past releases)

## Examples

Good: `v8.7 planner, moving banner, new fonts`. Short, and a visitor would recognise each item.
Good: `v7.1 arrow fix and safer publishing`. A small fix gets a small number and says what was fixed.
Bad: `v11: Various improvements and bug fixes!` It says nothing, so nobody can find it again later.

Test it: `node .claude/skills/ship-version/scripts/preflight.mjs` on an unchanged project must end with READY.
