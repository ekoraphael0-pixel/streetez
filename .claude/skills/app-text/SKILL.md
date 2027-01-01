---
name: app-text
description: Writes or rewrites the words people read inside the StreetEZ app, in French and English - buttons, messages, empty screens, questions, Gav's lines, the TXT table in docs/index.html. Use it whenever a text of the app must be created, changed, translated or sounds wrong ("trouve une phrase pour...", "ce message fait robot", "reword this button", "what should Gav say when..."), also when a new feature needs a label. Not for social posts (weekend-post), README.md or code comments.
---

# App texts

StreetEZ talks like a friend from the area who only says what they know.

## Steps

1. Say to yourself who reads this, at what moment, and what they can do next. The text serves that moment.
2. Search `TXT` in `docs/index.html` for texts about the same thing. Reuse the app's words (sortie, fiche, planning, "Vérifie avant d'y aller"). If one already does the job, propose it.
3. Write the French. Then write the English from the moment, not from the French.
4. Compare with the user's message. If your text is their sentence tidied up, start again: they gave you the idea, they want you to find the words.
5. Show French, English, and one other option with a different angle. One line on why.
6. Put it in the app only if they asked for that. Then add the key to both `fr` and `en`, touch nothing else, and run `node .claude/skills/ship-version/scripts/preflight.mjs --texts`.

## Rules

- "tu", never "vous". When Gav speaks, he says "je". (app)
- Short. Half the texts have 3 words or fewer, 9 in 10 have 11 or fewer. Two sentences at most. (app)
- No exclamation marks, no long dashes. There are none in the 308 texts of each language. (app)
- No AI tone: no empty enthusiasm, no list of three, no "Découvrez", "Plongez", "Profitez", "Oups". (user)
- Never claim what the app doesn't know: "horaire non précisé" beats a wrong hour. If a fact comes from volunteers or an estimate, the text says it. (README, user)
- If the user puts the text in quotes or says "exactly this", use it as it is.
- Say if you change an existing text, and show the old one. (user)

## Examples

Good: "Je n'ai rien trouvé d'assez sûr pour ce week-end. Je regarde à nouveau à ta prochaine visite." / "I haven't found anything I'm sure enough about for this weekend. I'll look again next time you visit." Honest, then what happens next.
Good: "Demain, une nouvelle trouvaille." / "A new find tomorrow." Two natural sentences, not one translated.
Bad: asked for "a message that says the event was cancelled", answering "Cet événement a été annulé !" It repeats the request and leaves the person stuck.

Test it: ask "what should the app say when the phone has no network?"
