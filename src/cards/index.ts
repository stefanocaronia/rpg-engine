// Decks of cards: the kinds a folder of data declares, where every card of a deck is and who has seen it, and the moves that change it (CRD). No game's rules.
export { type CardFace, type DeckKind, deckKindIds, deckKindProblems, findDeckKind } from "./kind.ts";
export { type Card, type CardItem, cardMoves, cardsToPick, fromOf, holderOf, isFromDeck, isHand, isPile, makeMoves, type Moved, type MoveOrder, pilePlace, places, placeText, settled, type Table, type Viewer } from "./moves.ts";
export { cardsFileName, readDecks, writeDecks } from "./state.ts";
export { believed, type Deck, placeShown, playMoves } from "./told.ts";
