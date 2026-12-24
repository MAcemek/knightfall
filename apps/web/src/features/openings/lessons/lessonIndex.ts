/** The catalogue: what the cards show. The lessons themselves are loaded on demand (loadLesson.ts). */

export type Level = 'Beginner' | 'Intermediate' | 'Advanced';

export interface LessonMeta {
  id: string;
  title: string;
  side: 'w' | 'b';
  level: Level;
  /** One line, no jargon. */
  blurb: string;
  /** Family name in opening-lines.json. */
  family: string | null;
  /** Moves leading to the position shown on the card. */
  preview: string;
}

const m = (id: string, title: string, side: 'w' | 'b', level: Level, family: string | null, preview: string, blurb: string): LessonMeta =>
  ({ id, title, side, level, family, preview, blurb });

/** In the order they are suggested. */
export const LESSON_INDEX: readonly LessonMeta[] = [
  m('italian-game', 'Italian Game', 'w', 'Beginner', 'Italian Game', 'e4 e5 Nf3 Nc6 Bc4', 'Bring your pieces out fast and aim at the weakest square near the black king.'),
  m('caro-kann', 'Caro-Kann Defense', 'b', 'Beginner', 'Caro-Kann Defense', 'e4 c6 d4 d5', 'A solid answer to 1.e4 that keeps your king safe and your pieces free.'),
  m('london-system', 'London System', 'w', 'Beginner', 'London System', 'd4 d5 Bf4 Nf6 e3', 'One dependable setup you can play against almost anything.'),
  m('qgd', "Queen's Gambit Declined", 'b', 'Beginner', "Queen's Gambit Declined", 'd4 d5 c4 e6', 'Hold your ground in the centre and develop calmly against 1.d4.'),
  m('four-knights', 'Four Knights', 'w', 'Beginner', 'Four Knights Game', 'e4 e5 Nf3 Nc6 Nc3 Nf6', 'The calmest start there is: knights out, bishops out, castle.'),
  m('scandinavian', 'Scandinavian Defense', 'b', 'Beginner', 'Scandinavian Defense', 'e4 d5', 'Challenge the centre on move one and get a simple game.'),
  m('scotch-game', 'Scotch Game', 'w', 'Beginner', 'Scotch Game', 'e4 e5 Nf3 Nc6 d4', 'Open the centre early and give your pieces room.'),
  m('two-knights', 'Two Knights Defense', 'b', 'Intermediate', 'Italian Game', 'e4 e5 Nf3 Nc6 Bc4 Nf6', 'Meet the Italian Game by hitting back instead of waiting.'),
  m('queens-gambit', "Queen's Gambit", 'w', 'Beginner', "Queen's Gambit Accepted", 'd4 d5 c4', 'Offer a side pawn to take over the middle of the board.'),
  m('ruy-lopez', 'Ruy Lopez', 'w', 'Intermediate', 'Ruy Lopez', 'e4 e5 Nf3 Nc6 Bb5', 'The classic way to put long, patient pressure on Black.'),
  m('french-defense', 'French Defense', 'b', 'Intermediate', 'French Defense', 'e4 e6 d4 d5', 'Build a strong wall of pawns, then attack the base of White\'s.'),
  m('petrov', "Petrov's Defense", 'b', 'Intermediate', "Petrov's Defense", 'e4 e5 Nf3 Nf6', 'Copy the attack instead of defending, and keep things balanced.'),
  m('slav-defense', 'Slav Defense', 'b', 'Intermediate', 'Slav Defense', 'd4 d5 c4 c6', 'Protect your centre and still let your light bishop out.'),
  m('vienna-game', 'Vienna Game', 'w', 'Intermediate', 'Vienna Game', 'e4 e5 Nc3 Nf6 f4', 'Develop first, then strike with the f-pawn.'),
  m('sicilian-alapin', 'Sicilian: Alapin', 'w', 'Intermediate', 'Sicilian Defense', 'e4 c5 c3', 'A clear plan against the Sicilian with far less to memorise.'),
  m('english-opening', 'English Opening', 'w', 'Intermediate', 'English Opening', 'c4 e5 Nc3', 'Start from the side and control the centre from a distance.'),
  m('pirc-defense', 'Pirc Defense', 'b', 'Intermediate', 'Pirc Defense', 'e4 d6 d4 Nf6 Nc3 g6', 'Let White build a big centre, then chip away at it.'),
  m('kings-gambit', "King's Gambit", 'w', 'Intermediate', "King's Gambit Accepted", 'e4 e5 f4', 'Give up a pawn on move two for open lines and attacking chances.'),
  m('sicilian-open', 'Sicilian: Najdorf', 'b', 'Advanced', 'Sicilian Defense', 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6', 'The most ambitious answer to 1.e4, with chances for both sides.'),
  m('sicilian-dragon', 'Sicilian Dragon', 'b', 'Advanced', 'Sicilian Defense', 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 g6', 'Aim your bishop down the long diagonal and race to attack.'),
  m('kings-indian', "King's Indian Defense", 'b', 'Advanced', "King's Indian Defense", 'd4 Nf6 c4 g6 Nc3 Bg7 e4 d6', 'Stay back at first, then launch an attack on the king.'),
  m('nimzo-indian', 'Nimzo-Indian Defense', 'b', 'Advanced', 'Nimzo-Indian Defense', 'd4 Nf6 c4 e6 Nc3 Bb4', 'Pin a knight early and fight for the centre with your pieces.'),
  m('catalan', 'Catalan Opening', 'w', 'Advanced', 'Catalan Opening', 'd4 Nf6 c4 e6 g3', 'Queen\'s Gambit ideas with a long-range bishop behind them.'),
  m('dutch-defense', 'Dutch Defense', 'b', 'Advanced', 'Dutch Defense', 'd4 f5', 'Grab space on the kingside from the very first move.'),
];
