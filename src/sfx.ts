const clickAudio = new Audio('./audio/Click1.ogg')
const hoverAudio = new Audio('./audio/High1.ogg')
clickAudio.volume = 0.5
hoverAudio.volume = 0.35

export function playClick(): void {
  clickAudio.currentTime = 0
  void clickAudio.play().catch(() => {})
}

export function playHover(): void {
  hoverAudio.currentTime = 0
  void hoverAudio.play().catch(() => {})
}
