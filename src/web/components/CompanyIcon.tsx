// 회사 아이콘. 서버가 회사 홈페이지에서 처음 한 번 받아 둔 파비콘을 보이고, 없으면 회사 이름 첫 글자를 보인다
import { useState } from 'react'

export function CompanyIcon({ id, name, size = 20, hasHomepage }: { id: string; name: string; size?: 20 | 32; hasHomepage: boolean }) {
  const [broken, setBroken] = useState(false)
  const cls = `app-coicon app-coicon--${size}`
  if (!hasHomepage || broken) return <span className={cls} aria-hidden>{name.replace(/^\(주\)\s*|^주식회사\s*/, '').slice(0, 1)}</span>
  return (
    <span className={`${cls} app-coicon--img`} aria-hidden>
      <img src={`/api/companies/${encodeURIComponent(id)}/icon`} alt="" width={size} height={size} loading="lazy" onError={() => setBroken(true)} />
    </span>
  )
}
