import { useEffect, useRef, useState } from "react"

interface UseIdleTimeoutOptions {
  warningTimeMs?: number // Default: 14 mins (840,000 ms)
  timeoutTimeMs?: number // Default: 15 mins (900,000 ms)
  onTimeout: () => void
}

export function useIdleTimeout({
  warningTimeMs = 14 * 60 * 1000,
  timeoutTimeMs = 15 * 60 * 1000,
  onTimeout,
}: UseIdleTimeoutOptions) {
  const [isWarningVisible, setIsWarningVisible] = useState(false)
  const [secondsRemaining, setSecondsRemaining] = useState(60)
  const lastActivityRef = useRef<number>(Date.now())
  const warningTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const countdownIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null)

  function resetTimer() {
    lastActivityRef.current = Date.now()
    setIsWarningVisible(false)
    if (countdownIntervalRef.current) {
      clearInterval(countdownIntervalRef.current)
      countdownIntervalRef.current = null
    }

    if (warningTimerRef.current) {
      clearTimeout(warningTimerRef.current)
    }

    warningTimerRef.current = setTimeout(() => {
      setIsWarningVisible(true)
      const warningDurationSec = Math.round((timeoutTimeMs - warningTimeMs) / 1000)
      setSecondsRemaining(warningDurationSec)

      countdownIntervalRef.current = setInterval(() => {
        setSecondsRemaining((prev) => {
          if (prev <= 1) {
            if (countdownIntervalRef.current) clearInterval(countdownIntervalRef.current)
            setIsWarningVisible(false)
            onTimeout()
            return 0
          }
          return prev - 1
        })
      }, 1000)
    }, warningTimeMs)
  }

  useEffect(() => {
    const activityEvents = ["mousedown", "mousemove", "keydown", "scroll", "touchstart"]
    const handleActivity = () => {
      // If warning is not visible, user activity resets timer
      if (!isWarningVisible) {
        resetTimer()
      }
    }

    activityEvents.forEach((evt) => window.addEventListener(evt, handleActivity))
    resetTimer()

    return () => {
      activityEvents.forEach((evt) => window.removeEventListener(evt, handleActivity))
      if (warningTimerRef.current) clearTimeout(warningTimerRef.current)
      if (countdownIntervalRef.current) clearInterval(countdownIntervalRef.current)
    }
  }, [isWarningVisible])

  return {
    isWarningVisible,
    secondsRemaining,
    stayLoggedIn: resetTimer,
  }
}

