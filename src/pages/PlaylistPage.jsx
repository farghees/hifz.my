import PlaylistPanel from '../components/playlist/PlaylistPanel.jsx'
import { useTitle } from '../hooks/useTitle.js'

export default function PlaylistPage() {
  useTitle('Senarai Main')
  return (
    <section className="playlist-page">
      <header className="view-head">
        <p className="eyebrow">Playlist</p>
        <h1>Senarai Main</h1>
        <p className="muted">Susun surah kegemaran anda dan dengar berturut-turut.</p>
      </header>
      <PlaylistPanel />
    </section>
  )
}
