import { useEffect, useState } from 'react';
import { DESIGN_HEIGHT, DESIGN_WIDTH, designUrl, fitScale } from './viewport';

const getScale = () => fitScale(window.innerWidth, window.innerHeight);

/**
 * 外側のページ（#71）：1280×800 の iframe の中でゲームを動かし、画面に収まるように拡大・縮小する。
 * iframe にするのは、中の CSS・画面の位置・指の位置が、いつも 1280×800 の大きさのままで計算されるようにするため（ケーキと同じ）
 */
export function GameViewport() {
  const [scale, setScale] = useState(getScale);
  const [src] = useState(() => designUrl(window.location.href));

  useEffect(() => {
    const resize = () => setScale(getScale());
    window.addEventListener('resize', resize);
    return () => window.removeEventListener('resize', resize);
  }, []);

  return (
    <div className="game-viewport">
      <div style={{ width: DESIGN_WIDTH * scale, height: DESIGN_HEIGHT * scale, position: 'relative' }}>
        <iframe
          title="ピタまと"
          src={src}
          style={{
            display: 'block', width: DESIGN_WIDTH, height: DESIGN_HEIGHT,
            border: 0, transform: `scale(${scale})`, transformOrigin: 'top left',
          }}
        />
      </div>
    </div>
  );
}
