import { useState, useEffect, useMemo, useRef, forwardRef } from 'react'
import { Input, Space, Switch, ConfigProvider, theme, Button, Card, Flex, FloatButton,
            Tooltip, Typography, ColorPicker, Checkbox, Segmented, Select, /* Tour, */ message} from "antd";
import { CheckOutlined, /* CompassOutlined, */ DeleteOutlined, EditOutlined, EllipsisOutlined, ImportOutlined, MenuOutlined, MinusOutlined, PlusOutlined, QuestionCircleOutlined, SaveOutlined, UndoOutlined } from '@ant-design/icons';
import './App.css'
const {Title, Text} = Typography
import { DEFAULT_GRAPH_COLOR, partnerColor } from './colors.js';
import { critVersion } from './dpr_core/Attack.js';
import { analyze, roundToTenth } from './dpr_core/analyze.js';
import { formulaError } from './dpr_core/DiceFormula.js';
import { pickedOutcome, sampleRound, whatIf } from './dpr_core/round.js';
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

/* TODO (polish):
      1. Credits.
      2. Guided tour: built with antd's Tour, but commented out (not a fan of it). Maybe try a different approach.

   Ask for opinions:
      1. Confirmation Modal for removing attack cards? (or for editing cards)
      2. Perhaps: an ability to let you zoom into the graphs, or temporarily make them full screen.

   v2:
      1. Riders: a way to analyze 1/round things. Find total chance of hit per round??
          Maybe instead of num rounds, fractional attacks, using smth similar to halve_dist().
          Then we could do a special rider type that is referentially added to other attacks?
          Could input in AttackInput, and replace SaveSwitch with a select menu that includes Rider.
      2. Expanded view of attack cards, w/ no scrolling??
      3. Cloud saves: Cognito -> S3. Get IAM right. (Might not be needed, now that builds save to files.)
*/

const HELP_URL = 'https://github.com/SigmaWrath/dpr-analyzer#readme'
/* Guided tour, commented out until the user decides whether to keep it.
const TOUR_SEEN_KEY = 'dpr-analyzer-tour-seen'

// Guided tour of the page. Targets are looked up when each step opens, since some only exist after rendering.
const element = selector => () => document.querySelector(selector)
const TOUR_STEPS = [
  {
    title: 'Welcome to DPR Analyzer',
    description: "See how much damage your character deals each round, against any range of Armor Classes. Here's a quick look around.",
  },
  {
    title: 'Name your build',
    description: 'Click the pencil to rename it. The name is also used for saved files.',
    target: element('.analyzer-title'),
  },
  {
    title: 'Describe an attack',
    description: 'Give it a name, a damage formula and an attack roll formula, then the number of times you make it each round. For spells with a saving throw, flip the switch.',
    target: element('.input-stack'),
  },
  {
    title: 'Dice formulas',
    description: <>
      Use dice and flat bonuses, like <code>2d6+4</code> for damage or <code>Ad20+7</code> for an attack with advantage.
      There are also formulas for crit ranges, rerolls and more. A box turns red if a formula isn't valid. The Help button lists them all.
    </>,
    target: element('input[placeholder="Damage formula"]'),
  },
  {
    title: 'Add it to your round',
    description: 'Your attacks appear as cards below. Drag them to reorder, use + and − to change how many you make, or click the pencil to edit one.',
    target: element('.card-stack'),
  },
  {
    title: 'Choose the ACs',
    description: 'The range of Armor Classes to analyze, and a Test AC to look at in detail.',
    target: element('.tour-acs'),
  },
  {
    title: 'Graph Color and crits',
    description: 'Pick the colors of the charts. Turn on Evaluate Crit/Fail to include critical hits and natural 1s.',
    target: element('.tour-crit'),
  },
  {
    title: 'Analyze',
    description: 'Calculates everything once you have at least one attack. Click it again after making changes.',
    target: element('.tour-analyze'),
  },
  {
    title: 'Damage Distribution',
    description: 'The chance of dealing each damage total against your Test AC. The bar at 0 is the chance of dealing no damage at all.',
    target: element('.item1'),
    placement: 'right',
  },
  {
    title: 'Every AC at once',
    description: 'The same distribution for every AC in your range, in 3D. Drag to rotate it and scroll to zoom.',
    target: element('.item2'),
    placement: 'left',
  },
  {
    title: 'Average damage',
    description: 'Your average damage against each AC, as a chart and as numbers. Your Test AC is in color.',
    target: element('.item4'),
    placement: 'right',
  },
  {
    title: 'Save, import and help',
    description: 'Builds are cleared when you close the page, so save them to a file here and import them later. You can also open the help page, or start this tour again.',
    target: element('.ant-float-btn-group'),
    placement: 'topRight',
  },
]

function hasSeenTour() {
  try {
    return localStorage.getItem(TOUR_SEEN_KEY) !== null
  } catch {
    return true // storage is blocked, so don't show the tour on every visit
  }
}
*/

