import React, { createContext, useContext, useState, useCallback } from 'react'

interface AriaLiveContextType {
  announce: (message: string) => void
}

const AriaLiveContext = createContext<AriaLiveContextType>({
  announce: () => {}
})

export const useAriaAnnounce = () => useContext(AriaLiveContext)

export const AriaLiveProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [message, setMessage] = useState('')

  const announce = useCallback((msg: string) => {
    // Clear first to trigger change if same message is repeated
    setMessage('')
    setTimeout(() => {
      setMessage(msg)
    }, 50)
  }, [])

  return (
    <AriaLiveContext.Provider value={{ announce }}>
      {children}
      {/* Invisible live region for screen readers (NVDA, Narrator, JAWS) */}
      <div
        role="status"
        aria-live="polite"
        aria-atomic="true"
        className="sr-only"
        style={{
          position: 'absolute',
          width: '1px',
          height: '1px',
          padding: 0,
          margin: '-1px',
          overflow: 'hidden',
          clip: 'rect(0, 0, 0, 0)',
          whiteSpace: 'nowrap',
          border: 0
        }}
      >
        {message}
      </div>
    </AriaLiveContext.Provider>
  )
}
