# DPR Analyzer

A damage calculator for Dungeons & Dragons 5e/5.5e. Describe the attacks your character makes in a round, and DPR Analyzer shows how much damage they deal against any range of Armor Classes (ACs): the average, and the exact odds of every possible total.

**[Open DPR Analyzer](https://sigmawrath.github.io/dpr-analyzer/)**

![The Build view: a round of greatsword attacks with smites and other riders stacked under them](docs/build.jpg)

![The Results view: graphs of the same round's damage, with a hit picked in the What if panel and a sample roll](docs/results.jpg)

## Contents

- [Quick start](#quick-start)
- [Adding attacks](#adding-attacks)
- [Dice formulas](#dice-formulas)
- [Building a round](#building-a-round)
- [Riders](#riders), including [advantage](#advantage) and [pools](#pools)
- [Analysis settings](#analysis-settings)
- [Reading the results](#reading-the-results)
- [Saving and importing builds](#saving-and-importing-builds)
- [How the math works](#how-the-math-works)
- [Troubleshooting](#troubleshooting)
- [Development](#development)

## Quick start

Let's analyze a character who attacks twice with a dagger, with +7 to hit and +3 to damage.

1. Fill in the form in the top left:
   - **Attack name:** `Dagger`
   - **Damage formula:** `1d4+3`
   - **Attack roll formula:** `1d20+7`
   - **# of attacks:** `2`
2. Click **+ Add Attack**. The attack appears as a card in the **Action** lane.
3. Click **Analyze** in the top right.

The results open, and the bottom left chart shows an average of **7.2** damage per round against AC 15.

To change something, switch back to **Build**, then click **Analyze** again. Apart from their colors, the charts only update when you analyze. They're marked **Out of date** if the build changed since then.

## Adding attacks

| Field | What to enter |
|---|---|
| **Attack name** | Any name that isn't already used by a different attack |
| **Damage formula** | The damage dealt on a hit, such as `2d6+4` |
| **Attack roll formula** | The roll to hit, including all your bonuses, such as `1d20+7` |
| **# of attacks** | How many times you make this attack in the round |

**+ Add Attack** becomes available once every field is filled in. **Clear Input** empties the form.

If you add an attack that's identical to an existing one, its count goes up instead of making a second card.

### Saving throws

For effects that call for a saving throw, click the **Attack Roll** switch so that it says **Saving Throw**. Then choose what happens when the target succeeds:

- **No damage on success**
- **Half damage on success**

Targets are assumed to fail their save 50% of the time, so AC doesn't affect these attacks.

## Dice formulas

Formulas are made of dice and whole numbers, joined with `+` or `-`.

| Write | Meaning |
|---|---|
| `d8` or `1d8` | One 8-sided die |
| `3d6` | Three 6-sided dice, added together |
| `Ad20` | Advantage: roll two d20s and keep the highest |
| `Dd20` | Disadvantage: roll two d20s and keep the lowest |
| `Ed20` | Elven Accuracy: roll three d20s and keep the highest |
| `2Ad6` | Two d6s that each have advantage: roll each one twice and keep its highest |
| `A2d6` | Roll 2d6 twice and keep the higher total |
| `2d6f3` | Two d6s where any roll below 3 counts as a 3 (`f` is for "floor") |
| `d20r1` | A d20 that's rerolled once if it lands on 1, keeping the new roll. `2d6r2` rerolls each 1 or 2. |
| `d20c10%` | A d20 with a 10% crit chance, so it crits on a 19 or 20. `d20c15%` crits on 18 to 20, and so on. Only for attack rolls. |
| `C1d8` | A d8 that's only rolled on a critical hit, and isn't doubled. Only for damage. |
| `2d6m` | Two d6s whose extra dice on a critical hit are maxed out instead of rolled, so a crit deals `2d6+12`. Only for damage. |
| `5` | A flat bonus |
| `-1d4` or `-2` | A penalty, like Bane. It isn't doubled on a crit, and damage can't go below 0. |

You can combine these. `A` also works as `D` or `E`, and `f`, `r`, `c` and `m` go after the die in any order. For example, `A2d6f3` rolls the whole set twice with a floor of 3, and `Ad20c10%` has advantage and a wider crit range.

Some examples:

| Situation | Formula |
|---|---|
| Greatsword with +4 Strength and a 2d8 smite | `2d6+4+2d8` |
| Attack at +9 with Bless | `1d20+9+1d4` |
| Attack at +7 with advantage | `Ad20+7` |
| Greatsword with Great Weapon Fighting (2024) | `2d6f3+4` |
| Greatsword with Great Weapon Fighting (2014) | `2d6r2+4` |
| Greatsword with Savage Attacker | `A2d6+4` |
| Champion Fighter's attack at +7 (Improved Critical) | `d20c10%+7` |
| Weapon that deals an extra 1d8 on a crit | `2d6+4+C1d8` |
| Greatsword, if your table maxes the extra dice on a crit | `2d6m+4` |
| Halfling's attack at +7 | `d20r1+7` |
| Attack that always hits | `99` as the attack roll formula |

Some rules to keep in mind:

- `A`, `D`, `E` and `C` must be capital letters, and the `d` must be lowercase.
- On a d20 with advantage or disadvantage, like `Ad20r1`, only one of the dice can be rerolled, as in the D&D rules.
- A crit chance needs to be a multiple of 5%, because each side of a d20 is 5%. It only matters when **Evaluate Crit/Fail** is on.

A box turns red if its formula isn't valid, and a message tells you what's wrong.

## Building a round

The Build view has three lanes: **Action**, **Bonus Action** and **Other**, which is for things like reactions and spells that are already active. Attacks happen from left to right, and from top to bottom within each lane. The order only matters if you use [riders](#riders).

New attacks go into **Action**, and you can drag them to another lane. Click the name of a lane to collapse it, which makes the others wider. **Other** starts out collapsed.

To move an attack, drag it from anywhere on its card. It goes to the nearest place, so you don't need to be exact, and pressing Escape puts it back.

Each attack card has these controls:

| Control | What it does |
|---|---|
| **Pencil** | Opens the attack in the form. Click **Save** when you're done. |
| **+** and **−** | Change the number of attacks. At x0, the card stays but doesn't count. |
| **Trash can** | Removes the attack |

To rename your build, click the pencil next to the title at the top.

## Riders

A rider is something extra that happens when an attack goes a certain way, like Sneak Attack, Vex or Trip Attack. Switch the form to **Rider** to make one, and choose when it's used:

| When | What it can do |
|---|---|
| **Hit** (green) | Deal damage or cause a condition. This includes crits, which double its dice. |
| **Crit** (yellow) | The same, but only on a crit |
| **Miss** (red) | Reroll the d20, add to the roll, turn the miss into a hit, or the same as a hit |
| **Fail** (blue) | Deal damage or cause a condition when the target fails the save of a saving throw attack |
| **Save** (purple) | Make the target reroll a save that it succeeded on, or the same as a fail |

Then fill in the rest:

- **Damage formula:** optional if it causes a condition
- **Advantage** or **Prone:** see [Advantage](#advantage)
- **Uses:** how many times you can use it in a round. Going below 1× gives you **∞**, for no limit. The button next to it shares uses with other riders, using a [pool](#pools).
- **Shield:** the target gets a saving throw against the condition. If there isn't one, it's against the damage.
- **⚡:** it takes your bonus action

Every rider is listed in the bottom left. Drag one onto an attack, or onto the name of a lane or the empty space in it to use it with every attack there. You can put the same rider in several places, and they share its uses. To take a rider off, click its **×** or drag it back to the list. Click a rider to edit it. You can also drag riders and pools up and down in the list to reorder them, which doesn't change the results.

Riders are used as soon as they can be:

- If an attack has several, the ones at the top go first. Riders on the attack go before the ones on its lane.
- Each rider is used at most once per attack.
- You know the target's AC, so something that adds to the roll is only used if it has more than a 50% chance of turning the miss into a hit. With **Evaluate Crit/Fail** on, it's never used on a natural 1.
- A miss that's turned into a hit is never a crit. A reroll can be.
- With advantage or disadvantage, only one of the dice is rerolled.
- You only have one bonus action. If a **⚡** rider uses it, your attacks in the **Bonus Action** lane are skipped. The faded copy in that lane is a reminder.
- Damage that has its own saving throw isn't doubled on a crit.

A rider is dimmed if it can't be used where it is.

### Advantage

- **Advantage** applies to your next attack roll, and is used up whether or not it hits. Vex and Guiding Bolt do this.
- **Prone** lasts for the rest of the round. Melee attacks have advantage, and ranged attacks have disadvantage.

If a rider can knock the target prone, each attack has a button that says **Melee**, **Ranged** or **Standing**. Click it to change it. **Standing** is for attacks that happen after the target gets up, and is the default in the **Other** lane.

Advantage and disadvantage cancel out, no matter how many of each there are. Elven Accuracy (`E`) keeps its third die.

### Pools

A pool is something that several riders share, like superiority dice or spell slots. Switch the form to **Pool**, or make one from the uses of a rider. An attack can only use each pool once, so you can't use two maneuvers on the same hit.

If a pool has different kinds of uses, click **+ Tier** and put the best one at the top. Each rider then gets a formula for every tier, and uses the best one that's left. Leave a formula empty if the rider can't use that tier.

For example, here's 2014's Divine Smite with two 4th level slots and three 3rd level slots:

1. Make a pool named `Spell Slots` with the tiers `4th` (2×) and `3rd` (3×).
2. Make a **Hit** rider named `Divine Smite` that uses the pool, with `5d8` for `4th` and `4d8` for `3rd`.
3. Drag it onto your attack. Your first two hits use the 4th level slots.

### Examples

| Feature | When | What it does | Uses |
|---|---|---|---|
| Sneak Attack (level 5) | Hit | `3d6` damage | 1× |
| Divine Smite (2024, level 1) | Hit | `2d8` damage | 1× ⚡ |
| Eldritch Smite (level 5 slot) | Hit | `6d8` damage, Prone | 1× |
| Hex | Hit | `1d6` damage | ∞ |
| Vex mastery | Hit | Advantage | ∞ |
| Guiding Bolt | Hit | Advantage | 1× |
| Topple mastery | Hit | Prone, with a saving throw | ∞ |
| Graze mastery with +4 Strength | Miss | `4` damage | ∞ |
| Heroic Inspiration | Miss | Reroll | 1× |
| Precision Attack | Miss | Add `1d8` | Superiority dice |
| Trip Attack | Hit | `1d8` damage, Prone, with a saving throw | Superiority dice |
| Menacing Attack | Hit | `1d8` damage | Superiority dice |
| Studied Attacks | Miss | Advantage | ∞ |

## Analysis settings

These are at the top of the page:

- **Min AC** and **Max AC:** the range of ACs to analyze. Min must be lower than Max.
- **Test AC:** the AC to look at in detail in the top-left chart.
- **Graph Color:** the colors of the charts. **Main** is used for everything, and the 3D chart blends it into **3D Secondary** at the low end. The secondary color matches your main color automatically, unless you pick your own. To go back, check **Auto-match 3D Secondary** in the color picker. The charts change color as you pick.
- **Evaluate Crit/Fail:** whether to include critical hits and misses.

### Critical hits and misses

With **Evaluate Crit/Fail** on:

- A natural 20 always hits and rolls **all** the damage dice twice. Flat bonuses aren't doubled.
- A natural 1 always misses.
- With a wider crit range, like `d20c10%`, the extra numbers only crit if they hit the AC. Only a natural 20 hits no matter what.
- Crit-only dice like `C1d8` are added once, not doubled. With **Evaluate Crit/Fail** off, they're never rolled.
- Dice with `m` add their highest number instead of rolling twice. It's per die, so `1d8m+3d8` crits as `1d8+8+6d8`.
- `A2d6` crits as `A4d6`, so the whole doubled set is rolled twice. `2Ad6` crits as `4Ad6`.
- Advantage, disadvantage and Elven Accuracy change the odds of each. For example, advantage raises the chance of a crit from 5% to 9.75%.

Saving throws never crit, and neither do attack rolls without a d20.

With it off, natural 1s and 20s are treated like any other roll.

## Reading the results

| Panel | What it shows |
|---|---|
| **Top left: Damage Distribution** | The probability of each damage total against your Test AC. The bar at 0 is the chance of dealing no damage at all. |
| **Bottom left: Average Damage per AC** | Your average damage against each AC, with your Test AC highlighted. If there isn't room to write every average, hover over a point to see it. |
| **Bottom right: What if…** | What happens when your attacks go a certain way |
| **Middle: Round** | The round you analyzed. Each rider shows how many times it's used in an average round. |
| **Top right: Damage Distributions** | A 3D view of the damage distribution at every AC in your range |

You can hover over any chart to see its values. Probabilities are rounded to two decimal places, so a very unlikely result can show as 0.00%.

Drag the 3D chart to rotate it and scroll to zoom. The two distribution charts also have a toolbar in their top right corner, where you can download them as an image.

To find the chance of a range of damage, fill in the boxes under the Damage Distribution. Leave one empty for no limit: `86` and an empty box is the chance of dealing 86 or more.

### What if…

Pick whether each attack misses, hits or crits against your Test AC, or leave it on **Any**. The blue numbers are the chance of your picks happening and your average damage when they do. The Damage Distribution and its range boxes follow your picks too.

Click **Roll** to play out one round at random. The dotted lines mark what you rolled, and **Luck** is the percentage of rounds that it beats. Attacks that you've picked an outcome for always go that way. Your roll stays on screen if you change your picks, so you can compare them.

Riders can make attacks depend on each other, so picking how one goes can change the chances of the others. **Skip** means that a rider took the bonus action.

When you pick a hit, crit or failed save, you'll see the simplified formula it rolls and its average. With **Evaluate Crit/Fail** on, you can also hover over the damage formula on an attack card to see its crit version.

## Saving and importing builds

Builds aren't saved automatically, so **reloading or closing the page clears them**. To keep one, click the **⋯** button in the bottom right corner:

- **Save** downloads your build as a `.json` file, named after its title. It includes your attacks, riders, pools, settings and anything you've typed in the attack form.
- **Import** restores a build from one of those files and analyzes it. This **replaces your current build**, so save that first if you want to keep it.
- **Help** opens this guide.

You can also send a save file to someone else so they can import your build.

To try a finished build, download one from the [examples folder](examples) and import it.

## How the math works

DPR Analyzer calculates exact probabilities. It doesn't simulate random rolls, so the same build always gives the same results.

1. Each damage formula becomes a list of every possible total and its probability.
2. For each AC, the chance to hit is the chance that the attack roll equals or beats the AC. That's combined with the damage, crits and misses to get the odds for a single attack.
3. The attacks are combined to get the odds for the whole round. If there are riders, the attacks are worked out in order, keeping track of everything that could have happened by then, like which riders are used up and whether the target is prone.

It makes some simplifying assumptions:

- Saving throws fail 50% of the time, whatever the save DC.
- Half damage is rounded down in the damage distributions, but not in the averages. With half-damage saves, the two can differ slightly.
- Resistances and vulnerabilities aren't included.
- Riders are used at the first opportunity, so they're never saved for later, like holding a smite for a crit. For that, make it a **Crit** rider.
- Riders can't give you extra attacks or reroll damage.

## Troubleshooting

| Problem | What to check |
|---|---|
| **+ Add Attack** is grayed out | Every field in the form needs a value, and none of them can be red. That means a formula isn't valid or the name is used by a different attack. |
| **Analyze** is grayed out | You need at least one attack, all three ACs, and a Min AC lower than the Max AC. |
| The charts don't match my attacks | Click **Analyze** again after making changes. |
| The page freezes while analyzing | Very large builds, with hundreds of dice, can take several seconds. |
| A file won't import | It has to be a file saved from DPR Analyzer. If you edited it by hand, the message says which part has a problem. |

The layout is designed for computer screens, so it may be hard to use on a phone.

## Development

DPR Analyzer is built with React, Vite, Ant Design and Plotly. You'll need [Node.js](https://nodejs.org/) 22.12 or later.

```bash
git clone https://github.com/SigmaWrath/dpr-analyzer.git
cd dpr-analyzer
npm install
npm run dev
```

Then open http://localhost:5173/dpr-analyzer/.

| Command | What it does |
|---|---|
| `npm run dev` | Runs the app locally and updates it as you edit |
| `npm test` | Tests the dice engine and save files |
| `npm run lint` | Checks the code for common mistakes |
| `npm run build` | Builds the production version into `dist/` |
| `npm run preview` | Runs the production build locally |
| `npm run deploy` | Builds the app and publishes it to GitHub Pages |

| Location | What's there |
|---|---|
| `src/App.jsx` | The page, which connects everything below |
| `src/build/` | The Build view: forms, attack cards, riders and lanes |
| `src/results/` | The Results view: graphs, round summary and What if |
| `src/dpr_core/` | The dice engine, which doesn't depend on the interface |
| `src/saveFile.js` | Reading and writing save files |
| `tests/` | Tests, including results recorded from the original Python version |
