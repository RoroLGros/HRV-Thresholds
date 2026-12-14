// Keeps the screen on during a recording. A web app loses Bluetooth when the phone
// locks or the app goes to the background, so the screen MUST stay on.
// The browser releases the lock when the tab is hidden: we ask again when it comes back.

export function isWakeLockSupported(): boolean {
  return typeof navigator !== 'undefined' && 'wakeLock' in navigator
}

/** Starts keeping the screen on. Returns a function that stops it. */
export function keepScreenOn(): () => void {
  if (!isWakeLockSupported()) return () => {}
  let lock: WakeLockSentinel | null = null
  let active = true
  const request = async () => {
    try {
      if (active && document.visibilityState === 'visible') lock = await navigator.wakeLock.request('screen')
    } catch {
      // Refused (battery saver...): the recording still works, the user must keep the screen on.
    }
  }
  const onVisibility = () => void request()
  document.addEventListener('visibilitychange', onVisibility)
  void request()
  return () => {
    active = false
    document.removeEventListener('visibilitychange', onVisibility)
    void lock?.release()
  }
}
