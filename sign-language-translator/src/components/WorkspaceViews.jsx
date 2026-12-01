import { useMemo, useState } from 'react'
import {
  ArrowRight, BookOpen, BrainCircuit, Camera, CheckCircle2,
  Cpu, KeyRound, MessageSquare, Mic, MicOff, Pause, Play,
  Send, Sparkles, Square, Trash2, Video, VideoOff, Volume2,
} from 'lucide-react'
import { WINDOW_SIZE } from '../config.js'
import { useStatsSnapshot } from '../hooks/useStatsSnapshot.js'
import { buildAslDictionary } from '../lib/aslDictionary.js'
import { englishToAslGloss } from '../lib/grammar.js'
import { prettyLabel, topK } from '../lib/predictions.js'

export function MotionWindowBar({ statsRef, compact = false }) {
  const s = useStatsSnapshot(statsRef, 120)
  const filled = s.timeline.filter((v) => v > 0).length
  const withHands = s.timeline.filter((v) => v === 2).length

  return (
    <div>
      <div className="motion-bars" aria-hidden="true">
        {Array.from(s.timeline, (state, i) => (
          <div
            key={i}
            className={`motion-bar ${state === 2 ? 'active' : state === 1 ? 'seen' : ''}`}
          />
        ))}
      </div>
      <div className="motion-meta">
        <span>{compact ? 'Motion window' : 'Each bar is 1 frame (oldest left)'}</span>
        <span>{filled}/{WINDOW_SIZE} frames · {withHands} active</span>
      </div>
    </div>
  )
}

function MirrorPreview({
  mirrorCanvasRef,
  cameraStatus,
  paused,
  detectionMessage,
  onStartCamera,
  onStopCamera,
  onTogglePause,
}) {
  const cameraOn = cameraStatus === 'ready'
  const starting = cameraStatus === 'loading'

  return (
    <div className="panel mirror-panel">
      <div className="panel-heading">
        <div><span className="live-dot" /><strong>Live ASL camera</strong></div>
        <div className="button-row">
          <span className="subtle-tag">{cameraOn ? (paused ? 'PAUSED' : 'ACTIVE') : 'OFF'}</span>
          {cameraOn ? (
            <>
              <button type="button" className="text-btn" onClick={onTogglePause}>
                {paused ? <Play size={13} /> : <Pause size={13} />} {paused ? 'Resume' : 'Pause'}
              </button>
              <button type="button" className="danger-btn compact-xs" onClick={onStopCamera}>
                <VideoOff size={13} /> Stop camera
              </button>
            </>
          ) : (
            <button type="button" className="primary-btn compact-xs" onClick={onStartCamera} disabled={starting}>
              <Video size={13} /> {starting ? 'Starting…' : 'Start camera'}
            </button>
          )}
        </div>
      </div>
      <div className="mirror-stage">
        <canvas ref={mirrorCanvasRef} className={`mirror-canvas ${cameraOn ? '' : 'is-hidden'}`} />
        {!cameraOn && (
          <div className="camera-empty compact-empty">
            <Video size={26} className="green-text" />
            <p>Start the camera to track your ASL gestures in real time.</p>
            <button type="button" className="primary-btn" onClick={onStartCamera} disabled={starting}>
              <Video size={15} /> {starting ? 'Starting…' : 'Start camera'}
            </button>
          </div>
        )}
        {cameraOn && (
          <div className="video-overlay">
            <span><i /> {paused ? 'PAUSED' : 'LIVE'}</span>
            <span>{detectionMessage}</span>
          </div>
        )}
      </div>
    </div>
  )
}

