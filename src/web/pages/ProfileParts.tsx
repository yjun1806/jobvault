import { useState } from 'react'
import { UploadSimple } from '@phosphor-icons/react'
import { api } from '../lib/api.ts'
import { todayIso } from '../lib/format.ts'
import { useSave, SaveStatus, TextInput, Check2 } from '../components/forms.tsx'

export function ResumeUploadBox({ onUploaded, firstTime = false, submitLabel = '올리기' }: { onUploaded?: (id: string) => void; firstTime?: boolean; submitLabel?: string } = {}) {
  const [file, setFile] = useState<File | null>(null)
  const [label, setLabel] = useState('')
  const [isSource, setIsSource] = useState(firstTime)
  const save = useSave()
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <label className="ui-upload__drop">
        <input className="ui-upload__input" type="file" accept=".pdf,.docx,.md,.txt" onChange={(e) => { const f = e.target.files?.[0] ?? null; setFile(f); if (f && !label) setLabel(f.name.replace(/\.[^.]+$/, '')) }} />
        <UploadSimple size={24} className="ui-upload__icon" aria-hidden />
        <span className="ui-upload__title">{file ? file.name : '이력서 파일을 끌어다 놓거나 고르세요'}</span>
        <span className="ui-upload__hint">PDF, Word, 마크다운, 텍스트</span>
      </label>
      <div className="app-toolbar" style={{ alignItems: 'flex-end' }}>
        <div style={{ flex: '1 1 220px' }}><TextInput label="이 판의 이름" value={label} onChange={setLabel} placeholder="예: 프론트엔드 맞춤 v2" /></div>
        <Check2 label="기본 이력서(이력의 원천)" checked={isSource} onChange={setIsSource} />
        <button type="button" className="ui-btn ui-btn--primary" disabled={!file} onClick={() => {
          const fd = new FormData()
          fd.set('file', file!)
          fd.set('label', label || file!.name)
          fd.set('date', todayIso())
          fd.set('isSource', String(isSource))
          void save.run(async () => { const r = await api.addResume(fd); setFile(null); setLabel(''); onUploaded?.(r.id) }, '이력서를 올렸습니다')
        }}><UploadSimple size={16} aria-hidden />{submitLabel}</button>
      </div>
      <SaveStatus state={save.state} />
    </div>
  )
}

