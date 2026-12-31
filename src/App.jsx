import { memo, useMemo, useRef, useState } from 'react'
import { ConfigProvider, FloatButton, Segmented, Tooltip, Typography, message, theme } from 'antd'
import { EditOutlined, EllipsisOutlined, ImportOutlined, QuestionCircleOutlined, SaveOutlined } from '@ant-design/icons'
import './App.css'
import './build/build.css'
import BuildView from './build/BuildView.jsx'
import { EMPTY_BUILD } from './build/buildState.js'
import { EMPTY_ATTACK_INPUT } from './build/inputs.js'
import { DEFAULT_GRAPH_COLOR, partnerColor } from './colors.js'
import { analyze } from './dpr_core/analyze.js'
import { listAttacks, possiblePicks, riderUses, sampleRound, TooManyStatesError, whatIf } from './dpr_core/round.js'
import { AveragesGraph, CrossSectionGraph, DamageRange, ThreeDGraph } from './results/graphs.jsx'
import RoundSummary from './results/RoundSummary.jsx'
import WhatIfPanel from './results/WhatIfPanel.jsx'
import { parseState, saveFileName, serializeState } from './saveFile.js'
import Settings from './Settings.jsx'

/* TODO:
   Ask for opinions:
      1. Confirmation Modal for removing attack cards? (or for editing cards)
      2. Perhaps: an ability to let you zoom into the graphs, or temporarily make them full screen.

   Later:
      1. More riders: extra attacks and damage rerolls.
      2. Cloud saves: Cognito -> S3. Get IAM right. (Might not be needed, now that builds save to files.)
*/

const HELP_URL = 'https://github.com/SigmaWrath/dpr-analyzer#readme'

const NOTHING_EXPLORED = { picks: {}, sample: null }

// Whether the analysis can run with the given settings
const canAnalyze = (attacks, { min, max, test }) => attacks.length > 0 && min !== '' && max !== '' && test !== '' && Number(min) < Number(max)

export default function App() {
  const [view, setView] = useState('build') // or 'results'
  const [buildTitle, setBuildTitle] = useState('New Build Round 1')
  const [build, setBuild] = useState(EMPTY_BUILD)
  const [input, setInput] = useState(EMPTY_ATTACK_INPUT) // what's typed into the attack form
  const [imports, setImports] = useState(0)

  const [acs, setACs] = useState({ min: '10', max: '25', test: '15' })
  const [graphColor, setGraphColor] = useState(DEFAULT_GRAPH_COLOR)
  const [lowColor, setLowColor] = useState(null) // null matches graphColor automatically
  const [isCrit, setIsCrit] = useState(false)
  const [isLoading, setIsLoading] = useState(false)

  // The last analysis, and the build and settings that it was for
  const [results, setResults] = useState(null)
  // How the What if panel is set up: the picked outcomes, and the last roll
  const [explored, setExplored] = useState(NOTHING_EXPLORED)
  const byName = list => list.toSorted((a, b) => a.name < b.name ? -1 : 1) // the order of these lists doesn't change anything
  const settingsKey = ({ attacks, riders, pools, laneRiders, acs, isCritFail }) => JSON.stringify([attacks, byName(riders), byName(pools), laneRiders, acs, isCritFail])
  const isStale = results !== null && settingsKey(results.state) !== settingsKey({ ...build, acs, isCritFail: isCrit })

  const [messageApi, messageHolder] = message.useMessage()
  const importRef = useRef(null)

  // Everything that goes into a save file
  const currentState = () => ({ title: buildTitle, ...build, acs, graphColor, lowColor, isCritFail: isCrit, input })

  const runAnalysis = async state => {
    setIsLoading(true)
    // Let the loading state show up first, since the analysis blocks the page while it runs
    await new Promise(resolve => setTimeout(resolve, 20))
    try {
      const result = analyze(state)
      setResults({ ...result, state })
      setExplored(({ picks }) => ({ picks: stillPossible(result.round, picks), sample: null }))
      // Draw the graphs before switching to them, so that the switch moves smoothly
      await new Promise(resolve => setTimeout(resolve, 50))
      setView('results')
    } catch (err) {
      console.error('Error:', err)
      messageApi.error(err instanceof TooManyStatesError ? err.message : "Something went wrong, so the build couldn't be analyzed")
    }
    setIsLoading(false)
  }

  const saveToFile = () => {
    const url = URL.createObjectURL(new Blob([serializeState(currentState())], { type: 'application/json' }))
    const link = document.createElement('a')
    link.href = url
    link.download = saveFileName(buildTitle)
    link.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000) // give the download time to start
  }

  const importFromFile = async event => {
    const file = event.target.files[0]
    event.target.value = '' // so that the same file can be imported again
    if (!file) return

    let state
    try {
      state = parseState(await file.text())
    } catch (err) {
      messageApi.error(err.message)
      return
    }

    setBuildTitle(state.title)
    setBuild({ attacks: state.attacks, riders: state.riders, pools: state.pools, laneRiders: state.laneRiders })
    setInput(state.input)
    setACs(state.acs)
    setGraphColor(state.graphColor)
    setLowColor(state.lowColor)
    setIsCrit(state.isCritFail)
    setImports(count => count + 1)
    // Don't leave the previous build's results around
    setResults(null)
    setExplored(NOTHING_EXPLORED)
    setView('build')
    messageApi.success(`Imported "${state.title}"`)

    if (canAnalyze(state.attacks, state.acs)) runAnalysis(state)
  }

  return (
    <ConfigProvider theme={{ algorithm: theme.darkAlgorithm }}>
      {messageHolder}
      <div className="app">
        <header className="top-bar">
          <Typography.Title
            level={3}
            className="build-title"
            title={buildTitle}
            editable={{ onChange: title => setBuildTitle(title.trim() || buildTitle), icon: <EditOutlined />, tooltip: false }}
          >{buildTitle}</Typography.Title>
          <Segmented
            aria-label="View"
            className="view-switch"
            size="large"
            value={view}
            onChange={setView}
            options={[{ value: 'build', label: 'Build' }, { value: 'results', label: 'Results', disabled: results === null }]}
          />
          <Settings
            acs={acs}
            onACsChange={setACs}
            graphColor={graphColor}
            lowColor={lowColor}
            setGraphColor={setGraphColor}
            setLowColor={setLowColor}
            isCrit={isCrit}
            setIsCrit={setIsCrit}
            canAnalyze={canAnalyze(build.attacks, acs)}
            isStale={isStale}
            isLoading={isLoading}
            onAnalyze={() => runAnalysis(currentState())}
          />
        </header>
        {/* Both views stay around, so that switching is instant and nothing in the forms is lost */}
        <div className="views">
          <main className="view" inert={view !== 'build'}>
            <BuildView key={imports} build={build} onChange={setBuild} input={input} onInputChange={setInput} isCrit={isCrit} />
          </main>
          {results &&
            <main className="view" inert={view !== 'results'}>
              <Results
                results={results}
                explored={explored}
                onExplore={setExplored}
                graphColor={graphColor}
                lowColor={lowColor ?? partnerColor(graphColor)}
                isStale={isStale}
              />
            </main>}
        </div>
      </div>
      <FloatButton.Group trigger="click" style={{ insetInlineEnd: 24 }} icon={<EllipsisOutlined />}>
        <Tooltip title="Import" placement="left">
          <FloatButton icon={<ImportOutlined style={{ color: '#52c41a' }} />} onClick={() => importRef.current.click()} />
        </Tooltip>
        <Tooltip title="Save" placement="left">
          <FloatButton type="primary" icon={<SaveOutlined />} onClick={saveToFile} />
        </Tooltip>
        <Tooltip title="Help" placement="left">
          <FloatButton icon={<QuestionCircleOutlined style={{ color: '#9254de' }} />} href={HELP_URL} target="_blank" />
        </Tooltip>
      </FloatButton.Group>
      <input
        ref={importRef}
        type="file"
        accept=".json,application/json"
        aria-label="Import a saved build"
        style={{ display: 'none' }}
        onChange={importFromFile}
      />
    </ConfigProvider>
  )
}

