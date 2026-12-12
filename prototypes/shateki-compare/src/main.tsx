import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './ui/App';
import { GameViewport } from './ui/GameViewport';
import { startSession } from './ui/logStore';
import { exhibitFromUrl, loadSettings } from './ui/settings';
import { isDesignViewport } from './ui/viewport';
import './styles.css';

// 外側のページは 1280×800 の iframe を出すだけ。ゲームは iframe の中で動く（#71。ケーキと同じ仕組み）
const inGame = isDesignViewport();

// 起動をログに残す（画面のイベントより先に。設定はこの時点のものを全部残す）。
// ゲームが動く iframe の中だけで残す（外側でも残すと、1回の起動が2回に数えられる）
if (inGame) startSession(exhibitFromUrl() ? 'exhibit' : 'dev', loadSettings());

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {inGame ? <App /> : <GameViewport />}
  </StrictMode>,
);

import './ui/GameLayout.css';

import './ui/Festival.css';
