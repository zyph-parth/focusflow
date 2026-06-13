# FocusFlow

FocusFlow is a calm, premium study timer built for focused work. It combines customizable focus sessions, optional breaks, a 40 Hz binaural focus tone, and lightweight session history in a distraction-free interface.

## Features

- Custom focus and break durations
- Quick presets for 15, 25, 45, and 60-minute sessions
- Pause, resume, and reset controls
- Optional guided break flow
- Adjustable 40 Hz binaural focus tone
- Today and yesterday session summaries
- Persistent completed-session history
- Keyboard shortcuts
- Responsive desktop and mobile design
- Private, offline-friendly local storage

## Keyboard Shortcuts

| Key | Action |
| --- | --- |
| `Space` | Start, pause, or resume the timer |
| `R` | Reset the current session |
| `S` | Toggle session settings |
| `Escape` | Close the completion dialog |

## Getting Started

### Requirements

- Node.js `20.19+` or `22.12+`
- npm

### Installation

```bash
git clone <repository-url>
cd timer
npm install
```

### Development

Start the local development server:

```bash
npm run dev
```

### Production Build

Create an optimized production build:

```bash
npm run build
```

Preview the production build locally:

```bash
npm run preview
```

## Data and Privacy

FocusFlow does not require an account or external database. Completed focus sessions are stored in the browser's `localStorage` under:

```text
focusflow.sessionHistory.v1
```

Session history remains on the current browser and device. Clearing browser site data will remove it.

Only completed focus sessions are recorded. Paused, reset, or incomplete sessions are not added to the activity history.

## Project Structure

```text
timer/
├── public/
│   ├── favicon.svg
│   ├── focusflow-background.jpg
│   └── icons.svg
├── src/
│   ├── App.jsx
│   ├── index.css
│   └── main.jsx
├── index.html
├── package.json
├── tsconfig.json
└── vite.config.js
```

## Technology

- React 19
- Vite 8
- TypeScript compiler checks
- Web Audio API
- Browser local storage

## Focus Tone

The optional focus tone uses the Web Audio API to play separate 200 Hz and 240 Hz tones in the left and right channels. Headphones are recommended for the intended binaural effect.

Keep the volume at a comfortable level and take regular listening breaks.

## License

This project is currently provided without a license. Add a license before distributing or accepting external contributions.
