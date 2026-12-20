import { useState, useEffect, useRef, forwardRef } from 'react'
import { Input, Space, Switch, ConfigProvider, theme, Button, Card, Flex, FloatButton,
            Tooltip, Typography, ColorPicker, Checkbox, Col, Row, Segmented, Select, message} from "antd";
import { CheckOutlined, DeleteOutlined, EditOutlined, EllipsisOutlined, ImportOutlined, MenuOutlined, MinusOutlined, PlusOutlined, QuestionCircleOutlined, SaveOutlined } from '@ant-design/icons';
// import '@ant-design/v5-patch-for-react-19'; 
      // this completely broke everything omg, but gotta do it eventually
import './App.css'
const {Title, Text} = Typography
import { DEFAULT_GRAPH_COLOR, partnerColor } from './colors.js';
import { analyze } from './dpr_core/analyze.js';
import { parseState, saveFileName, serializeState } from './saveFile.js';
import Plotly from './plotly.js';

import {
  DndContext,
  closestCenter,
  useSensor,
  useSensors,
  PointerSensor,
  DragOverlay,
} from "@dnd-kit/core";
import {
  SortableContext,
  useSortable,
  arrayMove,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { restrictToFirstScrollableAncestor } from "@dnd-kit/modifiers";
import { CSS } from "@dnd-kit/utilities";

/*<ConfigProvider
      theme={{
        components: {
          Button: {
            colorPrimary: "#018689ff",       // switch "on" color
            colorPrimaryHover: "#07a7aaff", // hover color
            colorPrimaryActive: "#03c2c5ff", // active (pressed) state
            colorPrimaryBorder: "#07edf0ff"
          },
        },
      }}
    >
    </ConfigProvider>*/

/* TODO: 
*   1. PHASE 7: UI Polishing
        Glow SaveSwitch on edit as well.

        Make graph positioning robust to browser.

        Fonts for graphs. Also density of ticks for higher damage. Labels get too close to number when # of digits increases.
    2. PHASE 8: Add remaining formula features to python dpr_core
          Final new features before wrap-up:
            2. Crit/fail —— in progress
            3. Decide on what we're doing with the bottom bar 
                (just removing Graph Color? are we replacing it? don't have to)
    3. PHASE 9: Convert dpr_core into JS (https://www.gitloop.com/tool/python-to-javascript)
          Before starting, touch up the python code to make sure it's well architected and streamlined.
          Push to git, then clone into a new branch.
          SETUP A TESTING ENVIRONMENT FOR THE LOVE OF GOD... actually just test in the tool?
          Go file by file:
            1. Die.py                 [avg, distribution]
            2. probability_utils.py   [add_dists, halve_dist, superposition_dists]
            3. DiceFormula.py         [avg_roll, frequencies]
            4. Attack.py              [prob_to_hit, damage_dist, damage_avg]
            5. Analyzer.py            [add, simulate, get_avg]
    4. PHASE 10: Saving configurations
        Cognito -> S3. Get IAM right
    5. PHASE 11: Tours, help, documentation, credits
    6. PHASE 12: Deployment
*/

/* Future iterations:
      1. Advanced color customization, accessible through floating button (open up drawer? or modal)
      2. Formulas like A2d6 (for savage attacks) -- which is different from 2Ad6 (which we should also facilitate)
      3. Champion crits, like d20c10%
      4. Reroll on x numbers, like d20r1
      5. Great weapon fighting -type things, like 2d6f3 ("f" for "floor")
      6. Brainstorm: a way to analyze 1/round things. Find total chance of hit per round??
          Maybe instead of num rounds, fractional attacks, using smth similar to halve_dist().
          Then we could do a special rider type that is referentially added to other attacks?
            Yes, v2.5 should definitely have riders.
            Could input in AttackInput, and replace SaveSwitch with a select menu that includes Rider.
          Expanded view of attack cards, w/ no scrolling??

      More advanced formulas can be enabled with an "order of operations" for the effects
*/

// Perfectionism:
// 1. Make tooltip for invalid dice formula show up immediately without having to hover away and back. 
//      Hint: I already tried getting rid of the ternary and using a state for that, so that's not it.

// Ask for Opinions:
//    1. Confirmation Modal for removing attack cards? (or for editing cards)
//    3. Perhaps: an ability to let you zoom into the graphs, or temporarily make them full screen.

const HELP_URL = 'https://github.com/SigmaWrath/dpr-analyzer#readme'

function SaveSwitch({
  switchState, 
  onSwitchStateChange, 
}) {

  const toggle = () => {
    onSwitchStateChange(!switchState)
  }

  return (
    <ConfigProvider
      theme={{
        components: {
          Switch: {
            colorPrimary: "#018689ff",       // switch "on" color
            colorPrimaryHover: "#07a7aaff", // hover color
          },
        },
      }}
    >
      <Switch 
        checked={switchState}
        onChange={ toggle } 
        checkedChildren="Saving Throw" 
        unCheckedChildren="Attack Roll" />
    </ConfigProvider>
  )
}

function AttackButton({
  attackName,
  damageValue,
  attackValue,
  saveType,
  numValue,
  switchState,
  damageError,
  toHitError,
  dprAttacks,
  onDprChange,
  scrollToAttack,
  highlightAttack
}) {

  const [submitDisabled, setSubmitDisabled] = useState(false)
  // Update submitDisabled state if any of the text fields are empty
  useEffect( () => {
    if ( attackName=="" || damageValue=="" || (attackValue=="" && !switchState) || numValue=="" ) {
      setSubmitDisabled(true)
    }
    else {
      setSubmitDisabled(false)
    }
  }, [attackName, damageValue, attackValue, switchState, numValue])

  const [lastAddedAttack, setLastAddedAttack] = useState(null);
  useEffect(() => {
    if (lastAddedAttack != null) {
      scrollToAttack(lastAddedAttack)
      highlightAttack(lastAddedAttack);
      setLastAddedAttack(null); // reset
    }
  }, [dprAttacks]);


  const addAttack = () => {
    var isUnique = true;

    dprAttacks.forEach(attack => {
      if (attack.name==attackName.trim() && attack.damagef==damageValue.replace(/[\s\u00A0\u200B-\u200D\uFEFF]/g, '')
        && ((attack.hitf==attackValue.replace(/[\s\u00A0\u200B-\u200D\uFEFF]/g, '') && !switchState) || 
              ((attack.hitf==saveType) && switchState)) ) {
        isUnique = false;
        onDprChange(
          dprAttacks.map(item =>
            item.name == attack.name 
            ? { ...item, times: Number(item.times) + Number(numValue) }
            : item
          )
        )
        scrollToAttack(attack.name)
        highlightAttack(attack.name)
      }
      else if (attack.name==attackName.trim()) {
        isUnique=false;
        // Attacks with different properties must have unique names
      }
      else {}
    })

    if (isUnique && damageError=='' && toHitError=='') {
      if (switchState) {
        onDprChange(
          [
            {
              name: attackName.trim(),
              damagef: damageValue.replace(/[\s\u00A0\u200B-\u200D\uFEFF]/g, ''),
              hitf: saveType,
              times: numValue
            },
            ...dprAttacks 
          ]
        )
      }
      else {
        onDprChange(
          [
            {
              name: attackName.trim(),
              damagef: damageValue.replace(/[\s\u00A0\u200B-\u200D\uFEFF]/g, ''),
              hitf: attackValue.replace(/[\s\u00A0\u200B-\u200D\uFEFF]/g, ''),
              times: numValue
            },
            ...dprAttacks 
          ]
        )
      }
      setLastAddedAttack(attackName.trim())
    }
  }

  return (
    <Button disabled={submitDisabled} style={{ marginTop: 6}} type='primary' onClick={addAttack}>+ Add Attack</Button>
  )
}

function ClearButton({
  onAttackNameChange,
  onDamgeValueChange,
  onAttackValueChange,
  setSaveOption,
  onNumValueChange,
  onSwitchStateChange
}) {
  const clearText = () => {
    onAttackNameChange("")
    onDamgeValueChange("")
    onAttackValueChange("")
    setSaveOption("SAVE")
    onNumValueChange("")
    onSwitchStateChange(false)
  }

  return (
    <Button 
      color='blue' 
      variant='filled'
      onClick={clearText}
      style={{ marginTop: 6, paddingLeft: 25, paddingRight: 25}}
    >
      Clear Input
    </Button>
  )

}

function AttackInput(
  { 
    attackName,
    damageValue,
    attackValue,
    saveOption,
    numValue,
    switchState,
    dprAttacks, 
    setAttackName,
    setDamageValue,
    setAttackValue,
    setSaveOption,
    setNumValue,
    setSwitchState,
    onDprChange,
    scrollToAttack,
    highlightAttack,
    registerInputRef
  },
) {

  const [nameError, setNameError] = useState('')
  const [damageError, setDamageError] = useState('')
  const [toHitError, setToHitError] = useState('')

  // Update nameError state if input has: same name + different properties
  // Also: Update damageError and toHitError if their input isn't a valid DiceFormula
  useEffect( () => {
    // nameError
    var isError = false;
    dprAttacks.forEach( attack => {
      if ( attack.name==attackName.trim() && !( attack.damagef==damageValue.replace(/[\s\u00A0\u200B-\u200D\uFEFF]/g, '')
            && ((attack.hitf==attackValue.replace(/[\s\u00A0\u200B-\u200D\uFEFF]/g, '') && !switchState) || 
                ((attack.hitf==saveOption) && switchState)) ) ) {
        setNameError('error')
        isError = true
      }
    })
    if (!isError) {
      setNameError('')
    }

    // damageError
    if (!checkFormulaPattern(damageValue.replace(/[\u00A0\u200B-\u200D\uFEFF]/g, '').trim())) {
      setDamageError('error')
    } else {
      setDamageError('')
    }

    // toHitError
    if (!checkFormulaPattern(attackValue.replace(/[\u00A0\u200B-\u200D\uFEFF]/g, '').trim())) {
      setToHitError('error')
    } else {
      setToHitError('')
    }

  }, [damageValue, attackValue, saveOption, attackName, switchState, dprAttacks])

  // Function to check a whether a string is a valid DiceFormula
  const checkFormulaPattern = (pattern) => {
    var isFormula = true

    const soleDie = /^d0*[1-9]\d*$/ // a die needs at least 1 side
    const diceRoll = /^\d+d0*[1-9]\d*$/
    const advDiceRoll = /^Ad0*[1-9]\d*$/
    const dadvDiceRoll = /^Dd0*[1-9]\d*$/
    const elvenDiceRoll = /^Ed0*[1-9]\d*$/
    const modifier = /^\d+$/
    const validTerms = [soleDie, diceRoll, 
                        advDiceRoll, dadvDiceRoll, elvenDiceRoll, 
                        modifier]

    const pieces = pattern.split("+")

    pieces.forEach( piece => {
      var isPieceValid = false
      validTerms.forEach( term => {
        if (term.test(piece.trim())) {
          isPieceValid = true
        }
      })
      if (piece=="") {
        isPieceValid = true
      }
      if (!isPieceValid) {
        isFormula = false
      }
    })

    if (pattern.includes("++") || pattern.at(0)=="+" || pattern.at(-1)=="+") {
      return false;
    }
    
    if (isFormula || pattern=="") {
      return true
    } 
    return false
  }

  return (
    <div className="attack-input">
      <ConfigProvider theme={{ algorithm: theme.darkAlgorithm }}>
        <Space direction="vertical" size="small">
          <Tooltip 
            placement='top'
            title={ nameError 
              ? <div style={{ textAlign: "center" }}>Attack name already in use</div> 
              : null
            }
          >
              <Input 
                style={{ width : "28vw" }} 
                placeholder="Attack name"
                value={attackName}
                status={nameError}
                onChange={ (e)=> setAttackName(e.target.value) }
                ref={(el) => registerInputRef("attackName", el)}
              />
          </Tooltip>
          <Tooltip 
            placement='top'
            title={ damageError 
              ? <div style={{ textAlign: "center" }}>Invalid dice formula</div> 
              : null
            }
          >
            <Input 
              style={{ width : "28vw" }} 
              placeholder="Damage formula"
              value={damageValue}
              status={damageError}
              onChange={ (e)=> setDamageValue(e.target.value/*.replace(/[^dDA+0-9 ]/g, "")*/)}
              ref={(el) => registerInputRef("damageValue", el)}
            />
          </Tooltip>
          <Space style={{ display: 'flex', justifyContent: 'space-between', width: '28vw' }}>
            { !switchState && (
              <Tooltip 
                placement='top'
                title={ toHitError 
                  ? <div style={{ textAlign: "center" }}>Invalid dice formula</div> 
                  : null
                }
              >
                <Input 
                  style={{ width : "18vw" }} 
                  placeholder="Attack roll formula" 
                  value={attackValue} 
                  status={toHitError}
                  onChange={(e) => setAttackValue(e.target.value/*.replace(/[^dDA+0-9 ]/g, "")*/)}
                  disabled={switchState}
                  ref={(el) => registerInputRef("attackValue", el)}
                  />
              </Tooltip>
            )}

            { switchState && (
              <Select
                className='save-select'
                variant='filled'
                style={{ width: '18vw' }}
                value={saveOption}
                onChange={setSaveOption}
                options={[
                  { value: 'SAVE', label: 'No damage on success' },
                  { value: 'SAVE HALF', label: 'Half damage on success' },
                ]}
                ref={(el) => registerInputRef("saveSelect", el)}
              />
            )}
            <SaveSwitch 
              switchState={switchState} 
              onSwitchStateChange={setSwitchState}
              attackValue={attackValue}
              onAttackValueChange={setAttackValue} />
          </Space>
          <Space style={{ display: 'flex', justifyContent: 'space-between', width: '28vw' }}>
            <Input 
            placeholder="# of attacks"
            value={numValue}
            onChange={ (e)=>setNumValue(e.target.value.replace(/\D/g, '')) }
            ref={(el) => registerInputRef("numAttacks", el)}
            />
          </Space>
          <Space style={{ display: 'flex', justifyContent: 'space-between', width: '28vw' }}>
            <AttackButton
              attackName={attackName}
              damageValue={damageValue}
              attackValue={attackValue}
              saveType={saveOption}
              numValue={numValue}
              switchState={switchState}
              dprAttacks={dprAttacks}
              damageError={damageError}
              toHitError={toHitError}
              onDprChange={onDprChange}
              scrollToAttack={scrollToAttack}
              highlightAttack={highlightAttack}
            />
            <ClearButton 
                onAttackNameChange={setAttackName}
                onDamgeValueChange={setDamageValue}
                onAttackValueChange={setAttackValue}
                setSaveOption={setSaveOption}
                onNumValueChange={setNumValue}
                onSwitchStateChange={setSwitchState}
            />
          </Space>
        </Space>
      </ConfigProvider>
    </div>
  )
}

const AttackCard = forwardRef(function AttackCard(
  {
    setAttackName,
    setDamageValue,
    setAttackValue,
    setSaveOption,
    setNumValue,
    setSwitchState,
    attack,
    dprAttacks,
    onDprChange,
    highlightInput,
    isOverlay
  },
  ref
) {

  // useSortable for reordering
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } =
    useSortable({ id: attack.name });

  // merge both refs: sortable + forwarded
  const combinedRef = (node) => {
    setNodeRef(node);
    if (typeof ref === "function") {
      ref(node);
    } else if (ref) {
      ref.current = node;
    }
  };

  const outerStyle = ( isOverlay
  ? {
      opacity: 1,
      transform: undefined, // overlay should not get sortable transform
      transition: undefined,
    }
  : {
      transform: CSS.Transform.toString(transform),
      transition,
      opacity: isDragging ? 0 : 1, // hide original while dragging
    }
  );

  const remove = () => {
    onDprChange(
      dprAttacks.filter(
        item => item.name != attack.name
      )
    )
  }

  const increase = () => {
    onDprChange(
      dprAttacks.map(item =>
        item.name == attack.name 
        ? { ...item, times: Number(item.times) + 1 }
        : item
      )
    )
  }

  const decrease = () => {
    if (attack.times==0) {
      // remove()
    }
    else {
      onDprChange(
        dprAttacks.map(item =>
          item.name == attack.name 
          ? { ...item, times: Number(item.times) - 1 }
          : item
        )
      )
    }
  }

  const edit = () => {
    setAttackName(attack.name)
    setDamageValue(attack.damagef)
    if (attack.hitf.includes("SAVE")) {
      setSwitchState(true)
      setSaveOption(attack.hitf)
      setAttackValue("")
    } else {
      setSwitchState(false)
      setAttackValue(attack.hitf)
    }
    setNumValue(attack.times)
    remove()
    setTimeout(() => {
      highlightInput("attackName")
      highlightInput("damageValue")
      highlightInput("attackValue")
      highlightInput("saveSelect")
      highlightInput("numAttacks")
    }, 0);
  }

  // drag handle + title
  const cardTitle = (
    <div style={{ display: "flex", gap: 8 }}>
      <span
        {...(!isOverlay ? attributes : {})}
        {...(!isOverlay ? listeners : {})}
        style={{
          display: "inline-flex",
          cursor: isOverlay ? "grabbing" : "grab",
          color: isOverlay ? "#096dd9" : undefined,
        }}
        // prevent accidental button-like focus styling interfering:
        onMouseDown={(e) => e.stopPropagation()}
      >
        <MenuOutlined />
      </span>
      <span
        style={{
          flex: 1,
          textAlign: "left",
          whiteSpace: "normal", // allow line wrapping
          wordBreak: "break-word", // break long tokens if needed
        }}
      >
        {attack.name}
      </span>
    </div>
  );

  return (
    <div ref={combinedRef} style={outerStyle} className='attack-card'>
      <ConfigProvider theme={{ algorithm: theme.darkAlgorithm }}>
        <Card
          className='attack-card-tight-fit'
          size="small"
          title={cardTitle}
          style={{
            border: isOverlay ? "0.5px solid #1890ff" : "0.5px solid #303030",
            background: isOverlay ? "#111111ff" : "#141414ff",
            width: "28vw"
          }}
          extra={
            <Flex wrap gap="2px">
              <Tooltip title="edit">
                <Button
                  color='blue' 
                  variant='link'
                  size="small" 
                  shape='circle' 
                  className="no-focus-ring" 
                  icon={<EditOutlined />}
                  onClick={edit} />
              </Tooltip>
              <Tooltip title="increase">
                <Button
                  color='cyan' 
                  variant='link'
                  size="small" 
                  shape='circle' 
                  className="no-focus-ring" 
                  icon={<PlusOutlined />}
                  onClick={increase} />
              </Tooltip>
              <p style={{margin:-1, fontSize: 15}}>x{attack.times}</p>
              <Tooltip title="decrease">
                <Button
                  color='cyan' 
                  variant='link'
                  size="small" 
                  shape='circle' 
                  className="no-focus-ring" 
                  icon={<MinusOutlined />}
                  onClick={decrease} />
              </Tooltip>
              <Tooltip title="remove">
                <Button
                  color='danger' 
                  variant='link'
                  size="small" 
                  shape='circle' 
                  className="no-focus-ring" 
                  icon={<DeleteOutlined />}
                  onClick={remove} />
              </Tooltip>
            </Flex>
          } 
        >
          <p className='formula' style={{margin: 2}}>
            <span className='formula-label'> Damage Formula: </span>
            <span className='formula-value'>{attack.damagef.replace(/\+/g, '+\u200B')}</span>
          </p>
          { attack.hitf.includes("SAVE") ? 
            (
              ( attack.hitf.includes("HALF") 
              ? (<p className='formula-label' style={{margin: 2}}>
                  <span /*style={{color: '#006163ff'}}*/>Saving Throw 50% (<i>half</i> damage on success)</span>
                </p>)
              : (<p className='formula-label' style={{margin: 2}}>
                  <span /*style={{color: '#006163ff'}}*/>Saving Throw 50% (<i>no</i> damage on success)</span>
                </p>)
              )
            ) 
            : (
              <p className='formula' style={{margin: 2}}>
                <span className='formula-label'> Attack Roll Formula: </span>
                <span className='formula-value'> {attack.hitf.replace(/\+/g, '+\u200B')} </span>
              </p>
            )
          }
        </Card>
      </ConfigProvider>
    </div>
  );
})

