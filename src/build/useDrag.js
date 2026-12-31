import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import * as state from './buildState.js'

const START_DISTANCE = 5 // pixels, so that clicks aren't drags
const CARD_GAP = 10
const CHIP_GAP = 5
const LIST_GAP = 6 // in the list of every rider and pool
const SCROLL_EDGE = 60
const MAX_SCROLL_SPEED = 14 // pixels per frame

// Drag and drop for attacks, riders and pools. Nothing needs to be aimed at exactly: things go to the nearest place that works,
// and the build is shown as if they were already dropped there.
//
// Where everything is gets measured once, when the drag starts. Measuring it again after things move out of the way
// could make them jump back and forth.
//
//   lanesRef: the element around the lanes
//   libraryRef: the list of every rider and pool
// Returns {
//   shown:      the build to show, which includes what's being dragged
//   item:       what's being dragged: {kind: 'attack', 'rider' or 'pool', name, host}, or null
//   target:     where it would go: {lane, index} for attacks, {host, index} for riders, {listIndex} for places in the list, or null
//   overlay, overlayRef: the starting style and ref for the element that follows the pointer
//   start:      call this with a pointerdown event and an item
//   wasDragged: whether a click is really the end of a drag
// }
export function useDrag({ build, onChange, lanesRef, libraryRef }) {
  const [drag, setDrag] = useState(null) // {item, target, overlay}
  const overlayRef = useRef(null)
  const session = useRef(null)
  const lastDragEnd = useRef(-Infinity)

  const start = (event, item) => {
    if (event.button !== 0 || event.target.closest('button, input, .no-drag') || session.current) return
    event.stopPropagation()
    const source = event.currentTarget.getBoundingClientRect()
    const from = { x: event.clientX, y: event.clientY }
    const { pointerId } = event
    const pointer = { ...from }
    let layout = null // null until the drag starts
    let target = null
    let frame = null

    const place = () => {
      const top = source.top + pointer.y - from.y
      if (overlayRef.current) overlayRef.current.style.transform = `translate(${source.left + pointer.x - from.x}px, ${top}px)`
      const next = findPlace[item.kind](layout, item, pointer, top)
      if (JSON.stringify(next) === JSON.stringify(target)) return
      target = next
      setDrag(current => ({ ...current, target }))
    }
    // Scroll a lane or the list when holding something near its top or bottom
    const scroll = () => {
      const lane = layout.scrollable[item.kind].find(({ left, right, isCollapsed }) => !isCollapsed && pointer.x >= left && pointer.x <= right)
      if (lane) {
        const up = lane.top + SCROLL_EDGE - pointer.y
        const down = pointer.y - (lane.bottom - SCROLL_EDGE)
        const strength = Math.min(Math.max(up, down, 0) / SCROLL_EDGE, 1)
        const before = lane.element.scrollTop
        if (strength > 0) lane.element.scrollTop += (up > down ? -1 : 1) * strength * MAX_SCROLL_SPEED
        if (lane.element.scrollTop !== before) place()
      }
      frame = requestAnimationFrame(scroll)
    }

    const onMove = event => {
      if (event.pointerId !== pointerId) return
      pointer.x = event.clientX
      pointer.y = event.clientY
      if (!layout) {
        if (Math.hypot(pointer.x - from.x, pointer.y - from.y) < START_DISTANCE) return
        layout = measure(lanesRef.current, libraryRef.current)
        try {
          lanesRef.current.setPointerCapture(pointerId) // keeps working if the element that was grabbed moves to another lane
        } catch { /* the pointer is already gone */ }
        setDrag({ item, target: null, overlay: { width: source.width, transform: `translate(${source.left}px, ${source.top}px)` } })
        frame = requestAnimationFrame(scroll)
      }
      place()
    }
    const stop = isDropped => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('pointercancel', onCancel)
      window.removeEventListener('keydown', onKey)
      cancelAnimationFrame(frame)
      session.current = null
      if (!layout) return
      lastDragEnd.current = performance.now()
      setDrag(null)
      if (isDropped) latest.current.onChange(applyDrag(latest.current.build, item, target))
    }
    const onUp = event => event.pointerId === pointerId && stop(true)
    const onCancel = event => event.pointerId === pointerId && stop(false)
    const onKey = event => event.key === 'Escape' && stop(false)
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    window.addEventListener('pointercancel', onCancel)
    window.addEventListener('keydown', onKey)
    session.current = stop
  }

  const latest = useRef({ build, onChange })
  useLayoutEffect(() => {
    latest.current = { build, onChange }
  })
  useEffect(() => () => session.current?.(false), [])

  return {
    shown: drag ? applyDrag(build, drag.item, drag.target) : build,
    item: drag?.item ?? null,
    target: drag?.target ?? null,
    overlay: drag?.overlay, // its starting style
    overlayRef,
    start,
    wasDragged: () => performance.now() - lastDragEnd.current < 50,
  }
}

