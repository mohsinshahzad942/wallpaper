import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react'
import { createStorm } from '../lib/storm.js'

// Full-screen canvas that draws the storm over the page.
// The parent drives it through the ref: strike() and setHover(bool).
const RainCanvas = forwardRef(function RainCanvas({ buttonRef }, ref) {
  const canvasRef = useRef(null)
  const stormRef = useRef(null)

  useEffect(() => {
    const storm = createStorm(canvasRef.current, () => buttonRef.current?.getBoundingClientRect())
    stormRef.current = storm
    return () => storm.destroy()
  }, [buttonRef])

  useImperativeHandle(ref, () => ({
    strike: () => stormRef.current?.strike(),
    setHover: (v) => stormRef.current?.setHover(v),
  }))

  return <canvas ref={canvasRef} className="rain" aria-hidden="true" />
})

export default RainCanvas
