import { useEffect, useRef, useState } from 'react'
import { Input } from 'antd'
import { formatPercent } from '../format.js'
import Plotly from '../plotly.js'

const CHART_FONT = { color: "white", family: "system-ui, Avenir, Helvetica, Arial, sans-serif" } // same fonts as index.css
const MAX_AC_TICKS = 20

// The width of an element, kept up to date when it's resized
function useWidth(ref) {
  const [width, setWidth] = useState(0)
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width))
    observer.observe(ref.current)
    return () => observer.disconnect()
  }, [ref])
  return width
}

// Free up the graph when switching to the Build view
function usePurge(plotRef) {
  useEffect(() => {
    const plot = plotRef.current
    return () => Plotly.purge(plot)
  }, [plotRef])
}

// Runs on the next frame, so that dragging in the color picker redraws at most once per frame
function restyleOnNextFrame(plotRef, style) {
  const frame = requestAnimationFrame(() => Plotly.restyle(plotRef.current, style))
  return () => cancelAnimationFrame(frame)
}

const AVERAGE_LABEL_SIZE = 10

// Roughly how wide an average is when it's written on the graph
function textWidth(number) {
  const text = String(number)
  return AVERAGE_LABEL_SIZE * (text.includes('.') ? 0.57 * (text.length - 1) + 0.28 : 0.57 * text.length)
}

// Average damage against each AC, with the Test AC highlighted
export function AveragesGraph({ graphColor, resultAvgs, lastTestAC }) {
  const plotRef = useRef(null);
  const width = useWidth(plotRef)

  const acs = Object.keys(resultAvgs).map(Number)
  const averages = Object.values(resultAvgs)
  const isTestAC = acs.map(ac => ac == Number(lastTestAC))

  // Write as many averages above their points as there's room for, always including the Test AC
  const labelWidth = Math.max(...averages.map(textWidth)) + 3
  const pointSpacing = (width - 70) / acs.length
  const labelEvery = Math.max(Math.ceil(labelWidth / pointSpacing), 1)

  useEffect(() => {
    const top = Math.max(...averages, 0) * 1.12 || 1 // leaves room for the highest label
    const drop = i => (averages[Math.max(i - 1, 0)] - averages[Math.min(i + 1, averages.length - 1)]) / top

    const trace = {
      x: acs,
      y: averages,
      type: "scatter",
      mode: "lines+markers+text",
      text: averages.map((avg, i) => (i - isTestAC.indexOf(true)) % labelEvery != 0 ? '' : isTestAC[i] ? `<b>${avg}</b>` : String(avg)),
      textposition: averages.map((_, i) => drop(i) > 0.09 ? "top right" : "top center"), // keeps labels off steep lines
      textfont: { size: AVERAGE_LABEL_SIZE },
      cliponaxis: false,
      hovertemplate: "AC: %{x}<br>Average damage: %{y}<extra></extra>",
      line: { color: graphColor, width: 2 },
      marker: {
        color: graphColor,
        opacity: 1,
        size: isTestAC.map(isTest => isTest ? 13 : 8),
        line: { color: "white", width: isTestAC.map(isTest => isTest ? 2 : 0) }
      }
    };

    const layout = {
      title: {text : "Average Damage per AC", yanchor: "center", y: 0.96, pad: { t: 5 }}, 
      plot_bgcolor : "#141414",
      paper_bgcolor : "#141414",
      font: CHART_FONT,
      xaxis: {
        title : {text : "AC", standoff : 8},
        zeroline: false,
        ...(acs.length > 0 && { range: [acs[0] - 0.5, acs.at(-1) + 0.5] }),
        // Label every AC, unless there are too many to fit
        ...(acs.length <= MAX_AC_TICKS ? { tickmode: "linear" } : { tickangle: 0 })
      },
      yaxis: {
        title : {text : "Average Damage", standoff : 10},
        automargin: true,
        range: [0, top]
      },
      autosize : true,
      margin: { l: 45, r: 25, t: 50, b: 50 }
    };

    const config = { responsive: true, displayModeBar: false };

    Plotly.newPlot(plotRef.current, [trace], layout, config);
  }, [resultAvgs, lastTestAC, labelEvery]);

  useEffect(() => restyleOnNextFrame(plotRef, {
    'line.color': graphColor,
    'marker.color': graphColor
  }), [graphColor]);

  usePurge(plotRef)

  return <div ref={plotRef} style={{ height: "100%" }} />

}

