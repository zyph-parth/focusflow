import { useState, useEffect, useRef, useCallback } from 'react'

const QUOTES = [
  { text: "The secret of getting ahead is getting started.", author: "Mark Twain" },
  { text: "It's not that I'm so smart, it's just that I stay with problems longer.", author: "Albert Einstein" },
  { text: "Focus on being productive instead of busy.", author: "Tim Ferriss" },
  { text: "The only way to do great work is to love what you do.", author: "Steve Jobs" },
  { text: "Don't watch the clock; do what it does. Keep going.", author: "Sam Levenson" },
  { text: "Success is the sum of small efforts repeated day in and day out.", author: "Robert Collier" },
  { text: "Discipline is choosing between what you want now and what you want most.", author: "Abraham Lincoln" },
  { text: "The beautiful thing about learning is nobody can take it away from you.", author: "B.B. King" },
]

const PRESETS = [
  { label: '15 min', focus: 15, breakTime: 3 },
  { label: '25 min', focus: 25, breakTime: 5 },
  { label: '45 min', focus: 45, breakTime: 10 },
  { label: '60 min', focus: 60, breakTime: 15 },
]

const DEFAULT_FOCUS_TONE_VOLUME = 45
const SESSION_HISTORY_KEY = 'focusflow.sessionHistory.v1'
const MAX_SESSION_HISTORY = 2000
const SHORT_DATE_FORMATTER = new Intl.DateTimeFormat(undefined, {
  month: 'short',
  day: 'numeric',
})

// ========== FOCUS TONE ENGINE (40Hz Gamma Binaural Beats) ==========
// Plays a gentle binaural beat: 200Hz in left ear, 240Hz in right ear.
// The 40Hz difference creates a perceived gamma-wave pulse that
// promotes concentration and cognitive focus.
class FocusToneEngine {
  constructor() {
    this.ctx = null
    this.nodes = []
    this.masterGain = null
    this.isPlaying = false
    this.stopTimer = null
    this.stoppingNodes = []
  }

  init() {
    if (this.ctx?.state === 'closed') {
      this.ctx = null
      this.masterGain = null
    }

    if (!this.ctx) {
      this.ctx = new (window.AudioContext || window.webkitAudioContext)()
      this.masterGain = this.ctx.createGain()
      this.masterGain.gain.value = 0
      this.masterGain.connect(this.ctx.destination)
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {})
    }
  }

  cleanupNodes(nodes) {
    nodes.forEach(node => {
      try { node.stop?.() } catch (e) {}
      try { node.disconnect() } catch (e) {}
    })
  }

  start(volume = DEFAULT_FOCUS_TONE_VOLUME / 100) {
    if (this.isPlaying) return

    if (this.stopTimer) {
      clearTimeout(this.stopTimer)
      this.stopTimer = null
      this.cleanupNodes(this.stoppingNodes)
      this.stoppingNodes = []
    }

    this.init()
    this.isPlaying = true

    // Create stereo merger for binaural separation
    const merger = this.ctx.createChannelMerger(2)

    // Left ear: 200 Hz base tone
    const oscLeft = this.ctx.createOscillator()
    oscLeft.type = 'sine'
    oscLeft.frequency.value = 200
    const gainLeft = this.ctx.createGain()
    gainLeft.gain.value = 0.68
    oscLeft.connect(gainLeft)
    gainLeft.connect(merger, 0, 0)  // left channel

    // Right ear: 240 Hz (200 + 40Hz binaural beat)
    const oscRight = this.ctx.createOscillator()
    oscRight.type = 'sine'
    oscRight.frequency.value = 240
    const gainRight = this.ctx.createGain()
    gainRight.gain.value = 0.68
    oscRight.connect(gainRight)
    gainRight.connect(merger, 0, 1)  // right channel

    // Warm sub-bass pad (both ears) — adds body
    const pad = this.ctx.createOscillator()
    pad.type = 'sine'
    pad.frequency.value = 100
    const padGain = this.ctx.createGain()
    padGain.gain.value = 0.2
    pad.connect(padGain)
    padGain.connect(merger, 0, 0)
    padGain.connect(merger, 0, 1)

    // Very subtle high harmonic for shimmer
    const shimmer = this.ctx.createOscillator()
    shimmer.type = 'sine'
    shimmer.frequency.value = 400
    const shimmerGain = this.ctx.createGain()
    shimmerGain.gain.value = 0.05
    shimmer.connect(shimmerGain)
    shimmerGain.connect(merger, 0, 0)
    shimmerGain.connect(merger, 0, 1)

    merger.connect(this.masterGain)

    // Smooth fade in without an abrupt volume jump after a quick restart.
    const now = this.ctx.currentTime
    this.masterGain.gain.cancelScheduledValues(now)
    this.masterGain.gain.setValueAtTime(this.masterGain.gain.value, now)
    this.masterGain.gain.linearRampToValueAtTime(volume, now + 0.8)

    oscLeft.start()
    oscRight.start()
    pad.start()
    shimmer.start()

    this.nodes = [oscLeft, oscRight, pad, shimmer, gainLeft, gainRight, padGain, shimmerGain, merger]
  }

  stop() {
    if (!this.isPlaying || !this.ctx) return
    this.isPlaying = false

    // Smooth fade out
    const now = this.ctx.currentTime
    this.masterGain.gain.cancelScheduledValues(now)
    this.masterGain.gain.setValueAtTime(this.masterGain.gain.value, now)
    this.masterGain.gain.linearRampToValueAtTime(0, now + 0.35)

    // Capture the old nodes so a quick restart cannot stop the new tone.
    const nodesToStop = this.nodes
    this.nodes = []
    this.stoppingNodes = nodesToStop
    this.stopTimer = setTimeout(() => {
      this.cleanupNodes(nodesToStop)
      if (this.stoppingNodes === nodesToStop) {
        this.stoppingNodes = []
      }
      this.stopTimer = null
    }, 400)
  }

  setVolume(vol) {
    if (this.masterGain && this.ctx && this.isPlaying) {
      const safeVolume = Math.min(1, Math.max(0, vol))
      this.masterGain.gain.setTargetAtTime(safeVolume, this.ctx.currentTime, 0.12)
    }
  }

  destroy() {
    if (this.stopTimer) {
      clearTimeout(this.stopTimer)
      this.stopTimer = null
    }

    this.cleanupNodes([...this.nodes, ...this.stoppingNodes])
    this.nodes = []
    this.stoppingNodes = []
    this.isPlaying = false

    const ctx = this.ctx
    this.ctx = null
    this.masterGain = null
    ctx?.close().catch(() => {})
  }
}

