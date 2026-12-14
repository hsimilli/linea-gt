export const AI_RIVALS = [
  { id: 'ai-1', name: 'M. Rossi', number: '14', color: '#dc2626', accent: '#ffffff', skill: 0.94 },
  { id: 'ai-2', name: 'K. Takahashi', number: '22', color: '#2563eb', accent: '#facc15', skill: 0.92 },
  { id: 'ai-3', name: 'L. Lindqvist', number: '08', color: '#e2e8f0', accent: '#0284c7', skill: 0.90 },
  { id: 'ai-4', name: 'C. Moreau', number: '31', color: '#0f766e', accent: '#f8fafc', skill: 0.88 },
  { id: 'ai-5', name: 'R. Vance', number: '55', color: '#ea580c', accent: '#111827', skill: 0.86 },
  { id: 'ai-6', name: 'S. Becker', number: '44', color: '#475569', accent: '#e11d2a', skill: 0.84 },
  { id: 'ai-7', name: 'E. Costa', number: '19', color: '#b45309', accent: '#fef3c7', skill: 0.82 },
  { id: 'ai-8', name: 'A. Sato', number: '77', color: '#1e293b', accent: '#38bdf8', skill: 0.80 },
  { id: 'ai-9', name: 'J. Bellini', number: '63', color: '#15803d', accent: '#ffffff', skill: 0.78 },
  { id: 'ai-10', name: 'T. Novak', number: '29', color: '#64748b', accent: '#f59e0b', skill: 0.76 },
  { id: 'ai-11', name: 'D. Mercer', number: '88', color: '#334155', accent: '#ef4444', skill: 0.74 },
  { id: 'ai-12', name: 'F. Alverez', number: '91', color: '#991b1b', accent: '#fde68a', skill: 0.72 }
];

export const CHAMPIONSHIP_POINTS = [10, 8, 6, 4, 2, 1];