function AttackDisplay({
  setAttackName,
  setDamageValue,
  setAttackValue,
  setSaveOption,
  setNumValue,
  setSwitchState,
  attacks,
  onDprChange,
  attackRefs,
  highlightInput
}) {
  const sensors = useSensors(useSensor(PointerSensor));
  const [activeId, setActiveId] = useState(null);

  const handleDragStart = (event) => {
    setActiveId(event.active.id);
  };

  const handleDragEnd = (event) => {
    const { active, over } = event;
    setActiveId(null);

    if (over && active.id !== over.id) {
      const oldIndex = attacks.findIndex((a) => a.name === active.id);
      const newIndex = attacks.findIndex((a) => a.name === over.id);
      if (oldIndex === -1 || newIndex === -1) return;
      const newOrder = arrayMove(attacks, oldIndex, newIndex);
      onDprChange(newOrder);
    }
  };

  const handleDragCancel = () => {
    setActiveId(null);
  };

  const activeAttack = attacks.find((a) => a.name === activeId);

  return (
    <div
      className="scrollable"
      style={{
        overflowY: "auto",
        paddingTop: 10,
        paddingBottom: 10,
      }}
    >
      <DndContext
        sensors={sensors}
        collisionDetection={closestCenter}
        onDragStart={(event) => {
          handleDragStart(event);
          // clear glow when drag starts
          Object.values(attackRefs.current).forEach( (node) => {
            if (!node) return
            const card = node?.querySelector(".attack-card-tight-fit");
            if (card) {
              card.classList.remove("glow");
            }
          })
        }}
        onDragEnd={handleDragEnd}
        onDragCancel={handleDragCancel}
        modifiers={[restrictToFirstScrollableAncestor]}
        autoScroll={true}
      >
        <SortableContext
          items={attacks.map((a) => a.name)}
          strategy={verticalListSortingStrategy}
        >
          <Flex vertical gap={10}>
            {attacks.map((attack) => (
              <AttackCard
                key={attack.name}
                ref={(el) => (attackRefs.current[attack.name] = el)}
                setAttackName={setAttackName}
                setDamageValue={setDamageValue}
                setAttackValue={setAttackValue}
                setSaveOption={setSaveOption}
                setNumValue={setNumValue}
                setSwitchState={setSwitchState}
                attack={attack}
                dprAttacks={attacks}
                onDprChange={onDprChange}
                highlightInput={highlightInput}
              />
            ))}
          </Flex>
        </SortableContext>
        <DragOverlay>
          {activeAttack ? (
            <AttackCard
              setAttackName={setAttackName}
              setDamageValue={setDamageValue}
              setAttackValue={setAttackValue}
              setSaveOption={setSaveOption}
              setNumValue={setNumValue}
              setSwitchState={setSwitchState}
              attack={activeAttack}
              dprAttacks={attacks}
              onDprChange={onDprChange}
              isOverlay={true}
            />
          ) : null}
        </DragOverlay>
      </DndContext>
    </div>
  );
}

