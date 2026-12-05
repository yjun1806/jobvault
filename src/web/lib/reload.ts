// 화면을 다시 빌드하면 예전 창이 찾던 따로 받는 파일(지도 등)이 없어진다. 그때는 새 코드를 받도록 한 번 새로고침한다
export function reloadOnceForNewBuild() {
  const key = 'jobvault:reloaded-for-build'
  const last = Number(sessionStorage.getItem(key) ?? 0)
  if (Date.now() - last < 30_000) return // 방금 새로고침했는데도 안 되면 되풀이하지 않는다
  sessionStorage.setItem(key, String(Date.now()))
  window.location.reload()
}
