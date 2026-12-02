import { useNavigate } from 'react-router-dom'
import { useSettings } from '../../hooks/useSettings.jsx'
import { useT } from '../../i18n/I18nContext.jsx'
import { Segmented } from '../Toggle.jsx'

export default function ReaderToolbar({ surah }) {
  const t = useT()
  const { settings, set } = useSettings()
  const navigate = useNavigate()
  return (
    <div className="toolbar" role="region" aria-label={t('toolbar.label')}>
      <Segmented label={t('toolbar.mode')} value={settings.view} onChange={(v) => set({ view: v })}
        options={[{ value: 'verse', label: t('toolbar.verse') }, { value: 'mushaf', label: t('toolbar.mushaf') }]} small />
      {settings.view === 'verse' && (
        <div className="chips" role="group" aria-label={t('toolbar.translations')}>
          <button className={'chip-btn' + (settings.showMs ? ' on' : '')} aria-pressed={settings.showMs} onClick={() => set({ showMs: !settings.showMs })}>{t('toolbar.malay')}</button>
          <button className={'chip-btn' + (settings.showEn ? ' on' : '')} aria-pressed={settings.showEn} onClick={() => set({ showEn: !settings.showEn })}>{t('toolbar.english')}</button>
        </div>
      )}
      <div className="chips" role="group" aria-label={t('toolbar.aids')}>
        <button className={'chip-btn' + (settings.tajweed ? ' on' : '')} aria-pressed={settings.tajweed} onClick={() => set({ tajweed: !settings.tajweed })} title={t('toolbar.tajweedTitle')}>{t('toolbar.tajweed')}</button>
        <button className={'chip-btn' + (settings.wordAudio ? ' on' : '')} aria-pressed={settings.wordAudio} onClick={() => set({ wordAudio: !settings.wordAudio })} title={t('toolbar.wordAudioTitle')}>{t('toolbar.wordAudio')}</button>
      </div>
      {surah && (
        <label className="jump-select">
          <span>{t('toolbar.jump')}</span>
          <select className="select sm" value="" aria-label={t('toolbar.jumpAria')} onChange={(e) => e.target.value && navigate(`/surah/${surah.id}/${e.target.value}`)}>
            <option value="" disabled>{t('toolbar.jumpPlaceholder')}</option>
            {Array.from({ length: surah.n }, (_, i) => <option key={i} value={i + 1}>{t('toolbar.verseOption', { n: i + 1 })}</option>)}
          </select>
        </label>
      )}
    </div>
  )
}
