import { useState, useCallback, useRef } from 'react'
import * as pdfjsLib from 'pdfjs-dist'
import { PDFDocument } from 'pdf-lib'
import PdfPageCanvas from './components/PdfPageCanvas'
import SignaturePadModal from './components/SignaturePadModal'
import './App.css'

// pdfjs worker — jsdelivr always has the exact matching version
pdfjsLib.GlobalWorkerOptions.workerSrc =
  `https://cdn.jsdelivr.net/npm/pdfjs-dist@${pdfjsLib.version}/build/pdf.worker.min.mjs`

const SIGN_KEYWORDS = ['(인)', '(서명)']
const SIG_W = 90  // PDF pts
const SIG_H = 36  // PDF pts
const PARTIES = ['갑', '을', '병', '정', '무']

export default function App() {
  const [phase, setPhase] = useState('upload')   // upload | prepare | signing
  const [pdfBytes, setPdfBytes] = useState(null)
  const [fileName, setFileName] = useState('계약서')
  const [pages, setPages] = useState([])
  const [slots, setSlots] = useState([])
  const [activeSlotId, setActiveSlotId] = useState(null)
  const pdfDocRef = useRef(null)

  // ── PDF 로드 & 서명 위치 자동 스캔 ─────────────────────────────
  const loadPdf = useCallback(async (file) => {
    const bytes = await file.arrayBuffer()
    setPdfBytes(bytes.slice())  // pdf-lib용 사본 보관 (pdfjs가 원본 버퍼를 transfer함)
    setFileName(file.name.replace(/\.pdf$/i, ''))

    const doc = await pdfjsLib.getDocument({ data: new Uint8Array(bytes) }).promise
    pdfDocRef.current = doc

    const pageData = []
    const found = []

    for (let i = 1; i <= doc.numPages; i++) {
      const page = await doc.getPage(i)
      const viewport = page.getViewport({ scale: 1.5 })
      pageData.push({ pageNum: i, viewport })

      const textContent = await page.getTextContent()
      for (const item of textContent.items) {
        if (!item.transform) continue
        const text = (item.str ?? '').trim()
        if (!SIGN_KEYWORDS.some(kw => text.includes(kw))) continue

        const [, , , , x, y] = item.transform
        const party = PARTIES[found.length] ?? `당사자${found.length + 1}`
        found.push(makeSlot(found.length, i - 1, x, y - SIG_H, party))
      }
    }

    setPages(pageData)
    setSlots(found)
    setPhase('prepare')
  }, [])

  const handleFile = useCallback(
    (file) => { if (file?.type === 'application/pdf') loadPdf(file) },
    [loadPdf]
  )

  // ── 슬롯 CRUD ─────────────────────────────────────────────────
  const addSlot = (pageIndex, pdfX, pdfY) => {
    const used = new Set(slots.map(s => s.party))
    const party = PARTIES.find(p => !used.has(p)) ?? `당사자${slots.length + 1}`
    setSlots(prev => [
      ...prev,
      makeSlot(Date.now(), pageIndex, pdfX - SIG_W / 2, pdfY - SIG_H / 2, party),
    ])
  }

  const moveSlot = (id, pdfX, pdfY) =>
    setSlots(prev => prev.map(s => s.id === id ? { ...s, pdfX, pdfY } : s))

  const removeSlot = (id) =>
    setSlots(prev => prev.filter(s => s.id !== id))

  const openPad = (id) => {
    setActiveSlotId(id)
    setPhase('signing')
  }

  const onSignDone = (imageData) => {
    setSlots(prev =>
      prev.map(s => s.id === activeSlotId ? { ...s, signed: true, imageData } : s)
    )
    setActiveSlotId(null)
    setPhase('prepare')
  }

  const onSignCancel = () => {
    setActiveSlotId(null)
    setPhase('prepare')
  }

  // ── PDF 합성 & 다운로드 ────────────────────────────────────────
  const handleDownload = async () => {
    const doc = await PDFDocument.load(pdfBytes)
    const libPages = doc.getPages()

    for (const slot of slots) {
      if (!slot.signed || !slot.imageData) continue
      const base64 = slot.imageData.split(',')[1]
      const imgBytes = Uint8Array.from(atob(base64), c => c.charCodeAt(0))
      const img = await doc.embedPng(imgBytes)
      libPages[slot.pageIndex].drawImage(img, {
        x: slot.pdfX,
        y: slot.pdfY,
        width: slot.pdfW,
        height: slot.pdfH,
      })
    }

    const blob = new Blob([await doc.save()], { type: 'application/pdf' })
    const url = URL.createObjectURL(blob)
    const a = Object.assign(document.createElement('a'), {
      href: url,
      download: `${fileName}_서명완료.pdf`,
    })
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
    URL.revokeObjectURL(url)
  }

  const allSigned = slots.length > 0 && slots.every(s => s.signed)
  const activeParty = slots.find(s => s.id === activeSlotId)?.party ?? ''

  // ── 렌더 ──────────────────────────────────────────────────────
  return (
    <div className="app">
      <header className="app-header">
        <h1>전자 서명 시스템</h1>
        <span className="security-badge">서버 저장 없음 · 브라우저 전용</span>
      </header>

      {/* ── 업로드 ── */}
      {phase === 'upload' && (
        <label
          className="upload-zone"
          onDrop={(e) => { e.preventDefault(); handleFile(e.dataTransfer.files[0]) }}
          onDragOver={(e) => e.preventDefault()}
        >
          <span className="upload-icon">📄</span>
          <p className="upload-title">PDF 계약서 업로드</p>
          <p className="upload-sub">드래그 앤 드롭 또는 클릭하여 선택</p>
          <p className="upload-notice">파일은 서버에 전송되지 않습니다</p>
          <input
            type="file"
            accept="application/pdf"
            hidden
            onChange={(e) => handleFile(e.target.files[0])}
          />
        </label>
      )}

      {/* ── 작업 영역 ── */}
      {(phase === 'prepare' || phase === 'signing') && (
        <div className="workspace">
          <aside className="sidebar">
            <p className="sidebar-label">서명 현황</p>

            {slots.length === 0 && (
              <p className="sidebar-empty">
                <strong>(인)</strong> 또는 <strong>(서명)</strong> 텍스트를 찾지 못했습니다.
                <br /><br />
                PDF 페이지를 클릭하여 서명 위치를 직접 추가하세요.
              </p>
            )}

            {slots.map(slot => (
              <div key={slot.id} className={`slot-card${slot.signed ? ' is-signed' : ''}`}>
                <div className="slot-left">
                  <span className="slot-party">{slot.party}</span>
                  <span className="slot-page">{slot.pageIndex + 1}p</span>
                </div>
                <div className="slot-right">
                  {slot.signed
                    ? <span className="done-mark">✓ 완료</span>
                    : <button className="btn-sign" onClick={() => openPad(slot.id)}>서명</button>
                  }
                  <button className="btn-del" onClick={() => removeSlot(slot.id)} title="삭제">✕</button>
                </div>
              </div>
            ))}

            <div className="sidebar-footer">
              <button className="btn-primary" disabled={!allSigned} onClick={handleDownload}>
                PDF 다운로드
              </button>
              <button
                className="btn-ghost"
                onClick={() => { setPhase('upload'); setSlots([]); setPdfBytes(null); setPages([]) }}
              >
                처음으로
              </button>
            </div>
          </aside>

          <main className="pdf-area">
            <p className="pdf-tip">페이지 빈 곳을 클릭하면 서명 위치를 추가할 수 있습니다</p>
            {pages.map((pg, idx) => (
              <PdfPageCanvas
                key={idx}
                pageNum={pg.pageNum}
                viewport={pg.viewport}
                pdfDoc={pdfDocRef.current}
                slots={slots.filter(s => s.pageIndex === idx)}
                onAddSlot={(px, py) => addSlot(idx, px, py)}
                onMoveSlot={moveSlot}
                onClickSlot={openPad}
              />
            ))}
          </main>
        </div>
      )}

      {/* ── 서명 모달 ── */}
      {phase === 'signing' && (
        <SignaturePadModal
          party={activeParty}
          onDone={onSignDone}
          onCancel={onSignCancel}
        />
      )}
    </div>
  )
}

function makeSlot(id, pageIndex, pdfX, pdfY, party) {
  return { id: `slot-${id}`, pageIndex, pdfX, pdfY, pdfW: SIG_W, pdfH: SIG_H, party, signed: false, imageData: null }
}
