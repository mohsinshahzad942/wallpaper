import { useRef } from 'react'
import RainCanvas from './components/RainCanvas.jsx'
import background from './assets/storm-road.jpg'

export default function App() {
  const buttonRef = useRef(null)
  const rainRef = useRef(null)

  return (
    <>
      <main style={{ '--bg': `url(${background})` }}>
        <header>◈ &nbsp; Stormfront</header>
        <section>
          <small>WELCOME TO THE STORM</small>
          <h1>Into the rain.</h1>
          <p>2020 Mazda3 Hatchback · Stormfront</p>
          <button
            ref={buttonRef}
            type="button"
            onClick={() => rainRef.current?.strike()}
            onPointerEnter={() => rainRef.current?.setHover(true)}
            onPointerLeave={() => rainRef.current?.setHover(false)}
          >
            FLASH HEADLIGHTS&nbsp; ↗
          </button>
        </section>
        <footer>01 / THE THRESHOLD</footer>
      </main>
      <RainCanvas ref={rainRef} buttonRef={buttonRef} />
    </>
  )
}
