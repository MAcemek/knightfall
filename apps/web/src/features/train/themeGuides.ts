/** A short beginner guide for every training theme. Original text; examples are checked by themeGuides.test.ts. */

export interface ThemeGuide {
  what: string;
  tips: readonly string[];
  example: {
    /** The player to move is the one who finds the move. */
    fen: string;
    /** UCI moves, player first. The first one is the best move. */
    moves: readonly string[];
    why: string;
  };
}

const g = (what: string, tips: string[], fen: string, moves: string, why: string): ThemeGuide => ({
  what,
  tips,
  example: { fen, moves: moves.split(' '), why },
});

export const THEME_GUIDES: Readonly<Record<string, ThemeGuide>> = {
  fork: g(
    'One piece attacks two or more things at once. Your opponent can only save one of them.',
    ['Look for knight jumps that give check and hit a second piece.', 'Watch for enemy pieces that nothing is protecting.'],
    'r3k3/8/8/1N6/8/8/6P1/4K3 w - - 0 1', 'b5c7 e8d7 c7a8',
    'The knight checks the king and attacks the rook. The king moves, then you take the rook.',
  ),
  pin: g(
    'A piece cannot move, or should not, because something more valuable stands behind it on the same line.',
    ['Look for the enemy king or queen on a line with a smaller piece.', 'Bishops, rooks and queens make pins.'],
    '4k3/8/2q5/8/P7/8/8/4KB2 w - - 0 1', 'f1b5 c6b5 a4b5',
    'The queen is stuck in front of its king. It can only take the bishop, and your pawn takes it back.',
  ),
  skewer: g(
    'You attack a valuable piece, and when it moves you win the piece behind it.',
    ['Look for two enemy pieces on one line, the bigger one in front.', 'Checks along a row, file or diagonal often work.'],
    '8/8/8/q3k3/8/8/8/6KR w - - 0 1', 'h1h5 e5d6 h5a5',
    'The check makes the king step aside, and the queen behind it falls.',
  ),
  discoveredAttack: g(
    'You move one piece out of the way and another piece behind it starts attacking.',
    ['Find your rook, bishop or queen blocked by your own piece.', 'Move the blocker with a threat or a check of its own.'],
    '3q2k1/7p/8/8/8/3B4/8/3R2K1 w - - 0 1', 'd3h7 g8h7 d1d8',
    'The bishop gets out of the way with a check, so your rook can take the queen next.',
  ),
  deflection: g(
    'You force a defender away from the job it is doing.',
    ['Ask which single piece is holding your opponent together.', 'Attack that piece, or make it choose between two jobs.'],
    '5rk1/5ppp/5n2/8/4P3/3B3Q/5PPP/6K1 w - - 0 1', 'e4e5 f6d5 h3h7',
    'The pawn chases away the knight that was guarding h7, then the queen mates there.',
  ),
  attraction: g(
    'You force a piece, often the king, onto a bad square and then hit it there.',
    ['Look for a check that must be answered by a capture.', 'After the capture, look for a fork or another check.'],
    '3q2k1/5pp1/8/6N1/8/8/8/6KR w - - 0 1', 'h1h8 g8h8 g5f7 h8g8 f7d8',
    'The rook pulls the king into the corner, where the knight can fork king and queen.',
  ),
  sacrifice: g(
    'You give up material on purpose to get something better, such as checkmate or a bigger piece.',
    ['Check every capture and check, even ones that seem to lose a piece.', 'Count what happens after the other side takes.'],
    '6rk/R3R3/7K/4P2p/4bn2/8/8/8 w - - 3 44', 'e7h7 e4h7 a7h7',
    'The first rook is given away so the second one can mate on the same square.',
  ),
  hangingPiece: g(
    'A piece is left with no protection, so you can simply take it.',
    ['Before every move, check which enemy pieces have no defender.', 'Make sure the capture does not walk into anything.'],
    '4k3/8/8/3n4/8/8/8/3QK3 w - - 0 1', 'd1d5',
    'Nothing protects the knight, so the queen takes it for free.',
  ),
  trappedPiece: g(
    'A piece has no safe square to go to, so you can win it.',
    ['Watch for pieces deep in your half or stuck at the edge.', 'Block the escape squares first, then attack.'],
    '4k3/8/8/8/8/8/bPP5/2K5 w - - 0 1', 'b2b3 e8e7 c1b2',
    'The pawn shuts the bishop in. Next move your king comes to take it.',
  ),
  intermezzo: g(
    'An in-between move: before the obvious capture, you slip in a stronger threat.',
    ['Do not recapture without thinking.', 'Look for a check or a bigger threat first.'],
    '6k1/5pp1/1p6/8/8/4P1P1/1q3r1P/2R1Q1K1 w - - 0 32', 'c1c8 g8h7 e1f2',
    'The check comes first and moves your rook to safety. Only then do you take the rook on f2.',
  ),
  clearance: g(
    'You move a piece away so that a square or a line is free for another one.',
    ['Ask which of your own pieces is in the way.', 'It is best to clear it with a check, so there is no time to stop you.'],
    '8/4K3/5P2/8/8/3k4/R6p/7r b - - 4 66', 'h1e1 e7f8 h2h1q',
    'The rook leaves h1 with a check, and the pawn gets a new queen there.',
  ),
  quietMove: g(
    'A strong move that is not a check or a capture, but sets up a threat that cannot be stopped.',
    ['When checks do not work, look for a move that takes away squares.', 'Ask what you would threaten if it stayed your turn.'],
    'k7/8/2K5/8/8/8/8/7R w - - 0 1', 'c6b6 a8b8 h1h8',
    'The king step gives no check, but it takes away every escape except one, and mate follows.',
  ),
  defensiveMove: g(
    'A careful move that stops your opponent from winning material or checkmating you.',
    ['First find what your opponent wants to do next.', 'Then block it, move away, or make an escape square.'],
    '4r1k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1', 'h2h3 e8e1 g1h2',
    'Black wanted to mate on e1. The pawn move gives your king a square to run to.',
  ),
  capturingDefender: g(
    'You take the piece that protects something, then collect what it was protecting.',
    ['Find the defender of the square or piece you want.', 'Check whether you can trade it off right away.'],
    '5rk1/5ppp/5n2/6B1/8/3B3Q/5PPP/6K1 w - - 0 1', 'g5f6 g7f6 h3h7',
    'The knight was the only guard of h7. Take it, and the queen mates.',
  ),
  mateIn1: g(
    'You can checkmate with a single move.',
    ['Look at every check you can give.', 'Ask whether the king can move, block or capture.'],
    'k7/7Q/1K6/8/8/8/8/8 w - - 0 1', 'h7b7',
    'The queen lands next to the king, protected by your own king. There is nowhere to go.',
  ),
  mateIn2: g(
    'You can force checkmate in two moves, whatever your opponent does.',
    ['Start with checks, since they leave few replies.', 'Picture every reply before you move.'],
    '4k3/7R/4K3/6r1/8/8/8/8 w - - 0 49', 'h7h8 g5g8 h8g8',
    'The rook checks, the black rook has to block, and you take it with mate.',
  ),
  mateIn3: g(
    'You can force checkmate in three moves.',
    ['Drive the king where it has fewer squares.', 'Keep checking if you can, and make sure no escape opens.'],
    '7k/8/5p2/4q1pK/6P1/4n2Q/8/8 w - - 0 34', 'h5g6 h8g8 h3h7 g8f8 h7f7',
    'A king step opens a check from the queen, which then chases the black king to mate.',
  ),
  mateIn4: g(
    'You can force checkmate in four moves.',
    ['Count the defenders of the last row or of the king.', 'If each check can only be blocked, keep taking the blockers.'],
    '6k1/R3rppp/4b3/8/4P3/5PP1/3r2PK/8 w - - 0 34', 'a7a8 e6c8 a8c8 d2d8 c8d8 e7e8 d8e8',
    'Black can only block each check. Your rook takes every blocker until none are left.',
  ),
  backRankMate: g(
    'A rook or queen mates a king on its first row, where its own pawns block the way out.',
    ['Look for a king with three pawns in front that have not moved.', 'Count who can defend or block on that row.'],
    '6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1', 'd1d8',
    'The king is boxed in by its own pawns and nothing can block the rook.',
  ),
  doubleCheck: g(
    'Two of your pieces give check at the same time. The king has to move.',
    ['Move a piece that is blocking your rook, bishop or queen, and check with it too.', 'Blocking or capturing cannot save the defender.'],
    '4k3/1q6/8/8/4N3/8/8/4R1K1 w - - 0 1', 'e4d6 e8d8 d6b7',
    'Knight and rook both give check. The king must run, and you take the queen.',
  ),
  discoveredCheck: g(
    'You move a piece and uncover a check from the piece behind it.',
    ['Find your rook, bishop or queen aimed at the king through your own piece.', 'The moving piece is free to make a threat of its own.'],
    '8/6B1/r4P2/4k1K1/8/8/8/8 w - - 3 69', 'f6f7 e5e6 f7f8q',
    'The pawn steps forward and uncovers a check from the bishop. The king moves, and the pawn gets a queen.',
  ),
  smotheredMate: g(
    'A knight mates a king that is boxed in by its own pieces.',
    ['Look for a king whose own pieces fill the squares around it, and a knight that can reach it.', 'A queen check next to the king can force a rook to take and fill the last square.'],
    '5r1k/6pp/7N/8/8/1Q6/8/6K1 w - - 0 1', 'b3g8 f8g8 h6f7',
    'The queen is given up so the rook has to take it and box in its own king. Then the knight mates.',
  ),
  anastasiaMate: g(
    'A knight takes away the escape squares, and a rook or queen mates along the edge file.',
    ['Look for a king on the edge file with its own pawn beside it, and a knight that can cover its other squares, often from e7.', 'Once the knight is in place, look for a rook or queen check on the edge file.'],
    '8/4N1pk/8/8/8/3R4/8/6K1 w - - 0 1', 'd3h3',
    'The knight covers both squares the king could step to, and the rook mates along the edge.',
  ),
  arabianMate: g(
    'A rook mates right next to the cornered king, protected by a knight that often covers the escape square too.',
    ['Look for a king in the corner and a knight two diagonal squares away from that corner.', 'Bring the rook to the square beside the king once the knight protects it.'],
    '7k/R7/5N2/8/8/8/8/6K1 w - - 0 1', 'a7h7',
    'The knight protects the rook and covers the last square beside the king.',
  ),
  operaMate: g(
    'A rook mates right next to the king, often on the back rank, protected by a bishop.',
    ['Look for your bishop guarding a square next to the king where your rook can land with check.', 'Check that the king has no square to step to past the rook.'],
    '4k3/5p2/8/6B1/8/8/8/3RK3 w - - 0 1', 'd1d8',
    'The bishop protects the rook, so the king cannot take it and has nowhere to go.',
  ),
  epauletteMate: g(
    "The king's own pieces, often rooks at its sides like shoulder pads, block its way out, and a queen or rook mates.",
    ['Look for a king with its own pieces right beside it, often rooks, that leave it little room.', 'Find a queen or rook check that covers every square left.'],
    '3rkr2/8/8/8/8/7Q/8/6K1 w - - 0 1', 'h3e6',
    'The two rooks box in their own king, and the queen covers every square in front of it.',
  ),
  pillsburysMate: g(
    'A rook mates, often along the back rank, while a bishop covers the squares the king would run to.',
    ['Look for your bishop already covering a square the king needs, and a rook that can give check.', 'An open line that leads to the king is where the rook belongs.'],
    '5rk1/5p1p/5B2/8/8/8/8/3R3K w - - 0 1', 'd1g1',
    'The bishop covers the corner and the square between the pawns, and the rook checks on the open file.',
  ),
  hookMate: g(
    'A rook mates next to the king, protected by a knight that a pawn protects.',
    ['Look for a rook, a knight and a pawn that can support each other in a chain next to the king.', 'See which squares the knight takes away while it guards the rook.'],
    'R7/5kp1/6N1/5P2/8/8/8/6K1 w - - 0 1', 'a8f8',
    'The pawn protects the knight and the knight protects the rook, so the king can take neither.',
  ),
  bodenMate: g(
    'A bishop mates a king blocked by its own pieces, while your other bishop usually covers a crossing diagonal.',
    ['Look for a king hemmed in by its own pieces and two of your bishops that can reach crossing diagonals.', 'A sacrifice can drag a pawn off the diagonal your second bishop needs.'],
    '2kr4/pp1n4/2p5/8/5B2/5Q2/4B3/6K1 w - - 0 1', 'f3c6 b7c6 e2a6',
    'The queen pulls the b7 pawn away, and the two bishops mate on crossing diagonals.',
  ),
  dovetailMate: g(
    'A queen mates diagonally next to the king, and its two free squares are blocked by its own pieces.',
    ['Look for a king with two of its own pieces on one side, and a protected square diagonally next to it on the other side for your queen.', 'The queen needs a protector, or the king simply takes it.'],
    '2r5/1pk5/8/8/8/3Q4/8/3R2K1 w - - 0 1', 'd3d6',
    'The rook protects the queen, and the only squares she does not cover are filled by the black rook and pawn.',
  ),
  kingsideAttack: g(
    'An attack on a king that sits on the side of the board nearest the h-file.',
    ['Count attackers and defenders around the king.', 'Watch for weak squares next to the pawns, such as g7 and h7.'],
    '5rk1/5p1p/5PpQ/8/8/8/8/6K1 w - - 0 1', 'h6g7',
    'The far-advanced pawn protects the queen, so the king cannot take it. Checkmate.',
  ),
  queensideAttack: g(
    'An attack on a king that sits on the side of the board nearest the a-file.',
    ['Open files and diagonals toward the king.', 'Look for a protected queen check close to the king.'],
    '2kr3r/1ppb4/5q2/1p1Q4/3b3p/P4B2/2P3PN/4RK2 w - - 0 28', 'd5b7',
    'The bishop on f3 protects the queen on b7, so this is checkmate.',
  ),
  exposedKing: g(
    'The enemy king has little cover, so checks can win material or mate.',
    ['Look for queen checks that also attack a loose piece.', 'Keep your own king safe while you chase theirs.'],
    '4k3/8/8/b7/8/8/8/3Q2K1 w - - 0 1', 'd1h5 e8d8 h5a5',
    'The queen checks the open king and attacks the bishop at the same time.',
  ),
  advancedPawn: g(
    'A pawn far up the board is close to becoming a queen, and that wins games.',
    ['Push it if nothing can catch it.', 'Use your other pieces to remove whatever blocks it.'],
    '8/8/1P6/8/6k1/8/8/4K3 w - - 0 1', 'b6b7 g4f5 b7b8q',
    'The black king is too far away, so the pawn walks in.',
  ),
  promotion: g(
    'A pawn reaches the last row and turns into a new piece.',
    ['A queen is usually best.', 'Sometimes a knight is better, because it can check from new squares.'],
    '8/3P4/8/8/8/1k6/8/4K3 w - - 0 1', 'd7d8q',
    'The pawn reaches the last row and you get a queen.',
  ),
  zugzwang: g(
    'Your opponent would be fine if they could pass, but every move they have makes things worse.',
    ['It happens mostly in endgames with few pieces.', 'Look for a move that keeps the position the same and hands over the turn.'],
    '8/8/1K6/3p4/3Pk3/8/8/8 w - - 0 1', 'b6c5 e4f4 c5d5',
    'Now Black must move the king away from its pawn, and you take it.',
  ),
  rookEndgame: g(
    'An endgame where each side has rooks and pawns, but no other pieces.',
    ['Keep your rook active and check from far away.', 'Watch for checks that run through the king into the rook.'],
    '8/8/8/8/R2K2k1/5r2/8/8 b - - 11 64', 'f3f4 d4d5 f4a4',
    'The check moves the king off the row, and the rook behind it is lost.',
  ),
  pawnEndgame: g(
    'Only kings and pawns are left. The king becomes a fighting piece.',
    ['Bring your king forward.', 'Attack pawns that cannot move away.'],
    '8/8/8/K7/8/1p1k4/1P6/8 w - - 2 59', 'a5b4 d3d4 b4b3',
    'The black pawn is stuck, so your king walks up and takes it.',
  ),
  bishopEndgame: g(
    'An endgame with bishops and pawns.',
    ['A bishop only ever reaches one colour of square.', 'Look for long diagonals with two targets on them.'],
    '6b1/8/4k3/8/8/8/P7/3BK3 w - - 0 1', 'd1b3 e6d6 b3g8',
    'The check forces the king off the diagonal, and you take the bishop behind it.',
  ),
  knightEndgame: g(
    'An endgame with knights and pawns.',
    ['Knights are slow, so passed pawns are very strong.', 'A check can lure the enemy knight away from a pawn.'],
    '8/8/5nk1/8/5KPP/2N5/1p6/8 b - - 2 64', 'f6d5 c3d5 b2b1q',
    'The knight gives itself up to drag the white knight away, and the pawn becomes a queen.',
  ),
  queenEndgame: g(
    'An endgame with queens and pawns.',
    ['Queens give many checks, so keep your king covered.', 'Look for a check with the enemy queen further along the same line.'],
    '7q/8/8/8/3k4/8/8/1Q4K1 w - - 0 1', 'b1b2 d4c4 b2h8',
    'The check runs through the king to the queen. The king moves, and you take the queen.',
  ),
};