const LISTS = { rider: 'riders', pool: 'pools' }

function applyDrag(build, item, target) {
  if (item.kind === 'attack') {
    if (!target) return build
    const others = build.attacks.filter(({ name, lane }) => lane === target.lane && name !== item.name)
    return state.moveAttack(build, item.name, target.lane, others[target.index]?.name ?? null)
  }
  if (target?.listIndex !== undefined) return state.reorder(build, LISTS[item.kind], item.name, target.listIndex)
  // Riders come off when they're dragged out of the lanes
  if (!target) return item.host ? state.detachRider(build, item.name, item.host) : build
  const others = state.getStack(build, target.host).filter(name => name !== item.name)
  return state.attachRider(build, item.name, target.host, { before: others[target.index] ?? null, from: item.host })
}

// Where the lanes, attacks, riders and pools are. Everything inside of a lane is relative to its contents, so that scrolling doesn't matter.
function measure(lanesElement, libraryElement) {
  const lanes = [...lanesElement.querySelectorAll('[data-lane]')].map(element => {
    const { left, right, top, bottom } = element.getBoundingClientRect()
    const toContents = y => y - top + element.scrollTop
    const measureStack = (parent, fallback) => {
      const stack = parent.querySelector('.rider-stack')
      return stack ? toContents(stack.getBoundingClientRect().top) : fallback
    }
    const cards = [...element.querySelectorAll('[data-attack]')].map(card => {
      const rect = card.getBoundingClientRect()
      return {
        name: card.dataset.attack,
        isSave: card.dataset.save === 'true',
        riders: ridersIn(card),
        top: toContents(rect.top),
        bottom: toContents(rect.bottom),
        height: rect.height,
        stackTop: measureStack(card, toContents(rect.bottom)),
      }
    })
    const attacks = element.querySelector('.lane-attacks')
    return {
      element,
      name: element.dataset.lane,
      isCollapsed: element.dataset.collapsed === 'true',
      riders: ridersIn(element),
      left,
      right,
      top,
      bottom,
      cards,
      cardsTop: attacks ? toContents(attacks.getBoundingClientRect().top) : 0,
      stackTop: element.querySelector(':scope > .rider-stack') ? measureStack(element, 0) : 0,
    }
  })
  const library = measureLibrary(libraryElement)
  return {
    left: lanesElement.getBoundingClientRect().left,
    lanes,
    library,
    scrollable: { attack: lanes, rider: [...lanes, library], pool: [library] },
  }
}

function measureLibrary(element) {
  const { left, right, top, bottom } = element.getBoundingClientRect()
  const list = kind => {
    const chips = [...element.querySelectorAll(`[data-listed=${kind}]`)]
    return {
      top: chips.length > 0 ? chips[0].getBoundingClientRect().top - top + element.scrollTop : 0,
      items: chips.map(chip => ({ name: chip.dataset.name, height: chip.offsetHeight })),
    }
  }
  return { element, left, right, top, bottom, rider: list('rider'), pool: list('pool') }
}

