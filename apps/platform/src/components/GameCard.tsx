import type { GameEntry } from '../data/games'
import { RubyText } from './RubyText'

interface GameCardProps {
  game: GameEntry
  /** 画像をタップしてゲームへ移る直前に呼ばれる（ログ用） */
  onOpen: (game: GameEntry) => void
}

export function GameCard({ game, onOpen }: GameCardProps) {
  const image = (
    <img className="game-card__image" src={game.image} alt="" width={2670} height={2670} draggable={false} />
  )

  if (game.href === undefined) {
    return (
      <div className="game-card">
        {image}
        <span className="game-card__caption"><RubyText segments={game.title} /></span>
      </div>
    )
  }

  return (
    <a className="game-card game-card__link" href={game.href} aria-label={`${game.label}であそぶ`} onClick={() => onOpen(game)}>
      {image}
      {game.hoverImage !== undefined && (
        <img className="game-card__image game-card__image--hover" src={game.hoverImage} alt="" width={2670} height={2670} draggable={false} />
      )}
      <span className="game-card__caption"><RubyText segments={game.title} />であそぶ</span>
    </a>
  )
}