// The graphs, with the round that they're for in the middle
const Results = memo(function Results({ results, explored, onExplore, graphColor, lowColor, isStale }) {
  const { averages, crossSection, threeD, round, state } = results

  const { picks, sample } = explored
  const attacks = useMemo(() => listAttacks(round, picks), [round, picks])
  // What the Damage Distribution shows. Without any picks, that's the whole build.
  const scenario = useMemo(() => Object.keys(picks).length > 0 ? whatIf(round, picks) : null, [round, picks])
  const distribution = useMemo(() => scenario ? Object.fromEntries(scenario.dist) : crossSection, [scenario, crossSection])
  const uses = useMemo(() => riderUses(round), [round])

  return (
    <div className="results-grid">
      <div className="panel">
        <CrossSectionGraph
          lastTestAC={state.acs.test}
          graphColor={graphColor}
          crossSection={distribution}
          isWhatIf={scenario !== null}
          rolledDamage={sample?.total}
        />
        <DamageRange distribution={distribution} />
      </div>
      <div className="panel summary-panel">
        <RoundSummary build={state} uses={uses} isStale={isStale} />
      </div>
      <div className="panel">
        <ThreeDGraph graphColor={graphColor} lowColor={lowColor} threeD={threeD} />
      </div>
      <div className="panel">
        <AveragesGraph graphColor={graphColor} resultAvgs={averages} lastTestAC={state.acs.test} />
      </div>
      <div className="panel">
        <WhatIfPanel
          attacks={attacks}
          picks={picks}
          onPicksChange={picks => onExplore({ picks, sample })}
          scenario={scenario}
          sample={sample}
          onReset={() => onExplore(NOTHING_EXPLORED)}
          onRoll={() => onExplore({
            picks,
            sample: {
              distribution, // everything that could have been rolled
              hasPicks: scenario !== null,
              ...sampleRound(round, picks),
            },
          })}
        />
      </div>
    </div>
  )
})

// Keep the picks that work after analyzing again. They can be possible by themselves, but not together.
function stillPossible(round, picks) {
  const possible = possiblePicks(round, picks)
  return whatIf(round, possible).probability > 0 ? possible : {}
}