// AC inputs only take numbers of up to 2 digits
const AC_COUNT = {
  max: 2,
  exceedFormatter: (txt, { max }) => txt.replace(/\D/g, '').slice(0, max)
}

// Whether the analysis can run with the given settings
function canAnalyze(attacks, { min, max, test }) {
  return attacks.length>0 && min!='' && max!='' && test!='' && Number(min)<Number(max)
}

// Picks both graph colors: the main one, and the one that the 3D graph blends into at its low end.
// When lowColor is null, it automatically matches the main color.
function GraphColorPicker({ graphColor, lowColor, setGraphColor, setLowColor }) {
  const [editing, setEditing] = useState('main')
  const shownLowColor = lowColor ?? partnerColor(graphColor)

  return (
    <ColorPicker
      value={editing=='main' ? graphColor : shownLowColor}
      onChange={c => (editing=='main' ? setGraphColor : setLowColor)(c.toHexString())}
      panelRender={panel => (
        <div>
          <Segmented
            block
            size="small"
            style={{ marginBottom: 12 }}
            value={editing}
            onChange={setEditing}
            options={[
              { value: 'low', label: '3D Secondary' },
              { value: 'main', label: 'Main' },
            ]}
          />
          {panel}
          <Checkbox
            style={{ marginTop: 12 }}
            checked={lowColor==null}
            onChange={e => setLowColor(e.target.checked ? null : shownLowColor)}
          >
            Auto-match 3D Secondary
          </Checkbox>
        </div>
      )}
    >
      <Button style={{ marginTop: 12, paddingLeft: 4, paddingRight: 8 }}>
        <span style={{
          width: 22,
          height: 22,
          borderRadius: 4,
          background: `linear-gradient(225deg, ${graphColor} 50%, ${shownLowColor} 50%)`
        }} />
        Graph Color
      </Button>
    </ColorPicker>
  )
}

