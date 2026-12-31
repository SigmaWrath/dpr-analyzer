import { LANES } from '../dpr_core/round.js'

// A build is {attacks, riders, laneRiders}, as described in dpr_core/round.js.
// These functions return a changed copy of it.
//
// A host is something that riders can be attached to: {attack: name} or {lane: name}

export const EMPTY_BUILD = { attacks: [], riders: [], laneRiders: Object.fromEntries(LANES.map(lane => [lane, []])) }

export const LANE_NAMES = { action: 'Action', bonus: 'Bonus Action', other: 'Other' }

export const isSave = attack => attack.hitf.includes('SAVE')
export const isSameHost = (a, b) => a?.attack === b?.attack && a?.lane === b?.lane

// Add an attack, or replace the one that's being edited.
// Adding an attack that's identical to another one increases its count instead.
export function saveAttack(build, attack, lane, editing = null) {
  const { attacks } = build
  if (editing !== null) {
    return {
      ...build,
      attacks: attacks.map(item => item.name === editing
        ? { ...item, ...attack, riders: isSave(attack) ? [] : item.riders } // riders only work with attack rolls
        : item),
    }
  }
  if (attacks.some(item => isIdentical(item, attack))) {
    return { ...build, attacks: attacks.map(item => isIdentical(item, attack) ? { ...item, times: item.times + attack.times } : item) }
  }
  return { ...build, attacks: [...attacks, { ...attack, lane, riders: [] }] }
}

export const isIdentical = (a, b) => a.name === b.name && a.damagef === b.damagef && a.hitf === b.hitf

export function removeAttack(build, name) {
  return { ...build, attacks: build.attacks.filter(attack => attack.name !== name) }
}

export function changeTimes(build, name, change) {
  return {
    ...build,
    attacks: build.attacks.map(attack => attack.name === name ? { ...attack, times: Math.max(0, attack.times + change) } : attack),
  }
}

// Move an attack to a lane, before another attack or at the end
export function moveAttack(build, name, lane, before = null) {
  if (name === before) return build
  const attack = { ...build.attacks.find(item => item.name === name), lane }
  return { ...build, attacks: insertBefore(build.attacks.filter(item => item.name !== name), attack, item => item.name === before) }
}

function insertBefore(list, item, isNext) {
  const index = list.findIndex(isNext)
  return index === -1 ? [...list, item] : list.toSpliced(index, 0, item)
}

export function getStack(build, host) {
  return host.lane ? build.laneRiders[host.lane] : build.attacks.find(({ name }) => name === host.attack)?.riders ?? []
}

function setStack(build, host, stack) {
  if (host.lane) return { ...build, laneRiders: { ...build.laneRiders, [host.lane]: stack } }
  return { ...build, attacks: build.attacks.map(attack => attack.name === host.attack ? { ...attack, riders: stack } : attack) }
}

// Attach a rider to a host, before another rider or at the end. If it's moving from another host, it's removed from there.
export function attachRider(build, name, host, { before = null, from = null } = {}) {
  if (name === before) return build
  const target = build.attacks.find(attack => attack.name === host.attack)
  if (host.attack && (!target || isSave(target))) return build
  const cleared = from && !isSameHost(from, host) ? detachRider(build, name, from) : build
  const others = getStack(cleared, host).filter(rider => rider !== name)
  return setStack(cleared, host, insertBefore(others, name, rider => rider === before))
}

export function detachRider(build, name, host) {
  return setStack(build, host, getStack(build, host).filter(rider => rider !== name))
}

// Add a rider, or replace the one that's being edited
export function saveRider(build, rider, editing = null) {
  if (editing === null) return { ...build, riders: [...build.riders, rider] }
  return changeStacks(
    { ...build, riders: build.riders.map(item => item.name === editing ? rider : item) },
    stack => stack.map(name => name === editing ? rider.name : name),
  )
}

export function removeRider(build, name) {
  return changeStacks(
    { ...build, riders: build.riders.filter(rider => rider.name !== name) },
    stack => stack.filter(rider => rider !== name),
  )
}

function changeStacks(build, change) {
  return {
    ...build,
    attacks: build.attacks.map(attack => ({ ...attack, riders: change(attack.riders) })),
    laneRiders: Object.fromEntries(Object.entries(build.laneRiders).map(([lane, stack]) => [lane, change(stack)])),
  }
}

// Riders that could take the bonus action in this round
export function bonusActionRiders({ attacks, riders, laneRiders }) {
  const attached = new Set()
  for (const attack of attacks) {
    if (attack.lane === 'bonus' || attack.times === 0 || isSave(attack)) continue
    for (const name of [...attack.riders, ...laneRiders[attack.lane]]) attached.add(name)
  }
  return riders.filter(({ name, isBonusAction }) => isBonusAction && attached.has(name))
}
