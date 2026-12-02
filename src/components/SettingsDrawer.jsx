import { useSettings } from '../hooks/useSettings.jsx'
import { useT } from '../i18n/I18nContext.jsx'
import { LANGS, LANG_NAMES } from '../i18n/translate.js'
import { pickText } from '../lib/arabicText.js'
import { SAMPLE } from '../lib/sampleText.js'
import Modal from './Modal.jsx'
import ReciterSelect from './ReciterSelect.jsx'
import TajweedLegend from './reader/TajweedLegend.jsx'
import { Segmented, Switch } from './Toggle.jsx'

export default function SettingsDrawer() {
  const t = useT()
  const { settings, set, drawerOpen, setDrawerOpen } = useSettings()
  return (
    <Modal open={drawerOpen} onClose={() => setDrawerOpen(false)} title={t('settings.title')} variant="drawer">
      <section className="set-group">
        <h3>{t('settings.language')}</h3>
        <Segmented label={t('settings.languageLabel')} value={settings.lang} onChange={(v) => set({ lang: v })}
          options={LANGS.map((l) => ({ value: l, label: LANG_NAMES[l] }))} />
      </section>

      <section className="set-group">
        <h3>{t('settings.arabicSize')}</h3>
        <p className="ar-sample" lang="ar" dir="rtl">{pickText(SAMPLE, settings.arabicFont)}</p>
        <div className="range-row">
          <span aria-hidden="true" className="ar-sm" lang="ar">ع</span>
          <input type="range" min="24" max="60" step="2" value={settings.arabicSize} aria-label={t('settings.arabicSize')}
            onChange={(e) => set({ arabicSize: Number(e.target.value) })} />
          <span aria-hidden="true" className="ar-lg" lang="ar">ع</span>
          <output>{settings.arabicSize}px</output>
        </div>
      </section>

      <section className="set-group">
        <h3>{t('settings.arabicFont')}</h3>
        <Segmented label={t('settings.arabicFont')} value={settings.arabicFont} onChange={(v) => set({ arabicFont: v })}
          options={[{ value: 'uthmani', label: 'Uthmani (quran.com)' }, { value: 'amiri', label: 'Amiri' }]} />
      </section>

      <section className="set-group">
        <h3>{t('settings.translations')}</h3>
        <Switch label={t('settings.malay')} hint="Abdullah Muhammad Basmeih" checked={settings.showMs} onChange={(v) => set({ showMs: v })} />
        <Switch label={t('settings.english')} hint="Saheeh International" checked={settings.showEn} onChange={(v) => set({ showEn: v })} />
      </section>

      <section className="set-group">
        <h3>{t('settings.aids')}</h3>
        <Switch label={t('settings.tajweed')} hint={t('settings.tajweedHint')} checked={settings.tajweed} onChange={(v) => set({ tajweed: v })} />
        {settings.tajweed && <TajweedLegend className="in-drawer" />}
        <Switch label={t('settings.wordAudio')} hint={t('settings.wordAudioHint')} checked={settings.wordAudio} onChange={(v) => set({ wordAudio: v })} />
      </section>

      <section className="set-group">
        <h3>{t('settings.view')}</h3>
        <Segmented label={t('settings.viewMode')} value={settings.view} onChange={(v) => set({ view: v })}
          options={[{ value: 'verse', label: t('settings.viewVerse') }, { value: 'mushaf', label: t('settings.viewMushaf') }]} />
      </section>

      <section className="set-group">
        <h3>{t('settings.theme')}</h3>
        <Segmented label={t('settings.theme')} value={settings.theme} onChange={(v) => set({ theme: v })}
          options={[{ value: 'dark', label: t('settings.themeDark') }, { value: 'light', label: t('settings.themeLight') }, { value: 'system', label: t('settings.themeAuto') }]} />
      </section>

      <section className="set-group">
        <h3><label htmlFor="qari-settings">{t('settings.reciter')}</label></h3>
        <ReciterSelect id="qari-settings" />
      </section>

      <section className="set-group">
        <h3>{t('settings.playback')}</h3>
        <Switch label={t('settings.follow')} hint={t('settings.followHint')} checked={settings.follow} onChange={(v) => set({ follow: v })} />
        <Switch label={t('settings.keepAwake')} hint={t('settings.keepAwakeHint')} checked={settings.keepAwake} onChange={(v) => set({ keepAwake: v })} />
        <Switch label={t('settings.bismillah')} hint={t('settings.bismillahHint')} checked={settings.reciteBismillah} onChange={(v) => set({ reciteBismillah: v })} />
        <Switch label={t('settings.taawwudh')} hint={t('settings.taawwudhHint')} checked={settings.reciteTaawwudh} onChange={(v) => set({ reciteTaawwudh: v })} />
        <Switch label={t('settings.autoAdvance')} hint={t('settings.autoAdvanceHint')} checked={settings.autoAdvance} onChange={(v) => set({ autoAdvance: v })} />
      </section>

      <section className="set-group">
        <button className="btn google" disabled aria-disabled="true">{t('auth.signInSoon')}</button>
        <p className="muted small">{t('settings.localNote')}</p>
      </section>
    </Modal>
  )
}
