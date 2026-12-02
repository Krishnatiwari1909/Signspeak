import { useCallback, useEffect, useRef, useState } from 'react'
import {
  Activity, AlertCircle, BrainCircuit, Camera, CheckCircle2, CircleHelp,
  Copy, GraduationCap, Hand, Home, KeyRound, MessageSquare,
  Pause, Play, RotateCcw, Trash2, Video, VideoOff,
  Volume2, VolumeX, Zap,
} from 'lucide-react'
import {
  ConversationView,
  HomeView,
  LearningView,
  MotionWindowBar,
} from './components/WorkspaceViews.jsx'
import { useCamera } from './hooks/useCamera.js'
import { useHolistic } from './hooks/useHolistic.js'
import { useSignModel } from './hooks/useSignModel.js'
import { useSignPipeline } from './hooks/useSignPipeline.js'
import { useStatsSnapshot } from './hooks/useStatsSnapshot.js'
import { useTranslator } from './hooks/useTranslator.js'
import { englishToAslGloss } from './lib/grammar.js'
import { prettyLabel, topK } from './lib/predictions.js'

const NAV_ITEMS = [
  { label: 'Home', icon: Home },
  { label: 'Camera', icon: Camera },
  { label: 'Conversation', icon: MessageSquare },
  { label: 'Learning', icon: GraduationCap },
]

function useCameraBadges({ statsRef, cameraPaused, cameraOn, ready }) {
  const s = useStatsSnapshot(statsRef, 160)
  const processing = cameraOn && !cameraPaused && ready
  const fpsText = processing && s.fps ? Math.round(s.fps) : '--'
  const msg = !cameraOn
    ? 'Camera is off'
    : cameraPaused
      ? 'Processing paused'
      : !ready
        ? 'Loading model…'
        : s.handsVisible === 0
          ? 'No hand detected'
          : `${s.handsVisible} hand${s.handsVisible > 1 ? 's' : ''} detected`

  return { s, fpsText, msg, processing }
}

function CameraHeaderTools({ statsRef, showSkeleton, onToggleSkeleton, cameraOn, cameraPaused, ready }) {
  const { fpsText } = useCameraBadges({ statsRef, cameraPaused, cameraOn, ready })
  return (
    <div className="camera-tools">
      <button
        type="button"
        className={`tiny-toggle ${showSkeleton ? 'on' : ''}`}
        onClick={onToggleSkeleton}
      >
        <Hand size={14} /> Landmarks {showSkeleton ? 'On' : 'Off'}
      </button>
      <span className="fps">{fpsText} FPS</span>
    </div>
  )
}

function CameraOverlayPills({ statsRef, cameraOn, cameraPaused, holisticStatus, signModelStatus, activeConfig }) {
  const { msg } = useCameraBadges({
    statsRef,
    cameraPaused,
    cameraOn,
    ready: holisticStatus === 'ready' && signModelStatus === 'ready',
  })

  const statusLabel =
    holisticStatus === 'loading'
      ? 'Loading hand tracker…'
      : signModelStatus === 'loading'
        ? `Loading ${activeConfig?.shortName ?? 'model'}…`
        : msg

  return (
    <div className="video-overlay">
      <span><i /> {cameraPaused ? 'PAUSED' : 'LIVE'}</span>
      <span>{statusLabel}</span>
    </div>
  )
}

