# Stormfront · Into the rain

An animated rainy-night wallpaper page: a 2020 Mazda3 Hatchback on a forest road in a storm,
with live rain, splashes, glowing tail lights and a "Flash headlights" button that triggers
lightning and thunder. Built with **React + Vite**.

**Live site:** https://mohsinshahzad942.github.io/wallpaper/

## Run it

```bash
npm install
npm run dev      # local dev server
npm run build    # static build in dist/ (works from any folder or GitHub Pages)
npm run preview  # serve the build
```

## What's inside

| Path | What it is |
| --- | --- |
| `src/App.jsx` | Page layout: title, subtitle and the Flash Headlights button |
| `src/components/RainCanvas.jsx` | Full-screen canvas component that hosts the storm |
| `src/lib/storm.js` | The storm renderer (rain, splashes, runoff, lamps, lightning, thunder) |
| `src/assets/storm-road.jpg` | Background image (1536×1024) |
| `src/styles.css` | Page styles |
| `original/index.html` | The original single-file page this was extracted from, kept as-is |

## Rain realism

The rain was rebuilt to look like real rain rather than uniform lines:

- **Depth.** Every drop has a distance. Most rain is far away (thin, faint, slow on screen);
  a few drops are close (longer motion blur, wider, brighter).
- **Perspective landing.** Drops hit the road at a screen height that matches their distance,
  so far drops splash near the horizon and close ones splash at the bottom of the screen.
- **Splashes.** Each impact leaves a flattened ripple ring and throws a small crown of droplets
  that arc under gravity.
- **Wind and gusts.** A slowly swaying wind tilts the rain. Every few seconds a gust sweeps across
  the screen, bending the rain hard as it passes and carrying blown spray and mist with it.
- **Hazard lights** blink amber in the side-mirror indicators only; the headlights stay dark
  until you press Flash Headlights.
- **Tapered streaks.** Drops are soft motion-blurred streaks with a fading tail, and they light
  up when lightning flashes.
- **Mist** drifts low over the road, and water beads run over the button and drip off it.

Users with "reduce motion" turned on get a still frame.

## Deploying

Every push to `main` rebuilds the site and publishes it to the `gh-pages` branch
(`.github/workflows/deploy.yml`), which GitHub Pages serves at the live link above.
