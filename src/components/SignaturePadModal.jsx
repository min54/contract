import { useEffect, useRef } from 'react'
import SignaturePad from 'signature_pad'

/**
 * 전체화면 서명 입력 모달.
 * Canvas를 2× 해상도로 렌더링하여 서명이 깨지지 않도록 처리합니다.
 */
export default function SignaturePadModal({ party, onDone, onCancel }) {
  const canvasRef = useRef(null)
  const padRef = useRef(null)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return

    // 2× 해상도 (spec 요구: "실제 삽입 크기보다 2배 크게")
    const w = canvas.offsetWidth || 540
    const h = canvas.offsetHeight || 240
    canvas.width = w * 2
    canvas.height = h * 2
    canvas.getContext('2d').scale(2, 2)

    padRef.current = new SignaturePad(canvas, {
      backgroundColor: 'rgba(255,255,255,0)',
      penColor: '#000',
      minWidth: 1,
      maxWidth: 4,
    })

    return () => padRef.current?.off()
  }, [])

  const handleDone = () => {
    if (padRef.current?.isEmpty()) {
      alert('서명을 입력해 주세요.')
      return
    }
    onDone(padRef.current.toDataURL('image/png'))
  }

  return (
    <div className="modal-backdrop">
      <div className="modal-box">
        <h2 className="modal-title">
          <span className="party-chip">{party}</span> 서명란
        </h2>
        <p className="modal-hint">아래 박스에 서명하세요 (마우스 또는 터치)</p>

        <div className="canvas-frame">
          <canvas ref={canvasRef} className="sig-canvas" />
        </div>

        <div className="modal-footer">
          <button className="btn-ghost" onClick={() => padRef.current?.clear()}>다시 쓰기</button>
          <button className="btn-ghost" onClick={onCancel}>취소</button>
          <button className="btn-primary" onClick={handleDone}>서명 완료</button>
        </div>
      </div>
    </div>
  )
}
