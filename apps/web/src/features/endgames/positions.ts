/**
 * The endgame library: sections, topics and drill positions, in study order. In every position the trainee is to
 * move; the tablebase plays the other side. Kept small on purpose (the Train hub reads it): coach text is in
 * lessons.ts. Every goal is proven with `node scripts/check-endgames.mjs`, which pins the answers in
 * tablebase.fixture.json. Ids are what progress is saved under, so never change one.
 */

export type EndgameSectionId = 'mates' | 'pawns' | 'minor' | 'rooks' | 'queens' | 'imbalances';
export type EndgameGoal = 'win' | 'draw';

export interface EndgameSection {
  id: EndgameSectionId;
  title: string;
  blurb: string;
  /** Piece pictures for the card (file names in public/pieces). */
  pieces: readonly ('wK' | 'wQ' | 'wR' | 'wB' | 'wN' | 'wP' | 'bK' | 'bQ' | 'bR' | 'bB' | 'bN' | 'bP')[];
}

export interface EndgameTopic {
  id: string;
  section: EndgameSectionId;
  title: string;
}

export interface EndgamePosition {
  id: string;
  topic: string;
  title: string;
  /** win: deliver checkmate. draw: hold the draw until the game ends or `holdMoves` moves have been played. */
  goal: EndgameGoal;
  /** The trainee. Always the side to move in `fen`. */
  side: 'w' | 'b';
  fen: string;
  difficulty: 1 | 2 | 3;
  /** Draws only: how many of your moves count as holding. */
  holdMoves?: number;
}

export const SECTIONS: readonly EndgameSection[] = [
  { id: 'mates', title: 'Checkmates', blurb: 'Finish off a lone king, or a king with a rook.', pieces: ['wK', 'wQ', 'wR'] },
  { id: 'pawns', title: 'Pawn endings', blurb: 'Opposition, key squares and pawn races.', pieces: ['wK', 'wP', 'bP'] },
  { id: 'minor', title: 'Minor pieces', blurb: 'Bishops and knights, with and against pawns.', pieces: ['wB', 'wN', 'bP'] },
  { id: 'rooks', title: 'Rook endings', blurb: 'The endings you will meet most often.', pieces: ['wR', 'wP', 'bR'] },
  { id: 'queens', title: 'Queen endings', blurb: 'Checks, pins and promotions.', pieces: ['wQ', 'bQ', 'bP'] },
  { id: 'imbalances', title: 'Imbalances', blurb: 'When the two sides have different pieces.', pieces: ['wR', 'bN', 'bB'] },
];

const T = (section: EndgameSectionId, id: string, title: string): EndgameTopic => ({ id, section, title });

export const TOPICS: readonly EndgameTopic[] = [
  T('mates', 'two-rooks', 'Two Rooks Mate'),
  T('mates', 'queen-mate', 'Queen Mate'),
  T('mates', 'rook-mate', 'Rook Mate'),
  T('mates', 'two-bishops', 'Two Bishops Mate'),
  T('mates', 'bishop-knight', 'Bishop and Knight Mate'),
  T('mates', 'queen-rook', 'Queen vs Rook'),
  T('pawns', 'kp-win', 'Winning King and Pawn'),
  T('pawns', 'kp-draw', 'Drawn King and Pawn'),
  T('pawns', 'int-win', 'Intermediate Wins'),
  T('pawns', 'int-draw', 'Intermediate Draws'),
  T('pawns', 'adv-win', 'Advanced Wins'),
  T('pawns', 'adv-draw', 'Advanced Draws'),
  T('minor', 'bishop', 'Bishop'),
  T('minor', 'knight', 'Knight'),
  T('minor', 'knight-bishop', 'Knight vs Bishop'),
  T('minor', 'knight-pawns', 'Knight vs Pawns'),
  T('minor', 'bishop-pawns', 'Bishop vs Pawns'),
  T('rooks', 'rook-win', 'Winning Rook Endings'),
  T('rooks', 'rook-draw', 'Drawn Rook Endings'),
  T('rooks', 'rook-pawns', 'Rook vs Pawns'),
  T('queens', 'queen-basic', 'Basic Queen Endings'),
  T('queens', 'queen-defend', 'Defending Queen Endings'),
  T('queens', 'queen-advanced', 'Advanced Queen Endings'),
  T('queens', 'queen-pawns', 'Queen vs Pawns'),
  T('imbalances', 'rook-minor', 'Rook vs Minor Piece'),
  T('imbalances', 'rook-minors', 'Rook vs Two Minor Pieces'),
  T('imbalances', 'queen-rooks', 'Queen vs Two Rooks'),
  T('imbalances', 'basic-imbalance', 'Basic Imbalances'),
  T('imbalances', 'adv-imbalance', 'Advanced Imbalances'),
];

