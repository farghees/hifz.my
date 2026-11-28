import { usePlaylist, usePlaylistActions } from '../hooks/usePlaylist.js'
import { hasSurah } from '../playlist.js'
import { Heart } from './Icons.jsx'
import { useToast } from './Toast.jsx'

/** Add / remove a surah to the "Senarai Main" playlist. variant: 'icon' | 'chip' */
export default function PlaylistToggle({ id, name, variant = 'icon', className = '' }) {
  const on = hasSurah(usePlaylist(), id)
  const { toggle } = usePlaylistActions()
  const toast = useToast()
  const label = on ? `Buang ${name} dari Senarai Main` : `Tambah ${name} ke Senarai Main`
  const click = (e) => {
    e.preventDefault()
    e.stopPropagation()
    toggle(id)
    toast(on ? 'Dibuang dari Senarai Main' : 'Ditambah ke Senarai Main')
  }
  return variant === 'chip' ? (
    <button type="button" className={`chip-btn pl-chip${on ? ' on' : ''} ${className}`} aria-pressed={on} onClick={click} aria-label={label}>
      <Heart filled={on} width={16} height={16} /> {on ? 'Dalam senarai' : 'Senarai Main'}
    </button>
  ) : (
    <button type="button" className={`pl-add${on ? ' on' : ''} ${className}`} aria-pressed={on} aria-label={label} title={label} onClick={click}>
      <Heart filled={on} width={18} height={18} />
    </button>
  )
}
