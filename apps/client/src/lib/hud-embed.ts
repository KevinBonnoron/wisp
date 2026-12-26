export function isHudEmbedded(): boolean {
  return window.parent !== window;
}
