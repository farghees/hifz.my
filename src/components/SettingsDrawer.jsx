import { useSettings } from '../hooks/useSettings.jsx'
import { pickText } from '../lib/arabicText.js'
import { SAMPLE } from '../lib/sampleText.js'
import Bi from './Bi.jsx'
import Modal from './Modal.jsx'
import ReciterSelect from './ReciterSelect.jsx'
import TajweedLegend from './reader/TajweedLegend.jsx'
import { Segmented, Switch } from './Toggle.jsx'

export default function SettingsDrawer() {
  const { settings, set, drawerOpen, setDrawerOpen } = useSettings()
  return (
    <Modal open={drawerOpen} onClose={() => setDrawerOpen(false)} title="Tetapan · Settings" variant="drawer">
      <section className="set-group">
        <h3><Bi ms="Saiz tulisan Arab" en="Arabic size" /></h3>
        <p className="ar-sample" lang="ar" dir="rtl">{pickText(SAMPLE, settings.arabicFont)}</p>
        <div className="range-row">
          <span aria-hidden="true" className="ar-sm" lang="ar">ع</span>
          <input type="range" min="24" max="60" step="2" value={settings.arabicSize} aria-label="Saiz tulisan Arab"
            onChange={(e) => set({ arabicSize: Number(e.target.value) })} />
          <span aria-hidden="true" className="ar-lg" lang="ar">ع</span>
          <output>{settings.arabicSize}px</output>
        </div>
      </section>

      <section className="set-group">
        <h3><Bi ms="Fon Arab" en="Arabic font" /></h3>
        <Segmented label="Fon Arab" value={settings.arabicFont} onChange={(v) => set({ arabicFont: v })}
          options={[{ value: 'uthmani', label: 'Uthmani (quran.com)' }, { value: 'amiri', label: 'Amiri' }]} />
      </section>

      <section className="set-group">
        <h3><Bi ms="Terjemahan" en="Translations" /></h3>
        <Switch label="Bahasa Melayu" hint="Abdullah Muhammad Basmeih" checked={settings.showMs} onChange={(v) => set({ showMs: v })} />
        <Switch label="English" hint="Saheeh International" checked={settings.showEn} onChange={(v) => set({ showEn: v })} />
      </section>

      <section className="set-group">
        <h3><Bi ms="Bantuan mengaji" en="Learning aids" /></h3>
        <Switch label="Tajwid berwarna" hint="Colour-coded tajweed rules in the Arabic text" checked={settings.tajweed} onChange={(v) => set({ tajweed: v })} />
        {settings.tajweed && <TajweedLegend className="in-drawer" />}
        <Switch label="Ketik perkataan untuk dengar" hint="Tap a word to hear it (quran.com word-by-word audio). In Mushaf view the ۝ mark still plays the ayah" checked={settings.wordAudio} onChange={(v) => set({ wordAudio: v })} />
      </section>

      <section className="set-group">
        <h3><Bi ms="Paparan" en="Reading view" /></h3>
        <Segmented label="Mod bacaan" value={settings.view} onChange={(v) => set({ view: v })}
          options={[{ value: 'verse', label: 'Ayat demi ayat' }, { value: 'mushaf', label: 'Mushaf' }]} />
      </section>

      <section className="set-group">
        <h3><Bi ms="Tema" en="Theme" /></h3>
        <Segmented label="Tema" value={settings.theme} onChange={(v) => set({ theme: v })}
          options={[{ value: 'dark', label: 'Biru & emas' }, { value: 'light', label: 'Cerah' }, { value: 'system', label: 'Auto' }]} />
      </section>

      <section className="set-group">
        <h3><label htmlFor="qari-settings"><Bi ms="Qari" en="Reciter" /></label></h3>
        <ReciterSelect id="qari-settings" />
      </section>

      <section className="set-group">
        <h3><Bi ms="Main audio" en="Playback" /></h3>
        <Switch label="Ikut ayat yang dimainkan" hint="Auto-skrol / follow along" checked={settings.follow} onChange={(v) => set({ follow: v })} />
        <Switch label="Kekalkan skrin menyala" hint="Keep screen awake while playing or reading" checked={settings.keepAwake} onChange={(v) => set({ keepAwake: v })} />
        <Switch label="Baca Bismillah sebelum surah" hint="Recite the Bismillah before each surah (the audio files omit it)" checked={settings.reciteBismillah} onChange={(v) => set({ reciteBismillah: v })} />
        <Switch label="Baca Ta'awwuz sebelum petikan" hint="Recite the Ta'awwudh before a playlist excerpt that starts mid-surah" checked={settings.reciteTaawwudh} onChange={(v) => set({ reciteTaawwudh: v })} />
        <Switch label="Terus ke surah seterusnya" hint="Auto-advance to next surah" checked={settings.autoAdvance} onChange={(v) => set({ autoAdvance: v })} />
      </section>

      <section className="set-group">
        <button className="btn google" disabled aria-disabled="true">Log masuk dengan Google (akan datang)</button>
        <p className="muted small">Kemajuan anda disimpan pada peranti ini sahaja buat masa ini. · Progress is stored on this device only for now.</p>
      </section>
    </Modal>
  )
}
