import { useEffect, useRef } from 'react'

/**
 * PDF 한 페이지를 canvas에 렌더링하고,
 * 서명 슬롯 박스를 오버레이로 표시합니다 (드래그 이동 가능).
 */
export default function PdfPageCanvas({
  pageNum, viewport, pdfDoc,
  slots, onAddSlot, onMoveSlot, onClickSlot,
}) {
  const canvasRef = useRef(null)

  useEffect(() => {
    if (!pdfDoc || !canvasRef.current) return
    let cancelled = false
    ;(async () => {
      const page = await pdfDoc.getPage(pageNum)
      if (cancelled) return
      const canvas = canvasRef.current
      canvas.width = viewport.width
      canvas.height = viewport.height
      await page.render({ canvasContext: canvas.getContext('2d'), viewport }).promise
    })()
    return () => { cancelled = true }
  }, [pdfDoc, pageNum, viewport])

  // PDF 좌표 → 화면(CSS) 좌표 변환
  // pdfjs viewport: PDF는 좌하단 원점, 화면은 좌상단 원점
  const toScreen = (pdfX, pdfY, pdfW, pdfH) => {
    const [left, top] = viewport.convertToViewportPoint(pdfX, pdfY + pdfH)
    const [right, bottom] = viewport.convertToViewportPoint(pdfX + pdfW, pdfY)
    return { left, top, width: right - left, height: bottom - top }
  }

  // 캔버스 클릭 → PDF 좌표로 변환하여 슬롯 추가
  const handleCanvasClick = (e) => {
    const rect = canvasRef.current.getBoundingClientRect()
    const [px, py] = viewport.convertToPdfPoint(
      e.clientX - rect.left,
      e.clientY - rect.top,
    )
    onAddSlot(px, py)
  }

  // 슬롯 드래그 이동
  const startDrag = (e, slot) => {
    e.stopPropagation()
    e.preventDefault()
    const startX = e.clientX
    const startY = e.clientY
    const origX = slot.pdfX
    const origY = slot.pdfY
    const s = viewport.scale

    const onMove = (me) => {
      onMoveSlot(
        slot.id,
        origX + (me.clientX - startX) / s,
        origY - (me.clientY - startY) / s,  // y축 반전
      )
    }
    const onUp = () => {
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('mouseup', onUp)
    }
    window.addEventListener('mousemove', onMove)
    window.addEventListener('mouseup', onUp)
  }

  return (
    <div style={{ position: 'relative', display: 'inline-block', marginBottom: 12, boxShadow: '0 2px 10px rgba(0,0,0,.15)' }}>
      <canvas
        ref={canvasRef}
        onClick={handleCanvasClick}
        style={{ display: 'block', cursor: 'crosshair' }}
      />

      {slots.map(slot => {
        const { left, top, width, height } = toScreen(slot.pdfX, slot.pdfY, slot.pdfW, slot.pdfH)
        return (
          <div
            key={slot.id}
            className={`sig-box${slot.signed ? ' sig-box--done' : ''}`}
            style={{ position: 'absolute', left, top, width, height }}
            onMouseDown={(e) => startDrag(e, slot)}
            onClick={(e) => { e.stopPropagation(); onClickSlot(slot.id) }}
            title={`${slot.party} — 드래그로 이동 / 클릭하여 서명`}
          >
            {slot.signed && slot.imageData
              ? <img src={slot.imageData} alt="서명" style={{ width: '100%', height: '100%', objectFit: 'contain', pointerEvents: 'none' }} />
              : <span className="sig-box-label">{slot.party}</span>
            }
          </div>
        )
      })}
    </div>
  )
}
