// Original mark: an eight-point star (rub el hizb) cradling an open book.
export default function Logo({ size = 34 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden="true" focusable="false">
      <g fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round">
        <rect x="9" y="9" width="30" height="30" rx="2" />
        <rect x="9" y="9" width="30" height="30" rx="2" transform="rotate(45 24 24)" />
      </g>
      <path d="M24 17.500c-3-2-6.500-2.200-9.500-1.200v14.700c3-.9 6.500-.8 9.500 1.200 3-2 6.500-2.100 9.500-1.200V16.300c-3-1-6.500-.8-9.500 1.200z" fill="currentColor" opacity=".16" />
      <path d="M24 17.500v14.700M24 17.500c-3-2-6.500-2.200-9.500-1.200v14.700c3-.9 6.500-.8 9.500 1.200 3-2 6.500-2.100 9.500-1.200V16.300c-3-1-6.500-.8-9.500 1.200z" fill="none" stroke="currentColor" strokeWidth="1.600" strokeLinejoin="round" />
    </svg>
  )
}