export function HomeView({
  setActive,
  cameraStatus,
  startCamera,
  stopCamera,
  signModel,
  holisticStatus,
}) {
  const cameraOn = cameraStatus === 'ready'
  const starting = cameraStatus === 'loading'
  const activeModel = signModel.activeConfig

  return (
    <div className="subview-stack">
      <section className="panel hero-panel">
        <div className="hero-copy">
          <span className="mini-status">AMERICAN SIGN LANGUAGE · ON-DEVICE CPU</span>
          <h2>SignSpeak ASL Workspace</h2>
          <p>
            Real-time browser-based ASL sign recognition powered by MediaPipe Holistic and Web Worker
            ONNX CPU inference, paired with an offline grammar synthesizer and optional Gemini AI mode.
          </p>

          <div className="home-toggles">
            <div className="toggle-card">
              <div>
                <small className="muted">CAMERA</small>
                <b className={cameraOn ? 'green-text' : 'muted'}>
                  {cameraOn ? 'Camera Active' : starting ? 'Starting…' : 'Camera Off'}
                </b>
              </div>
              <button
                type="button"
                className={cameraOn ? 'danger-btn compact' : 'primary-btn compact'}
                disabled={starting}
                onClick={cameraOn ? stopCamera : startCamera}
              >
                {cameraOn
                  ? <><VideoOff size={14} /> Stop Camera</>
                  : <><Video size={14} /> {starting ? 'Starting…' : 'Start Camera'}</>}
              </button>
            </div>

            <div className="toggle-card">
              <div>
                <small className="muted">ACTIVE ASL MODEL</small>
                <b>{activeModel?.shortName ?? 'Loading…'}</b>
              </div>
              <div className="engine-pills">
                {Object.values(signModel.availableModels).map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    className={`chip-btn ${signModel.modelId === m.id ? 'active' : ''}`}
                    onClick={() => signModel.switchModel(m.id)}
                  >
                    {m.id === 'gislr' ? '250w GISLR' : '100w Conv'}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="button-row wrap-row">
            <button type="button" className="primary-btn" onClick={() => setActive('Camera')}>
              <Camera size={15} /> Open Camera Workspace
            </button>
            <button type="button" className="secondary-btn" onClick={() => setActive('AI Recognition')}>
              <BrainCircuit size={15} /> Model &amp; AI Settings
            </button>
            <button type="button" className="secondary-btn" onClick={() => setActive('Learning')}>
              <BookOpen size={15} /> Practice ASL Vocabulary
            </button>
          </div>
        </div>

        <div className="hero-metrics">
          <div className="stat-box">
            <span>Loaded ASL Model</span>
            <strong>{activeModel?.name ?? 'Loading…'}</strong>
            <small>{activeModel?.description}</small>
          </div>
          <div className="stat-box">
            <span>Inference Runtime</span>
            <strong className="green-text">ONNX WASM SIMD (CPU)</strong>
            <small>Dedicated Web Worker — runs smoothly on battery without GPU throttling</small>
          </div>
          <div className="stat-box">
            <span>Landmark Tracker</span>
            <strong className={holisticStatus === 'ready' ? 'green-text' : 'muted'}>
              {holisticStatus === 'ready' ? 'MediaPipe Holistic Ready' : 'Loading Holistic…'}
            </strong>
            <small>CPU WASM inference with 480px downscaled input</small>
          </div>
        </div>
      </section>

      <div className="home-cards">
        <div className="panel info-card" onClick={() => setActive('Camera')}>
          <div className="panel-heading"><div><Camera size={16} /><strong>1. Camera</strong></div><ArrowRight size={15} /></div>
          <p>Live hand &amp; pose tracking, ASL sign prediction, Sentence Mode synthesis, and voice readout.</p>
        </div>
        <div className="panel info-card" onClick={() => setActive('AI Recognition')}>
          <div className="panel-heading"><div><BrainCircuit size={16} /><strong>2. AI Recognition</strong></div><ArrowRight size={15} /></div>
          <p>Switch between Google 250 &amp; Conversational 100 models, tune thresholds, and set Gemini AI keys.</p>
        </div>
        <div className="panel info-card" onClick={() => setActive('Conversation')}>
          <div className="panel-heading"><div><MessageSquare size={16} /><strong>3. Conversation</strong></div><ArrowRight size={15} /></div>
          <p>Two-way Deaf ↔ Hearing chat with voice-to-text input and English → ASL gloss translation.</p>
        </div>
        <div className="panel info-card" onClick={() => setActive('Learning')}>
          <div className="panel-heading"><div><BookOpen size={16} /><strong>4. Learning</strong></div><ArrowRight size={15} /></div>
          <p>Search all trained 250 + 100 ASL signs and practice them with live webcam match feedback.</p>
        </div>
      </div>
    </div>
  )
}

export function RecognitionView({
  mirrorCanvasRef,
  cameraStatus,
  paused,
  detectionMessage,
  startCamera,
  stopCamera,
  onTogglePause,
  statsRef,
  signModel,
  translator,
}) {
  const s = useStatsSnapshot(statsRef, 180)
  const guesses = s.probs && s.labels ? topK(s.probs, s.labels, 3) : []
  const idleLabel = signModel.activeConfig?.idleLabel
  const thresholdPct = Math.round(translator.threshold * 100)
  const [sampleText, setSampleText] = useState('')
  const sampleGloss = useMemo(() => englishToAslGloss(sampleText), [sampleText])

  return (
    <div className="subview-grid">
      <div className="subview-main">
        <MirrorPreview
          mirrorCanvasRef={mirrorCanvasRef}
          cameraStatus={cameraStatus}
          paused={paused}
          detectionMessage={detectionMessage}
          onStartCamera={startCamera}
          onStopCamera={stopCamera}
          onTogglePause={onTogglePause}
        />

        <section className="panel pad-panel">
          <div className="panel-heading">
            <div><BrainCircuit size={16} /><strong>ASL Recognition Engine &amp; Tuning</strong></div>
            <span className="mini-status">{signModel.status.toUpperCase()}</span>
          </div>
          <div className="pad-body">
            <div className="engine-pills">
              {Object.values(signModel.availableModels).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  className={`chip-btn ${signModel.modelId === m.id ? 'active' : ''}`}
                  onClick={() => signModel.switchModel(m.id)}
                >
                  {m.name}
                </button>
              ))}
            </div>
            <p className="practice-desc">{signModel.activeConfig?.description}</p>

            <label className="slider-field">
              <span className="threshold-head">
                <span>Confidence needed to accept a sign</span>
                <b>{thresholdPct}%</b>
              </span>
              <input
                type="range"
                min="5"
                max="95"
                value={thresholdPct}
                onChange={(e) => translator.setThreshold(Number(e.target.value) / 100)}
              />
              <small className="muted">
                Lower (e.g. 25–35%) recognizes signs faster; higher (e.g. 45–65%) filters ambiguous gestures.
              </small>
            </label>
          </div>
        </section>

        <section className="panel pad-panel">
          <div className="panel-heading">
            <div><KeyRound size={16} /><strong>Grammar Engine Settings</strong></div>
            <span className="mini-status">{translator.apiKey ? 'GEMINI 2.5 FLASH' : 'OFFLINE RULES'}</span>
          </div>
          <div className="pad-body">
            <p className="practice-desc">
              Leave blank to use the built-in offline ASL-to-English rules. Paste an optional Google Gemini API key
              to refine mixed sign glosses using Gemini 2.5 Flash.
            </p>
            <label className="field">
              <span>Optional Gemini API Key</span>
              <input
                type="password"
                placeholder="AIzaSy... (stays in memory only)"
                value={translator.apiKey}
                onChange={(e) => translator.setApiKey(e.target.value)}
              />
            </label>
            <label className="field">
              <span>Preview English → ASL Gloss Converter</span>
              <input
                placeholder="Type an English sentence to test ASL word order..."
                value={sampleText}
                onChange={(e) => setSampleText(e.target.value)}
              />
            </label>
            {sampleGloss.gloss && (
              <div className="notice-box">ASL Gloss order: <strong>{sampleGloss.gloss}</strong></div>
            )}
          </div>
        </section>
      </div>

      <aside className="subview-side">
        <section className="panel pad-panel">
          <div className="panel-heading">
            <div><Cpu size={16} /><strong>Live Candidates</strong></div>
            <span className="subtle-tag">{s.predSource.toUpperCase()}</span>
          </div>
          <div className="pad-body">
            <div className="live-readout">
              <small className="muted">TOP SIGN GUESS</small>
              <h3>{s.topLabel}</h3>
              <div className="confidence-row">
                <span>Smoothed confidence</span>
                <b>{s.topConfidence ? `${s.topConfidence}%` : '—'}</b>
              </div>
              <div className="progress-track"><div style={{ width: `${s.topConfidence}%` }} /></div>
            </div>

            <div className="guess-list">
              <small className="muted">TOP 3 MODEL PROBABILITIES</small>
              {guesses.length === 0 ? (
                <p className="muted small">Show hands in frame until the 30-frame motion window fills.</p>
              ) : (
                guesses.map((g) => (
                  <div className="guess-row" key={g.label}>
                    <span title={g.label}>
                      {idleLabel && g.label === idleLabel ? 'Idle' : prettyLabel(g.label)}
                    </span>
                    <div className="guess-bar">
                      <div style={{ width: `${Math.round(g.probability * 100)}%` }} />
                    </div>
                    <b>{Math.round(g.probability * 100)}%</b>
                  </div>
                ))
              )}
            </div>
          </div>
        </section>

        <section className="panel">
          <div className="panel-heading">
            <div><Sparkles size={16} /><strong>Motion Window &amp; Stats</strong></div>
          </div>
          <MotionWindowBar statsRef={statsRef} />
          <div className="status-table">
            <div><span>Model</span><b>{signModel.activeConfig?.shortName}</b></div>
            <div><span>Backend</span><b>CPU (WASM SIMD)</b></div>
            <div><span>Inference latency</span><b>{s.inferenceMs ? `${s.inferenceMs.toFixed(0)} ms` : 'n/a'}</b></div>
            <div><span>Camera rate</span><b>{s.fps ? `${s.fps.toFixed(0)} fps` : 'n/a'}</b></div>
            <div><span>Hands in view</span><b>{s.handsVisible}</b></div>
          </div>
        </section>
      </aside>
    </div>
  )
}

