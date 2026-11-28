/** Bilingual label: Malay first (primary), English secondary and quieter. */
export default function Bi({ ms, en, block = false }) {
  return (
    <span className={'bi' + (block ? ' bi-block' : '')}>
      <span>{ms}</span>
      {en && <span className="bi-en" lang="en">{en}</span>}
    </span>
  )
}
