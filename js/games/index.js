// Game registry. Each module exports: meta, setup, move, result, describe, toAct,
// optional removePlayer, and the view functions render(root, vm) / reset().
import * as chess from './chess.js';
import * as clash from './clash.js';
import * as bluff from './bluff.js';
import * as holdem from './holdem.js';
import * as rummy from './rummy.js';
import * as market from './market.js';
import * as gems from './gemguild.js';
import * as hex from './hexlands.js';

export const GAME_LIST = [chess, clash, bluff, holdem, rummy, market, gems, hex];
export const GAMES = Object.fromEntries(GAME_LIST.map((g) => [g.meta.id, g]));

export function defaultOptions(G) {
  return Object.fromEntries((G.meta.options || []).map((o) => [o.key, o.default]));
}
