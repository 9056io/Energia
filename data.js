/* ENERGIA — producer definitions, climates and Energy Academy content.
   All costs and outputs are illustrative game values. Real-world ranges in the
   Academy are typical published figures (e.g. IPCC lifecycle medians). */
'use strict';
const TECH = {
  solar: {
    name: 'Solar farm',
    short: 'Solar',
    color: '#f2b632',
    cap: 100,
    cost: 60,
    upkeep: 1.0,
    fuel: 0,
    co2: 0,
    kind: 'variable',
    res: 'sun',
    terrain: ['plains', 'desert', 'hills', 'industrial', 'beach'],
    adv: false,
    air: 0,
    habitat: 1.5,
    water: 0,
    impact: 'Uses land, but no air or water pollution while running.',
    blurb: 'Cheap, clean, daytime only. Loves deserts and clear skies.'
  },
  wind: {
    name: 'Wind farm',
    short: 'Wind',
    color: '#7cc6e8',
    cap: 80,
    cost: 70,
    upkeep: 1.2,
    fuel: 0,
    co2: 0,
    kind: 'variable',
    res: 'wind',
    terrain: ['plains', 'hills', 'beach', 'desert'],
    adv: false,
    air: 0,
    habitat: 1,
    water: 0,
    impact: 'Small footprint. Minor risk to birds and bats; no pollution.',
    blurb: 'Clean, runs day and night when it blows. Best on coasts and ridges.'
  },
  hydro: {
    name: 'Hydro dam',
    short: 'Hydro',
    color: '#3b8fd0',
    cap: 90,
    cost: 190,
    upkeep: 2.5,
    fuel: 0,
    co2: 0,
    kind: 'hydro',
    res: 'water',
    terrain: ['river'],
    adv: false,
    air: 0,
    habitat: 6,
    water: 0,
    impact: 'Floods the valley upstream and blocks fish. The biggest habitat cost.',
    blurb: 'Clean and on-demand, but only on a river. Droughts cut its water.'
  },
  gas: {
    name: 'Gas plant',
    short: 'Gas',
    color: '#e0784a',
    cap: 150,
    cost: 120,
    upkeep: 2.0,
    fuel: 0.009,
    co2: 0.45,
    kind: 'dispatch',
    terrain: ['plains', 'desert', 'beach', 'industrial'],
    adv: false,
    air: 0.15,
    habitat: 2,
    water: 0.2,
    impact: 'Some NOx air pollution and cooling water. Pipelines cross the land.',
    blurb: 'Fast, flexible backup. Burns fuel every hour and emits CO₂.'
  },
  battery: {
    name: 'Battery park',
    short: 'Battery',
    color: '#5fcf8e',
    cap: 60,
    store: 240,
    cost: 80,
    upkeep: 0.8,
    fuel: 0,
    co2: 0,
    kind: 'storage',
    terrain: ['plains', 'desert', 'beach', 'hills', 'industrial', 'residential', 'commercial'],
    adv: false,
    air: 0,
    habitat: 0.5,
    water: 0,
    impact: 'Tiny site. Mining for materials happens elsewhere.',
    blurb: 'Stores surplus power and releases it at the evening peak. Makes nothing itself.'
  },
  offshore: {
    name: 'Offshore wind',
    short: 'Offshore',
    color: '#a7dcf2',
    cap: 100,
    cost: 180,
    upkeep: 3.0,
    fuel: 0,
    co2: 0,
    kind: 'variable',
    res: 'wind',
    terrain: ['shallow'],
    adv: true,
    air: 0,
    habitat: 1.5,
    water: 0,
    impact: 'Disturbs the seabed while built; foundations later act as reefs.',
    blurb: 'Stronger, steadier sea winds. Pricier to build in shallow water.'
  },
  geothermal: {
    name: 'Geothermal plant',
    short: 'Geothermal',
    color: '#d0603c',
    cap: 60,
    cost: 200,
    upkeep: 2.5,
    fuel: 0,
    co2: 0,
    kind: 'baseload',
    res: 'heat',
    terrain: ['hotspot'],
    adv: true,
    air: 0.02,
    habitat: 1.5,
    water: 0.1,
    impact: 'Small site. Can vent traces of underground gases.',
    blurb: 'Steady clean heat from underground. Only on volcanic hotspots.'
  },
  nuclear: {
    name: 'Nuclear plant',
    short: 'Nuclear',
    color: '#b38ce6',
    cap: 240,
    cost: 580,
    upkeep: 8.0,
    fuel: 0.002,
    co2: 0,
    kind: 'baseload',
    build: 2,
    minLoad: 0.5,
    terrain: ['plains', 'industrial', 'beach'],
    needsWater: 3,
    adv: true,
    air: 0,
    habitat: 2,
    water: 0.6,
    impact: 'No air pollution. Uses lots of cooling water and leaves spent fuel to store safely.',
    blurb:
      'Large, steady, low-carbon output with no smoke. Costly, needs cooling water and 2 days to build. Runs at 50–100%.'
  },
  biomass: {
    name: 'Biomass plant',
    short: 'Biomass',
    color: '#9b7a45',
    cap: 45,
    cost: 90,
    upkeep: 1.5,
    fuel: 0.004,
    co2: 0.08,
    kind: 'dispatch',
    res: 'bio',
    terrain: ['plains', 'hills'],
    adv: true,
    air: 0.35,
    habitat: 3,
    water: 0.4,
    impact: 'Smoke and soot, and forest is cut for fuel.',
    blurb: 'Burns wood residue on demand. Needs forest nearby to supply it.'
  },
  coal: {
    name: 'Coal plant',
    short: 'Coal',
    color: '#6b6560',
    cap: 220,
    cost: 150,
    upkeep: 3.5,
    fuel: 0.0045,
    co2: 0.95,
    kind: 'dispatch',
    minLoad: 0.4,
    terrain: ['plains', 'industrial', 'desert'],
    adv: true,
    air: 1,
    habitat: 4,
    water: 0.5,
    impact: 'Heavy smog, soot and acid rain. Mining scars the land.',
    blurb: 'Cheap fuel, big output, the dirtiest choice. Must run at 40% once on.'
  }
};
const BASIC_TECH = ['solar', 'wind', 'hydro', 'gas', 'battery'];
const ALL_TECH = ['solar', 'wind', 'hydro', 'gas', 'battery', 'offshore', 'geothermal', 'nuclear', 'biomass', 'coal'];

