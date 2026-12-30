# Decks of cards

A deck of cards is an item of the campaign with `deck` set to its kind. The `cards` command moves its cards and remembers where each is; the rules of a game are the master's. When the player draws, plays or turns a card, `ask` with `pick` lets them touch it on their page, and the master hears only what they may see. The engine ships two kinds: [tarot](../decks/tarot/deck.yaml), seventy-eight cards to read fate, and [italian](../decks/italian/deck.yaml), forty cards for games at the inn.

## Where a kind of deck is

A folder `decks/<id>/`, looked for in the campaign, then in its extensions, its game system and the engine; the nearest wins. An adventure brings its own.

```text
decks/<id>/
  deck.yaml           the deck and its cards
  words/<code>.yaml   their names in another language (optional)
  images/             their pictures (optional)
```

## deck.yaml

| Key | Meaning |
|---|---|
| `title` | the deck's name |
| `about` | one line: what it is for, and the worlds it suits |
| `back` | the picture on the back of its cards, in the folder; a deck of the campaign with an `image` of its own shows that |
| `reversible` | `true` when a card may come out upside down, as in tarots |
| `sealed` | `true` when the player must not know its cards before they come out: no drawing for fun |
| `cards` | its cards, in order |

Each card has a `name`, once in the deck, and what it needs of these:

| Key | Meaning |
|---|---|
| `suit`, `value` | its suit, and its value as a number |
| `count` | how many copies the deck has, 1 if left out |
| `image` | its picture, in the folder, as `images/heron.svg` |
| `look` | what is seen on it, for the master to tell |
| `meaning`, `reversed` | what it means, and what it means upside down |

```yaml
title: Omens of the Marsh
about: Three cards the ferrymen draw before a crossing.
reversible: true
cards:
  - name: The Heron
    look: a grey heron on one leg in still water
    meaning: patience, a safe crossing
    reversed: a wait that costs dear
  - name: The Lantern
    count: 2
```

## words/&lt;code&gt;.yaml

`title`, `about`, and `cards` with each card's name in that language. The campaign keeps the names of `deck.yaml`; players and master read the translated ones, and either finds a card.

```yaml
title: Presagi della palude
cards:
  The Heron: L'Airone
  The Lantern: La Lanterna
```

## Where a card lies

The places are those of any game, with no rule of one: the deck, a hand, the table with its slots, the discards, someone's pile, and away, out of play. A pile is the cards a character won, kept by them. A card laid face up at the bottom of the deck or in a pile lies across under it, seen by all: a trump, a sweep.

## Its pictures

All cards are 3:5, upright; PNG, JPEG, WebP or SVG. A card without a picture shows its value and its name. The player plays on the dashboard's Decks page, which gets from `view` with `decks` only the cards they have seen; a move with `secret`, as a cheat's, leaves each card where they last saw it.

`rpg validate` says what does not read; for a game system, the test kit's `systemChecks` does.
