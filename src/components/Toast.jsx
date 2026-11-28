import { createContext, useCallback, useContext, useRef, useState } from 'react'

const Ctx = createContext(() => {})

export function ToastProvider({ children }) {
  const [msg, setMsg] = useState('')
  const timer = useRef(null)
  const toast = useCallback((text) => {
    setMsg(text)
    clearTimeout(timer.current)
    timer.current = setTimeout(() => setMsg(''), 2200)
  }, [])
  return (
    <Ctx.Provider value={toast}>
      {children}
      <div className="toast-region" role="status" aria-live="polite">{msg && <div className="toast">{msg}</div>}</div>
    </Ctx.Provider>
  )
}

export const useToast = () => useContext(Ctx)