const CLIMATES = {
  arid: {
    label: 'Arid',
    sun: 0.92,
    wind: 0.45,
    rain: 0.25,
    cool: 0.16,
    heat: 0,
    plains: '#d4c28c',
    desc: 'Hot, dry and sunny. Afternoon air-conditioning drives demand.'
  },
  temperate: {
    label: 'Temperate',
    sun: 0.62,
    wind: 0.55,
    rain: 0.6,
    cool: 0.04,
    heat: 0.06,
    plains: '#a3c47e',
    desc: 'Mild with changeable weather. A balanced mix works well.'
  },
  tropical: {
    label: 'Tropical',
    sun: 0.78,
    wind: 0.4,
    rain: 0.9,
    cool: 0.12,
    heat: 0,
    plains: '#86c06c',
    desc: 'Hot and wet. Strong rivers, frequent storms and cooling demand.'
  },
  northern: {
    label: 'Northern',
    sun: 0.4,
    wind: 0.72,
    rain: 0.55,
    cool: 0,
    heat: 0.14,
    plains: '#adbd95',
    desc: 'Cold and windy with weak sun. Heating pushes up evening demand.'
  }
};

/* weather: sun, wind and rain multipliers, demand multiplier */
const WEATHER = [
  { id: 'clear', label: 'Clear skies', sun: 1.05, wind: 0.85, rain: 1, dem: 1, w: 4 },
  { id: 'cloudy', label: 'Overcast', sun: 0.45, wind: 1, rain: 1.05, dem: 1.02, w: 3 },
  { id: 'windy', label: 'Blustery', sun: 0.8, wind: 1.35, rain: 1, dem: 1, w: 2 },
  { id: 'calm', label: 'Still air', sun: 1, wind: 0.3, rain: 1, dem: 1, w: 2 },
  { id: 'storm', label: 'Storm front', sun: 0.25, wind: 1.7, rain: 1.3, dem: 1.03, w: 1 },
  { id: 'heat', label: 'Heatwave', sun: 1.1, wind: 0.6, rain: 0.8, dem: 1.15, w: 1, warm: true, hot: true },
  { id: 'cold', label: 'Cold snap', sun: 0.85, wind: 1.1, rain: 1, dem: 1.15, w: 1, cold: true },
  { id: 'drought', label: 'Drought', sun: 1.05, wind: 0.8, rain: 0.4, dem: 1.04, w: 1, hot: true }
];

