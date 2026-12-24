import { parseFenPieces, pieceUrl, squareToXY } from '../../shared/Board/index.ts';

/** A small still picture of a position, for the lesson cards. */
export function MiniBoard({ fen, orientation }: { fen: string; orientation: 'white' | 'black' }) {
  return (
    <svg viewBox="0 0 8 8" className="h-24 w-24 shrink-0 rounded-lg" aria-hidden>
      {Array.from({ length: 64 }, (_, i) => (
        <rect key={i} x={i % 8} y={Math.floor(i / 8)} width={1} height={1} fill={((i % 8) + Math.floor(i / 8)) % 2 ? '#8a6a4f' : '#e8d5b5'} />
      ))}
      {[...parseFenPieces(fen)].map(([sq, code]) => {
        const { col, row } = squareToXY(sq, orientation);
        return <image key={sq} href={pieceUrl(code)} x={col} y={row} width={1} height={1} />;
      })}
    </svg>
  );
}