export function ConversationView({
  messages,
  message,
  setMessage,
  sendMessage,
  clearMessages,
  speakNow,
  cameraStatus,
  startCamera,
  stopCamera,
}) {
  const [listening, setListening] = useState(false)
  const speechSupported =
    typeof window !== 'undefined' && ('SpeechRecognition' in window || 'webkitSpeechRecognition' in window)
  const cameraOn = cameraStatus === 'ready'
  const starting = cameraStatus === 'loading'

  function startMic() {
    const Rec = window.SpeechRecognition || window.webkitSpeechRecognition
    if (!Rec || listening) return
    const rec = new Rec()
    rec.lang = 'en-US'
    rec.interimResults = false
    setListening(true)
    rec.onresult = (e) => {
      const transcript = e.results?.[0]?.[0]?.transcript || ''
      if (transcript) setMessage((prev) => (prev ? `${prev} ${transcript}` : transcript))
    }
    rec.onend = () => setListening(false)
    rec.onerror = () => setListening(false)
    rec.start()
  }

  return (
    <div className="subview-stack">
      <section className="panel full-chat-panel">
        <div className="panel-heading">
          <div><MessageSquare size={16} /><strong>Two-Way Deaf ↔ Hearing Conversation</strong></div>
          <div className="button-row">
            {cameraOn ? (
              <button type="button" className="danger-btn compact-xs" onClick={stopCamera}>
                <VideoOff size={13} /> Stop camera
              </button>
            ) : (
              <button type="button" className="primary-btn compact-xs" onClick={startCamera} disabled={starting}>
                <Video size={13} /> {starting ? 'Starting…' : 'Start camera'}
              </button>
            )}
            <span className="subtle-tag">ENGLISH ↔ ASL GLOSS</span>
            <button type="button" className="text-btn danger-text" onClick={clearMessages}>
              <Trash2 size={14} /> Clear
            </button>
          </div>
        </div>
        <div className="full-chat-list">
          {messages.map((m, idx) => {
            const gloss = m.gloss || (m.from !== 'SignSpeak' ? englishToAslGloss(m.text).gloss : '')
            return (
              <div className={`chat-bubble ${m.from === 'You' ? 'mine' : ''}`} key={m.id ?? idx}>
                <div className="chat-meta">
                  <small>{m.from}</small>
                  <button type="button" className="text-btn" onClick={() => speakNow(m.text)} title="Read aloud">
                    <Volume2 size={13} />
                  </button>
                </div>
                <p>{m.text}</p>
                {gloss && <div className="gloss-hint">ASL Gloss: <code>{gloss}</code></div>}
              </div>
            )
          })}
        </div>
        <form className="chat-form large-chat-form" onSubmit={sendMessage}>
          {speechSupported && (
            <button
              type="button"
              className={`mic-btn ${listening ? 'listening' : ''}`}
              onClick={startMic}
              title="Speak English to convert to ASL gloss"
            >
              {listening ? <MicOff size={16} /> : <Mic size={16} />}
            </button>
          )}
          <input
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            placeholder="Type or speak in English — converts automatically to ASL gloss order…"
          />
          <button type="submit" aria-label="Send"><Send size={16} /></button>
        </form>
      </section>
    </div>
  )
}

