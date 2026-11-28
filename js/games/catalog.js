// Game catalogue: names, player counts, options and how-to-play text.
// Each game's rules engine and view live in js/games/<id>.js and load on demand.

const sel = (key, label, def, choices) => ({ key, label, type: 'select', default: def, choices });
const tog = (key, label, def) => ({ key, label, type: 'toggle', default: def });

export const CATALOG = {
  chess: {
    name: 'Chess', min: 2, max: 2, icon: '♞', bg: 'linear-gradient(135deg,#8d5a3b,#4a2c1a)',
    blurb: 'The classic. Pick 2D, flat-3D or full 3D boards in Settings.',
    options: [
      sel('clock', 'Clock', 'none', [['none', 'No clock'], ['180+2', '3 min + 2s'], ['300+0', '5 min'], ['600+0', '10 min'], ['900+10', '15 min + 10s']]),
      sel('colors', 'Colours', 'random', [['random', 'Random'], ['first', 'First player is White'], ['second', 'First player is Black']]),
    ],
    rules: ['Tap a piece, then tap where it should go (or drag it). Legal squares light up.',
      'Castling: move the king two squares toward the rook. Promotion asks which piece you want.',
      'Checkmate, resignation, timeout or an accepted draw ends the game. Stalemate, threefold repetition, the 50-move rule and bare kings are draws.'],
  },
  catan: {
    name: 'Catan', min: 2, max: 4, icon: '🐑', bg: 'linear-gradient(135deg,#f2b134,#d1495b)',
    blurb: 'Beginner island from the rulebook. Settle, trade, build. First to 10 points.',
    options: [
      sel('target', 'Points to win', '10', [['8', '8 (quick)'], ['10', '10'], ['12', '12 (long)']]),
      tog('friendly', 'Friendly robber (can’t rob players with 2 points or less)', false),
    ],
    rules: ['Setup: each player places a settlement and a road, then the order reverses for a second pair. Your second settlement pays out its neighbouring hexes.',
      'Your turn: roll (or play a Knight first). Every hex with that number pays its settlements 1 card and cities 2. The robber’s hex pays nothing.',
      'A 7: everyone with more than 7 cards discards half, then you move the robber and steal a card from a neighbour.',
      'Build with the costs on the card beside the board. Settlements need a road leading to them and two empty corners between buildings.',
      'Trade 4:1 with the bank anytime. A 3:1 harbor lets you trade any 3 identical cards; a 2:1 harbor only takes its own resource. Offer trades to players too.',
      'Development cards: Knight (move the robber), Road Building, Year of Plenty, Monopoly, Victory Point. One per turn, not the turn you buy it.',
      'Longest Road (5+) and Largest Army (3+ knights) are worth 2 points each.'],
  },
  splendor: {
    name: 'Splendor', min: 2, max: 4, icon: '💎', bg: 'linear-gradient(135deg,#5f3dc4,#1c7ed6)',
    blurb: 'Gem merchants. Buy mines, ships and shops; nobles visit the best. First to 15.',
    options: [sel('target', 'Prestige to win', '15', [['12', '12 (quick)'], ['15', '15'], ['18', '18 (long)']])],
    rules: ['On your turn do one thing: take gems, reserve a card, or buy a card.',
      'Take 3 different gems, or 2 of one colour if 4 or more of it are on the table. You can hold 10 tokens.',
      'Reserve a face-up card or the top of a deck and take a gold joker. You can hold 3 reserved cards.',
      'Each card you own is a permanent gem discount. Nobles visit automatically when your cards match their tile (3 prestige).',
      'When someone reaches the target, the round finishes so everyone has had the same number of turns.'],
  },
  jaipur: {
    name: 'Jaipur', min: 2, max: 2, icon: '🐪', bg: 'linear-gradient(135deg,#e8590c,#c2255c)',
    blurb: 'Two traders in the bazaar. Sell goods while prices are high. Best of three.',
    options: [sel('rounds', 'Match', '3', [['1', 'Single round'], ['3', 'Best of three']])],
    rules: ['On your turn take cards OR sell cards.',
      'Take one good, take all camels, or swap 2+ market cards for the same number of your goods and/or camels. Hand limit 7 (camels sit in your herd).',
      'Sell any number of one good. Diamonds, gold and silver need at least 2. Earlier sales earn bigger tokens; selling 3, 4 or 5 earns a bonus token.',
      'The round ends when 3 goods run out of tokens or the deck is empty. Most camels gets 5. Highest rupees wins the round.'],
  },
  uno: {
    name: 'Uno', min: 2, max: 10, icon: '🌈', bg: 'linear-gradient(135deg,#e03131,#f59f00 35%,#2f9e44 65%,#1971c2)',
    blurb: 'Match colour or number. Includes the brutal No Mercy mode.',
    options: [
      sel('mode', 'Mode', 'classic', [['classic', 'Classic (108 cards)'], ['nomercy', 'No Mercy (168 cards)']]),
      tog('stack', 'Classic: stack +2 on +2 and +4 on +4', false),
    ],
    rules: ['Match the top card by colour, number or symbol. Wilds go on anything and you pick the colour.',
      'Can’t play? Draw one; play it if it fits. (No Mercy: keep drawing until you can play.)',
      'Down to one card? Tap UNO! before someone catches you, or draw 2.',
      'No Mercy: stack draw cards of equal or higher value, 7 swaps hands, 0 passes all hands along, Skip Everyone, Discard All, Colour Roulette, and 25 cards knocks you out.'],
  },
  courtpiece: {
    name: 'Court Piece', min: 4, max: 4, group: 'cards', icon: '♠', bg: 'linear-gradient(135deg,#2b8a3e,#0b7285)',
    blurb: 'Rang. Partners sit opposite and need 7 hands together.',
    options: [sel('target', 'Points to win', '10', [['5', '5'], ['10', '10'], ['15', '15']])],
    rules: ['Partners sit opposite (seats 1 & 3 vs 2 & 4). Rearrange seats in the lobby.',
      'Everyone gets 5 cards; the player after the dealer picks trump (rang). Then the rest are dealt.',
      'Follow suit if you can, otherwise play anything. Highest trump wins the hand, else highest of the suit led.',
      'First team to 7 hands wins the deal. Winning the first 7 hands in a row is a Court!',
      'Scoring: trump team 1 point (Court 3); defending team 2 points (Court 4).'],
  },
  callbreak: {
    name: 'Call Break', min: 4, max: 4, group: 'cards', icon: '📣', bg: 'linear-gradient(135deg,#1c1c3c,#5f3dc4)',
    blurb: 'Call how many hands you’ll make. Spades are always trump.',
    options: [
      sel('rounds', 'Rounds', '5', [['3', '3'], ['5', '5'], ['7', '7']]),
      tog('strict', 'Making 2 or more extra hands counts as a miss', true),
    ],
    rules: ['13 cards each. Everyone calls how many hands they will make (1–8).',
      'Follow suit and beat the highest card if you can. Out of the suit? Play a spade that wins if you have one.',
      'Make at least your call: score the call (+0.1 per extra hand). Fall short: lose the call.',
      'With the strict rule on, making 2 or more hands above your call also loses the call.'],
  },
  teendo: {
    name: '3-2-5', min: 3, max: 3, group: 'cards', icon: '3·2·5', bg: 'linear-gradient(135deg,#f76707,#d6336c)',
    blurb: 'Teen Do Paanch. Targets of 5, 3 and 2 hands rotate round the table.',
    options: [sel('deals', 'Deals', '6', [['3', '3'], ['6', '6'], ['9', '9']])],
    rules: ['30 cards (8 and up, plus 7♥ and 7♠), 10 each. Targets: the player after the dealer needs 5 hands and picks trump from their first 5 cards; the next needs 3; the dealer needs 2.',
      'Follow suit if you can, otherwise play anything. Highest trump wins, else highest of the suit led.',
      'Short of your target? Next deal, the players who made extra pull one face-down card from you per hand owed and give one back.',
      'Targets rotate each deal. Score = hands above or below your targets. Highest total wins.'],
  },
  rummy: {
    name: 'Indian Rummy', min: 2, max: 6, group: 'cards', icon: '🃏', bg: 'linear-gradient(135deg,#c92a2a,#862e9c)',
    blurb: '13 cards. Two sequences (one pure), wild joker, lowest points wins.',
    options: [sel('deals', 'Deals', '3', [['1', '1'], ['3', '3'], ['5', '5']])],
    rules: ['Draw from the deck or the open pile, then discard. Arrange your 13 cards into sequences and sets.',
      'You need two sequences and one must be pure (no joker). Printed jokers and the wild joker rank fill gaps.',
      'Tap Declare when your 13 cards are all grouped; the 14th card is discarded.',
      'Others score their unmatched cards (face cards and aces 10), max 80. Without two sequences all cards count. Drop before drawing: 20; later: 40.',
      'Lowest total after all deals wins.'],
  },
  holdem: {
    name: 'Texas Hold’em', min: 2, max: 9, group: 'cards', icon: '🪙', bg: 'linear-gradient(135deg,#087f5b,#1d3b2f)',
    blurb: 'No-limit poker with play chips. Last one with chips wins.',
    options: [
      sel('chips', 'Starting chips', '1000', [['500', '500'], ['1000', '1,000'], ['2000', '2,000'], ['5000', '5,000']]),
      sel('blinds', 'Blinds', '10', [['5', '5 / 10'], ['10', '10 / 20'], ['25', '25 / 50'], ['50', '50 / 100']]),
      tog('levels', 'Blinds double every 10 hands', true),
    ],
    rules: ['Two private cards each, five shared cards: flop (3), turn (1), river (1).',
      'Bet after each stage: fold, check, call, raise or go all-in.',
      'Best five-card hand wins: straight flush, four of a kind, full house, flush, straight, three of a kind, two pair, pair, high card.',
      'All-in players can only win what they matched; the rest forms side pots.'],
  },
  bluff: {
    name: 'Bluff', min: 2, max: 10, group: 'cards', icon: '🤥', bg: 'linear-gradient(135deg,#e64980,#7048e8)',
    blurb: 'Claim a rank, play face down, call the liars.',
    options: [sel('decks', 'Decks', 'auto', [['auto', 'Auto (2 decks for 6+)'], ['1', '1 deck'], ['2', '2 decks']])],
    rules: ['All cards are dealt. The first player places 1–4 cards face down and names a rank.',
      'Everyone after must claim that same rank, or pass.',
      'Anyone can shout Bluff! on the last play. Lied? The liar takes the pile. Truth? The caller takes it.',
      'When everyone passes, the pile is cleared and the last player to play starts a new rank.',
      'Empty your hand (and survive any bluff call) to win.'],
  },
  ninetynine: {
    name: '99', min: 2, max: 8, group: 'cards', icon: '99', bg: 'linear-gradient(135deg,#343a40,#c92a2a)',
    blurb: 'Keep adding to the count. Push it past 99 and you lose a life.',
    options: [
      sel('lives', 'Lives', '3', [['1', '1'], ['3', '3'], ['5', '5']]),
      tog('twists', 'Twists: 4 reverses, 9 holds, 10 takes away 10', true),
    ],
    rules: ['Everyone holds 3 cards. Play one, add it to the count, then draw.',
      'Ace = 1, 2–10 = their value, Jack and Queen = 10, King jumps the count straight to 99.',
      'With twists: 4 reverses direction (adds 0), 9 holds the count (adds 0), 10 subtracts 10.',
      'If every card you hold would take the count over 99, you lose a life and a new round starts. Last player with lives wins.'],
  },
  gofish: {
    name: 'Go Fish', min: 2, max: 6, group: 'cards', icon: '🐟', bg: 'linear-gradient(135deg,#1098ad,#364fc7)',
    blurb: 'Ask for ranks, collect books of four. Go fish!',
    options: [],
    rules: ['7 cards each (5 with 4 or more players). Ask any player for a rank you hold.',
      'If they have it, they hand over every card of that rank and you ask again.',
      'If not: Go Fish! Draw from the pond. Drawing the rank you asked for lets you go again.',
      'Four of a kind is a book. Most books when all 13 are made wins.'],
  },
};

export const GROUPS = [
  { title: 'Board & party games', ids: ['chess', 'catan', 'splendor', 'jaipur', 'uno'] },
  { title: 'Playing cards', ids: ['courtpiece', 'callbreak', 'teendo', 'rummy', 'holdem', 'bluff', 'ninetynine', 'gofish'] },
];

const cache = {};
export async function loadGame(id) {
  if (!CATALOG[id]) throw new Error('Unknown game ' + id);
  if (!cache[id]) cache[id] = import(`./${id}.js`);
  return cache[id];
}

export function defaultOpts(id) {
  return Object.fromEntries((CATALOG[id]?.options || []).map((o) => [o.key, o.default]));
}