function AnalyzerConfiguration({
  dprAttacks,
  minAC,
  maxAC,
  testAC,
  graphColor,
  lowColor,
  isCrit,
  setMinAC,
  setMaxAC,
  setTestAC,
  setGraphColor,
  setLowColor,
  setIsCrit,
  isLoading,
  onAnalyze
}) {
  const [acError, setACError] = useState('')

  useEffect( () => {
    if (Number(minAC)>=Number(maxAC)) {
      setACError('error')
    } else {
      setACError('')
    }

  }, [minAC, maxAC])

  return (
    <div class="attack-input">
      <Flex gap={8} style={{width: "28vw"}}>
        <Tooltip 
          placement='top'
          title={ acError
            ? <div style={{ textAlign: "center" }}>Min AC must be lower than Max AC</div> 
            : null
          }
        >
          <Input 
            addonBefore="Min AC: " 
            count={AC_COUNT}
            status={acError}
            value={minAC}
            onChange={ (e)=> setMinAC(e.target.value.replace(/\D/g, '')) }
          />
        </Tooltip>
        <Tooltip 
          placement='top'
          title={ acError
            ? <div style={{ textAlign: "center" }}>Max AC must be greater than Min AC</div> 
            : null
          }
        >
          <Input 
            addonBefore="Max AC: " 
            count={AC_COUNT}
            status={acError}
            value={maxAC}
            onChange={ (e)=> setMaxAC(e.target.value.replace(/\D/g, '')) }
          />
        </Tooltip>
        <Input 
            addonBefore="Test AC: " 
            count={AC_COUNT}
            value={testAC}  
            onChange={ (e)=> setTestAC(e.target.value.replace(/\D/g, '')) }
          />
      </Flex>
      <Space style={{ display: 'flex', justifyContent: 'space-between', width: '28vw' }}>
        <GraphColorPicker
          graphColor={graphColor}
          lowColor={lowColor}
          setGraphColor={setGraphColor}
          setLowColor={setLowColor}
        />
        <Checkbox checked={isCrit} onChange={e => setIsCrit(e.target.checked)}>Evaluate Crit/Fail</Checkbox>
        <Button 
          color='green' 
          variant='solid' 
          icon={<CheckOutlined />}
          style={{paddingLeft: 15, paddingRight: 15, marginTop: 6, marginLeft: 0}} 
          disabled={!canAnalyze(dprAttacks, { min: minAC, max: maxAC, test: testAC })}
          loading={isLoading}
          onClick={onAnalyze}
        >Analyze</Button>
      </Space>
      
    </div>
  )
}

