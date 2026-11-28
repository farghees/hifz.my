/** Eight-point star number badge (CSS clip-path in components.css). */
export default function StarBadge({ n, small = false, label }) {
  return (
    <span className={'star' + (small ? ' star-sm' : '')} aria-label={label}>
      <span className="star-num">{n}</span>
    </span>
  )
}
