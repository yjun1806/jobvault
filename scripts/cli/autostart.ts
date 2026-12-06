// 로그인할 때 jobvault를 뒤에서 켜 둔다(macOS launchd). 터미널 창을 열어 두지 않아도 되고, 매일 자동으로 찾기도 이걸로 돈다
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'

export const LABEL = 'local.jobvault'

export function plistPath(home = homedir()): string {
  return join(home, 'Library', 'LaunchAgents', `${LABEL}.plist`)
}

export function logPath(home = homedir()): string {
  return join(home, 'Library', 'Logs', 'jobvault.log')
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

// PATH는 켤 때의 것을 넣는다. launchd의 기본 PATH에는 claude, codex, ego-browser가 없다
export function plist(o: { root: string; node: string; port: number; path: string; log: string }): string {
  const args = [o.node, join(o.root, 'scripts', 'launch.ts'), '--no-open', '--port', String(o.port)]
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>${LABEL}</string>
  <key>ProgramArguments</key>
  <array>
${args.map((a) => `    <string>${esc(a)}</string>`).join('\n')}
  </array>
  <key>WorkingDirectory</key><string>${esc(o.root)}</string>
  <key>EnvironmentVariables</key>
  <dict>
    <key>PATH</key><string>${esc(o.path)}</string>
  </dict>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key>
  <dict>
    <key>SuccessfulExit</key><false/>
  </dict>
  <key>ThrottleInterval</key><integer>30</integer>
  <key>StandardOutPath</key><string>${esc(o.log)}</string>
  <key>StandardErrorPath</key><string>${esc(o.log)}</string>
</dict>
</plist>
`
}

const target = () => `gui/${process.getuid?.() ?? 501}`

export function supported(): boolean {
  return process.platform === 'darwin'
}

export function isOn(): boolean {
  return supported() && existsSync(plistPath())
}

export function turnOn(root: string, port: number): void {
  const p = plistPath()
  mkdirSync(join(homedir(), 'Library', 'LaunchAgents'), { recursive: true })
  mkdirSync(join(homedir(), 'Library', 'Logs'), { recursive: true })
  if (existsSync(p)) spawnSync('launchctl', ['bootout', `${target()}/${LABEL}`], { stdio: 'ignore' })
  writeFileSync(p, plist({ root, node: process.execPath, port, path: process.env.PATH ?? '/usr/bin:/bin', log: logPath() }))
  const r = spawnSync('launchctl', ['bootstrap', target(), p], { encoding: 'utf8' })
  if (r.status !== 0) throw new Error(`launchctl bootstrap 실패: ${r.stderr.trim()}`)
}

export function turnOff(): void {
  spawnSync('launchctl', ['bootout', `${target()}/${LABEL}`], { stdio: 'ignore' })
  rmSync(plistPath(), { force: true })
}

// 등록은 돼 있는데 꺼 둔 것(jobvault stop 뒤)을 다시 켠다
export function kick(): boolean {
  const r = spawnSync('launchctl', ['kickstart', `${target()}/${LABEL}`], { stdio: 'ignore' })
  if (r.status === 0) return true
  return spawnSync('launchctl', ['bootstrap', target(), plistPath()], { stdio: 'ignore' }).status === 0
}
