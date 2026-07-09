import { useEffect, useMemo, useRef, useState } from 'react'
import { parseCppFunction, parseCallExpression } from './cppParser'
import { runRecursion, buildEvents, buildNodeMap, maxDepthOf, formatValue, RecursionLimitError } from './interpreter'
import CallTree from './CallTree'
import './recursion.css'

const EXAMPLES = [
  {
    label: 'Fibonacci',
    code: `int fib(int n) {\n    if (n <= 1) return n;\n    return fib(n - 1) + fib(n - 2);\n}`,
    call: 'fib(5)',
  },
  {
    label: 'Factorial',
    code: `int fact(int n) {\n    if (n <= 1) return 1;\n    return n * fact(n - 1);\n}`,
    call: 'fact(5)',
  },
  {
    label: 'GCD (Euclid)',
    code: `int gcd(int a, int b) {\n    if (b == 0) return a;\n    return gcd(b, a % b);\n}`,
    call: 'gcd(24, 36)',
  },
  {
    label: 'Power',
    code: `int power(int base, int exp) {\n    if (exp == 0) return 1;\n    return base * power(base, exp - 1);\n}`,
    call: 'power(2, 5)',
  },
  {
    label: 'Sum of digits',
    code: `int sumDigits(int n) {\n    if (n < 10) return n;\n    return n % 10 + sumDigits(n / 10);\n}`,
    call: 'sumDigits(1234)',
  },
]