const PERCENT_TICKS = "~%" // percentages without trailing zeros, such as 0.5% and 2%

// Finds the chance of dealing damage within a range. An empty box means no limit on that end.
export function DamageRange({ distribution }) {
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const isBackwards = from != '' && to != '' && Number(from) > Number(to)

  const probability = Object.entries(distribution)
    .filter(([damage]) => (from == '' || Number(damage) >= Number(from)) && (to == '' || Number(damage) <= Number(to)))
    .reduce((sum, [, prob]) => sum + prob, 0)
  const hasResult = Object.keys(distribution).length > 0 && !isBackwards

  const box = (label, placeholder, value, onChange) => (
    <Input
      size="small"
      aria-label={label}
      placeholder={placeholder}
      maxLength={6}
      status={isBackwards && 'error'}
      style={{ width: 52, textAlign: 'center' }}
      value={value}
      onChange={(e) => onChange(e.target.value.replace(/\D/g, ''))}
    />
  )

  return (
    <div className="damage-range">
      <span>Probability of</span>
      {box('Lowest damage', 'min', from, setFrom)}
      <span>–</span>
      {box('Highest damage', 'max', to, setTo)}
      <span>damage:</span>
      <span className="damage-range-result">{hasResult ? formatPercent(probability) : '–'}</span>
    </div>
  )
}

export function CrossSectionGraph({ lastTestAC, graphColor, crossSection, isWhatIf, rolledDamage }) {
  const crossRef = useRef(null);

  useEffect(() => {
    const damageValues = Object.keys(crossSection);
    const probabilities = Object.values(crossSection); 

    const trace = {
      x: damageValues,
      y: probabilities,
      type: "bar",
      hovertemplate: "Damage: %{x}<br>Probability: %{y:.2%}<extra></extra>",
      marker: {
        color: graphColor,
        line: { width: 1.5, color: graphColor }
      }
    };

    const layout = {
      title: {text : `Damage Distribution for AC ${lastTestAC}${isWhatIf ? " (What if)" : ""}`, yanchor: "center", y: 0.96, pad: { t: 5 }},
      plot_bgcolor : "#141414",
      paper_bgcolor : "#141414",
      font: CHART_FONT,
      xaxis: { title : {text : "Damage", standoff : 8}, tickangle: 0 },
      yaxis: {
        title : {text : "Probability", standoff : 10},
        automargin: true,
        tickformat: PERCENT_TICKS,
        ...(probabilities.length == 0 && { range: [0, 1] })
      },
      autosize : true,
      margin: { l: 45, r: 25, t: 66, b: 50 }
    };

    const config = { responsive: true, displaylogo: false };

    Plotly.newPlot(crossRef.current, [trace], layout, config);
  }, [crossSection]);

  useEffect(() => restyleOnNextFrame(crossRef, {
    'marker.color': graphColor,
    'marker.line.color': graphColor
  }), [graphColor]);

  // Mark the damage of a sample round
  useEffect(() => {
    const mark = rolledDamage == null ? { shapes: [], annotations: [] } : {
      shapes: [{
        type: "line",
        x0: rolledDamage, x1: rolledDamage,
        y0: 0, y1: 1, yref: "paper",
        line: { color: "white", width: 2, dash: "dot" }
      }],
      annotations: [{
        text: `Rolled ${rolledDamage}`,
        x: rolledDamage,
        y: 1, yref: "paper", yanchor: "bottom",
        showarrow: false,
        // A tag on top of the line, so that it doesn't look like a subtitle
        font: { color: "#141414", size: 11 },
        bgcolor: "white",
        borderpad: 2
      }]
    }
    const frame = requestAnimationFrame(() => Plotly.relayout(crossRef.current, mark))
    return () => cancelAnimationFrame(frame)
  }, [crossSection, rolledDamage]);

  usePurge(crossRef)

  return <div ref={crossRef} className="cross-section-graph" />
}