function AverageLine({ 
  lastTestAC, 
  graphColor, 
  lineCore 
}) {
  const ac = lineCore[0]
  const damage = lineCore[1]

  return (
    <div>
      <Text style={{fontSize: '22px'}}>
        { ac==Number(lastTestAC) 
            ? <div><span className='formula-label'>AC {ac}: </span> <span style={{color: graphColor}}> {damage} </span></div> 
            : <div><span className='formula-label'>AC {ac}: </span> {damage}</div> }
      </Text>
    </div>
  )
}

function AveragesDisplay({
  lastTestAC,
  graphColor,
  resultAvgs
}) {

  const avgs = Object.entries(resultAvgs)
  
  const column1 = []
  for (let i=0; i<Math.ceil(avgs.length/2); i++) {
    column1.push(
      <AverageLine 
        lastTestAC={lastTestAC}
        graphColor={graphColor}
        lineCore={avgs[i]}
      />
    )
  }

  const column2 = []
  for (let i=Math.ceil(avgs.length/2); i<avgs.length; i++) {
    column2.push(
      <AverageLine
        lastTestAC={lastTestAC}
        graphColor={graphColor}
        lineCore={avgs[i]}
      />
    )
  }

  return (
    <div>
      <Row gutter={24} style={{marginLeft: 0}}>
        <Col span={11}>
          {column1}
        </Col>
        <Col span={11}>
          {column2}
        </Col>
      </Row>
    </div>
  )
}