function LiveTelemetryColumn({
  statsRef,
  cameraStatus,
  cameraPaused,
  holisticStatus,
  signModel,
  translator,
  showSkeleton,
  onToggleSkeleton,
  useGpuTracking,
  onToggleGpuTracking,
  lighting,
  onOpenChat,
  onToggleAiDrawer,
  children,
}) {
  const s = useStatsSnapshot(statsRef, 140)
  const cameraOn = cameraStatus === 'ready'
  const processing = cameraOn && !cameraPaused && holisticStatus === 'ready' && signModel.status === 'ready'
  const trackingStatus = cameraPaused
    ? 'Paused'
    : processing && s.handsVisible > 0
      ? 'Tracking'
      : 'Waiting'
  const fpsText = processing && s.fps ? Math.round(s.fps) : '--'
  const idleLabel = signModel.activeConfig?.idleLabel
  const guesses = s.probs && s.labels ? topK(s.probs, s.labels, 3) : []
  const thresholdPct = Math.round(translator.threshold * 100)

  const detectRows = [
    ['Camera', cameraOn ? (cameraPaused ? 'Paused' : 'Active') : 'Inactive', cameraOn && !cameraPaused],
    ['Hand view', s.handsVisible > 0 ? `${s.handsVisible} detected` : 'None', s.handsVisible > 0],
    ['Left hand', s.leftVisible ? 'Detected' : '—', s.leftVisible],
    ['Right hand', s.rightVisible ? 'Detected' : '—', s.rightVisible],
    ['FPS', fpsText, fpsText !== '--'],
    ['ONNX CPU', s.inferenceMs ? `${Math.round(s.inferenceMs)} ms` : '—', Boolean(s.inferenceMs)],
  ]

  return (
    <aside className="right-column">
      <section className="panel recognition-card">
        <div className="panel-heading">
          <div><BrainCircuit size={17} /><strong>Sign prediction</strong></div>
          <div className="button-row">
            <span className={`mini-status ${trackingStatus === 'Tracking' ? '' : 'idle'}`}>
              {trackingStatus.toUpperCase()}
            </span>
            <span className="mini-status">{s.predSource.toUpperCase()}</span>
          </div>
        </div>
        <div className="recognition-main">
          <span className="muted small">DETECTED ASL SIGN</span>
          <h2>{s.topLabel}</h2>
          <div className="confidence-row">
            <span>Confidence</span>
            <b>{s.topConfidence ? `${s.topConfidence}%` : '—'}</b>
          </div>
          <div className="progress-track"><div style={{ width: `${s.topConfidence}%` }} /></div>

          <div className="engine-pills compact-pills">
            {Object.values(signModel.availableModels).map((m) => (
              <button
                key={m.id}
                type="button"
                className={`chip-btn ${signModel.modelId === m.id ? 'active' : ''}`}
                onClick={() => signModel.switchModel(m.id)}
                title={m.description}
              >
                {m.shortName} ({m.wordCount || (m.id === 'gislr' ? 250 : 100)}w)
              </button>
            ))}
          </div>

          {guesses.length > 0 && (
            <div className="guess-list guess-list-compact">
              {guesses.map((g) => (
                <div className="guess-row" key={g.label}>
                  <span title={g.label}>
                    {idleLabel && g.label === idleLabel ? 'Idle' : prettyLabel(g.label)}
                  </span>
                  <div className="guess-bar">
                    <div style={{ width: `${Math.round(g.probability * 100)}%` }} />
                  </div>
                  <b>{Math.round(g.probability * 100)}%</b>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="threshold-box">
          <label htmlFor="cam-threshold" className="threshold-head">
            <span>Confidence needed</span>
            <b>{thresholdPct}%</b>
          </label>
          <input
            id="cam-threshold"
            type="range"
            min="5"
            max="95"
            value={thresholdPct}
            onChange={(e) => translator.setThreshold(Number(e.target.value) / 100)}
          />
        </div>

        <div className="detect-inline-row">
          <span>FPS: <b className={fpsText !== '--' ? 'green-text' : 'muted'}>{fpsText}</b></span>
          <span>CPU: <b className={s.inferenceMs ? 'green-text' : 'muted'}>{s.inferenceMs ? `${Math.round(s.inferenceMs)}ms` : '—'}</b></span>
          <span>Hands: <b className={s.handsVisible > 0 ? 'green-text' : 'muted'}>{s.leftVisible ? 'L' : ''}{s.rightVisible ? 'R' : ''}{!s.leftVisible && !s.rightVisible ? 'None' : ''}</b></span>
          <span>Move: <b className={processing && s.handsVisible ? 'green-text' : 'muted'}>{s.motionLabel}</b></span>
        </div>

        <MotionWindowBar statsRef={statsRef} compact />
      </section>

      <section className="panel controls-card">
        <div className="panel-heading">
          <div><Activity size={17} /><strong>Session controls</strong></div>
          <span className="subtle-tag">{lighting} light</span>
        </div>

        <label className="setting-row">
          <span><Hand size={15} /> Hand landmarks</span>
          <input type="checkbox" checked={showSkeleton} onChange={onToggleSkeleton} />
        </label>
        <label className="setting-row">
          <span><BrainCircuit size={15} /> GPU tracking (WebGL)</span>
          <input type="checkbox" checked={useGpuTracking} onChange={onToggleGpuTracking} />
        </label>
        <label className="setting-row">
          <span><Volume2 size={15} /> Voice auto-speak</span>
          <input
            type="checkbox"
            disabled={!translator.speech.supported}
            checked={translator.speech.enabled}
            onChange={translator.speech.toggle}
          />
        </label>
        <div className="setting-row">
          <span><KeyRound size={15} /> Grammar engine</span>
          <button type="button" className="text-btn green-text" onClick={onToggleAiDrawer}>
            {translator.apiKey ? 'Gemini AI ✓' : 'Offline Rules'}
          </button>
        </div>

        <div className="card-pad-btn">
          <button type="button" className="secondary-btn full" onClick={onOpenChat}>
            <MessageSquare size={15} /> Open Two-Way Conversation
          </button>
        </div>
      </section>

      {children}

      <div className="right-bottom">
        <span><span className="live-dot" /> On-device CPU (WASM)</span>
        <span>{fpsText !== '--' ? `${fpsText} FPS` : 'MediaPipe ready'}</span>
      </div>
    </aside>
  )
}

export default function App() {
  const canvasRef = useRef(null)
  const mirrorCanvasRef = useRef(null)
  const showSkeletonRef = useRef(true)

  const [active, setActive] = useState('Camera')
  const [showSkeleton, setShowSkeleton] = useState(true)
  const [useGpuTracking, setUseGpuTracking] = useState(true)
  const [showAiDrawer, setShowAiDrawer] = useState(false)
  const [copiedNotice, setCopiedNotice] = useState(false)
  const [message, setMessage] = useState('')
  const [messages, setMessages] = useState([
    { from: 'SignSpeak', text: 'ASL translator ready. Perform signs in chest-to-face space.' },
  ])

  showSkeletonRef.current = showSkeleton

  const camera = useCamera({ autoStart: true })
  const holistic = useHolistic({ useCpu: !useGpuTracking })
  const signModel = useSignModel()

  const appendSignedSentence = useCallback((text, glosses) => {
    setMessages((prev) => [
      ...prev.slice(-30),
      { id: Date.now(), from: 'Signer (ASL)', text, gloss: glosses.join(' + ') },
    ])
  }, [])

  const translator = useTranslator(signModel.activeConfig, {
    onSentenceCommitted: appendSignedSentence,
  })

  const pipelineReady =
    camera.status === 'ready' &&
    !camera.paused &&
    holistic.status === 'ready' &&
    signModel.status === 'ready'

  const { statsRef } = useSignPipeline({
    videoRef: camera.videoRef,
    canvasRef,
    mirrorCanvasRef,
    showSkeletonRef,
    holisticRef: holistic.holisticRef,
    modelRef: signModel.modelRef,
    labelsRef: signModel.labelsRef,
    activeConfig: signModel.activeConfig,
    enabled: pipelineReady,
    onPrediction: translator.onPrediction,
  })

  useEffect(() => {
    function handleKeyDown(e) {
      if (['INPUT', 'TEXTAREA', 'SELECT', 'BUTTON'].includes(e.target.tagName)) return
      if (e.code === 'Space' || e.code === 'Enter') {
        if (translator.mode === 'sentence' && translator.activeGlosses.length > 0) {
          e.preventDefault()
          translator.finishSentence()
        }
      } else if (e.code === 'Backspace' && translator.mode === 'sentence' && translator.activeGlosses.length > 0) {
        e.preventDefault()
        translator.undoLastSign()
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [translator.finishSentence, translator.undoLastSign, translator.mode, translator.activeGlosses.length])

  function sendMessage(e) {
    e.preventDefault()
    const txt = message.trim()
    if (!txt) return
    const { gloss } = englishToAslGloss(txt)
    setMessage('')
    setMessages((prev) => [...prev.slice(-30), { id: Date.now(), from: 'You', text: txt, gloss }])
  }

  function handleClearOutput() {
    translator.clear()
  }

  const lastSentence = translator.sentences[translator.sentences.length - 1]
  const lastWord = translator.words[translator.words.length - 1]
  const latestText =
    translator.mode === 'sentence'
      ? lastSentence?.text || ''
      : translator.words.map((w) => w.text).join(' ')

  const captionText =
    translator.mode === 'sentence'
      ? translator.activeGlosses.length > 0
        ? translator.activeGlosses.join(' + ')
        : lastSentence?.text || ''
      : lastWord?.text || ''

  function handleCopy() {
    if (!latestText) return
    navigator.clipboard?.writeText(latestText).then(() => {
      setCopiedNotice(true)
      setTimeout(() => setCopiedNotice(false), 1500)
    }).catch(() => {})
  }

  const cameraOn = camera.status === 'ready'
  const starting = camera.status === 'loading'
  const banner = camera.error || camera.warning || holistic.error || signModel.error
  const sectionTitle = active === 'Camera' ? 'Live ASL camera' : active
  const placeholderHint =
    signModel.modelId === 'gislr'
      ? 'Perform ASL signs in sequence (e.g. cat + drink + milk). Pause 4.0s or press Space…'
      : 'Perform ASL signs in sequence (e.g. I + want + water). Pause 4.0s or press Space…'

  return (
    <div className="app-shell">
      {/* Keep hidden <video> element permanently mounted so Chromium never halts stream decoding */}
      <video
        ref={camera.videoRef}
        className="hidden-video"
        autoPlay
        muted
        playsInline
        tabIndex={-1}
      />

      <aside className="rail">
        <div className="brand-mark" title="SignSpeak ASL"><Hand size={21} /></div>
        <div className="rail-items">
          {NAV_ITEMS.map(({ label, icon: Icon }, i) => (
            <button
              key={label}
              type="button"
              title={label}
              aria-label={label}
              className={`rail-btn ${active === label ? 'selected' : ''}`}
              onClick={() => setActive(label)}
            >
              <Icon size={19} /><span className="rail-number">{i + 1}</span>
            </button>
          ))}
        </div>
      </aside>

      <main className="main-area">
        <header className="topbar">
          <div>
            <div className="eyebrow">SIGNSPEAK ASL / AMERICAN SIGN LANGUAGE WORKSPACE</div>
            <h1>{sectionTitle}</h1>
          </div>
          <div className="top-actions">
            <span className={`status-pill ${signModel.status === 'ready' ? 'good' : ''}`}>
              <i /> {signModel.status === 'ready' ? signModel.activeConfig?.shortName : 'Loading model'}
            </span>
            <span className={`status-pill ${cameraOn && !camera.paused ? 'good' : ''}`}>
              <i /> {cameraOn ? (camera.paused ? 'Camera paused' : 'Camera connected') : 'Camera off'}
            </span>
            <button
              type="button"
              className="icon-button"
              title="ASL Vocabulary Dictionary"
              onClick={() => setActive('Learning')}
            >
              <CircleHelp size={18} />
            </button>
          </div>
        </header>

        {/* Keep main camera workspace mounted off-screen across tabs so tracking stays uninterrupted */}
        <div className={active === 'Camera' ? 'workspace' : 'workspace workspace-bg'}>
          <section className="center-column">
            <div className="camera-card panel">
              <div className="panel-heading">
                <div>
                  <span className="live-dot" />
                  <strong>Camera preview</strong>
                  <span className="muted small"> · ASL signing space</span>
                </div>
                <CameraHeaderTools
                  statsRef={statsRef}
                  showSkeleton={showSkeleton}
                  onToggleSkeleton={() => setShowSkeleton((v) => !v)}
                  cameraOn={cameraOn}
                  cameraPaused={camera.paused}
                  ready={holistic.status === 'ready' && signModel.status === 'ready'}
                />
              </div>

              <div className="video-slot">
                <div className="video-stage">
                <canvas
                  ref={canvasRef}
                  width={480}
                  height={360}
                  className={`hand-canvas-stage ${cameraOn ? '' : 'is-hidden'} ${camera.paused ? 'video-paused' : ''}`}
                  aria-label="Mirrored camera view with ASL hand landmarks"
                />

                {!cameraOn && (
                  <div className="camera-empty">
                    <div className="camera-empty-icon"><Video size={28} /></div>
                    <h2>Your ASL signing space</h2>
                    <p>Sign clearly in chest-to-face view (e.g. Hello, Want, Water, Good, Cat, Drink, Milk).</p>
                    <button
                      type="button"
                      className="primary-btn"
                      onClick={camera.startCamera}
                      disabled={starting}
                    >
                      <Video size={16} /> {starting ? 'Starting…' : 'Start camera'}
                    </button>
                  </div>
                )}

                {cameraOn && (
                  <CameraOverlayPills
                    statsRef={statsRef}
                    cameraOn={cameraOn}
                    cameraPaused={camera.paused}
                    holisticStatus={holistic.status}
                    signModelStatus={signModel.status}
                    activeConfig={signModel.activeConfig}
                  />
                )}

                {cameraOn && !camera.paused && captionText && (
                  <div className="video-caption" aria-hidden="true">
                    <span>{captionText}</span>
                  </div>
                )}

                {cameraOn && camera.paused && (
                  <div className="pause-cover">
                    <Pause size={30} />
                    <span>Camera paused</span>
                  </div>
                )}
                </div>
              </div>

              <div className="camera-footer">
                <div className="camera-state">
                  <span className={`state-icon ${cameraOn ? 'active' : ''}`}>
                    {cameraOn ? <CheckCircle2 size={16} /> : <AlertCircle size={16} />}
                  </span>
                  <div>
                    <b>{cameraOn ? (camera.paused ? 'Camera paused' : 'Camera ready') : starting ? 'Starting camera…' : 'Camera is off'}</b>
                    <small>
                      {holistic.status !== 'ready'
                        ? 'Initializing MediaPipe Holistic CPU tracking…'
                        : signModel.status !== 'ready'
                          ? `Loading ${signModel.activeConfig?.name ?? 'ONNX model'}…`
                          : cameraOn
                            ? `${signModel.activeConfig?.shortName} · ONNX WASM CPU active`
                            : 'Start your camera to begin an ASL session.'}
                    </small>
                  </div>
                </div>

                <div className="button-row">
                  {cameraOn ? (
                    <>
                      <button type="button" className="secondary-btn" onClick={camera.togglePause}>
                        {camera.paused ? <Play size={15} /> : <Pause size={15} />}
                        {camera.paused ? 'Resume' : 'Pause'}
                      </button>
                      <button type="button" className="danger-btn" onClick={camera.stopCamera}>
                        <VideoOff size={15} /> Stop camera
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      className="primary-btn"
                      onClick={camera.startCamera}
                      disabled={starting}
                    >
                      <Video size={15} /> {starting ? 'Starting…' : 'Start camera'}
                    </button>
                  )}
                </div>
              </div>

              {banner && (
                <div className="error-banner" role="alert">
                  <AlertCircle size={16} />
                  <span>{banner}</span>
                </div>
              )}
            </div>
          </section>

          <LiveTelemetryColumn
            statsRef={statsRef}
            cameraStatus={camera.status}
            cameraPaused={camera.paused}
            holisticStatus={holistic.status}
            signModel={signModel}
            translator={translator}
            showSkeleton={showSkeleton}
            onToggleSkeleton={() => setShowSkeleton((v) => !v)}
            useGpuTracking={useGpuTracking}
            onToggleGpuTracking={() => setUseGpuTracking((v) => !v)}
            lighting={camera.lighting}
            onOpenChat={() => setActive('Conversation')}
            onToggleAiDrawer={() => setShowAiDrawer((v) => !v)}
          >
            <div className="translation-card panel">
              <div className="panel-heading">
                <div>
                  <Hand size={17} />
                  <strong>Signed output</strong>
                  <span className="muted small">
                    {' '}· {translator.mode === 'sentence' ? 'Sentence Mode (4.0s)' : 'Live Words'}
                  </span>
                </div>
                <div className="button-row">
                  {translator.countdown && (
                    <span className="mini-status">Auto-finish {translator.countdown}s</span>
                  )}
                  {translator.speech.supported && (
                    <button
                      type="button"
                      className={`tiny-toggle ${translator.speech.enabled ? 'on' : ''}`}
                      onClick={translator.speech.toggle}
                      title="Toggle automatic voice speech"
                    >
                      {translator.speech.enabled ? <Volume2 size={13} /> : <VolumeX size={13} />}
                      {translator.speech.enabled ? 'Voice: On' : 'Voice: Off'}
                    </button>
                  )}
                  <button
                    type="button"
                    className={`tiny-toggle ${translator.apiKey ? 'on' : ''}`}
                    onClick={() => setShowAiDrawer((v) => !v)}
                    title="Configure Gemini AI or Offline Rules"
                  >
                    <KeyRound size={13} /> {translator.apiKey ? 'Gemini AI' : '⚙️ AI'}
                  </button>
                  <button
                    type="button"
                    className={`tiny-toggle ${translator.mode === 'sentence' ? 'on' : ''}`}
                    onClick={() => translator.setMode(translator.mode === 'sentence' ? 'live' : 'sentence')}
                  >
                    {translator.mode === 'sentence' ? 'Sentence Mode' : 'Word Mode'}
                  </button>
                </div>
              </div>

              {showAiDrawer && (
                <div className="ai-drawer">
                  <div className="ai-drawer-head">
                    <span>Grammar Engine: {translator.apiKey ? (translator.apiStatus?.label || 'Gemini 3.5 Flash-Lite AI') : 'Built-in Offline Rules'}</span>
                    <button type="button" className="text-btn" onClick={() => setShowAiDrawer(false)}>Close</button>
                  </div>
                  <span>Leave blank for fast offline rules, or paste a Gemini API key (uses 3.5 Flash-Lite, fails over to 3.1 Flash-Lite, then offline rules).</span>
                  <div className="ai-input-row">
                    <input
                      type="password"
                      placeholder="Optional Gemini API Key (AIzaSy...)"
                      value={translator.apiKey}
                      onChange={(e) => translator.setApiKey(e.target.value)}
                    />
                    <button type="button" className="secondary-btn compact-xs" onClick={translator.testApiKey}>
                      Test key
                    </button>
                  </div>
                  {translator.apiStatus?.message && (
                    <span className={`ai-status-msg ${translator.apiStatus.ok === true ? 'ok' : translator.apiStatus.ok === false ? 'err' : ''}`}>
                      {translator.apiStatus.message}
                    </span>
                  )}
                </div>
              )}

              <div className="translation-content">
                {translator.mode === 'sentence' ? (
                  <>
                    {translator.activeGlosses.length > 0 ? (
                      <div className="active-gloss-row">
                        {translator.activeGlosses.map((g, idx) => (
                          <span className="gloss-pill" key={`${g}-${idx}`}>{g}</span>
                        ))}
                        {translator.isTranslating && (
                          <span className="muted small">Synthesizing…</span>
                        )}
                      </div>
                    ) : translator.sentences.length > 0 ? (
                      <div className="sentence-subhistory">
                        {translator.sentences.slice(-5).reverse().map((item) => (
                          <div className="sentence-subitem" key={item.id}>
                            <span>{item.text}</span>
                            <div className="gloss-tags">
                              {item.glosses.map((g, gi) => <span key={gi}>{g}</span>)}
                            </div>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p className="placeholder-text">{placeholderHint}</p>
                    )}
                  </>
                ) : translator.words.length > 0 ? (
                  <p>{translator.words.map((w) => w.text).join(' ')}</p>
                ) : (
                  <p className="placeholder-text">Your recognized ASL words will appear here immediately as you sign…</p>
                )}
              </div>

              <div className="translation-actions">
                <div className="left-actions">
                  <button type="button" className="text-btn" onClick={translator.undoLastSign}>
                    <RotateCcw size={15} /> Undo
                  </button>
                  <button type="button" className="text-btn" onClick={handleClearOutput}>
                    <Trash2 size={15} /> Clear
                  </button>
                </div>
                <div className="left-actions">
                  {translator.mode === 'sentence' && translator.activeGlosses.length > 0 && (
                    <button
                      type="button"
                      className="secondary-btn compact"
                      onClick={translator.finishSentence}
                      disabled={translator.isTranslating}
                    >
                      <Zap size={14} /> Finish Sentence
                    </button>
                  )}
                  <button type="button" className="text-btn" onClick={handleCopy} disabled={!latestText}>
                    <Copy size={15} /> {copiedNotice ? 'Copied!' : 'Copy'}
                  </button>
                  <button
                    type="button"
                    className="primary-btn compact"
                    onClick={() => translator.speech.speakNow(latestText)}
                    disabled={!latestText}
                  >
                    <Volume2 size={15} /> Speak
                  </button>
                </div>
              </div>
            </div>
          </LiveTelemetryColumn>
        </div>

        {active === 'Home' && (
          <HomeView
            setActive={setActive}
            cameraStatus={camera.status}
            startCamera={camera.startCamera}
            stopCamera={camera.stopCamera}
            signModel={signModel}
            holisticStatus={holistic.status}
          />
        )}

        {active === 'Conversation' && (
          <ConversationView
            messages={messages}
            message={message}
            setMessage={setMessage}
            sendMessage={sendMessage}
            clearMessages={() => setMessages([{ from: 'SignSpeak', text: 'Conversation cleared.' }])}
            speakNow={translator.speech.speakNow}
            cameraStatus={camera.status}
            startCamera={camera.startCamera}
            stopCamera={camera.stopCamera}
          />
        )}

        {active === 'Learning' && (
          <LearningView
            mirrorCanvasRef={mirrorCanvasRef}
            cameraStatus={camera.status}
            paused={camera.paused}
            detectionMessage={cameraOn ? `${signModel.activeConfig?.shortName} active` : 'Camera is off'}
            startCamera={camera.startCamera}
            stopCamera={camera.stopCamera}
            onTogglePause={camera.togglePause}
            statsRef={statsRef}
            activeLabels={signModel.labelsRef.current}
            activeModelName={signModel.activeConfig?.shortName ?? 'ASL Model'}
            threshold={translator.threshold}
          />
        )}

        <footer className="footer">
          <span>SignSpeak ASL <b>·</b> On-device American Sign Language Workspace</span>
          <span>
            Holistic: MediaPipe {useGpuTracking ? 'GPU (WebGL)' : 'CPU (WASM)'} · Classifier: ONNX CPU · Model: {signModel.activeConfig?.shortName ?? 'Loading'}
          </span>
        </footer>
      </main>
    </div>
  )
}