const ridersIn = element => [...element.querySelectorAll(element.dataset.lane ? ':scope > .rider-stack [data-rider]' : '[data-rider]')]
  .map(chip => ({ name: chip.dataset.rider, height: chip.offsetHeight }))

const distanceTo = (start, end, point) => Math.max(start - point, point - end, 0)
const nearest = (list, distance) => list.reduce((best, item) => distance(item) < distance(best) ? item : best)
const nearestLane = ({ lanes }, pointer) => nearest(lanes, ({ left, right }) => distanceTo(left, right, pointer.x))
const toLane = (lane, y) => y - lane.top + lane.element.scrollTop

// Which of the places between some items is nearest, where 0 is before all of them
function nearestIndex(items, top, gap, y) {
  const places = [top]
  for (const { height } of items) places.push(places.at(-1) + height + gap)
  return nearest([...places.keys()], i => Math.abs(places[i] - y))
}

function findAttackPlace(layout, item, pointer, top) {
  const lane = nearestLane(layout, pointer)
  const others = lane.cards.filter(({ name }) => name !== item.name)
  if (lane.isCollapsed) return { lane: lane.name, index: Infinity }
  return { lane: lane.name, index: nearestIndex(others, lane.cardsTop, CARD_GAP, toLane(lane, top)) }
}

function findListPlace({ library }, item, pointer, top) {
  const { top: listTop, items } = library[item.kind]
  return { listIndex: nearestIndex(items.filter(({ name }) => name !== item.name), listTop, LIST_GAP, toLane(library, top)) }
}

function findRiderPlace(layout, item, pointer, top) {
  // Riders from the list can be reordered there, and ones from the lanes come off
  if (pointer.x < layout.left) return item.host ? null : findListPlace(layout, item, pointer, top)
  const lane = nearestLane(layout, pointer)
  const pointerY = toLane(lane, pointer.y)
  const cards = lane.isCollapsed ? [] : lane.cards.filter(({ isSave }) => isSave === item.isSave)

  // The top of a lane and the empty space below its attacks are for riders that apply to the whole lane
  const isForLane = cards.length === 0 || pointerY < lane.cardsTop - CARD_GAP / 2 || pointerY > lane.cards.at(-1).bottom + 40
  const place = isForLane ? lane : nearest(cards, ({ top, bottom }) => distanceTo(top, bottom, pointerY))
  const host = isForLane ? { lane: lane.name } : { attack: place.name }

  const isMoving = state.isSameHost(item.host, host)
  const y = toLane(lane, top)
  // New riders go last, unless they're held over the ones that are already there
  if (lane.isCollapsed || (!isMoving && (isForLane || y < place.stackTop - 16))) return { host, index: Infinity }
  return { host, index: nearestIndex(place.riders.filter(({ name }) => name !== item.name), place.stackTop, CHIP_GAP, y) }
}

const findPlace = { attack: findAttackPlace, rider: findRiderPlace, pool: findListPlace }

const MOVE_TIME = 160 // milliseconds

// Slides everything with a data-flip attribute to its new place when it moves up or down
export function useSlide(ref) {
  const places = useRef(new Map())
  useLayoutEffect(() => {
    const previous = places.current
    places.current = new Map()
    for (const element of ref.current.querySelectorAll('[data-flip]')) {
      const { offsetParent, offsetTop, offsetWidth } = element
      if (!offsetParent) continue
      const key = element.dataset.flip
      places.current.set(key, { offsetParent, offsetTop, offsetWidth })
      const before = previous.get(key)
      if (before?.offsetParent !== offsetParent || before.offsetTop === offsetTop || before.offsetWidth !== offsetWidth) continue
      element.animate([{ transform: `translateY(${before.offsetTop - offsetTop}px)` }, { transform: 'none' }], { duration: MOVE_TIME, easing: 'ease-out' })
    }
  })
}