export const CAREER_SERIES = [
  {
    id: 'series-1',
    number: 1,
    name: 'Clubman Heritage Cup',
    subtitle: 'Class C Production Tour',
    maxClass: 'C',
    requiredLicense: null,
    collectibleCarId: null,
    championshipBonusCr: 15000,
    description: 'Entry championship celebrating lightweight sports coupes on mountain and coastal roads.',
    events: [
      {
        id: 'c1-e1', seriesId: 'series-1', index: 1, name: 'Stelvio Dawn Sprint',
        circuitId: 'stelvio', laps: 2, weather: 'clear', maxClass: 'C',
        aiCount: 5, aiDifficulty: 0.70, prizeMoney: [6000, 3500, 2000],
        enduranceRules: { tireWearMult: 0.5, fuelBurnMult: 0.5, damageMode: 'cosmetic' }
      },
      {
        id: 'c1-e2', seriesId: 'series-1', index: 2, name: 'Riviera Corniche Dash',
        circuitId: 'azzurra', laps: 2, weather: 'clear', maxClass: 'C',
        aiCount: 5, aiDifficulty: 0.72, prizeMoney: [6500, 3800, 2200],
        enduranceRules: { tireWearMult: 0.5, fuelBurnMult: 0.5, damageMode: 'cosmetic' }
      },
      {
        id: 'c1-e3', seriesId: 'series-1', index: 3, name: 'Milano Club Street Run',
        circuitId: 'milano', laps: 2, weather: 'overcast', maxClass: 'C',
        aiCount: 5, aiDifficulty: 0.74, prizeMoney: [7200, 4200, 2500],
        enduranceRules: { tireWearMult: 0.5, fuelBurnMult: 0.5, damageMode: 'cosmetic' }
      },
      {
        id: 'c1-e4', seriesId: 'series-1', index: 4, name: 'Ardennes Forest Trophy',
        circuitId: 'ardennes', laps: 2, weather: 'overcast', maxClass: 'C',
        aiCount: 5, aiDifficulty: 0.76, prizeMoney: [8500, 5000, 3000],
        enduranceRules: { tireWearMult: 0.6, fuelBurnMult: 0.6, damageMode: 'cosmetic' }
      }
    ]
  },
  {
    id: 'series-2',
    number: 2,
    name: 'Alpine & Coastal Tour',
    subtitle: 'Class B Grand Touring',
    maxClass: 'B',
    requiredLicense: null,
    collectibleCarId: null,
    championshipBonusCr: 22000,
    description: 'Step up to twin-turbo AWD and V8 GT pace across scenic European climbs and desert canyons.',
    events: [
      {
        id: 'c2-e1', seriesId: 'series-2', index: 1, name: 'Passo Stelvio Climb',
        circuitId: 'stelvio', laps: 3, weather: 'overcast', maxClass: 'B',
        aiCount: 5, aiDifficulty: 0.77, prizeMoney: [9500, 5500, 3200],
        enduranceRules: { tireWearMult: 0.7, fuelBurnMult: 0.7, damageMode: 'standard' }
      },
      {
        id: 'c2-e2', seriesId: 'series-2', index: 2, name: 'Costa Azzurra Sunset',
        circuitId: 'azzurra', laps: 3, weather: 'sunset', maxClass: 'B',
        aiCount: 5, aiDifficulty: 0.78, prizeMoney: [10200, 6000, 3500],
        enduranceRules: { tireWearMult: 0.7, fuelBurnMult: 0.7, damageMode: 'standard' }
      },
      {
        id: 'c2-e3', seriesId: 'series-2', index: 3, name: 'Redrock Canyon Run',
        circuitId: 'redrock', laps: 3, weather: 'heat', maxClass: 'B',
        aiCount: 5, aiDifficulty: 0.80, prizeMoney: [11000, 6500, 3800],
        enduranceRules: { tireWearMult: 0.8, fuelBurnMult: 0.7, damageMode: 'standard' }
      },
      {
        id: 'c2-e4', seriesId: 'series-2', index: 4, name: 'Monza-X Speed Classic',
        circuitId: 'monza-oval', laps: 4, weather: 'clear', maxClass: 'B',
        aiCount: 5, aiDifficulty: 0.81, prizeMoney: [12500, 7200, 4200],
        enduranceRules: { tireWearMult: 0.8, fuelBurnMult: 0.8, damageMode: 'standard' }
      }
    ]
  },
  {
    id: 'series-3',
    number: 3,
    name: 'Street & Midnight Trophy',
    subtitle: 'Class B/A Urban & Glacier Cup',
    maxClass: 'A',
    requiredLicense: 'B',
    collectibleCarId: 'nordic-rallye',
    championshipBonusCr: 30000,
    description: 'High-pressure city chicanes and midnight harbor bridges. Win the series to unlock the Collectible Nordic Apex Rallye!',
    events: [
      {
        id: 'c3-e1', seriesId: 'series-3', index: 1, name: 'Milano Twilight GP',
        circuitId: 'milano', laps: 3, weather: 'sunset', maxClass: 'A',
        aiCount: 5, aiDifficulty: 0.81, prizeMoney: [14000, 8200, 4800],
        enduranceRules: { tireWearMult: 0.8, fuelBurnMult: 0.8, damageMode: 'standard' }
      },
      {
        id: 'c3-e2', seriesId: 'series-3', index: 2, name: 'Tokyo Bay Wangan',
        circuitId: 'tokyo-bay', laps: 3, weather: 'night', maxClass: 'A',
        aiCount: 5, aiDifficulty: 0.82, prizeMoney: [15500, 9000, 5200],
        enduranceRules: { tireWearMult: 0.8, fuelBurnMult: 0.8, damageMode: 'standard' }
      },
      {
        id: 'c3-e3', seriesId: 'series-3', index: 3, name: 'Savoie Snow Sprint',
        circuitId: 'glacier', laps: 3, weather: 'snow', maxClass: 'A',
        aiCount: 5, aiDifficulty: 0.83, prizeMoney: [16500, 9600, 5600],
        enduranceRules: { tireWearMult: 0.9, fuelBurnMult: 0.8, damageMode: 'standard' }
      },
      {
        id: 'c3-e4', seriesId: 'series-3', index: 4, name: 'Milano Midnight Showdown',
        circuitId: 'milano', laps: 4, weather: 'night', maxClass: 'A',
        aiCount: 5, aiDifficulty: 0.85, prizeMoney: [18500, 10800, 6400],
        enduranceRules: { tireWearMult: 0.9, fuelBurnMult: 0.9, damageMode: 'standard' }
      }
    ]
  },
  {
    id: 'series-4',
    number: 4,
    name: 'Supercar Challenge',
    subtitle: 'Class A Exotic Championship',
    maxClass: 'A',
    requiredLicense: 'B',
    collectibleCarId: null,
    championshipBonusCr: 40000,
    description: 'High-revving supercars battle across canyon hairpins, coastal sweepers, and high-banked ovals.',
    events: [
      {
        id: 'c4-e1', seriesId: 'series-4', index: 1, name: 'Redrock Heatwave',
        circuitId: 'redrock', laps: 3, weather: 'heat', maxClass: 'A',
        aiCount: 5, aiDifficulty: 0.84, prizeMoney: [20000, 11500, 7000],
        enduranceRules: { tireWearMult: 1.0, fuelBurnMult: 0.9, damageMode: 'full' }
      },
      {
        id: 'c4-e2', seriesId: 'series-4', index: 2, name: 'Costa Azzurra Supercar GP',
        circuitId: 'azzurra', laps: 3, weather: 'clear', maxClass: 'A',
        aiCount: 5, aiDifficulty: 0.85, prizeMoney: [21500, 12500, 7500],
        enduranceRules: { tireWearMult: 1.0, fuelBurnMult: 0.9, damageMode: 'full' }
      },
      {
        id: 'c4-e3', seriesId: 'series-4', index: 3, name: 'Monza-X Slipstream 200',
        circuitId: 'monza-oval', laps: 5, weather: 'sunset', maxClass: 'A',
        aiCount: 5, aiDifficulty: 0.86, prizeMoney: [23000, 13500, 8000],
        enduranceRules: { tireWearMult: 1.0, fuelBurnMult: 1.0, damageMode: 'full' }
      },
      {
        id: 'c4-e4', seriesId: 'series-4', index: 4, name: 'Tokyo Midnight Express',
        circuitId: 'tokyo-bay', laps: 4, weather: 'night', maxClass: 'A',
        aiCount: 5, aiDifficulty: 0.87, prizeMoney: [25000, 14500, 8800],
        enduranceRules: { tireWearMult: 1.0, fuelBurnMult: 1.0, damageMode: 'full' }
      }
    ]
  },
  {
    id: 'series-5',
    number: 5,
    name: 'All-Weather Masters',
    subtitle: 'Extreme Climate Invitational',
    maxClass: 'S',
    requiredLicense: 'A',
    collectibleCarId: null,
    championshipBonusCr: 52000,
    description: 'Master heavy rain, blinding snow, scorching mirage heat, and midnight monsoon storms.',
    events: [
      {
        id: 'c5-e1', seriesId: 'series-5', index: 1, name: 'Ardennes Cloudburst',
        circuitId: 'ardennes', laps: 3, weather: 'rain', maxClass: 'S',
        aiCount: 5, aiDifficulty: 0.87, prizeMoney: [27000, 15500, 9500],
        enduranceRules: { tireWearMult: 1.1, fuelBurnMult: 1.0, damageMode: 'full' }
      },
      {
        id: 'c5-e2', seriesId: 'series-5', index: 2, name: "Val d'Isère Blizzard",
        circuitId: 'glacier', laps: 3, weather: 'snow', maxClass: 'S',
        aiCount: 5, aiDifficulty: 0.88, prizeMoney: [28500, 16500, 10000],
        enduranceRules: { tireWearMult: 1.1, fuelBurnMult: 1.0, damageMode: 'full' }
      },
      {
        id: 'c5-e3', seriesId: 'series-5', index: 3, name: 'Redrock Furnace 100',
        circuitId: 'redrock', laps: 4, weather: 'heat', maxClass: 'S',
        aiCount: 5, aiDifficulty: 0.89, prizeMoney: [30000, 17500, 10500],
        enduranceRules: { tireWearMult: 1.2, fuelBurnMult: 1.1, damageMode: 'full' }
      },
      {
        id: 'c5-e4', seriesId: 'series-5', index: 4, name: 'Tokyo Typhoon Finale',
        circuitId: 'tokyo-bay', laps: 4, weather: 'storm', maxClass: 'S',
        aiCount: 5, aiDifficulty: 0.90, prizeMoney: [33000, 19000, 11500],
        enduranceRules: { tireWearMult: 1.2, fuelBurnMult: 1.1, damageMode: 'full' }
      }
    ]
  },
  {
    id: 'series-6',
    number: 6,
    name: 'GT3 World Championship',
    subtitle: 'Class S FIA GT3 Spec',
    maxClass: 'S',
    requiredLicense: 'A',
    collectibleCarId: 'solstice-lmp',
    championshipBonusCr: 70000,
    description: 'Downforce-laden GT3 machines compete wheel-to-wheel. Win the title to earn the Collectible Solstice LMP-X!',
    events: [
      {
        id: 'c6-e1', seriesId: 'series-6', index: 1, name: 'Neo-Milano GT3 Sprint',
        circuitId: 'milano', laps: 4, weather: 'clear', maxClass: 'S',
        aiCount: 5, aiDifficulty: 0.90, prizeMoney: [36000, 21000, 12500],
        enduranceRules: { tireWearMult: 1.2, fuelBurnMult: 1.1, damageMode: 'full' }
      },
      {
        id: 'c6-e2', seriesId: 'series-6', index: 2, name: 'Ardennes Wet Classic',
        circuitId: 'ardennes', laps: 4, weather: 'rain', maxClass: 'S',
        aiCount: 5, aiDifficulty: 0.91, prizeMoney: [38000, 22000, 13000],
        enduranceRules: { tireWearMult: 1.3, fuelBurnMult: 1.2, damageMode: 'full' }
      },
      {
        id: 'c6-e3', seriesId: 'series-6', index: 3, name: 'Stelvio Hillclimb GT',
        circuitId: 'stelvio', laps: 4, weather: 'sunset', maxClass: 'S',
        aiCount: 5, aiDifficulty: 0.92, prizeMoney: [40000, 23500, 14000],
        enduranceRules: { tireWearMult: 1.3, fuelBurnMult: 1.2, damageMode: 'full' }
      },
      {
        id: 'c6-e4', seriesId: 'series-6', index: 4, name: 'Azzurra GT3 World Finale',
        circuitId: 'azzurra', laps: 5, weather: 'clear', maxClass: 'S',
        aiCount: 5, aiDifficulty: 0.93, prizeMoney: [45000, 26000, 15500],
        enduranceRules: { tireWearMult: 1.4, fuelBurnMult: 1.3, damageMode: 'full' }
      }
    ]
  },
  {
    id: 'series-7',
    number: 7,
    name: 'Endurance World Series',
    subtitle: 'Strategic Pit Stop & Fuel Tour',
    maxClass: 'S+',
    requiredLicense: 'IB',
    collectibleCarId: null,
    championshipBonusCr: 95000,
    description: 'Accelerated tire degradation, strategic fuel mapping, and mandatory pit lane execution under changing skies.',
    events: [
      {
        id: 'c7-e1', seriesId: 'series-7', index: 1, name: 'Monza-X 150 Endurance',
        circuitId: 'monza-oval', laps: 7, weather: 'sunset', maxClass: 'S+',
        aiCount: 5, aiDifficulty: 0.92, prizeMoney: [50000, 29000, 17000],
        enduranceRules: { tireWearMult: 3.4, fuelBurnMult: 3.6, damageMode: 'full', pitMandatory: true }
      },
      {
        id: 'c7-e2', seriesId: 'series-7', index: 2, name: '6 Laps of Ardennes',
        circuitId: 'ardennes', laps: 6, weather: 'rain', maxClass: 'S+',
        aiCount: 5, aiDifficulty: 0.93, prizeMoney: [54000, 31000, 18500],
        enduranceRules: { tireWearMult: 3.2, fuelBurnMult: 3.4, damageMode: 'full', pitMandatory: true }
      },
      {
        id: 'c7-e3', seriesId: 'series-7', index: 3, name: 'Tokyo 24H Night Stint',
        circuitId: 'tokyo-bay', laps: 6, weather: 'night', maxClass: 'S+',
        aiCount: 5, aiDifficulty: 0.94, prizeMoney: [58000, 33500, 20000],
        enduranceRules: { tireWearMult: 3.2, fuelBurnMult: 3.5, damageMode: 'full', pitMandatory: true }
      },
      {
        id: 'c7-e4', seriesId: 'series-7', index: 4, name: 'Costa Azzurra Endurance',
        circuitId: 'azzurra', laps: 6, weather: 'clear', maxClass: 'S+',
        aiCount: 5, aiDifficulty: 0.95, prizeMoney: [65000, 37500, 22500],
        enduranceRules: { tireWearMult: 3.3, fuelBurnMult: 3.5, damageMode: 'full', pitMandatory: true }
      }
    ]
  },
  {
    id: 'series-8',
    number: 8,
    name: 'Linea GT World Finale',
    subtitle: 'Class X Prototype & Hypercar',
    maxClass: 'X',
    requiredLicense: 'S',
    collectibleCarId: 'hyperion-v12',
    championshipBonusCr: 150000,
    description: 'The ultimate motorsport pinnacle. Conquer all four flagship circuits to win the Collectible Linea Hyperion V12!',
    events: [
      {
        id: 'c8-e1', seriesId: 'series-8', index: 1, name: 'Redrock Supersonic',
        circuitId: 'redrock', laps: 5, weather: 'heat', maxClass: 'X',
        aiCount: 5, aiDifficulty: 0.95, prizeMoney: [75000, 42000, 25000],
        enduranceRules: { tireWearMult: 2.2, fuelBurnMult: 2.4, damageMode: 'full' }
      },
      {
        id: 'c8-e2', seriesId: 'series-8', index: 2, name: 'Ardennes Storm Finale',
        circuitId: 'ardennes', laps: 5, weather: 'storm', maxClass: 'X',
        aiCount: 5, aiDifficulty: 0.96, prizeMoney: [82000, 46000, 27500],
        enduranceRules: { tireWearMult: 2.4, fuelBurnMult: 2.4, damageMode: 'full' }
      },
      {
        id: 'c8-e3', seriesId: 'series-8', index: 3, name: 'Monza-X 380 Prototype',
        circuitId: 'monza-oval', laps: 8, weather: 'night', maxClass: 'X',
        aiCount: 5, aiDifficulty: 0.97, prizeMoney: [90000, 50000, 30000],
        enduranceRules: { tireWearMult: 2.8, fuelBurnMult: 2.8, damageMode: 'full', pitMandatory: true }
      },
      {
        id: 'c8-e4', seriesId: 'series-8', index: 4, name: 'Gran Premio di Linea GT',
        circuitId: 'milano', laps: 6, weather: 'sunset', maxClass: 'X',
        aiCount: 5, aiDifficulty: 0.98, prizeMoney: [120000, 68000, 40000],
        enduranceRules: { tireWearMult: 2.6, fuelBurnMult: 2.6, damageMode: 'full', pitMandatory: true }
      }
    ]
  }
];

export function getAllCareerEvents() {
  return CAREER_SERIES.flatMap((s) => s.events);
}

export function getCareerEventById(id) {
  return getAllCareerEvents().find((e) => e.id === id) || null;
}

export function getSeriesById(id) {
  return CAREER_SERIES.find((s) => s.id === id) || null;
}