// Runs on the next frame, so that dragging in the color picker redraws at most once per frame
function restyleOnNextFrame(plotRef, style) {
  const frame = requestAnimationFrame(() => Plotly.restyle(plotRef.current, style))
  return () => cancelAnimationFrame(frame)
}

function AveragesGraph({ graphColor, resultAvgs }) {
  const plotRef = useRef(null);

  useEffect(() => {
    const acValues = Object.keys(resultAvgs); //
    const avgDamage = Object.values(resultAvgs); //

    const trace = {
      x: acValues,
      y: avgDamage,
      type: "bar",
      marker: {
        color: graphColor,
        line: { width: 1.5, color: "transparent" }
      }
    };

    const layout = {
      title: {text : "Average Damage per AC", yanchor: "center", y: 0.96, pad: { t: 5 }}, 
      plot_bgcolor : "#141414",
      paper_bgcolor : "#141414",
      font: { color : "white" },
      xaxis: { title : {text : "AC", standoff : 8}, tickmode: "linear" }, 
      yaxis: { title : {text : "Average Damage"} }, 
      autosize : true,
      margin: { l: 45, r: 25, t: 50, b: 130 }
    };

    const config = { responsive: true, displaylogo: false };

    Plotly.newPlot(plotRef.current, [trace], layout, config);
  }, [resultAvgs]);

  useEffect(() => restyleOnNextFrame(plotRef, { 'marker.color': graphColor }), [graphColor]);

  return <div ref={plotRef}  />

}

const PERCENT_TICKS = "~%" // percentages without trailing zeros, such as 0.5% and 2%

function CrossSectionGraph({ lastTestAC, graphColor, crossSection }) {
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
      title: {text : "Damage Distribution for AC " + lastTestAC, yanchor: "center", y: 0.96, pad: { t: 5 }},
      plot_bgcolor : "#141414",
      paper_bgcolor : "#141414",
      font: { color : "white" },
      xaxis: { title : {text : "Damage", standoff : 8}, /*tickmode: "linear"*/ }, 
      yaxis: {
        title : {text : "Probability"},
        tickformat: PERCENT_TICKS,
        ...(probabilities.length == 0 && { range: [0, 1] })
      },
      autosize : true,
      margin: { l: 45, r: 25, t: 50, b: 130 }
    };

    const config = { responsive: true, displaylogo: false };

    Plotly.newPlot(crossRef.current, [trace], layout, config);
  }, [crossSection]);

  useEffect(() => restyleOnNextFrame(crossRef, {
    'marker.color': graphColor,
    'marker.line.color': graphColor
  }), [graphColor]);

  return <div ref={crossRef}  />
}