// Singleton
const focusTone = new FocusToneEngine()

// Notification sound using Web Audio API
function playNotificationSound(type = 'focus') {
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)()
    const notes = type === 'focus'
      ? [523.25, 659.25, 783.99] // C5, E5, G5 (cheerful)
      : [392, 493.88, 587.33]     // G4, B4, D5 (gentle)

    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.connect(gain)
      gain.connect(ctx.destination)
      osc.frequency.value = freq
      osc.type = 'sine'
      gain.gain.setValueAtTime(0, ctx.currentTime + i * 0.18)
      gain.gain.linearRampToValueAtTime(0.15, ctx.currentTime + i * 0.18 + 0.05)
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + i * 0.18 + 0.5)
      osc.start(ctx.currentTime + i * 0.18)
      osc.stop(ctx.currentTime + i * 0.18 + 0.5)
    })
    setTimeout(() => ctx.close().catch(() => {}), 1200)
  } catch (e) {
    // Audio not available
  }
}

function formatTime(seconds) {
  const m = Math.floor(seconds / 60)
  const s = seconds % 60
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
}

function getLocalDateKey(date) {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

function loadSessionHistory() {
  try {
    const storedHistory = JSON.parse(localStorage.getItem(SESSION_HISTORY_KEY) || '[]')
    if (!Array.isArray(storedHistory)) return []

    return storedHistory.filter(session =>
      typeof session?.id === 'string' &&
      typeof session?.completedAt === 'string' &&
      Number.isFinite(Date.parse(session.completedAt)) &&
      Number.isFinite(session?.durationMinutes) &&
      session.durationMinutes > 0
    ).slice(0, MAX_SESSION_HISTORY)
  } catch (error) {
    return []
  }
}

function summarizeSessionsForDate(sessionHistory, date) {
  const dateKey = getLocalDateKey(date)
  const sessions = sessionHistory.filter(session =>
    getLocalDateKey(new Date(session.completedAt)) === dateKey
  )

  return {
    date: SHORT_DATE_FORMATTER.format(date),
    sessions: sessions.length,
    minutes: sessions.reduce((total, session) => total + session.durationMinutes, 0),
  }
}

function formatFocusMinutes(minutes) {
  if (minutes < 60) return `${minutes} min`

  const hours = Math.floor(minutes / 60)
  const remainingMinutes = minutes % 60
  return remainingMinutes > 0 ? `${hours}h ${remainingMinutes}m` : `${hours}h`
}

export default function App() {
  // Settings
  const [focusDuration, setFocusDuration] = useState(25) // minutes
  const [breakDuration, setBreakDuration] = useState(5)   // minutes
  const [includeBreaks, setIncludeBreaks] = useState(true)
  const [showSettings, setShowSettings] = useState(true)

  // Timer state
  const [isRunning, setIsRunning] = useState(false)
  const [isBreak, setIsBreak] = useState(false)
  const [timeLeft, setTimeLeft] = useState(focusDuration * 60)
  const [totalTime, setTotalTime] = useState(focusDuration * 60)

  // Persistent focus history
  const [sessionHistory, setSessionHistory] = useState(loadSessionHistory)

  // Modal / notifications
  const [showModal, setShowModal] = useState(false)
  const [modalType, setModalType] = useState('focus') // 'focus' | 'break' | 'allDone'
  const [notification, setNotification] = useState(null)

  // Focus tone
  const [focusToneOn, setFocusToneOn] = useState(false)
  const [focusToneVolume, setFocusToneVolume] = useState(DEFAULT_FOCUS_TONE_VOLUME)

  // Quote
  const [quote] = useState(() => QUOTES[Math.floor(Math.random() * QUOTES.length)])

  // Gradient rotation angle (animated)
  const [gradientAngle, setGradientAngle] = useState(0)

  const intervalRef = useRef(null)
  const gradientRef = useRef(null)
  const completionHandledRef = useRef(false)

  const activeDuration = isBreak ? breakDuration : focusDuration
  const activeSessionRef = useRef({ duration: activeDuration, isBreak })

  const recordFocusSession = useCallback((durationMinutes) => {
    const completedSession = {
      id: globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`,
      completedAt: new Date().toISOString(),
      durationMinutes,
    }

    setSessionHistory(previousHistory =>
      [completedSession, ...previousHistory].slice(0, MAX_SESSION_HISTORY)
    )
  }, [])

  const handleTimerComplete = useCallback(() => {
    setIsRunning(false)

    if (!isBreak) {
      recordFocusSession(focusDuration)
      playNotificationSound('focus')

      if (includeBreaks) {
        setModalType('focus')
        setShowModal(true)
      } else {
        setModalType('allDone')
        setShowModal(true)
      }
    } else {
      playNotificationSound('break')
      setModalType('break')
      setShowModal(true)
    }
  }, [isBreak, focusDuration, includeBreaks, recordFocusSession])

  useEffect(() => {
    try {
      localStorage.setItem(SESSION_HISTORY_KEY, JSON.stringify(sessionHistory))
    } catch (error) {
      // Keep the timer usable if browser storage is unavailable or full.
    }
  }, [sessionHistory])

  // Reset only when the active session duration changes, never when pausing.
  useEffect(() => {
    const previousSession = activeSessionRef.current
    const sessionChanged =
      previousSession.duration !== activeDuration ||
      previousSession.isBreak !== isBreak

    activeSessionRef.current = { duration: activeDuration, isBreak }

    if (!isRunning && sessionChanged) {
      setTimeLeft(activeDuration * 60)
      setTotalTime(activeDuration * 60)
    }
  }, [activeDuration, isBreak, isRunning])

  // Main timer logic
  useEffect(() => {
    if (isRunning) {
      intervalRef.current = setInterval(() => {
        setTimeLeft(previousTime => Math.max(previousTime - 1, 0))
      }, 1000)
    }
    return () => clearInterval(intervalRef.current)
  }, [isRunning])

  // Keep completion side effects outside the state updater so each session records once.
  useEffect(() => {
    if (isRunning && timeLeft === 0 && !completionHandledRef.current) {
      completionHandledRef.current = true
      handleTimerComplete()
    }
  }, [handleTimerComplete, isRunning, timeLeft])

  // Animated gradient rotation
  useEffect(() => {
    if (isRunning) {
      gradientRef.current = setInterval(() => {
        setGradientAngle(prev => (prev + 0.5) % 360)
      }, 50)
    } else {
      clearInterval(gradientRef.current)
    }
    return () => clearInterval(gradientRef.current)
  }, [isRunning])

  // Update document title
  useEffect(() => {
    if (isRunning) {
      const label = isBreak ? '☕ Break' : '🎯 Focus'
      document.title = `${formatTime(timeLeft)} — ${label} | FocusFlow`
    } else {
      document.title = 'FocusFlow — Premium Study Timer'
    }
  }, [timeLeft, isRunning, isBreak])

  // Keyboard shortcuts
  useEffect(() => {
    const handleKeyDown = (e) => {
      // Don't trigger shortcuts when typing in inputs
      if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return
      // Don't trigger when modal is open (except Escape)
      if (showModal && e.code !== 'Escape') return

      switch (e.code) {
        case 'Space':
          e.preventDefault()
          if (isRunning) {
            pauseTimer()
          } else {
            startTimer()
          }
          break
        case 'KeyR':
          if (!e.metaKey && !e.ctrlKey) {
            e.preventDefault()
            resetTimer()
          }
          break
        case 'KeyS':
          if (!e.metaKey && !e.ctrlKey) {
            e.preventDefault()
            setShowSettings(prev => !prev)
          }
          break
        case 'Escape':
          if (showModal) {
            setShowModal(false)
          }
          break
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [isRunning, showModal, isBreak, focusDuration, totalTime, timeLeft])

  // Focus tone control
  useEffect(() => {
    if (focusToneOn) {
      focusTone.start(focusToneVolume / 100)
    } else {
      focusTone.stop()
    }
  }, [focusToneOn])

  useEffect(() => {
    focusTone.setVolume(focusToneVolume / 100)
  }, [focusToneVolume])

  // Cleanup on unmount
  useEffect(() => {
    return () => focusTone.destroy()
  }, [])

  const startTimer = () => {
    completionHandledRef.current = false
    if (timeLeft === 0) {
      setTimeLeft(activeDuration * 60)
      setTotalTime(activeDuration * 60)
    }
    setIsRunning(true)
    setShowSettings(false)
    showNotif(isBreak ? '☕ Break started — relax!' : '🎯 Focus session started!')
  }

  const pauseTimer = () => {
    setIsRunning(false)
    showNotif('⏸️ Timer paused')
  }

  const resetTimer = () => {
    completionHandledRef.current = false
    setIsRunning(false)
    setIsBreak(false)
    setTimeLeft(focusDuration * 60)
    setTotalTime(focusDuration * 60)
    setShowSettings(true)
  }

  const startBreak = () => {
    completionHandledRef.current = false
    setShowModal(false)
    setIsBreak(true)
    setTimeLeft(breakDuration * 60)
    setTotalTime(breakDuration * 60)
    setTimeout(() => {
      setIsRunning(true)
      showNotif('☕ Break time — you earned it!')
    }, 100)
  }

  const startNextFocus = () => {
    completionHandledRef.current = false
    setShowModal(false)
    setIsBreak(false)
    setTimeLeft(focusDuration * 60)
    setTotalTime(focusDuration * 60)
    setTimeout(() => {
      setIsRunning(true)
      showNotif('🎯 New focus session started!')
    }, 100)
  }

  const finishSession = () => {
    setShowModal(false)
    resetTimer()
    showNotif('✨ Great work today!')
  }

  const showNotif = (message) => {
    setNotification(message)
    setTimeout(() => setNotification(null), 3000)
  }

  const applyPreset = (preset) => {
    setFocusDuration(preset.focus)
    setBreakDuration(preset.breakTime)
  }

  const today = new Date()
  const yesterday = new Date(today)
  yesterday.setDate(today.getDate() - 1)

  const recentActivity = [
    { label: 'Today', isToday: true, ...summarizeSessionsForDate(sessionHistory, today) },
    { label: 'Yesterday', isToday: false, ...summarizeSessionsForDate(sessionHistory, yesterday) },
  ]
  const todaySummary = recentActivity[0]
  const maxRecentSessions = Math.max(...recentActivity.map(day => day.sessions), 1)
  const hasRecentActivity = recentActivity.some(day => day.sessions > 0)

  // Calculate ring progress
  const circumference = 2 * Math.PI * 124
  const progress = totalTime > 0 ? ((totalTime - timeLeft) / totalTime) : 0
  const dashOffset = circumference * (1 - progress)

  // Animated gradient transform
  const gradientTransform = `rotate(${gradientAngle}, 130, 130)`

  return (
    <div className="app-wrapper">
      {/* Premium Ambient Background */}
      <div className="ambient-bg" aria-hidden="true"></div>

      {/* SVG Gradient Definitions */}
      <svg style={{ position: 'absolute', width: 0, height: 0 }}>
        <defs>
          <linearGradient id="gradient-focus" x1="0%" y1="0%" x2="100%" y2="100%" gradientTransform={gradientTransform} gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#50765A" />
            <stop offset="45%" stopColor="#8FB89A" />
            <stop offset="100%" stopColor="#50765A" />
          </linearGradient>
          <linearGradient id="gradient-break" x1="0%" y1="0%" x2="100%" y2="100%" gradientTransform={gradientTransform} gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#00B894" />
            <stop offset="33%" stopColor="#55EFC4" />
            <stop offset="66%" stopColor="#81ECEC" />
            <stop offset="100%" stopColor="#00B894" />
          </linearGradient>
        </defs>
      </svg>

      {/* Notification Toast */}
      {notification && (
        <div className="notification-bar" key={notification}>
          {notification}
        </div>
      )}

      {/* Header */}
      <header className="app-header">
        <div className="logo">
          <div className="logo-icon">⏱</div>
          <span className="logo-text">FocusFlow</span>
        </div>
        <div className="header-right">
          {/* Focus Tone Toggle */}
          <button
            className={`focus-tone-btn ${focusToneOn ? 'active' : ''}`}
            onClick={() => setFocusToneOn(prev => !prev)}
            title={focusToneOn ? 'Turn off focus tone' : 'Turn on 40Hz focus tone'}
            id="focus-tone-toggle"
          >
            <span className="focus-tone-icon">{focusToneOn ? '🎧' : '🎵'}</span>
            <span className="focus-tone-label">{focusToneOn ? 'Focus Tone On' : 'Focus Tone'}</span>
            {focusToneOn && <span className="focus-tone-pulse"></span>}
          </button>
          <div className="session-badge">
            <span className="session-badge-dot"></span>
            {todaySummary.sessions > 0
              ? `${todaySummary.sessions} session${todaySummary.sessions > 1 ? 's' : ''} today`
              : 'Ready to focus'
            }
          </div>
        </div>
      </header>

      <main className="main-content">
        {/* Timer Card */}
        <div className={`timer-card ${isRunning ? 'is-running' : ''} ${isBreak ? 'is-break' : ''}`}>
          {/* Session Label */}
          <div className={`session-label ${isBreak ? 'break' : 'focus'}`}>
            <span className="session-label-icon">{isBreak ? '☕' : '🎯'}</span>
            {isBreak ? 'Break Time' : 'Focus Session'}
          </div>

          {/* Timer Ring */}
          <div className="timer-display-wrapper">
            <div className={`timer-ring ${isRunning ? 'ring-spinning' : ''}`}>
              <svg viewBox="0 0 260 260">
                <circle className="timer-ring-bg" cx="130" cy="130" r="124" />
                <circle
                  className={`timer-ring-progress ${isBreak ? 'break' : ''}`}
                  cx="130"
                  cy="130"
                  r="124"
                  strokeDasharray={circumference}
                  strokeDashoffset={dashOffset}
                />
              </svg>
              <div className="timer-display">
                <span className={`timer-time ${isBreak ? 'break-time' : ''}`}>
                  {formatTime(timeLeft)}
                </span>
                <span className="timer-subtitle">
                  {isRunning
                    ? isBreak ? 'Recharging…' : 'Stay focused…'
                    : timeLeft === totalTime ? 'Ready' : 'Paused'
                  }
                </span>
              </div>
            </div>
          </div>

          {/* Controls */}
          <div className="timer-controls">
            <button
              className="btn btn-icon"
              onClick={resetTimer}
              title="Reset (R)"
              aria-label="Reset timer"
              id="btn-reset"
            >
              ↺
            </button>

            <button
              className={`btn btn-primary ${isRunning ? 'running' : ''}`}
              onClick={isRunning ? pauseTimer : startTimer}
              id="btn-start-pause"
            >
              {isRunning ? '⏸  Pause' : timeLeft === totalTime ? '▶  Start' : '▶  Resume'}
            </button>

            <button
              className="btn btn-icon"
              onClick={() => setShowSettings(prev => !prev)}
              title="Settings (S)"
              aria-label="Toggle session settings"
              id="btn-settings"
            >
              ⚙
            </button>
          </div>

          {/* Keyboard shortcut hints */}
          <div className="shortcut-hints">
            <span className="shortcut-hint">
              <kbd>Space</kbd> {isRunning ? 'Pause' : 'Start'}
            </span>
            <span className="shortcut-hint">
              <kbd>R</kbd> Reset
            </span>
            <span className="shortcut-hint">
              <kbd>S</kbd> Settings
            </span>
          </div>
        </div>

        {/* Motivational Quote */}
        <div className="quote-card">
          <p className="quote-text">"{quote.text}"</p>
          <p className="quote-author">— {quote.author}</p>
        </div>

        {/* Focus Tone Volume (shown when tone is active) */}
        {focusToneOn && (
          <div className="focus-volume-card">
            <div className="focus-volume-header">
              <span className="focus-volume-icon">🎧</span>
              <div className="focus-volume-info">
                <span className="focus-volume-label">40Hz Gamma Binaural Beat</span>
                <span className="focus-volume-hint">Use headphones for best effect</span>
              </div>
            </div>
            <div className="focus-volume-slider-wrap">
              <span className="focus-vol-icon-sm">🔈</span>
              <input
                type="range"
                className="focus-volume-slider"
                min="5"
                max="100"
                value={focusToneVolume}
                onChange={(e) => setFocusToneVolume(Number(e.target.value))}
                aria-label="Focus tone volume"
                id="focus-tone-volume"
              />
              <span className="focus-vol-icon-sm">🔊</span>
              <span className="focus-vol-value">{focusToneVolume}%</span>
            </div>
          </div>
        )}

        {/* Settings Panel */}
        {showSettings && !isRunning && (
          <div className="settings-panel">
            <div className="settings-header">
              <h2 className="settings-title">Session Settings</h2>
            </div>

            {/* Presets */}
            <div className="preset-section">
              <span className="preset-label">Quick Presets</span>
              <div className="preset-grid">
                {PRESETS.map((p) => (
                  <button
                    key={p.label}
                    className={`preset-btn ${focusDuration === p.focus && breakDuration === p.breakTime ? 'active' : ''}`}
                    onClick={() => applyPreset(p)}
                    id={`preset-${p.focus}`}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="divider" />

            <div className="settings-group">
              {/* Focus Duration */}
              <div className="setting-row">
                <div className="setting-label">
                  <span className="setting-label-text">🎯 Focus Duration</span>
                  <span className="setting-label-hint">How long each focus session lasts</span>
                </div>
                <div className="stepper">
                  <button
                    className="stepper-btn"
                    onClick={() => setFocusDuration(prev => Math.max(1, prev - 5))}
                    aria-label="Decrease focus duration"
                    id="focus-decrease"
                  >
                    −
                  </button>
                  <span className="stepper-value">
                    {focusDuration} <span className="stepper-unit">min</span>
                  </span>
                  <button
                    className="stepper-btn"
                    onClick={() => setFocusDuration(prev => Math.min(120, prev + 5))}
                    aria-label="Increase focus duration"
                    id="focus-increase"
                  >
                    +
                  </button>
                </div>
              </div>

              {/* Include Breaks Toggle */}
              <div className="setting-row">
                <div className="setting-label">
                  <span className="setting-label-text">☕ Include Breaks</span>
                  <span className="setting-label-hint">Take a break between focus sessions</span>
                </div>
                <label className="toggle" id="toggle-breaks">
                  <input
                    type="checkbox"
                    checked={includeBreaks}
                    onChange={(e) => setIncludeBreaks(e.target.checked)}
                    aria-label="Include breaks"
                  />
                  <span className="toggle-track"></span>
                  <span className="toggle-thumb"></span>
                </label>
              </div>

              {/* Break Duration */}
              {includeBreaks && (
                <div className="setting-row" style={{ animation: 'slideUp 0.3s ease' }}>
                  <div className="setting-label">
                    <span className="setting-label-text">⏸ Break Duration</span>
                    <span className="setting-label-hint">How long each break lasts</span>
                  </div>
                  <div className="stepper">
                    <button
                      className="stepper-btn"
                      onClick={() => setBreakDuration(prev => Math.max(1, prev - 1))}
                      aria-label="Decrease break duration"
                      id="break-decrease"
                    >
                      −
                    </button>
                    <span className="stepper-value">
                      {breakDuration} <span className="stepper-unit">min</span>
                    </span>
                    <button
                      className="stepper-btn"
                      onClick={() => setBreakDuration(prev => Math.min(30, prev + 1))}
                      aria-label="Increase break duration"
                      id="break-increase"
                    >
                      +
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Recent Focus Activity */}
        <section className="activity-panel" aria-labelledby="activity-title">
          <div className="activity-header">
            <div>
              <span className="activity-eyebrow">Focus history</span>
              <h2 className="activity-title" id="activity-title">Recent activity</h2>
            </div>
            <span className="activity-storage-note">Saved on this device</span>
          </div>

          <div className="activity-days">
            {recentActivity.map(day => (
              <article
                className={`activity-day ${day.isToday ? 'is-today' : ''}`}
                key={day.label}
                aria-label={`${day.label}: ${day.sessions} sessions, ${day.minutes} minutes focused`}
              >
                <div className="activity-day-header">
                  <div className="activity-day-heading">
                    <span className="activity-day-label">{day.label}</span>
                    <span className="activity-date">{day.date}</span>
                  </div>
                  {day.isToday && <span className="activity-current-day">Current day</span>}
                </div>

                <div className="activity-metric-row">
                  <div className="activity-session-count">
                    <strong>{day.sessions}</strong>
                    <span>{day.sessions === 1 ? 'session' : 'sessions'}</span>
                  </div>
                  <span className="activity-duration">{formatFocusMinutes(day.minutes)} focused</span>
                </div>

                <div className="activity-track" aria-hidden="true">
                  <span
                    className="activity-track-fill"
                    style={{ transform: `scaleX(${day.sessions / maxRecentSessions})` }}
                  ></span>
                </div>
              </article>
            ))}
          </div>

          {!hasRecentActivity && (
            <p className="activity-empty">
              Complete a focus session and your study record will appear here automatically.
            </p>
          )}
        </section>

      </main>

      <footer className="app-footer">
        <p className="footer-text">FocusFlow · Built for deep work</p>
      </footer>

      {/* Completion Modal */}
      {showModal && (
        <div className="modal-overlay" onClick={() => setShowModal(false)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            {modalType === 'focus' && (
              <>
                <div className="modal-emoji">🎉</div>
                <h3 className="modal-title">Session Complete!</h3>
                <p className="modal-message">
                  Amazing focus! You just crushed {focusDuration} minutes of deep work.
                  Ready for a {breakDuration}-minute break?
                </p>
                <div className="modal-actions">
                  <button className="btn btn-primary" onClick={startBreak} id="modal-start-break">
                    ☕ Start Break
                  </button>
                  <button className="btn btn-secondary" onClick={startNextFocus} id="modal-skip-break">
                    Skip Break & Continue
                  </button>
                  <button className="btn btn-secondary" onClick={finishSession} id="modal-finish">
                    Done for Now
                  </button>
                </div>
              </>
            )}

            {modalType === 'break' && (
              <>
                <div className="modal-emoji">⚡</div>
                <h3 className="modal-title">Break's Over!</h3>
                <p className="modal-message">
                  Feeling recharged? Let's get back to work with another focused session!
                </p>
                <div className="modal-actions">
                  <button className="btn btn-primary" onClick={startNextFocus} id="modal-next-session">
                    🎯 Start Next Session
                  </button>
                  <button className="btn btn-secondary" onClick={finishSession} id="modal-done">
                    Done for Now
                  </button>
                </div>
              </>
            )}

            {modalType === 'allDone' && (
              <>
                <div className="modal-emoji">✨</div>
                <h3 className="modal-title">Well Done!</h3>
                <p className="modal-message">
                  You completed {focusDuration} minutes of focused work. Keep up the great momentum!
                </p>
                <div className="modal-actions">
                  <button className="btn btn-primary" onClick={startNextFocus} id="modal-another">
                    🎯 Another Session
                  </button>
                  <button className="btn btn-secondary" onClick={finishSession} id="modal-finish-all">
                    I'm Done
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