export function LearningView({
  mirrorCanvasRef,
  cameraStatus,
  paused,
  detectionMessage,
  startCamera,
  stopCamera,
  onTogglePause,
  statsRef,
  activeLabels,
  activeModelName,
  threshold,
}) {
  const [filter, setFilter] = useState('all')
  const [search, setSearch] = useState('')
  const s = useStatsSnapshot(statsRef, 150)

  const dictionary = useMemo(
    () => buildAslDictionary(activeLabels, activeModelName),
    [activeLabels, activeModelName]
  )
  const [targetLabel, setTargetLabel] = useState(dictionary[0]?.label || 'HELLO')

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    return dictionary.filter((item) => {
      if (filter !== 'all' && item.category !== filter) return false
      if (q && !item.label.toLowerCase().includes(q) && !item.description.toLowerCase().includes(q)) return false
      return true
    })
  }, [dictionary, filter, search])

  const targetSign = dictionary.find((d) => d.label === targetLabel) || dictionary[0]
  const minPct = Math.round(threshold * 100)
  const matched =
    targetSign &&
    s.topLabel.toUpperCase().replace(/\s+/g, '_') === targetSign.normalized &&
    s.topConfidence >= minPct

  return (
    <div className="subview-grid">
      <div className="subview-main">
        <section className="panel pad-panel">
          <div className="panel-heading">
            <div><BookOpen size={16} /><strong>ASL Dictionary ({filtered.length} trained signs)</strong></div>
            <div className="engine-pills">
              {[
                { id: 'all', label: 'ALL' },
                { id: 'greeting', label: 'GREETINGS' },
                { id: 'verb', label: 'VERBS' },
                { id: 'person', label: 'PEOPLE' },
                { id: 'food_thing', label: 'OBJECTS' },
                { id: 'time_question', label: 'QUESTIONS' },
              ].map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  className={`chip-btn ${filter === cat.id ? 'active' : ''}`}
                  onClick={() => setFilter(cat.id)}
                >
                  {cat.label}
                </button>
              ))}
            </div>
          </div>

          <div className="search-row">
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search any trained ASL word (e.g. water, drink, cat, tomorrow)..."
              aria-label="Search ASL signs"
            />
          </div>

          <div className="dict-grid">
            {filtered.map((item) => (
              <button
                key={item.label}
                type="button"
                className={`dict-card ${targetSign?.label === item.label ? 'selected' : ''}`}
                onClick={() => setTargetLabel(item.label)}
              >
                <div className="dict-top">
                  <strong>{prettyLabel(item.label)}</strong>
                  <span className="subtle-tag">{item.models}</span>
                </div>
                <p>{item.description}</p>
              </button>
            ))}
          </div>
        </section>
      </div>

      <aside className="subview-side">
        <MirrorPreview
          mirrorCanvasRef={mirrorCanvasRef}
          cameraStatus={cameraStatus}
          paused={paused}
          detectionMessage={detectionMessage}
          onStartCamera={startCamera}
          onStopCamera={stopCamera}
          onTogglePause={onTogglePause}
        />
        {targetSign && (
          <section className="panel pad-panel">
            <div className="panel-heading">
              <div><Play size={16} /><strong>Practice Target: {prettyLabel(targetSign.label)}</strong></div>
              <span className={`mini-status ${matched ? 'matched' : ''}`}>
                {matched ? 'MATCHED!' : targetSign.models.toUpperCase()}
              </span>
            </div>
            <div className="pad-body">
              <p className="practice-desc">{targetSign.description}</p>
              <div className={`practice-box ${matched ? 'matched' : ''}`}>
                {matched ? <CheckCircle2 size={20} /> : <Square size={18} />}
                <div>
                  <b>
                    {matched
                      ? `Great! Recognized "${prettyLabel(targetSign.label)}" (${s.topConfidence}%)`
                      : `Live detection: ${s.topLabel}${s.topConfidence ? ` (${s.topConfidence}%)` : ''}`}
                  </b>
                  <small>
                    {matched
                      ? 'Pick another ASL sign on the left to keep practicing.'
                      : 'Sign in your chest-to-face space to match the target.'}
                  </small>
                </div>
              </div>
            </div>
          </section>
        )}
      </aside>
    </div>
  )
}