const MIN_3D_RECOLOR_INTERVAL = 100 // milliseconds

function ThreeDGraph({ graphColor, lowColor, lastMinAC, threeD }) {
  const threeRef = useRef(null)
  const [camera, setCamera] = useState(null);
  const [size, setSize] = useState({ width: 0, height: 0 });

  // Dynamic resizing
  useEffect(() => {
    const updateSize = () => {
      const w = window.innerWidth * 0.34 - 19; // equivalent to calc(50vw - 19px)
      const h = window.innerHeight * 0.5 - 19; // for example
      setSize({ width: w, height: h });
    };

    updateSize();
    window.addEventListener("resize", updateSize);
    return () => window.removeEventListener("resize", updateSize);
  }, []);

  // Main surface plot
  useEffect(() => {
    const y1 = ( threeD != null ? Object.keys(threeD).map(Number) : [0])
    const x1 = ( threeD != null ? Object.keys(threeD[y1[0]]).map(Number) : [0])
    const z1 = ( threeD != null 
      ? y1.map(yVal => {
          const row = threeD[yVal];
          return x1.map(xVal => row[xVal] ?? null); // null for missing values
        })
      : [[0]] 
    )

    const surfacecolor = z1.map((row, i) =>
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

    var layout = {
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
      font: { color : "white" },
      scene: {
        camera: 
          {
            center: { x: 0.08, y: 0.01, z: -0.16 },
            eye: {x: 1.4, y: 1.34, z: 0.66}
          },
        xaxis: { 
          title: {text : "Damage"},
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

    const handleRelayout = (eventData) => {
      if (eventData["scene.camera"]) {
        console.log("Updated camera:", eventData["scene.camera"]);
        setCamera(eventData["scene.camera"]); // update state
      }
    };

    threeRef.current.on("plotly_relayout", handleRelayout);

    return () => {
      if (threeRef.current) {
        threeRef.current.removeAllListeners("plotly_relayout");
      }
    };
  }, [size, threeD, lastMinAC]);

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
  
  return <div ref={threeRef} />
}

function App() {
  const [buildTitle, setBuildTitle] = useState("New Build Round 1")
  const [dprAttacks, setAttacks] = useState([])

  const [attackName, setAttackName] = useState("")
  const [damageValue, setDamageValue] = useState("")
  const [attackValue, setAttackValue] = useState("")
  const [numValue, setNumValue] = useState("")
  const [switchState, setSwitchState] = useState(false)

  const [saveOption, setSaveOption] = useState('SAVE')
  const attackRefs = useRef({})
  const scrollToAttack = (name) => {
    const node = attackRefs.current[name];
    node.scrollIntoView({
      behavior: "smooth", // or "auto"
      block: "center",   // or "nearest"
    });
  };
  function highlightAttack(name) {
    const node = attackRefs.current[name];
    const card = node.querySelector(".attack-card-tight-fit"); // reach in and grab the actual Card component
    card.classList.remove("glow")
    void node.offsetWidth // force reflow
    card.classList.add("glow")
  }
  const inputRefs = useRef({})
  function highlightInput(target) {
    const node = inputRefs.current[target]
    if (!node) return;
    const el = target=="saveSelect" 
              ? document.querySelector(".save-select")?.querySelector(".ant-select-selector")
              : node.input
    el?.classList.remove("glow-input"); // reset animation
    void el?.offsetWidth;               // force reflow
    el?.classList.add("glow-input");    // reapply
  }
  const registerInputRef = (name, el) => {
    if (el) {
      inputRefs.current[name] = el;
    } else {
      delete inputRefs.current[name]; // cleanup on unmount
    }
  };


  const [lastTestAC, setLastTestAC] = useState('15')
  const [lastMinAC, setLastMinAC] = useState('10')
  const [resultAvgs, setResultAvgs] = useState([])
  const [crossSection, setCrossSection] = useState([])
  const [threeD, setThreeD] = useState(null)

  const [minAC, setMinAC] = useState('10')
  const [maxAC, setMaxAC] = useState('25')
  const [testAC, setTestAC] = useState('15')
  const [graphColor, setGraphColor] = useState(DEFAULT_GRAPH_COLOR)
  const [lowColor, setLowColor] = useState(null) // null matches graphColor automatically
  const [isCrit, setIsCrit] = useState(false)
  const [isLoading, setIsLoading] = useState(false)

  const [messageApi, messageHolder] = message.useMessage()
  const importRef = useRef(null)

  // Everything that goes into a save file
  const currentState = () => ({
    title: buildTitle,
    attacks: dprAttacks,
    acs: { min: minAC, max: maxAC, test: testAC },
    graphColor,
    lowColor,
    isCritFail: isCrit,
    input: {
      name: attackName,
      damage: damageValue,
      attackRoll: attackValue,
      isSave: switchState,
      saveType: saveOption,
      times: String(numValue)
    }
  })

  const runAnalysis = async (state) => {
    setIsLoading(true)
    setLastTestAC(state.acs.test)
    setLastMinAC(state.acs.min)
    // Let the loading state show up first, since the analysis blocks the page while it runs
    await new Promise(resolve => setTimeout(resolve, 20))
    try {
      const result = analyze(state)
      setResultAvgs(result.averages)
      setCrossSection(result.crossSection)
      setThreeD(result.threeD)
    } catch (err) {
      console.error('Error:', err);
      messageApi.error("Something went wrong, so the build couldn't be analyzed")
    }
    setIsLoading(false)
  };

  const saveToFile = () => {
    const url = URL.createObjectURL(new Blob([serializeState(currentState())], { type: 'application/json' }))
    const link = document.createElement('a')
    link.href = url
    link.download = saveFileName(buildTitle)
    link.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000) // give the download time to start
  }

  const importFromFile = async (event) => {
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
    setAttacks(state.attacks)
    setMinAC(state.acs.min)
    setMaxAC(state.acs.max)
    setTestAC(state.acs.test)
    setGraphColor(state.graphColor)
    setLowColor(state.lowColor)
    setIsCrit(state.isCritFail)
    setAttackName(state.input.name)
    setDamageValue(state.input.damage)
    setAttackValue(state.input.attackRoll)
    setSwitchState(state.input.isSave)
    setSaveOption(state.input.saveType)
    setNumValue(state.input.times)
    messageApi.success(`Imported "${state.title}"`)

    if (canAnalyze(state.attacks, state.acs)) {
      runAnalysis(state)
    } else {
      // Don't leave the previous build's results on screen
      setResultAvgs([])
      setCrossSection([])
      setThreeD(null)
    }
  }

  return (
    <>
      <ConfigProvider theme=
        {{ 
          algorithm: theme.darkAlgorithm
        }}
      >
        {messageHolder}
        <div class="grid-container">
          <div class="item1">
            <CrossSectionGraph 
              lastTestAC={lastTestAC}
              graphColor={graphColor}
              crossSection={crossSection}/>
          </div>
          <div class="item2">
            <ThreeDGraph 
              graphColor={graphColor}
              lowColor={lowColor ?? partnerColor(graphColor)}
              lastMinAC={lastMinAC}
              threeD={threeD}
            />
          </div>
          <div class="item3">
            <div class="middle-container">
              <div class="analyzer-title" style={{width: "28vw", marginLeft: "2.1vw", marginTop: "25px"}}>
                  <Title 
                    level={3} 
                    style={{ margin: 0 }}
                    editable={{ 
                      onChange: setBuildTitle,
                      icon: <EditOutlined style={{fontSize: '18px', marginLeft: '5px'}} />
                     }}
                  >{buildTitle}</Title>
              </div>
              <div class="input-stack" style={{paddingTop: 15}}>
                <AttackInput
                  attackName={attackName}
                  damageValue={damageValue}
                  attackValue={attackValue}
                  saveOption={saveOption}
                  numValue={numValue}
                  switchState={switchState} 
                  dprAttacks={dprAttacks} 
                  setAttackName={setAttackName}
                  setDamageValue={setDamageValue}
                  setAttackValue={setAttackValue}
                  setSaveOption={setSaveOption}
                  setNumValue={setNumValue}
                  setSwitchState={setSwitchState}
                  onDprChange={setAttacks}
                  scrollToAttack={scrollToAttack}
                  highlightAttack={highlightAttack}
                  registerInputRef={registerInputRef}
                />
              </div>  
              <div className="card-stack" style={{marginTop: 15}}>
                <AttackDisplay 
                  setAttackName={setAttackName}
                  setDamageValue={setDamageValue}
                  setAttackValue={setAttackValue}
                  setSaveOption={setSaveOption}
                  setNumValue={setNumValue}
                  setSwitchState={setSwitchState}
                  attacks={dprAttacks}
                  onDprChange={setAttacks}
                  attackRefs={attackRefs}
                  highlightInput={highlightInput}/>
              </div>
            </div>
              <div class='footer' style={{paddingTop: 25}}>
                <AnalyzerConfiguration 
                    dprAttacks={dprAttacks}
                    minAC={minAC}
                    maxAC={maxAC}
                    testAC={testAC}
                    graphColor={graphColor}
                    lowColor={lowColor}
                    isCrit={isCrit}
                    setMinAC={setMinAC}
                    setMaxAC={setMaxAC}
                    setTestAC={setTestAC}
                    setGraphColor={setGraphColor}
                    setLowColor={setLowColor}
                    setIsCrit={setIsCrit}
                    isLoading={isLoading}
                    onAnalyze={() => runAnalysis(currentState())}
                />
              </div>
          </div>
          <div class="item4">
            <AveragesGraph 
              graphColor={graphColor}
              resultAvgs={resultAvgs}/>
          </div>
          <div class="item5">
            <Title level={4} style={{color: '#5f5f5f'}}>Average Damage per AC</Title>
            <AveragesDisplay
              lastTestAC={lastTestAC}
              graphColor={graphColor}
              resultAvgs={resultAvgs}/>
          </div> 
        </div>
        <FloatButton.Group
          trigger="hover"
          style={{ insetInlineEnd: 24, color: '#ffffff'}} // TODO: color customization for child icons (purple question mark, etc.)
          icon={<EllipsisOutlined />}
        >
          <Tooltip title={"Import"} placement='left'>
            <FloatButton type='default' icon={<ImportOutlined />} onClick={() => importRef.current.click()} />
          </Tooltip>
          <Tooltip title={"Save"} placement='left'>
            <FloatButton type='primary' icon={<SaveOutlined />} onClick={saveToFile} />
          </Tooltip>
          <Tooltip title={"Help"} placement='left'>
            <FloatButton type='default' icon={<QuestionCircleOutlined />} href={HELP_URL} target='_blank' />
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
    </>
  )

}

export default App
