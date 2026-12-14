// Voice and vibration cues during the guided test.
// iPhone browsers only allow speech after a tap: call unlockVoice() from the Start button.
// Vibration does not exist on iPhone (ignored there).

let voiceOn = true

export function setVoice(on: boolean) {
  voiceOn = on
  if (!on && 'speechSynthesis' in window) window.speechSynthesis.cancel()
}

export function unlockVoice(lang: string) {
  if (!('speechSynthesis' in window)) return
  const u = new SpeechSynthesisUtterance(' ')
  u.lang = lang
  u.volume = 0
  window.speechSynthesis.speak(u)
}

export function say(text: string, lang: string) {
  if (!voiceOn || !('speechSynthesis' in window)) return
  window.speechSynthesis.cancel()
  const u = new SpeechSynthesisUtterance(text)
  u.lang = lang
  window.speechSynthesis.speak(u)
}

export function buzz(pattern: number | number[]) {
  if ('vibrate' in navigator) navigator.vibrate(pattern)
}
