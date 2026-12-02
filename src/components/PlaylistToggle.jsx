import { usePlaylist, usePlaylistActions } from '../hooks/usePlaylist.js'
import { useT } from '../i18n/I18nContext.jsx'
import { hasSurah } from '../playlist.js'
import { Heart } from './Icons.jsx'
import { useToast } from './Toast.jsx'

/** Add / remove a surah to the playlist. variant: 'icon' | 'chip' */
export default function PlaylistToggle({ id, name, variant = 'icon', className = '' }) {
  const t = useT()
  const on = hasSurah(usePlaylist(), id)
  const { toggle } = usePlaylistActions()
  const toast = useToast()
  const label = t(on ? 'plToggle.remove' : 'plToggle.add', { name })
  const click = (e) => {
    e.preventDefault()
    e.stopPropagation()
    toggle(id)
    toast(t(on ? 'plToggle.removed' : 'plToggle.added'))
  }
  return variant === 'chip' ? (
    <button type="button" className={`chip-btn pl-chip${on ? ' on' : ''} ${className}`} aria-pressed={on} onClick={click} aria-label={label}>
      <Heart filled={on} width={16} height={16} /> {on ? t('plToggle.chipIn') : t('plToggle.chipOut')}
    </button>
  ) : (
    <button type="button" className={`pl-add${on ? ' on' : ''} ${className}`} aria-pressed={on} aria-label={label} title={label} onClick={click}>
      <Heart filled={on} width={18} height={18} />
    </button>
  )
}