export default function RecursionVisualizer() {
  const [code, setCode] = useState(EXAMPLES[0].code)
  const [callInput, setCallInput] = useState(EXAMPLES[0].call)
  const [error, setError] = useState(null)
  const [result, setResult] = useState(null)
  const [selectedId, setSelectedId] = useState(null)
  const [mode, setMode] = useState('full')
  const [stepIndex, setStepIndex] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [speed, setSpeed] = useState(500)
  const timerRef = useRef(null)

  function loadExample(ex) {
    setCode(ex.code)
    setCallInput(ex.call)
    setError(null)
    setResult(null)
  }

  function run() {
    setSelectedId(null)
    setPlaying(false)
    setMode('full')
    try {
      const call = parseCallExpression(callInput)
      const func = parseCppFunction(code, call.name)
      if (func.params.length !== call.args.length) {
        throw new Error(`'${func.name}' expects ${func.params.length} argument(s) but got ${call.args.length}.`)
      }
      const { root, totalCalls } = runRecursion(func, call.args)
      const events = buildEvents(root)
      const nodeMap = buildNodeMap(root)
      setResult({ root, totalCalls, events, nodeMap, maxDepth: maxDepthOf(root) })
      setStepIndex(events.length)
      setError(null)
    } catch (e) {
      setResult(null)
      setError(e instanceof RecursionLimitError ? e.message : (e.message || String(e)))
    }
  }

  useEffect(() => {
    if (!playing || !result) return
    if (stepIndex >= result.events.length) { setPlaying(false); return }
    timerRef.current = setTimeout(() => setStepIndex((i) => i + 1), speed)
    return () => clearTimeout(timerRef.current)
  }, [playing, stepIndex, speed, result])

  function startPlayback() {
    if (!result) return
    setSelectedId(null)
    setMode('playback')
    setStepIndex(0)
    setPlaying(true)
  }
  function pausePlayback() { setPlaying(false) }
  function resumePlayback() { if (result) setPlaying(true) }
  function stepForward() {
    if (!result) return
    setPlaying(false)
    setStepIndex((i) => Math.min(i + 1, result.events.length))
  }
  function stepBackward() {
    if (!result) return
    setPlaying(false)
    setStepIndex((i) => Math.max(i - 1, 0))
  }
  function resetToFull() {
    setPlaying(false)
    setMode('full')
    setSelectedId(null)
    if (result) setStepIndex(result.events.length)
  }

  const { revealedIds, returnedIds, stack } = useMemo(() => {
    const revealed = new Set()
    const returned = new Set()
    const st = []
    if (result) {
      const upto = mode === 'full' ? result.events.length : stepIndex
      for (let i = 0; i < upto; i++) {
        const ev = result.events[i]
        if (ev.type === 'call') { revealed.add(ev.node.id); st.push(ev.node) }
        else { returned.add(ev.node.id); st.pop() }
      }
    }
    return { revealedIds: revealed, returnedIds: returned, stack: st }
  }, [result, mode, stepIndex])

  const activeId = mode === 'playback' && stack.length > 0 ? stack[stack.length - 1].id : null
  const detailNode = useMemo(() => {
    if (!result) return null
    if (selectedId != null && result.nodeMap.has(selectedId)) return result.nodeMap.get(selectedId)
    if (activeId != null) return result.nodeMap.get(activeId)
    return result.root
  }, [result, selectedId, activeId])

  const atEnd = result ? stepIndex >= result.events.length : true

  return (
    <div className="rv">
      <h1>Recursion Visualizer</h1>
      <p className="rv-sub">
        Paste a recursive C++ function, give it a call like <code>fib(5)</code>, and see every recursive
        call in the tree — plus exactly how each return value is built from its child calls.
      </p>

      <div className="rv-input-row">
        <div className="rv-examples">
          {EXAMPLES.map((ex) => (
            <button key={ex.label} type="button" className="rv-example-btn" onClick={() => loadExample(ex)}>
              {ex.label}
            </button>
          ))}
        </div>
        <textarea
          className="rv-code"
          value={code}
          onChange={(e) => setCode(e.target.value)}
          spellCheck={false}
        />
        <div className="rv-call-row">
          <label htmlFor="rv-call-input">Call to evaluate:</label>
          <input
            id="rv-call-input"
            className="rv-call"
            value={callInput}
            onChange={(e) => setCallInput(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') run() }}
          />
          <button type="button" className="rv-run-btn" onClick={run}>Visualize</button>
        </div>
        <p className="rv-hint">
          Supports one recursive function with if/else, return, and local variables — no loops, arrays, or I/O.
        </p>
      </div>

      {error && <div className="rv-error">{error}</div>}

      {result && (
        <div className="rv-results">
          <div className="rv-toolbar">
            <button type="button" className="rv-toolbar-btn" onClick={startPlayback}>▶ Play from start</button>
            {mode === 'playback' && (
              <>
                {playing
                  ? <button type="button" className="rv-toolbar-btn" onClick={pausePlayback}>⏸ Pause</button>
                  : <button type="button" className="rv-toolbar-btn" onClick={resumePlayback} disabled={atEnd}>▶ Resume</button>}
                <button type="button" className="rv-toolbar-btn" onClick={stepBackward} disabled={stepIndex <= 0}>⏮ Step back</button>
                <button type="button" className="rv-toolbar-btn" onClick={stepForward} disabled={atEnd}>⏭ Step forward</button>
                <button type="button" className="rv-toolbar-btn" onClick={resetToFull}>Show full tree</button>
                <span className="rv-speed">
                  Speed
                  <input
                    type="range"
                    min="100"
                    max="1500"
                    step="100"
                    value={1600 - speed}
                    onChange={(e) => setSpeed(1600 - Number(e.target.value))}
                  />
                </span>
              </>
            )}
            <span className="rv-toolbar-stats">
              {result.totalCalls} call{result.totalCalls === 1 ? '' : 's'} · max depth {result.maxDepth}
              {mode === 'playback' && ` · step ${Math.min(stepIndex, result.events.length)}/${result.events.length}`}
            </span>
          </div>

          <div className="rv-main">
            <div className="rv-tree-panel">
              <div className="rv-tree-root">
                <CallTree
                  node={result.root}
                  revealedIds={revealedIds}
                  returnedIds={returnedIds}
                  activeId={activeId}
                  selectedId={selectedId}
                  onSelect={setSelectedId}
                />
              </div>
            </div>

            <div className="rv-side">
              <div className="rv-panel">
                <h3>Call stack</h3>
                {mode === 'playback' && stack.length > 0 ? (
                  <div className="rv-stack-list">
                    {stack.map((n) => (
                      <div key={n.id} className="rv-stack-item">
                        {n.name}({n.args.map(formatValue).join(', ')})
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="rv-empty">
                    {mode === 'playback' ? 'Empty — recursion finished.' : 'Click "Play from start" to watch the call stack grow and shrink.'}
                  </p>
                )}
              </div>

              <div className="rv-panel">
                <h3>Node detail</h3>
                {detailNode ? (
                  <>
                    <p className="rv-detail-sig">
                      {detailNode.name}({detailNode.args.map(formatValue).join(', ')})
                    </p>
                    {(mode === 'full' || returnedIds.has(detailNode.id)) ? (
                      <>
                        <p className="rv-detail-row">
                          <b>Returns:</b>
                          <span className="rv-detail-expr">{detailNode.raw}</span>
                        </p>
                        {detailNode.raw !== detailNode.sub && (
                          <p className="rv-detail-row">
                            <b>Substituting child results:</b>
                            <span className="rv-detail-expr">{detailNode.sub}</span>
                          </p>
                        )}
                        <p className="rv-detail-row">
                          <b>Final value:</b> {formatValue(detailNode.value)}
                        </p>
                      </>
                    ) : (
                      <p className="rv-detail-row">Waiting on child call(s) to return…</p>
                    )}
                  </>
                ) : (
                  <p className="rv-empty">Click any node in the tree to inspect it.</p>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
