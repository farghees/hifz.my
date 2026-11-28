import { Link } from 'react-router-dom'
import { ChevronLeft, ChevronRight } from '../Icons.jsx'

/** prev / next links. each: { to, label, sub } or null */
export default function ReaderPager({ prev, next, label = 'Navigasi' }) {
  return (
    <nav className="pager" aria-label={label}>
      {prev ? <Link to={prev.to} className="pager-link prev" rel="prev"><ChevronLeft /><span><small>{prev.sub}</small>{prev.label}</span></Link> : <span />}
      {next ? <Link to={next.to} className="pager-link next" rel="next"><span><small>{next.sub}</small>{next.label}</span><ChevronRight /></Link> : <span />}
    </nav>
  )
}
