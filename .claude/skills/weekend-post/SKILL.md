---
name: weekend-post
description: Writes the weekly StreetEZ social post, with real outings for the coming weekend around the town closest to the user, one caption in French and one in English, each fact traced to the data. Use it for any StreetEZ post, story, caption or "what to do this weekend" text meant for social media ("fais le post du week-end", "a story for Saturday", "une légende pour Insta"). It only writes, it never posts. Not for texts inside the app (app-text), and not for a simple question like "what's on tonight?".
---

# Weekend post

People will travel because of this post. One wrong hour costs more trust than ten posts win.

## Steps

1. Get the town. Use the place or coordinates the user gave in this conversation. Otherwise ask one question: "Where are you?" You cannot see their position. Don't save it anywhere: the project is public.
2. Run `python3 .claude/skills/weekend-post/scripts/weekend.py --near LAT,LON` (picks the closest town with enough outings) or `--city Dieppe`. Add `--from 2027-01-08` for a later weekend.
3. Pick 3 to 5 outings that differ from each other. Prefer what happens only this weekend.
4. Read the full description of each pick. Drop it if the text contradicts its date, hour or place.
5. Write the French caption. Then write the English one from the facts, not from the French.
6. Show: both captions, then the fact table, then "To check before you post".

## Fact table

| Outing | Day and hour | Place | Price | Link | Id |

Copy each cell from the script. What the data doesn't say stays "not given".

## Rules

- Nothing that is not in the script's output: no hour, price, age, weather, atmosphere or "most popular". (user)
- Price not given: don't write one, and don't write "free". Hour not given: say so, or pick another outing.
- Put under "To check": public holidays (an exhibition listed as open on 1 January is often closed), long-running outings, anything with no checked link.
- No AI tone: no "Découvrez", "Plongez", "incontournable", "magique", no list of three adjectives, no exclamation marks, no long dashes. The app has none in its 308 texts. (user, app)
- Don't hand the user's own words back as the caption. They give the idea, you find the line. (user)
- No account exists yet, so write one caption that fits anywhere: no @, no link in bio, no more than 3 hashtags.
- End with the data credit: "Données : DATAtourisme", or the `credit` of the source in `docs/data/world/index.json`. (README: it is mandatory)
- Never post, schedule or send. (user)

## Examples

Good: "Dimanche, 9h30, parking Rêve de Bisons à Muchedent : 10 km à pied, 5 €. Le chien peut venir." Every fact is in the listing, and the last one makes you smile.
Good: "Saturday at 5pm, a ballet Sleeping Beauty at the Dieppe conservatoire. More on their website."
Bad: "Ce week-end, vivez des moments magiques en famille à Dieppe !" No outing, no hour, and it could be any town.

Test it: `weekend.py --city Dieppe` must list outings with their days.