/** A position. Draws pass `holdMoves`; wins leave it out. */
function P(id: string, topic: string, difficulty: 1 | 2 | 3, title: string, fen: string, holdMoves?: number): EndgamePosition {
  const side = fen.split(' ')[1] === 'b' ? 'b' : 'w';
  const base = { id, topic, difficulty, title, fen, side } as const;
  return holdMoves === undefined ? { ...base, goal: 'win' } : { ...base, goal: 'draw', holdMoves };
}

export const ENDGAMES: readonly EndgamePosition[] = [

  // two-rooks
  P('two-rooks-1', 'two-rooks', 1, 'The ladder finish', '8/4k3/R7/8/8/8/8/1R4K1 w - - 0 1'),
  P('two-rooks-2', 'two-rooks', 1, 'Rook under attack', '8/8/8/8/8/2k5/1R5R/6K1 w - - 0 1'),
  P('two-rooks-3', 'two-rooks', 2, 'Build the fence', '8/8/8/4k3/8/8/8/R5KR w - - 0 1'),
  P('two-rooks-4', 'two-rooks', 2, 'Push from the middle', '8/8/8/3k4/8/8/6R1/6KR w - - 0 1'),

  // queen-mate
  P('queen-mate-1', 'queen-mate', 1, 'The net is almost closed', '8/4k3/8/4K3/8/8/8/7Q w - - 0 1'),
  P('kqk', 'queen-mate', 1, 'King and queen against king', '8/8/8/4k3/8/8/2Q5/4K3 w - - 0 1'),
  P('queen-mate-3', 'queen-mate', 1, 'Beware the stalemate', '7k/5Q2/8/8/8/8/8/6K1 w - - 0 1'),
  P('queen-mate-4', 'queen-mate', 2, 'From the far corner', '8/8/8/8/8/2k5/8/K6Q w - - 0 1'),
  P('queen-mate-5', 'queen-mate', 2, 'Mate as Black', '4k3/8/8/8/8/8/1q6/6K1 b - - 0 1'),

  // rook-mate
  P('rook-mate-1', 'rook-mate', 1, 'Quiet step, then mate', '7k/8/5K2/8/8/8/8/R7 w - - 0 1'),
  P('rook-mate-2', 'rook-mate', 1, 'Face to face', '8/8/8/3k4/8/3K4/8/7R w - - 0 1'),
  P('krk', 'rook-mate', 1, 'King and rook against king', '8/8/8/4k3/8/8/8/R3K3 w - - 0 1'),
  P('rook-mate-4', 'rook-mate', 2, 'Bring the king across', '8/8/4k3/8/8/8/8/K6R w - - 0 1'),
  P('rook-mate-5', 'rook-mate', 2, 'Mate as Black', 'r3k3/8/8/8/8/4K3/8/8 b - - 0 1'),

  // two-bishops
  P('two-bishops-1', 'two-bishops', 1, 'Corner finish', '7k/8/5K2/8/8/8/8/2BB4 w - - 0 1'),
  P('two-bishops-2', 'two-bishops', 1, 'Close the door', '1k6/8/2K5/8/8/8/8/2B2B2 w - - 0 1'),
  P('kbbk', 'two-bishops', 2, 'Two bishops against king', '8/8/8/4k3/8/8/8/2B1KB2 w - - 0 1'),
  P('two-bishops-4', 'two-bishops', 2, 'Make the wall', '8/8/3k4/8/8/8/8/2B2BK1 w - - 0 1'),
  P('two-bishops-5', 'two-bishops', 3, 'From the start squares', '4k3/8/8/8/8/8/8/2B1KB2 w - - 0 1'),

  // bishop-knight
  P('bishop-knight-1', 'bishop-knight', 1, 'The right corner', 'k7/8/2K5/8/3N4/8/8/5B2 w - - 0 1'),
  P('bishop-knight-2', 'bishop-knight', 2, 'Corner h8', '6k1/8/6K1/8/8/8/8/1NB5 w - - 0 1'),
  P('bishop-knight-3', 'bishop-knight', 3, 'Drive it across', '5k2/8/4BK2/4N3/8/8/8/8 w - - 0 1'),
  P('kbnk', 'bishop-knight', 3, 'Bishop and knight against king', '8/8/8/4k3/8/8/8/1N2KB2 w - - 0 1'),
  P('bishop-knight-5', 'bishop-knight', 3, 'The whole job', '8/8/8/4k3/8/8/8/2B1K1N1 w - - 0 1'),

  // queen-rook
  P('queen-v-rook', 'queen-rook', 2, 'Queen against rook', '8/8/8/4k3/8/8/r7/3QK3 w - - 0 1'),
  P('queen-rook-2', 'queen-rook', 2, 'Philidor\'s queen puzzle', '1k6/1r6/2K5/Q7/8/8/8/8 w - - 0 1'),
  P('queen-v-rook-hard', 'queen-rook', 3, 'The rook is far away', '8/8/8/8/8/2k5/r7/3QK3 w - - 0 1'),
  P('queen-rook-4', 'queen-rook', 3, 'Rook on the seventh', '4k3/7r/8/8/8/8/8/Q3K3 w - - 0 1'),
  P('queen-rook-5', 'queen-rook', 3, 'Escape the check', '3k4/3r4/3K4/8/8/8/8/4Q3 w - - 0 1'),

  // kp-win
  P('kp-win-1', 'kp-win', 1, 'Bring help', '6k1/8/8/8/8/8/1P6/K7 w - - 0 1'),
  P('key-squares', 'kp-win', 1, 'Reach the key square', '4k3/8/3K4/4P3/8/8/8/8 w - - 0 1'),
  P('kp-win-3', 'kp-win', 1, 'King on the sixth', '4k3/8/4K3/4P3/8/8/8/8 w - - 0 1'),
  P('opposition', 'kp-win', 2, 'Win the opposition', '8/8/8/2k5/8/8/3PK3/8 w - - 0 1'),
  P('kp-win-5', 'kp-win', 2, 'King before pawn', '8/8/5k2/8/8/5K2/5P2/8 w - - 0 1'),

  // kp-draw
  P('rook-pawn', 'kp-draw', 1, 'The edge pawn draw', '7k/8/5K2/7P/8/8/8/8 b - - 0 1', 8),
  P('kp-draw-2', 'kp-draw', 1, 'Step into the square', '8/8/8/8/P7/5k2/8/7K b - - 0 1', 12),
  P('blockade', 'kp-draw', 2, 'Block the pawn', '8/8/3k4/3P4/3K4/8/8/8 b - - 0 1', 12),
  P('kp-draw-4', 'kp-draw', 2, 'Stand in the way', '4k3/8/4P3/4K3/8/8/8/8 b - - 0 1', 12),
  P('kp-draw-5', 'kp-draw', 2, 'Take the opposition', '8/4k3/8/3KP3/8/8/8/8 b - - 0 1', 12),

  // int-win
  P('int-win-1', 'int-win', 1, 'Two pawns side by side', '8/8/8/4k3/8/1PP5/8/7K w - - 0 1'),
  P('int-win-2', 'int-win', 1, 'The spare pawn', '8/8/4k3/4p3/4P3/4K3/7P/8 w - - 0 1'),
  P('outside-passer', 'int-win', 2, 'The far passed pawn', '8/5pk1/8/8/8/P7/4K3/8 w - - 0 1'),
  P('int-win-4', 'int-win', 2, 'The breakthrough', '8/pp2k3/8/PPP5/8/8/8/7K w - - 0 1'),
  P('int-win-5', 'int-win', 3, 'King first', '8/8/8/p3k3/8/1P6/P3K3/8 w - - 0 1'),

  // int-draw
  P('int-draw-1', 'int-draw', 1, 'Doubled edge pawns', 'k7/8/P7/P1K5/8/8/8/8 b - - 0 1', 12),
  P('int-draw-2', 'int-draw', 1, 'Sit in front', '8/8/8/5k2/5p2/5p2/8/5K2 w - - 0 1', 12),
  P('int-draw-3', 'int-draw', 1, 'Block or swap', '8/8/4k3/8/3p4/8/4PK2/8 w - - 0 1', 12),
  P('int-draw-4', 'int-draw', 2, 'Nose to nose', '8/8/8/8/1k6/1p6/8/1K6 w - - 0 1', 12),
  P('int-draw-5', 'int-draw', 3, 'Reti\'s famous draw', '7K/8/k1P5/7p/8/8/8/8 w - - 0 1', 12),

  // adv-win
  P('adv-win-1', 'adv-win', 1, 'Shield your pawns', '8/8/6p1/8/5k2/8/5PPK/8 w - - 0 1'),
  P('adv-win-2', 'adv-win', 2, 'Surround the pawn', '8/8/3k4/3p4/8/3K4/3PP3/8 w - - 0 1'),
  P('adv-win-3', 'adv-win', 2, 'Only one way', '8/1p6/8/8/8/1K6/1P3k2/8 w - - 0 1'),
  P('adv-win-4', 'adv-win', 3, 'The square next door', '1k6/1p6/8/1PK5/P7/8/8/8 w - - 0 1'),
  P('adv-win-5', 'adv-win', 3, 'Wait to break through', '8/ppk5/8/PPP5/8/8/8/6K1 w - - 0 1'),
  P('adv-win-6', 'adv-win', 3, 'Triangulation', '8/1p1k4/1P6/2PK4/8/8/8/8 w - - 0 1'),

  // adv-draw
  P('adv-draw-1', 'adv-draw', 1, 'Keep it simple', '8/2p5/3k4/8/1PK5/8/8/8 b - - 0 1', 12),
  P('adv-draw-2', 'adv-draw', 2, 'Fix their pawns', '8/8/8/5p1k/8/5P2/6PK/8 b - - 0 1', 12),
  P('adv-draw-3', 'adv-draw', 2, 'A checking pawn', '8/8/8/6p1/5pk1/8/5PK1/8 w - - 0 1', 12),
  P('adv-draw-4', 'adv-draw', 3, 'Go for the e-pawn', '8/8/3k4/2p5/2P1P3/4K3/8/8 b - - 0 1', 12),

  // bishop
  P('wrong-bishop', 'bishop', 1, 'The wrong-coloured bishop', '7k/8/6K1/7P/8/8/8/5B2 b - - 0 1', 8),
  P('bishop-2', 'bishop', 1, 'The right bishop', '7k/8/8/6KP/8/8/8/2B5 w - - 0 1'),
  P('bishop-3', 'bishop', 2, 'Opposite colours', '8/3k4/3b4/3P4/3K4/8/4B3/8 b - - 0 1', 12),
  P('bishop-4', 'bishop', 2, 'Two pawns, still a draw', '8/4b3/4k3/8/2BPP3/4K3/8/8 b - - 0 1', 12),
  P('bishop-5', 'bishop', 3, 'Break the diagonal', '1k6/8/1PK5/8/8/8/5b2/2B5 w - - 0 1'),

  // knight
  P('knight-1', 'knight', 1, 'Knight supports the pawn', '8/4k3/8/3PK3/8/8/8/1N6 w - - 0 1'),
  P('knight-2', 'knight', 1, 'Hold with a knight', '8/3n4/3k4/8/3P4/3K4/8/6N1 b - - 0 1', 12),
  P('knight-3', 'knight', 2, 'Corner the king', '6k1/8/5K1P/8/6N1/8/8/8 w - - 0 1'),
  P('knight-4', 'knight', 2, 'Watch for forks', '8/8/4k3/8/3PK3/2N5/8/5n2 b - - 0 1', 12),

  // knight-bishop
  P('knight-bishop-1', 'knight-bishop', 1, 'Catch the pawn', '8/8/2k5/8/1PK5/8/3b4/6N1 b - - 0 1', 12),
  P('knight-bishop-2', 'knight-bishop', 1, 'The long diagonal', '8/8/3k4/8/3P4/3K4/2N5/7b b - - 0 1', 12),
  P('knight-bishop-3', 'knight-bishop', 2, 'Hold with the knight', '8/3k4/8/3PK3/8/3B4/8/1n6 b - - 0 1', 12),
  P('knight-bishop-4', 'knight-bishop', 3, 'The trapped knight', 'n7/P1k5/2B5/2K5/8/8/8/8 w - - 0 1'),

  // knight-pawns
  P('knight-pawns-1', 'knight-pawns', 1, 'Knight to the rescue', '8/8/8/1p6/1k6/8/4K3/6N1 w - - 0 1', 12),
  P('knight-pawns-2', 'knight-pawns', 1, 'Two pawns, one knight', '8/8/8/5pp1/6k1/8/6K1/5N2 w - - 0 1', 12),
  P('knight-pawns-3', 'knight-pawns', 2, 'Build a wall', '8/8/8/8/6p1/6kp/8/4N1K1 w - - 0 1', 12),
  P('knight-pawns-4', 'knight-pawns', 2, 'Knight holds, pawn runs', '8/4k3/7p/4N3/5P2/5K2/8/8 w - - 0 1'),
  P('knight-pawns-5', 'knight-pawns', 3, 'Act at once', '8/8/8/8/5k2/1pp5/8/3NK3 w - - 0 1', 12),

  // bishop-pawns
  P('bishop-pawns-1', 'bishop-pawns', 1, 'One good diagonal', '8/8/8/8/1pk5/8/4K3/5B2 w - - 0 1', 12),
  P('bishop-pawns-2', 'bishop-pawns', 1, 'Race the g-pawn', '5k2/8/5K2/6Pp/8/8/8/5B2 w - - 0 1'),
  P('bishop-pawns-3', 'bishop-pawns', 2, 'Keep your pawn', '8/6p1/8/4k3/7P/8/3BK3/8 w - - 0 1'),
  P('bishop-pawns-4', 'bishop-pawns', 2, 'Bishop plus pawn', '8/8/1p6/1k6/8/4B3/1P2K3/8 w - - 0 1'),
  P('bishop-pawns-5', 'bishop-pawns', 3, 'Two pawns at the door', '8/8/8/8/5k2/1pp5/4B3/4K3 w - - 0 1', 12),

  // rook-win
  P('rook-win-1', 'rook-win', 1, 'Almost there', '8/1PK5/8/8/5k2/8/1r6/3R4 w - - 0 1'),
  P('rook-win-2', 'rook-win', 2, 'A check first', 'r7/P4k2/8/8/8/8/1K6/7R w - - 0 1'),
  P('rook-win-3', 'rook-win', 2, 'Start the bridge', '1K6/1P2k3/8/8/8/8/r7/3R4 w - - 0 1'),
  P('lucena', 'rook-win', 3, 'Lucena position', '1K1k4/1P6/8/8/8/8/r7/2R5 w - - 0 1'),
  P('rook-win-5', 'rook-win', 3, 'Cut off the king', '6k1/8/8/8/3PK3/8/r7/5R2 w - - 0 1'),

  // rook-draw
  P('rook-draw-1', 'rook-draw', 1, 'King in front', '8/5k2/R7/5PK1/8/8/8/1r6 b - - 0 1', 12),
  P('philidor', 'rook-draw', 2, 'Philidor position', '4k3/8/r7/3PK3/8/8/8/3R4 b - - 0 1', 15),
  P('rook-draw-3', 'rook-draw', 2, 'The b-pawn', '1k6/8/r7/1PK5/8/8/8/1R6 b - - 0 1', 12),
  P('rook-draw-4', 'rook-draw', 3, 'Only checks and the back row', '6k1/R7/5K2/6P1/8/8/8/1r6 b - - 0 1', 12),
  P('vancura', 'rook-draw', 3, 'Vancura position', '8/8/P4k1r/8/8/8/6K1/R7 b - - 0 1', 15),

  // rook-pawns
  P('rook-pawns-1', 'rook-pawns', 1, 'Get in front', '8/8/8/R7/5pk1/8/8/6K1 w - - 0 1'),
  P('rook-v-pawn', 'rook-pawns', 2, 'Pawn on the second row', '8/8/8/8/8/1k6/6p1/4K2R w - - 0 1'),
  P('rook-pawns-3', 'rook-pawns', 2, 'Too far to win', '8/8/8/8/7K/1kp5/8/7R w - - 0 1', 12),
  P('rook-pawns-4', 'rook-pawns', 3, 'Bring up the king', '8/8/8/8/5K2/1kp5/8/7R w - - 0 1'),
  P('rook-pawns-5', 'rook-pawns', 3, 'Saavedra\'s trick', '8/8/1KP5/3r4/8/8/8/k7 w - - 0 1'),

  // queen-basic
  P('queen-basic-1', 'queen-basic', 1, 'Stop the pawn', '8/8/8/8/8/1kp5/8/4K2Q w - - 0 1'),
  P('queen-basic-2', 'queen-basic', 1, 'Queen against one pawn', '7k/6p1/8/8/8/8/1Q6/6K1 w - - 0 1'),
  P('queen-basic-3', 'queen-basic', 2, 'King and pawn', '8/8/3pk3/8/8/8/8/Q3K3 w - - 0 1'),
  P('queen-basic-4', 'queen-basic', 2, 'Queen against knight', '8/8/8/3k4/3n4/8/8/Q3K3 w - - 0 1'),
  P('queen-basic-5', 'queen-basic', 2, 'Queen against bishop', '8/8/8/4k3/4b3/8/8/3QK3 w - - 0 1'),

  // queen-defend
  P('queen-defend-1', 'queen-defend', 1, 'Check first', '8/8/8/1q6/8/6PK/5k2/3Q4 w - - 0 1', 12),
  P('queen-defend-2', 'queen-defend', 2, 'The one saving check', '8/6k1/8/8/8/1p4K1/2q5/3Q4 w - - 0 1', 12),
  P('queen-defend-3', 'queen-defend', 2, 'Watch the pawn', '6k1/8/8/8/8/1p6/1q4PK/5Q2 w - - 0 1', 12),
  P('queen-defend-4', 'queen-defend', 3, 'Endless checks', '3Q4/8/8/8/8/1k4K1/2p5/7q w - - 0 1', 12),
  P('queen-defend-5', 'queen-defend', 3, 'Stop the runner', '8/P2K4/8/8/8/8/5qk1/2Q5 b - - 0 1', 12),

  // queen-advanced
  P('queen-advanced-1', 'queen-advanced', 1, 'Pawn on the seventh', '4q3/1P6/1K6/5Q2/8/8/7k/8 w - - 0 1'),
  P('queen-advanced-2', 'queen-advanced', 2, 'Queen with check', '8/6PK/8/8/8/1k6/5q2/2Q5 w - - 0 1'),
  P('queen-advanced-3', 'queen-advanced', 2, 'Checks that win', '3k4/8/3P4/1Q1K4/8/8/8/6q1 w - - 0 1'),
  P('queen-advanced-4', 'queen-advanced', 3, 'Escort the pawn', '8/1KP5/8/8/8/6q1/7k/2Q5 w - - 0 1'),

  // queen-pawns
  P('queen-pawns-1', 'queen-pawns', 1, 'King close by', '8/8/8/3K4/8/8/3pk3/7Q w - - 0 1'),
  P('queen-pawns-2', 'queen-pawns', 2, 'Check and step closer', '8/8/8/1K6/8/8/4pk2/1Q6 w - - 0 1'),
  P('queen-pawns-3', 'queen-pawns', 2, 'Pin the pawn', '8/8/8/8/8/2K5/6pk/Q7 w - - 0 1'),
  P('queen-pawns-4', 'queen-pawns', 2, 'The edge pawn trick', '8/8/8/6K1/8/8/p1k5/4Q3 b - - 0 1', 12),
  P('queen-v-pawn-win', 'queen-pawns', 3, 'Bishop pawn, king close', '8/8/8/8/8/1Q6/2p5/K2k4 w - - 0 1'),
  P('queen-v-pawn-draw', 'queen-pawns', 3, 'Bishop pawn, king far', '8/8/8/4Q3/6K1/8/1kp5/8 b - - 0 1', 12),

  // rook-minor
  P('rook-minor-1', 'rook-minor', 1, 'Knight stays close', '8/8/8/4k3/8/4n3/8/R3K3 b - - 0 1', 12),
  P('rook-minor-2', 'rook-minor', 2, 'Cut off the knight', '5k2/8/5K2/8/8/4n3/8/6R1 w - - 0 1'),
  P('rook-minor-3', 'rook-minor', 2, 'Back to the king', '6k1/8/5nK1/8/8/8/8/R7 b - - 0 1', 12),
  P('rook-minor-4', 'rook-minor', 2, 'The safe corner', 'k7/8/1K6/8/8/8/1b6/7R b - - 0 1', 12),
  P('rook-v-bishop', 'rook-minor', 3, 'Bishop holds against the rook', '8/8/8/4k3/8/8/b7/R3K3 b - - 0 1', 20),

  // rook-minors
  P('rook-minors-1', 'rook-minors', 1, 'Two knights cannot force it', '8/8/8/4k3/8/2nn4/8/R3K3 w - - 0 1', 12),
  P('rook-minors-2', 'rook-minors', 2, 'Active rook', '8/8/4k3/8/3bn3/8/8/R3K3 w - - 0 1', 12),
  P('rook-minors-3', 'rook-minors', 2, 'Trade if you can', '6k1/5r2/8/8/3BN3/4K3/8/8 b - - 0 1', 12),
  P('rook-minors-4', 'rook-minors', 2, 'Two bishops', 'r3k3/8/8/8/3BB3/4K3/8/8 b - - 0 1', 12),

  // queen-rooks
  P('queen-rooks-1', 'queen-rooks', 1, 'Keep checking', '3rr1k1/8/8/8/8/8/1Q4K1/8 w - - 0 1', 12),
  P('queen-rooks-2', 'queen-rooks', 1, 'Queen against two rooks', '6k1/5q2/8/8/8/8/6K1/R6R b - - 0 1', 12),
  P('queen-rooks-3', 'queen-rooks', 2, 'Shelter your king', '1r4k1/1r6/8/8/8/8/6PK/4Q3 w - - 0 1', 12),
  P('queen-rooks-4', 'queen-rooks', 3, 'Fork them', '4k3/8/8/8/8/2r5/r7/4K2Q w - - 0 1'),
  P('queen-rooks-5', 'queen-rooks', 3, 'Perpetual check', '7k/6p1/8/8/8/8/rr6/3Q2K1 w - - 0 1', 12),

  // basic-imbalance
  P('basic-imbalance-1', 'basic-imbalance', 1, 'Rook and pawn against knight', '8/8/4k3/8/8/3P4/3K1n2/R7 w - - 0 1'),
  P('basic-imbalance-2', 'basic-imbalance', 1, 'Guard your pawn', '8/8/3k4/4n3/8/3P4/3K4/R7 w - - 0 1'),
  P('basic-imbalance-3', 'basic-imbalance', 1, 'Rook and pawn against bishop', '8/5k2/8/4b3/8/4P3/4K3/R7 w - - 0 1'),
  P('basic-imbalance-4', 'basic-imbalance', 2, 'Queen against rook and pawn', '8/8/8/3kr3/8/8/3PK3/5Q2 w - - 0 1'),
  P('basic-imbalance-5', 'basic-imbalance', 2, 'Break the blockade', '8/2k5/3b4/8/8/3P4/3K4/4R3 w - - 0 1'),

  // adv-imbalance
  P('adv-imbalance-1', 'adv-imbalance', 1, 'Rook against a pawn each', '8/8/8/2pk4/8/8/2PK4/5R2 w - - 0 1'),
  P('adv-imbalance-2', 'adv-imbalance', 2, 'Two pieces against rook and pawn', 'r7/8/8/4k3/3p4/8/3NK3/5B2 b - - 0 1', 12),
  P('adv-imbalance-3', 'adv-imbalance', 2, 'Knight against bishop', '8/8/2k5/2p5/2P5/2K2n2/8/5B2 b - - 0 1', 12),
  P('adv-imbalance-4', 'adv-imbalance', 3, 'Keep the rook safe', '6k1/8/6p1/8/8/8/1R3PK1/2b5 w - - 0 1'),
  P('adv-imbalance-5', 'adv-imbalance', 3, 'Fortress against the queen', '6k1/6p1/8/8/8/6P1/q5K1/2R2N2 w - - 0 1', 12),

];

export function findEndgame(id: string | undefined): EndgamePosition | undefined {
  return ENDGAMES.find((p) => p.id === id);
}
