# TR Tracker 1.1.0

A SillyTavern extension made for the **Tokyo Revengers — Living World** card. It keeps track of what the street thinks of you: your crew, every crew's opinion of you, which crews are gone, police heat, territory, rumours, your changes to canon, and a named trait if your character has one.

## Install

1. Unzip so the folder sits at `SillyTavern/data/<your user>/extensions/TR-Tracker` (older builds: `SillyTavern/public/scripts/extensions/third-party/TR-Tracker`). The **Install extension** button only takes a git link, so use the folder for this zip.
2. Reload. You'll find **卍 TR Tracker** in the Extensions panel, and a small 卍 badge in a Living World chat. Click the badge to open the tracker. You can drag it anywhere.

It turns on by itself once a reply has the card's panel (a `Date: 2005 | Aug 3 | ...` line). Other chats are left alone and cost nothing.

## The tabs

| Tab | What it shows |
|---|---|
| **Factions** | Every crew that exists in your year: Active or Gone, who leads it, your rank if it's your crew, and its opinion of you as a **number and a word** (−100 Hunted · Enemy · Bad blood · Nobody · Known · Respected · Trusted · Family +100), with the reason for the last change and its history. |
| **Gone** (bottom of Factions) | Crews that were disbanded, dissolved, absorbed or broken, greyed out, with the date and how it ended. |
| **Crew** | Your crew's roster. The top is the crew's leadership in your year. The story adds people, and marks them hurt, jailed, left or dead. A "met" tag shows who you've shared a scene with. |
| **Police** | Each ward's heat from the card's `Police heat:` line: Quiet → Noticed → Swept → Pinned → Recorded. A record is permanent. |
| **Territory** | Who holds which ward, and where you are now. |
| **Rumours** | What people are saying about you, true or not. |
| **Changes** | Your goals against canon events, from the card's `Changes:` line, with each step (goal → live → done), plus module lines. |
| **Impulse** | Only shows up if your character has a named trait. It's modelled on how Mikey's dark impulse works in canon: Dormant · Stirring · Surfacing · Taking over · Aftermath. It shows in the body first (stillness, the face going blank, flat far-away eyes, short words, a cold the room feels). It's still you and you still choose. Afterwards it's spent: blank, too normal, or sleeping it off. **It rarely moves:** ordinary days, banter, small fights and insults don't touch it. One reply can raise it by 10 at most, and one story day by 15, unless there's a real loss or a breakout. It cools 5 a day when left alone. Each real loss leaves a permanent weight it never settles below. The tab also lists what settles it, what feeds it, what it carries, and every episode. |

## How it updates

- **From the panel.** It reads the card's Date, Location, Arc, Crew, Cast, Standing, Police heat, Changes and Module lines. It never writes into the panel.
- **From the story.** Each turn it gives the AI a short summary (about 350 to 650 tokens; a trait is the bigger half). When something changes, the AI ends its reply with one hidden line, for example `<!--TRT rep=Brahman+10:won in B1 | rumour=...-->`. You never see that line, and old ones are removed before the chat goes back to the AI.
- **Rescan.** The **↻ Rescan** button asks the AI to re-read the story and correct the board. It can only read what fits in your context size, so on a very long chat the oldest messages are out of its reach. Use it on an old chat, or if the AI forgot a change. **Undo last rescan** takes it back.
- **By hand.** Use the ±5 buttons, *Mark disbanded / absorbed*, *It's back*, and *This is my crew*.

Swipes, edits and deleted messages update the tracker the way they update the story.

**Your own crews.** A crew the card doesn't know, such as a gang you founded, gets its own card as soon as the panel's Crew line or the story names it.

## No spoilers, and canon is not forced

- A crew appears only once it exists in your year. Future crews and future events are never shown, and they are never sent to the AI.
- A crew that canon ended **before your campaign started** starts in the Gone section. In a 2008 start, for example, Toman, Tenjiku and Valhalla are history.
- A crew that canon ends **during** your campaign stays active until the story ends it. If you save Brahman, Brahman stays on the board.

## Traits

The tracker picks up a named trait from your start's `About me:` line when it's a capitalised name ending in Impulse, Instinct, Urge, Rage, Frenzy, Berserk, Bloodlust, Blackout or Hunger. You can also set any trait with `/trt-trait Your Trait Name`, or the AI can name it in the story. Plain words like "angry" are never treated as a trait.

## Slash commands

`/trt` opens the tracker. `/trt-status` · `/trt-rep Brahman +10 why` (or `=35` to set) · `/trt-gone Brahman dissolved how` · `/trt-back Toman` · `/trt-trait Name` (or `off`) · `/trt-rumour text` · `/trt-rescan` · `/trt-undo-rescan`

## Plays well with others

Everything is namespaced `trt-`. It doesn't touch the card, the panel, Megumin Suite, the DID System or other trackers, and its prompt goes in its own slot (`TR_TRACKER`, depth 1, which you can change in settings).

## Tests

`tests/core.test.mjs` (plain node) checks the logic. `tests/smoke.dom.mjs` (needs `jsdom`) runs the whole extension in a fake SillyTavern page.
