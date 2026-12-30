// Only the chart types this app uses, because the full Plotly library is several times bigger.
// Line charts (scatter) are always included. To use another chart type, import it from plotly.js/lib
// and register it here.
import Plotly from 'plotly.js/lib/core'
import bar from 'plotly.js/lib/bar'
import surface from 'plotly.js/lib/surface'

Plotly.register([bar, surface])

export default Plotly
