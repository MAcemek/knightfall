import { useMemo } from 'react';
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom';
import { Chess } from 'chess.js';
import { Board } from '../../shared/Board/index.ts';
import { isTrainableTheme, themeLabel } from '../../shared/themes.ts';
import { Button, Icons, PageHeader, Panel } from '../../shared/ui.tsx';
import { GuideText } from './GuideText.tsx';
import { THEME_GUIDES, type ThemeGuide } from './themeGuides.ts';

/** /train/themes/guide/:theme — what a theme is, with one example. */
export function ThemeGuidePage() {
  const { theme = '' } = useParams();
  const guide = isTrainableTheme(theme) ? THEME_GUIDES[theme] : undefined;
  if (!guide) return <Navigate to="/train" replace />;
  return <Guide theme={theme} guide={guide} />;
}

function Guide({ theme, guide }: { theme: string; guide: ThemeGuide }) {
  const navigate = useNavigate();
  const { fen, moves, why } = guide.example;
  const san = useMemo(() => {
    const chess = new Chess(fen);
    return moves.map((m) => chess.move({ from: m.slice(0, 2), to: m.slice(2, 4), promotion: m[4] }).san);
  }, [fen, moves]);
  const white = fen.split(' ')[1] === 'w';
  const best = moves[0];

  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <PageHeader
        compact
        title={themeLabel(theme)}
        subtitle="Theme guide"
        icon={Icons.target('h-6 w-6')}
        right={
          <Link to="/train" className="inline-flex min-h-11 items-center text-sm font-semibold text-ink-400 transition-colors hover:text-ink-100">
            Back to Train
          </Link>
        }
      />
      <Panel>
        <GuideText guide={guide} />
      </Panel>
      <Panel className="space-y-3">
        <p className="font-bold text-ink-100">
          {white ? 'White' : 'Black'} to move. Best move: <span className="text-ember-400">{san[0]}</span>
        </p>
        <div className="mx-auto w-full max-w-sm">
          <Board
            fen={fen}
            orientation={white ? 'white' : 'black'}
            interactive={false}
            arrows={[{ from: best.slice(0, 2), to: best.slice(2, 4), color: 'green' }]}
          />
        </div>
        <p className="text-sm text-ink-200">{why}</p>
        {san.length > 1 && <p className="font-mono text-sm text-ink-400">{san.join(' ')}</p>}
      </Panel>
      <Button variant="primary" size="lg" className="w-full" onClick={() => navigate(`/train/theme/${theme}`)}>
        Practise this
      </Button>
    </div>
  );
}
