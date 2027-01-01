# StreetEZ skills: the guide

Built on 1 January 2027 from the project history and your answers. Hours saved are estimates, not measurements: correct them.

## 1. Work audit

| Work | Proof in the project | You said weekly? |
|---|---|---|
| Shipping versions | 21 commits by you since 21 December, v2 to v10 | yes |
| Checking the robot | 4 collections a day; fixes to the robot in v4.1, v5.1, v7.1 and v8.1 | yes |
| Social posts | nothing in the project, no account yet | yes |
| Writing app texts | 381 text keys, each in French and English | no, but you correct the tone |
| Refreshing the hand-made lists | `docs/extra`, last dated 23 and 24 December | no |
| Adding or fixing sources | 23 sources in `world.mjs` | no |

**Correction log (your answers):** unchecked facts, tone that sounds like AI, your own words handed back to you, changes you didn't ask for.

## 2. Recommended skills

| Skill | Replaces | How often | Saves per week (estimate) |
|---|---|---|---|
| ship-version | checking, naming and publishing by hand | each release | 1 h |
| weekend-post | finding outings, writing two captions | weekly | 45 min |
| check-robot | opening GitHub logs | weekly, or when something looks wrong | 30 min |
| app-text | rewriting stiff texts | when a text changes | 30 min |
| learn-correction | repeating the same remark | each correction | grows with use |

## 3. Blueprints

| Skill | What could go wrong | Must not fire on | Closest neighbour |
|---|---|---|---|
| ship-version | The phone check has no network: map, live events and films are not tested | building a feature | check-robot (code against data) |
| weekend-post | The listing itself is wrong, or the outing is cancelled later | "what's on tonight?" | app-text (social against app) |
| check-robot | An alert limit that is too strict or too loose | publishing code | ship-version |
| app-text | A correct text that is not your taste | posts, README | weekend-post |
| learn-correction | A one-off remark turned into a permanent rule | "make the button blue" | app-text (both react to a bad text) |

To test one today, use the "Test it" line at the end of its SKILL.md.

## 4. The files

Each folder holds `SKILL.md` and `CHANGELOG.md`. Three also hold a script: `ship-version`, `check-robot`, `weekend-post`.

## 5. Test results

**Firing:** 25 requests in separate sessions, 19 that should start a skill and 6 near misses. 25 right.

| Skill | Real case | By hand, or without the skill | With the skill |
|---|---|---|---|
| ship-version | Your v10, plus one hidden change (visitor counter off) | v10 went out without a README update | First try missed the hidden change and edited a sentence unasked. Fixed, second try: change found, README updated, no app code touched, nothing sent before the yes |
| check-robot | "Why is there nothing in La Réunion?" | Without it: good answer, no table of the other problems | First try forgot OpenAgenda, second called a 17 % drop "usual". Both fixed, then a full weekly check in a new session: drop reported and explained |
| weekend-post | Weekend of 8 January near Dieppe | Without it: 9 outings, emojis, 7 hashtags, "à voir en famille" (not in the listing) | 5 outings, each fact traced, list of things to check |
| app-text | The "no longer in the official agenda" message, removed from a copy | You shipped: "Cette sortie n'apparaît plus dans l'agenda officiel. Vérifie avant d'y aller." | "Cette sortie n'est plus annoncée. Vérifie avant d'y aller." |
| learn-correction | "You wrote « sûrement d'autres », nobody knows that" | | Diff shown, nothing saved before the OK, then only the approved part saved |

Not tested: a push to the real site (only to a dummy copy), and anything that needs OpenAgenda, which the test sessions could not reach.

## 6. Learning loop

Correct Claude as you normally do. `learn-correction` starts, finds the skill at fault, shows the change as a diff, and saves it after your OK, with your words in the changelog.

## 7. Next 3 skills

1. **refresh-lists** (about 1 h a week): films, matches, church events, meetups. No robot updates them: 23 of the 25 meetups are over by 14 January 2027.
2. **add-source** (about 30 min, when needed): connect or repair a city calendar, with its licence and credit.
3. **post-visual** (about 30 min): the image that goes with the weekend post, once you have an account.

## 8. Common mistakes

- Fixing the post instead of the skill: the mistake comes back next week.
- Adding a rule each time. Sharpen the one that failed.
- Trusting a green tick on GitHub.
- Starting with ten skills. Use these five for two weeks first.

## 9. Final recommendations

- What would break first: the script of ship-version reads `docs/index.html` by its shape (`const TXT = {`, one function per line start). If that file is split or rewritten, adapt `preflight.mjs`.
- Still explained by hand: "no unchecked facts" and "nothing I didn't ask for" when no skill is running. Two lines in a CLAUDE.md would cover it.
- The project is public, so these files are too. No location, name or key in them.