const NAME_A = [
  'Port',
  'New',
  'Lake',
  'North',
  'San',
  'Glen',
  'Fort',
  'East',
  'Mount',
  'Upper',
  'Saint',
  'Cape',
  'Old',
  'Bright',
  'Silver'
];
const NAME_B = [
  'Aurel',
  'Varden',
  'Kessa',
  'Thorne',
  'Lumen',
  'Marro',
  'Solace',
  'Brenn',
  'Ostra',
  'Calder',
  'Ravel',
  'Ishna',
  'Dorrow',
  'Peleo',
  'Quill',
  'Halvy',
  'Tamsin',
  'Oaken',
  'Verity'
];

/* Energy Academy — the Advanced Mode tutorial. One chapter per concept or producer. */
const ACADEMY = [
  {
    id: 'grid',
    title: 'How a grid stays balanced',
    kind: 'concept',
    how: [
      'Electricity must be produced at the same moment it is used. Supply and demand have to match every second.',
      'Demand follows people: low at night, rising in the morning, peaking in the early evening when homes light up and cook.',
      'Producers fall into three groups. Variable sources (solar, wind) follow the weather. Baseload sources (nuclear, geothermal) run steadily all day. Dispatchable sources (gas, hydro, biomass, coal) ramp up and down on command.',
      'Storage moves energy in time: it charges on surplus and discharges when supply falls short.'
    ],
    pros: [
      'A mix of producers covers each other’s weak spots.',
      'Storage and dispatchable plants let a grid run on high shares of renewables.'
    ],
    cons: [
      'When supply falls short, some customers lose power. That is a blackout.',
      'Surplus that cannot be stored is wasted ("curtailed").'
    ],
    env: 'Every city is different. Read its sun, wind, water and heat before you build.',
    nums: [
      ['Capacity factor', 'Average output ÷ maximum output'],
      ['Peak demand', 'The busiest hour of the day'],
      ['Reliability', 'Share of demand actually supplied']
    ],
    game: 'ENERGIA dispatches in this order every hour: variable and baseload first, then hydro, batteries, biomass, gas and finally coal.',
    q: {
      text: 'At 19:00 the sun has set and demand peaks. Which pairing covers it best on a solar-heavy grid?',
      options: ['More solar panels', 'Batteries charged at midday', 'A second solar farm in the desert'],
      a: 1,
      why: 'Solar makes nothing after sunset, so storing the midday surplus is what fills the evening peak.'
    }
  },
  {
    id: 'environment',
    title: 'Environmental footprint',
    kind: 'concept',
    how: [
      'Every producer affects the environment, not just through CO₂. ENERGIA tracks three other effects.',
      'Air quality: burning coal, biomass and gas releases soot, NOx and sulphur. On still or hot days the smog lingers over the city.',
      'Habitat: every plant takes land or water. Dams flood valleys, mines scar hills and biomass cuts forest.',
      'Cooling water: steam plants (nuclear, coal, gas, biomass) draw river or sea water. In heatwaves and droughts that water is warm or scarce, so they lose output.'
    ],
    pros: [
      'Clean air keeps residents healthy and happy, which raises approval.',
      'Wind, solar and batteries have the lightest footprint per plant.'
    ],
    cons: [
      'Smog cuts approval every day it hangs over the city.',
      'Habitat damage is permanent while the plant stands. Selling it starts recovery.'
    ],
    env: 'Hot, dry cities should rely less on water-hungry steam plants. Calm valleys trap smog.',
    nums: [
      ['Air quality', '100 = clean, under 50 = smog'],
      ['Environment score', 'Half air, half habitat'],
      ['Thermal derate', '−12% in heatwave or drought']
    ],
    game: 'Switch on the Air overlay to see smog spread from your plants. The Environment meter is part of your final grade.',
    q: {
      text: 'Which grid keeps city air cleanest?',
      options: ['Coal plus batteries', 'Wind, solar, hydro and nuclear', 'Biomass only'],
      a: 1,
      why: 'None of them burn anything, so they release no smoke or soot.'
    }
  },
  {
    id: 'solar',
    title: 'Solar photovoltaics',
    tech: 'solar',
    how: [
      'Sunlight hits silicon cells and knocks electrons loose, creating a direct current.',
      'Inverters convert that direct current into the alternating current the grid uses.',
      'Output follows the sun: zero at night, highest around midday, lower under cloud.'
    ],
    pros: [
      'Among the cheapest new electricity in the world.',
      'No fuel, no emissions while running, very little maintenance.',
      'Quick to build and easy to scale up or down.'
    ],
    cons: [
      'Produces nothing at night and little in heavy cloud.',
      'Its midday peak misses the evening demand peak, so it needs storage or backup.',
      'Large farms need a lot of land.'
    ],
    env: 'Deserts and sunny, low-latitude cities are ideal. Northern and cloudy places get much less from each panel.',
    nums: [
      ['Capacity factor', '10–30%'],
      ['Lifecycle CO₂', '≈ 41–48 g/kWh'],
      ['Dispatchable', 'No'],
      ['Build time', 'Months']
    ],
    game: 'Builds on plains, desert, hills, beaches and industrial roofs. Output scales with each tile’s sun rating and the daily weather.',
    q: {
      text: 'Where will a solar farm produce the most?',
      options: ['A cloudy northern hillside', 'A clear desert plain', 'A shaded forest valley'],
      a: 1,
      why: 'Clear skies and strong sun give the highest output per panel.'
    }
  },
  {
    id: 'wind',
    title: 'Onshore wind',
    tech: 'wind',
    how: [
      'Wind turns the blades, which spin a shaft connected to a generator.',
      'The power in wind rises with the cube of wind speed, so a site with slightly faster wind yields much more energy.',
      'Turbines start at a low cut-in speed and shut down in storms to protect themselves.'
    ],
    pros: [
      'Low-cost clean energy that works day and night.',
      'Takes up little ground; farming can continue around turbines.',
      'Complements solar, since winter and night are often windier.'
    ],
    cons: [
      'Output changes with the weather and can drop to near zero on still days.',
      'Visible and audible, so local opposition is common.',
      'Very strong storms force a shutdown.'
    ],
    env: 'Coasts, open plains and ridge tops. Sheltered valleys and forests are poor sites.',
    nums: [
      ['Capacity factor', '25–45%'],
      ['Lifecycle CO₂', '≈ 11 g/kWh'],
      ['Dispatchable', 'No'],
      ['Build time', '1–2 years']
    ],
    game: 'Builds on plains, hills, beaches and desert. The wind overlay shows where it is strongest. In Advanced Mode, turbines cut out in violent storms.',
    q: {
      text: 'A site with 20% faster wind produces roughly how much more energy?',
      options: ['About 20% more', 'About 70% more', 'The same'],
      a: 1,
      why: 'Power scales with the cube of speed: 1.2³ ≈ 1.73.'
    }
  },
  {
    id: 'offshore',
    title: 'Offshore wind',
    tech: 'offshore',
    how: [
      'Turbines stand on foundations in shallow sea or float on anchored platforms in deeper water.',
      'Sea winds are faster and steadier than on land, because there are no hills or buildings in the way.',
      'Undersea cables bring the power ashore.'
    ],
    pros: ['Higher and more consistent output than onshore wind.', 'Can be built very large, far from homes.'],
    cons: [
      'Expensive to build and maintain at sea.',
      'Still variable: a calm day at sea is a calm day.',
      'Construction affects marine habitats.'
    ],
    env: 'Coastal cities with a wide shallow shelf. Inland cities cannot use it.',
    nums: [
      ['Capacity factor', '40–55%'],
      ['Lifecycle CO₂', '≈ 12 g/kWh'],
      ['Dispatchable', 'No'],
      ['Build time', '2–4 years']
    ],
    game: 'Only on shallow sea tiles (the lighter blue). Deep water is off-limits.',
    q: {
      text: 'Why do offshore turbines usually beat onshore ones?',
      options: [
        'Seawater cools the generator',
        'Winds at sea are stronger and steadier',
        'They spin in both directions'
      ],
      a: 1,
      why: 'With nothing to slow it down, sea wind is faster and more constant.'
    }
  },
  {
    id: 'hydro',
    title: 'Hydroelectric dams',
    tech: 'hydro',
    how: [
      'A dam holds back a river, building a reservoir of water at height.',
      'Released water falls through turbines, turning generators.',
      'Operators open or close the gates to follow demand within minutes.'
    ],
    pros: [
      'Clean, long-lived and very flexible. It can chase demand peaks.',
      'The reservoir works as a store of energy.'
    ],
    cons: [
      'Needs the right river and valley, and floods land upstream.',
      'Droughts shrink the water available.',
      'Harms fish migration and river ecosystems.'
    ],
    env: 'Wet climates and rivers falling from high ground. Arid cities have little to work with.',
    nums: [
      ['Capacity factor', '30–60%'],
      ['Lifecycle CO₂', '≈ 24 g/kWh'],
      ['Dispatchable', 'Yes, within its water budget'],
      ['Build time', '5–10 years']
    ],
    game: 'Only on river tiles. Each dam gets a daily water budget from its site rating and rainfall. It saves water for the hours that need it most.',
    q: {
      text: 'What limits a hydro dam during a drought?',
      options: ['Turbine speed', 'The water in its reservoir', 'Sunlight'],
      a: 1,
      why: 'Less rain means less water to release, so less energy to make.'
    }
  },
  {
    id: 'geothermal',
    title: 'Geothermal power',
    tech: 'geothermal',
    how: [
      'Wells reach hot rock or steam reservoirs a few kilometres underground.',
      'The steam, or a fluid heated by the hot water, spins a turbine.',
      'Cooled water is pumped back down to be reheated.'
    ],
    pros: [
      'Runs around the clock at a steady output, whatever the weather.',
      'Very low emissions and a small footprint.'
    ],
    cons: [
      'Only practical where heat is close to the surface, often in volcanic regions.',
      'Drilling is expensive and exploration is risky.',
      'Can release small amounts of gases from underground.'
    ],
    env: 'Volcanic and tectonic zones such as Iceland, Kenya and New Zealand.',
    nums: [
      ['Capacity factor', '70–90%'],
      ['Lifecycle CO₂', '≈ 38 g/kWh'],
      ['Dispatchable', 'Baseload'],
      ['Build time', '3–6 years']
    ],
    game: 'Only on hotspot tiles (orange vents). Runs at a flat output scaled by the site’s heat rating.',
    q: {
      text: 'A flat northern city with no volcanic activity should…',
      options: ['Rely mainly on geothermal', 'Look to wind and other sources', 'Drill deeper everywhere'],
      a: 1,
      why: 'Without accessible heat, geothermal is not practical.'
    }
  },
  {
    id: 'nuclear',
    title: 'Nuclear fission',
    tech: 'nuclear',
    how: [
      'Uranium atoms split in a controlled chain reaction, releasing heat.',
      'The heat boils water into steam that drives turbines.',
      'Huge volumes of water from a river, lake or sea cool the plant.'
    ],
    pros: [
      'Very large, steady, low-carbon output from a small site.',
      'No smoke or smog, so city air stays clean.',
      'By deaths per unit of energy, among the safest sources, alongside wind and solar.',
      'Fuel is a tiny share of running costs.'
    ],
    cons: [
      'Expensive and slow to build.',
      'Ramps within limits: modern reactors can follow load, but run best at steady output.',
      'Long-lived spent fuel must be stored safely for a very long time.'
    ],
    env: 'Large cities with high, steady demand and access to cooling water.',
    nums: [
      ['Capacity factor', '≈ 90%'],
      ['Lifecycle CO₂', '≈ 12 g/kWh'],
      ['Dispatchable', 'Baseload'],
      ['Build time', '7–15 years']
    ],
    game: 'Needs water within 3 tiles and takes 2 days to come online. It must run at 50% or more but can ramp up to 100% to follow demand, like French reactors do. Heatwaves and droughts warm its cooling water and cut output by 12%, as they do for every steam plant.',
    q: {
      text: 'What limits a nuclear plant during a heatwave?',
      options: ['Sunlight', 'Warm cooling water', 'Wind speed'],
      a: 1,
      why: 'River or sea water that is already warm cools the plant less well, so output is reduced. Coal and gas plants face the same limit.'
    }
  },
  {
    id: 'gas',
    title: 'Natural gas',
    tech: 'gas',
    how: [
      'Gas burns in a turbine, much like a jet engine, spinning a generator.',
      'Combined-cycle plants reuse the hot exhaust to make steam for a second turbine.',
      'Plants can go from idle to full power in minutes.'
    ],
    pros: [
      'Flexible and fast, which makes it ideal for filling gaps left by renewables.',
      'Cheaper to build than most alternatives.'
    ],
    cons: [
      'Emits about half the CO₂ of coal, which is still a lot.',
      'Exposed to volatile fuel prices.',
      'Methane leaks in the supply chain add to warming.'
    ],
    env: 'Useful almost anywhere as backup. Best kept for peaks, not running all day.',
    nums: [
      ['Capacity factor', 'Varies, often 30–60%'],
      ['Lifecycle CO₂', '≈ 490 g/kWh'],
      ['Dispatchable', 'Yes, fast'],
      ['Build time', '2–3 years']
    ],
    game: 'Fully flexible. You pay fuel for every MWh, plus a carbon charge in Advanced Mode.',
    q: {
      text: 'The best role for gas on a low-carbon grid is…',
      options: ['Running flat out all day', 'Backup for peaks and still days', 'Replacing batteries entirely'],
      a: 1,
      why: 'Using gas only when needed keeps both emissions and fuel bills down.'
    }
  },
  {
    id: 'biomass',
    title: 'Biomass',
    tech: 'biomass',
    how: [
      'Wood chips, crop waste or pellets burn to boil water into steam.',
      'Steam drives a turbine, as in a coal plant.',
      'Trees regrown on harvested land reabsorb much of the carbon over time.'
    ],
    pros: ['Dispatchable renewable power that can follow demand.', 'Uses waste from forestry and farming.'],
    cons: [
      'Only low-carbon if the fuel is truly sustainable.',
      'Needs a steady fuel supply nearby, and large areas of land.',
      'Burning still causes local air pollution.'
    ],
    env: 'Regions with forestry or agriculture close by.',
    nums: [
      ['Capacity factor', '50–80%'],
      ['Lifecycle CO₂', '≈ 230 g/kWh (wide range)'],
      ['Dispatchable', 'Yes'],
      ['Build time', '2–3 years']
    ],
    game: 'Builds on plains or hills. Its output depends on how much forest lies within two tiles.',
    q: {
      text: 'What makes a site good for biomass?',
      options: ['Strong wind', 'Nearby forest or farmland for fuel', 'A deep ocean'],
      a: 1,
      why: 'Fuel is bulky, so plants are built close to where it grows.'
    }
  },
  {
    id: 'coal',
    title: 'Coal',
    tech: 'coal',
    how: [
      'Coal is ground to powder and burned to make steam.',
      'The steam spins turbines connected to generators.',
      'Large plants take hours to heat up and run best at steady output.'
    ],
    pros: ['Large output from cheap, storable fuel.', 'Proven technology that is widely available.'],
    cons: [
      'The highest CO₂ of any source, plus smog and soot that harm health.',
      'Slow to ramp: it cannot simply switch off at midday.',
      'Growing carbon prices make it costly to run.'
    ],
    env: 'Historically near coal mines. Today most countries are phasing it out.',
    nums: [
      ['Capacity factor', '40–80%'],
      ['Lifecycle CO₂', '≈ 820 g/kWh'],
      ['Dispatchable', 'Slowly'],
      ['Build time', '4–6 years']
    ],
    game: 'Must run at 40% or more once built. Heavy emissions cut public approval, and the carbon charge bites.',
    q: {
      text: 'Why does coal drag down approval in ENERGIA?',
      options: ['It is noisy', 'Smog and emissions harm residents', 'It uses too much land'],
      a: 1,
      why: 'Air pollution and carbon make coal unpopular.'
    }
  },
  {
    id: 'battery',
    title: 'Battery storage',
    tech: 'battery',
    how: [
      'Lithium-ion cells store electricity chemically, as in a phone, but in shipping-container racks.',
      'They charge when power is cheap or in surplus and discharge in milliseconds when needed.',
      'About 10–15% of the energy is lost in each round trip.'
    ],
    pros: [
      'Instant response, which stabilises the grid.',
      'Turns midday solar into evening power.',
      'Can be built almost anywhere, even inside the city.'
    ],
    cons: [
      'Holds only a few hours of energy.',
      'Produces nothing: it only shifts what others make.',
      'Costly, and relies on mined materials.'
    ],
    env: 'Any grid with lots of solar or wind. It sits close to demand.',
    nums: [
      ['Duration', 'Typically 2–4 hours'],
      ['Round-trip efficiency', '85–90%'],
      ['Lifecycle CO₂', 'From what charges it'],
      ['Build time', 'Months']
    ],
    game: 'Each park stores 240 MWh at up to 60 MW. Charge is carried between days and shown as a bar on the map.',
    q: {
      text: 'A battery park on a grid with no surplus power will…',
      options: ['Make power from the air', 'Stay mostly empty', 'Double the city’s output'],
      a: 1,
      why: 'Storage needs surplus to charge from.'
    }
  }
];
