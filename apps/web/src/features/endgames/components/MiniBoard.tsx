import { parseFenPieces, pieceUrl, squareToXY } from '../../../shared/Board/index.ts';

/** A small still picture of a position, turned to the trainee's side. */
export function MiniBoard({ fen, orientation, className = '' }: { fen: string; orientation: 'white' | 'black'; className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={`relative aspect-square shrink-0 overflow-hidden rounded-md ${className}`}
      style={{ background: 'repeating-conic-gradient(var(--color-sq-dark) 0 25%, var(--color-sq-light) 0 50%) 0 0 / 25% 25%' }}
    >
      {[...parseFenPieces(fen)].map(([sq, code]) => {
        const { col, row } = squareToXY(sq, orientation);
        return <img key={sq} src={pieceUrl(code)} alt="" className="absolute h-[12.5%] w-[12.5%]" style={{ left: `${col * 12.5}%`, top: `${row * 12.5}%` }} />;
      })}
    </div>
  );
}