const MIN_3D_RECOLOR_INTERVAL = 100 // milliseconds

// Every damage that's possible against any of the ACs, from lowest to highest
const allDamages = threeD => [...new Set(Object.values(threeD).flatMap(Object.keys))].map(Number).sort((a, b) => a - b)

export function ThreeDGraph({ graphColor, lowColor, threeD }) {
  const threeRef = useRef(null)
  const [size, setSize] = useState({ width: 0, height: 0 });

  // Fill the panel
  useEffect(() => {
    const observer = new ResizeObserver(([{ contentRect: { width, height } }]) => setSize({ width, height }));
    observer.observe(threeRef.current.parentElement);
    return () => observer.disconnect();
  }, []);

  // Main surface plot
  useEffect(() => {
    const y1 = ( threeD != null ? Object.keys(threeD).map(Number) : [0])
    const x1 = ( threeD != null ? allDamages(threeD) : [0])
    const z1 = ( threeD != null 
      ? y1.map(yVal => {
          const row = threeD[yVal];
          return x1.map(xVal => row[xVal] ?? null); // null for missing values
        })
      : [[0]] 
    )

    const surfacecolor = z1.map(row =>
      row.map((zVal, j) => {
        const xVal = j;        // x inferred from column index
        // Relationship: f(x, z)
        return xVal * zVal;    // Example function
      })
    ); // customize color mapping function here

    const z_data = {
      x: x1,
      y: y1,
      z: z1, 
      type: 'surface', 
      hovertemplate: "Damage: %{x}<br>"+"AC: %{y}<br>"+"Probability: %{z:.2%}<br><extra></extra>",
      surfacecolor: surfacecolor,
      colorscale: [[0, lowColor], [1, graphColor]],
      showscale: false
    }; // enable color gradient here

    const layout = {
      title: {
        text: threeD != null
          ? `Damage Distributions for ACs ${y1[0]} to ${y1.at(-1)}`
          : 'Damage Distributions per AC',
        yanchor: "center", 
        y: 0.96, 
        pad: { t: 5 }
      },
      plot_bgcolor : "#141414", 
      paper_bgcolor : "#141414",
      font: CHART_FONT,
      scene: {
        camera: 
          {
            center: { x: 0.08, y: 0.01, z: -0.16 },
            eye: {x: 1.4, y: 1.34, z: 0.66}
          },
        xaxis: { 
          title: {text : "Damage"},
          nticks: 6,
          tickfont: { color: "white" },
          gridcolor: "white",
          zerolinecolor: "white",
          //spikecolor: "white",
         },
        yaxis: { 
          title: {text : "AC"},
          gridcolor: "white",
          zerolinecolor: "white",
          //spikecolor: "white",
       },
        zaxis: { 
          title: {text : "Probability"},
          tickformat: PERCENT_TICKS,
          ...(threeD == null && { range: [0, 1] }),
          gridcolor: "white",
          zerolinecolor: "white",
          //spikecolor: "white",
         },
      },
      autosize: false,
      width: size.width,
      height: size.height,
      margin: {
        l: 10,
        r: 10,
        b: 15,
        t: 35,
      }
    };

    Plotly.newPlot(threeRef.current, [z_data], layout, { displaylogo: false });

  }, [size, threeD]);

  // Recolor without redrawing the whole graph, which would also reset the camera.
  // This is slow, so while dragging in the color picker, it only runs every so often.
  const lastRecolor = useRef(0)
  useEffect(() => {
    const wait = Math.max(lastRecolor.current + MIN_3D_RECOLOR_INTERVAL - performance.now(), 0)
    const timer = setTimeout(() => {
      Plotly.restyle(threeRef.current, { colorscale: [[[0, lowColor], [1, graphColor]]] })
      lastRecolor.current = performance.now()
    }, wait)
    return () => clearTimeout(timer)
  }, [graphColor, lowColor]);
  
  usePurge(threeRef)

  return <div ref={threeRef} />
}
