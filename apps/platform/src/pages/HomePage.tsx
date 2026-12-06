import { useEffect } from 'react'
import { GameCard } from '../components/GameCard'
import { games, type GameEntry } from '../data/games'
import { logStore, PLATFORM_GAME } from '../log/logStore'

export function HomePage() {
  useEffect(() => {
    logStore.log(PLATFORM_GAME, 'home_view')
  }, [])

  const handleOpen = (game: GameEntry): void => {
    logStore.log(PLATFORM_GAME, 'game_open', { gameId: game.id })
  }

  return (
    <main className="home">
      <div className="home__bg" aria-hidden="true" />
      <header className="home__header">
        <h1 className="home__title">カズロジック</h1>
        <p className="home__prompt">あそぶお<ruby>店<rt>みせ</rt></ruby>を えらんでね！</p>
      </header>
      <ul className="home__games">
        {games.map((game) => (
          <li key={game.id}>
            <GameCard game={game} onOpen={handleOpen} />
          </li>
        ))}
      </ul>
    </main>
  )
}
