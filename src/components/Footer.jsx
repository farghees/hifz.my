export default function Footer() {
  return (
    <footer className="site-footer">
      <div className="ornament" aria-hidden="true" />
      <p>
        Teks &amp; audio:{' '}
        <a href="https://quran.com" target="_blank" rel="noopener noreferrer">Quran.com</a> /{' '}
        <a href="https://api-docs.quran.foundation" target="_blank" rel="noopener noreferrer">Quran Foundation API</a>,{' '}
        <a href="https://quranicaudio.com" target="_blank" rel="noopener noreferrer">QuranicAudio</a>
      </p>
      <p className="muted small">
        Terjemahan Melayu: Abdullah Muhammad Basmeih · English: Saheeh International. Text &amp; audio: Quran.com / Quran Foundation API, QuranicAudio.
      </p>
    </footer>
  )
}