function SaveSwitch({
  switchState, 
  onSwitchStateChange, 
  registerInputRef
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
        unCheckedChildren="Attack Roll"
        ref={(el) => registerInputRef("saveSwitch", el)} />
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

const ZERO_WIDTH = /[\u00A0\u200B-\u200D\uFEFF]/g
const TO_HIT_WIDTH = 'min(18vw, 28vw - 124px)' // leaves room for the switch
const TYPING_PAUSE = 400 // milliseconds

// Explains what's wrong with an input while it's focused or hovered over.
// Waits for a pause in typing, because formulas are often invalid until they're finished.
function ErrorTooltip({ error, value, style, children }) {
  const [isFocused, setIsFocused] = useState(false)
  const [isHovered, setIsHovered] = useState(false)
  const [checkedValue, setCheckedValue] = useState(value)

  useEffect(() => {
    const timer = setTimeout(() => setCheckedValue(value), TYPING_PAUSE)
    return () => clearTimeout(timer)
  }, [value])

  return (
    <Tooltip
      title={<div style={{ textAlign: "center" }}>{error}</div>}
      open={error != '' && value == checkedValue && (isFocused || isHovered)}
    >
      <div
        style={style}
        onFocus={() => setIsFocused(true)}
        onBlur={() => setIsFocused(false)}
        onMouseEnter={() => setIsHovered(true)}
        onMouseLeave={() => setIsHovered(false)}
      >
        {children}
      </div>
    </Tooltip>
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
        setNameError('Attack name already in use')
        isError = true
      }
    })
    if (!isError) {
      setNameError('')
    }

    // Empty boxes aren't errors
    const damage = damageValue.replace(ZERO_WIDTH, '').trim()
    const toHit = attackValue.replace(ZERO_WIDTH, '').trim()
    setDamageError(damage && formulaError(damage))
    setToHitError(toHit && formulaError(toHit, { isAttackRoll: true }))

  }, [damageValue, attackValue, saveOption, attackName, switchState, dprAttacks])

  return (
    <div className="attack-input">
      <ConfigProvider theme={{ algorithm: theme.darkAlgorithm }}>
        <Space orientation="vertical" size="small">
          <ErrorTooltip error={nameError} value={attackName}>
              <Input 
                style={{ width : "28vw" }} 
                placeholder="Attack name"
                value={attackName}
                status={nameError && 'error'}
                onChange={ (e)=> setAttackName(e.target.value) }
                ref={(el) => registerInputRef("attackName", el)}
              />
          </ErrorTooltip>
          <ErrorTooltip error={damageError} value={damageValue}>
            <Input 
              style={{ width : "28vw" }} 
              placeholder="Damage formula"
              value={damageValue}
              status={damageError && 'error'}
              onChange={ (e)=> setDamageValue(e.target.value/*.replace(/[^dDA+0-9 ]/g, "")*/)}
              ref={(el) => registerInputRef("damageValue", el)}
            />
          </ErrorTooltip>
          <Space style={{ display: 'flex', justifyContent: 'space-between', width: '28vw' }}>
            { !switchState && (
              <ErrorTooltip error={toHitError} value={attackValue}>
                <Input 
                  style={{ width: TO_HIT_WIDTH }}
                  placeholder="Attack roll formula" 
                  value={attackValue} 
                  status={toHitError && 'error'}
                  onChange={(e) => setAttackValue(e.target.value/*.replace(/[^dDA+0-9 ]/g, "")*/)}
                  disabled={switchState}
                  ref={(el) => registerInputRef("attackValue", el)}
                  />
              </ErrorTooltip>
            )}

            { switchState && (
              <Select
                className='save-select'
                variant='filled'
                style={{ width: TO_HIT_WIDTH }}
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
              registerInputRef={registerInputRef} />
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

// Lets a long formula wrap after each + or -
const breakable = formula => formula.replace(/[+-]/g, '$&\u200B')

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
    isCrit,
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
      highlightInput("saveSwitch")
      highlightInput("numAttacks")
    }, 0);
  }

  const critDamage = isCrit ? critVersion(attack) : null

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
            <span className='formula-label'> Damage: </span>
            { critDamage && !isOverlay
              ? <Tooltip title={`Crit: ${breakable(critDamage)}`}>
                  <span className='formula-value has-crit-version'>{breakable(attack.damagef)}</span>
                </Tooltip>
              : <span className='formula-value'>{breakable(attack.damagef)}</span>
            }
          </p>
          { attack.hitf.includes("SAVE") ? 
            (
              ( attack.hitf.includes("HALF") 
              ? (<p className='formula-label' style={{margin: 2}}>
                  <span /*style={{color: '#006163ff'}}*/>Saving Throw: 50%, <i>half</i> on success</span>
                </p>)
              : (<p className='formula-label' style={{margin: 2}}>
                  <span /*style={{color: '#006163ff'}}*/>Saving Throw: 50%, <i>none</i> on success</span>
                </p>)
              )
            ) 
            : (
              <p className='formula' style={{margin: 2}}>
                <span className='formula-label'> Attack Roll: </span>
                <span className='formula-value'> {breakable(attack.hitf)} </span>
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
  highlightInput,
  isCrit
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
                isCrit={isCrit}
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
// A labeled box for a 2-digit AC
function ACInput({ label, status, value, onChange, style }) {
  return (
    <Space.Compact className="ac-input" style={{ display: 'flex', ...style }}>
      <Space.Addon>{label}</Space.Addon>
      <Input
        count={AC_COUNT}
        status={status}
        value={value}
        onChange={(e) => onChange(e.target.value.replace(/\D/g, ''))}
      />
    </Space.Compact>
  )
}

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
      <Button aria-label="Graph Color" style={{ marginTop: 12, paddingLeft: 4, paddingRight: 4 }}>
        <span style={{
          width: 22,
          height: 22,
          borderRadius: 4,
          background: `linear-gradient(225deg, ${graphColor} 50%, ${shownLowColor} 50%)`
        }} />
        <span className="graph-color-label">Graph Color</span>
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
      <Flex className="tour-acs" gap={8} style={{width: "28vw"}}>
        <ErrorTooltip error={acError && "Min AC must be lower than Max AC"} value={minAC} style={{ flex: 1 }}>
          <ACInput label="Min AC" status={acError} value={minAC} onChange={setMinAC} />
        </ErrorTooltip>
        <ErrorTooltip error={acError && "Max AC must be greater than Min AC"} value={maxAC} style={{ flex: 1 }}>
          <ACInput label="Max AC" status={acError} value={maxAC} onChange={setMaxAC} />
        </ErrorTooltip>
        <ACInput label="Test AC" value={testAC} onChange={setTestAC} style={{ flex: 1 }} />
      </Flex>
      <Space className="settings-row" style={{ display: 'flex', justifyContent: 'space-between', width: '28vw' }}>
        <GraphColorPicker
          graphColor={graphColor}
          lowColor={lowColor}
          setGraphColor={setGraphColor}
          setLowColor={setLowColor}
        />
        <Checkbox className="tour-crit" checked={isCrit} onChange={e => setIsCrit(e.target.checked)}>Evaluate Crit/Fail</Checkbox>
        <Button 
          className="tour-analyze"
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
function AveragesGraph({ graphColor, resultAvgs, lastTestAC }) {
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

  return <div ref={plotRef} style={{ height: "100%" }} />

}

const PERCENT_TICKS = "~%" // percentages without trailing zeros, such as 0.5% and 2%

// Format a probability to one decimal place, without rounding unlikely results to 0% or likely ones to 100%
function formatPercent(probability) {
  const percent = Math.round(probability * 1000) / 10
  if (percent == 0 && probability > 1e-12) return '<0.1%'
  if (percent == 100 && probability < 1 - 1e-9) return '>99.9%'
  return `${percent}%`
}

// Finds the chance of dealing damage within a range. An empty box means no limit on that end.
function DamageRange({ distribution }) {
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

function CrossSectionGraph({ lastTestAC, graphColor, crossSection, isWhatIf, rolledDamage }) {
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

  return <div ref={crossRef} className="cross-section-graph" />
}

const OUTCOME_LABELS = { miss: 'Miss', hit: 'Hit', crit: 'Crit', fail: 'Fail', success: 'Success' }
const MAX_WHAT_IF_ROWS = 50

// Lets you pick how each attack goes, to see how likely that is and how much damage the round deals.
// Your picks and their results are blue. Rolls are at the bottom, and use the same dotted line as the graph.
function WhatIfPanel({ round, picks, onPicksChange, scenario, distribution, sample, onRoll, onReset }) {
  if (round.length == 0) {
    return (
      <div className="what-if">
        <Title level={4} className="what-if-title">What if…</Title>
        <p className="what-if-hint">Analyze a build to explore how a round could go.</p>
      </div>
    )
  }

  return (
    <div className="what-if">
      <Flex align="center" gap={14}>
        <Title level={4} className="what-if-title">What if…</Title>
        {scenario &&
          <div className="what-if-results">
            <span><b>{formatPercent(scenario.probability)}</b> chance</span>
            <span><b>{roundToTenth(scenario.average)}</b> avg</span>
          </div>}
        <Tooltip title="Reset">
          <Button
            aria-label="Reset"
            size="small"
            type="text"
            icon={<UndoOutlined />}
            style={{ marginLeft: 'auto' }}
            disabled={scenario == null && sample == null}
            onClick={onReset}
          />
        </Tooltip>
      </Flex>
      <div className="what-if-attacks">
        {round.slice(0, MAX_WHAT_IF_ROWS).map(attack => {
          const picked = pickedOutcome(attack, picks)
          const rolled = sample?.results[attack.id]
          return (
            <div key={attack.id} className="what-if-attack">
              <Flex justify="space-between" gap={12}>
                <div className="what-if-name" title={attack.name}>{attack.name}</div>
                {rolled && <b className="what-if-rolled">{rolled.damage}</b>}
              </Flex>
              <Segmented
                block
                size="small"
                className={picked && 'is-picked'}
                aria-label={attack.name}
                value={picked?.id ?? 'any'}
                onChange={id => onPicksChange({ ...picks, [attack.id]: id })}
                options={[
                  { value: 'any', label: 'Any' },
                  ...attack.outcomes.map(({ id, probability }) => ({
                    value: id,
                    label: <>{OUTCOME_LABELS[id]} <span className="what-if-chance">{formatPercent(probability)}</span></>,
                    className: rolled?.outcome == id ? 'is-rolled' : '',
                    disabled: probability == 0
                  }))
                ]}
              />
              {picked?.formula &&
                <div className="what-if-formula">{breakable(picked.formula)}, avg. {roundToTenth(picked.average)}</div>}
            </div>
          )
        })}
        {round.length > MAX_WHAT_IF_ROWS && <p className="what-if-hint">+{round.length - MAX_WHAT_IF_ROWS} more</p>}
      </div>
      <div className="what-if-roll">
        <Tooltip title="Play out a random round">
          <Button type="primary" onClick={onRoll}>Roll</Button>
        </Tooltip>
        {sample && <b className="what-if-total">{sample.total}</b>}
        {sample && <Luck distribution={distribution} total={sample.total} hasPicks={scenario != null} />}
      </div>
    </div>
  )
}

// How a roll compares to every other way that the round could have gone
function Luck({ distribution, total, hasPicks }) {
  const damages = Object.entries(distribution)
  if (damages.length == 1) return null // there's nothing else to compare it to

  const chanceOfLess = damages.reduce((sum, [damage, prob]) => Number(damage) < total ? sum + prob : sum, 0)
  return (
    <Tooltip title={`Better than ${formatPercent(chanceOfLess)} of rounds${hasPicks ? ' with your picks' : ''}`}>
      <div className="luck">
        <span>Luck</span>
        <div className="luck-track"><div className="luck-dot" style={{ left: `${chanceOfLess * 100}%` }} /></div>
        <span>{formatPercent(chanceOfLess)}</span>
      </div>
    </Tooltip>
  )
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
              ? document.querySelector(".save-select") // in antd 6, the outer element is the visible box
              : node.input ?? node // the switch is already an element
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
  const [round, setRound] = useState([]) // every attack at the Test AC
  const [picks, setPicks] = useState({}) // {attack id: outcome} from the What if panel

  // A sample round only makes sense for the results that it was rolled from
  const [lastSample, setLastSample] = useState(null)
  const sample = lastSample?.round === round && lastSample.picks === picks ? lastSample : null

  // What the Damage Distribution shows. Without any picks, that's the whole build.
  const scenario = useMemo(
    () => round.some(attack => pickedOutcome(attack, picks)) ? whatIf(round, picks) : null,
    [round, picks]
  )
  const shownDistribution = useMemo(
    () => scenario ? Object.fromEntries(scenario.dist) : crossSection,
    [scenario, crossSection]
  )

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
      setRound(result.round)
    } catch (err) {
      console.error('Error:', err);
      messageApi.error("Something went wrong, so the build couldn't be analyzed")
    }
    setIsLoading(false)
  };

  /* Guided tour
  const [isMenuOpen, setIsMenuOpen] = useState(false)
  const [isTourOpen, setIsTourOpen] = useState(hasSeenTour() == false) // shown once, on the first visit

  const startTour = () => {
    setIsMenuOpen(false)
    setIsTourOpen(true)
  }

  const closeTour = () => {
    setIsTourOpen(false)
    try {
      localStorage.setItem(TOUR_SEEN_KEY, 'true')
    } catch {
      // the tour will just show again next time
    }
  }
  */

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
    setPicks({})
    messageApi.success(`Imported "${state.title}"`)

    if (canAnalyze(state.attacks, state.acs)) {
      runAnalysis(state)
    } else {
      // Don't leave the previous build's results on screen
      setResultAvgs([])
      setCrossSection([])
      setThreeD(null)
      setRound([])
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
              crossSection={shownDistribution}
              isWhatIf={scenario != null}
              rolledDamage={sample?.total}/>
            <DamageRange distribution={shownDistribution} />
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
                  highlightInput={highlightInput}
                  isCrit={isCrit}/>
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
              resultAvgs={resultAvgs}
              lastTestAC={lastTestAC}/>
          </div>
          <div class="item5">
            <WhatIfPanel
              round={round}
              picks={picks}
              onPicksChange={setPicks}
              scenario={scenario}
              distribution={shownDistribution}
              sample={sample}
              onReset={() => {
                setPicks({})
                setLastSample(null)
              }}
              onRoll={() => setLastSample({ round, picks, ...sampleRound(round, picks) })}
            />
          </div> 
        </div>
        {/* Guided tour
        <Tour
          open={isTourOpen}
          steps={TOUR_STEPS}
          onClose={closeTour}
          onFinish={closeTour}
        />
        */}
        <FloatButton.Group
          trigger="click"
          // open={isMenuOpen} // for the guided tour
          // onOpenChange={setIsMenuOpen}
          style={{ insetInlineEnd: 24, color: '#ffffff'}}
          icon={<EllipsisOutlined />}
        >
          <Tooltip title={"Import"} placement='left'>
            <FloatButton type='default' icon={<ImportOutlined style={{color: '#52c41a'}} />} onClick={() => importRef.current.click()} />
          </Tooltip>
          <Tooltip title={"Save"} placement='left'>
            <FloatButton type='primary' icon={<SaveOutlined />} onClick={saveToFile} />
          </Tooltip>
          <Tooltip title={"Help"} placement='left'>
            <FloatButton type='default' icon={<QuestionCircleOutlined style={{color: '#9254de'}} />} href={HELP_URL} target='_blank' />
          </Tooltip>
          {/* Guided tour
          <Tooltip title={"Tour"} placement='left'>
            <FloatButton type='default' icon={<CompassOutlined style={{color: '#faad14'}} />} onClick={startTour} />
          </Tooltip>
          */}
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
