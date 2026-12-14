export const PAINT_FINISHES = [
  { id: 'gloss', name: 'Solid Gloss', roughness: 0.16, metalness: 0.1, clearcoat: 1.0, clearcoatRoughness: 0.05, iridescence: 0.0 },
  { id: 'metallic', name: 'Flake Metallic', roughness: 0.24, metalness: 0.72, clearcoat: 1.0, clearcoatRoughness: 0.08, iridescence: 0.0, flakeStrength: 0.45 },
  { id: 'pearl', name: 'Chroma Pearl', roughness: 0.2, metalness: 0.55, clearcoat: 1.0, clearcoatRoughness: 0.06, iridescence: 0.85, flakeStrength: 0.3 },
  { id: 'matte', name: 'Satin Matte', roughness: 0.62, metalness: 0.35, clearcoat: 0.12, clearcoatRoughness: 0.55, iridescence: 0.0 },
  { id: 'carbon', name: 'Exposed Carbon', roughness: 0.28, metalness: 0.22, clearcoat: 0.9, clearcoatRoughness: 0.12, iridescence: 0.0, carbonWeave: true }
];

export const LIVERY_PRESETS = [
  { id: 'clean', name: 'Factory Clean' },
  { id: 'twin-stripe', name: 'Twin Le Mans Stripes' },
  { id: 'offset-racing', name: 'Asymmetric Works Stripe' },
  { id: 'aero-slash', name: 'Factory Aero Slash' },
  { id: 'apex-camo', name: 'Prototype Test Camo' },
  { id: 'endurance-number', name: 'GT Endurance Plate' }
];

export const WHEEL_STYLES = [
  { id: 'five-spoke', name: 'Strada 5-Spoke' },
  { id: 'mesh-deep', name: 'BBS Mesh Deep-Dish' },
  { id: 'gt3-ten-spoke', name: 'Center-Lock 10-Spoke' },
  { id: 'aero-turbofan', name: 'Aero Turbofan Disc' },
  { id: 'forged-y', name: 'Forged Y-Split Light' }
];

export const PAINT_SWATCHES = [
  '#c81d25', // Rosso Corsa
  '#1d4ed8', // Cobalt Blue
  '#d97706', // Giallo Modena / Amber
  '#0f5132', // British Racing Green
  '#e5e7eb', // Pearl Glacier
  '#1e242b', // Obsidian Carbon
  '#0ea5e9', // Riviera Cyan
  '#ea580c', // Papaya Spark
  '#7c8594', // Liquid Titanium
  '#475569'  // Gunmetal Slate
];

export const TIRE_COMPOUNDS = {
  soft: {
    id: 'soft',
    name: 'Racing Soft',
    short: 'S',
    color: '#ef4444',
    dryGrip: 1.16,
    wetGrip: 0.62,
    snowGrip: 0.45,
    wearRate: 1.45,
    optTempMin: 75,
    optTempMax: 105
  },
  medium: {
    id: 'medium',
    name: 'Racing Medium',
    short: 'M',
    color: '#f59e0b',
    dryGrip: 1.07,
    wetGrip: 0.68,
    snowGrip: 0.5,
    wearRate: 1.0,
    optTempMin: 70,
    optTempMax: 102
  },
  hard: {
    id: 'hard',
    name: 'Endurance Hard',
    short: 'H',
    color: '#e5e7eb',
    dryGrip: 0.99,
    wetGrip: 0.72,
    snowGrip: 0.54,
    wearRate: 0.65,
    optTempMin: 68,
    optTempMax: 110
  },
  inter: {
    id: 'inter',
    name: 'Intermediate',
    short: 'I',
    color: '#22c55e',
    dryGrip: 0.92,
    wetGrip: 0.98,
    snowGrip: 0.68,
    wearRate: 1.1,
    optTempMin: 55,
    optTempMax: 85
  },
  wet: {
    id: 'wet',
    name: 'Full Wet',
    short: 'W',
    color: '#38bdf8',
    dryGrip: 0.84,
    wetGrip: 1.12,
    snowGrip: 0.76,
    wearRate: 1.15,
    optTempMin: 45,
    optTempMax: 78
  },
  snow: {
    id: 'snow',
    name: 'Studded Snow',
    short: 'SN',
    color: '#93c5fd',
    dryGrip: 0.78,
    wetGrip: 0.88,
    snowGrip: 1.15,
    wearRate: 0.9,
    optTempMin: 25,
    optTempMax: 65
  }
};

export const UPGRADE_CATALOG = {
  engine: [
    { level: 0, name: 'Stock ECU & Intake', price: 0, powerMult: 1.0, massDelta: 0 },
    { level: 1, name: 'Sport Intake & Exhaust', price: 3500, powerMult: 1.08, massDelta: -4 },
    { level: 2, name: 'Forged Internals & Cam', price: 8500, powerMult: 1.18, massDelta: -6 },
    { level: 3, name: 'Race Spec Motorsport Block', price: 16500, powerMult: 1.3, massDelta: -10 }
  ],
  weight: [
    { level: 0, name: 'Factory Interior', price: 0, massMult: 1.0 },
    { level: 1, name: 'Stage 1 Strip & Lexan', price: 2800, massMult: 0.94 },
    { level: 2, name: 'Stage 2 Carbon Doors & Roof', price: 6800, massMult: 0.88 },
    { level: 3, name: 'Stage 3 Full Monocoque Spec', price: 14000, massMult: 0.82 }
  ],
  suspension: [
    { level: 0, name: 'Factory Dampers', price: 0, gripBonus: 0.0, aeroBonus: 0 },
    { level: 1, name: 'Sport Coilovers', price: 2600, gripBonus: 0.04, aeroBonus: 5 },
    { level: 2, name: 'Adjustable Motorsport Kit', price: 6200, gripBonus: 0.08, aeroBonus: 12 },
    { level: 3, name: 'Full Race Pushrod Kinematics', price: 12500, gripBonus: 0.13, aeroBonus: 20 }
  ],
  brakes: [
    { level: 0, name: 'Cast Iron Ventilated', price: 0, brakeMult: 1.0 },
    { level: 1, name: 'Slotted Motorsport Rotors', price: 2200, brakeMult: 1.1 },
    { level: 2, name: '6-Piston Monoblock Kit', price: 5400, brakeMult: 1.2 },
    { level: 3, name: 'Carbon-Ceramic Endurance', price: 11000, brakeMult: 1.32 }
  ],
  transmission: [
    { level: 0, name: 'Factory 6-Speed', price: 0, shiftTime: 0.22, effMult: 1.0 },
    { level: 1, name: 'Sport Close-Ratio', price: 2400, shiftTime: 0.16, effMult: 1.02 },
    { level: 2, name: 'Twin-Clutch Sequential', price: 5800, shiftTime: 0.10, effMult: 1.04 },
    { level: 3, name: 'Pneumatic Paddle Box', price: 11500, shiftTime: 0.055, effMult: 1.06 }
  ]
};

export const CLASS_ORDER = ['C', 'B', 'A', 'S', 'S+', 'X'];

export const CARS = [
  {
    id: 'aurelia-240',
    name: 'Aurelia Strada 240',
    manufacturer: 'Scuderia Aurelia',
    classTier: 'C',
    drivetrain: 'RWD',
    bodyStyle: 'coupe',
    price: 0,
    collectible: false,
    unlockHint: 'Starter Garage Car',
    description: 'Lightweight rear-drive analog coupe with balanced chassis dynamics and communicative steering.',
    mass: 1180,
    peakPowerHp: 255,
    maxRpm: 8000,
    redlineRpm: 7400,
    idleRpm: 950,
    dragCoeff: 0.31,
    frontalArea: 2.02,
    baseDownforceF: 28,
    baseDownforceR: 42,
    baseGrip: 1.05,
    gearRatios: [3.25, 2.12, 1.54, 1.18, 0.96, 0.79],
    finalDrive: 3.9,
    brakeForce: 16500,
    fuelCapacityL: 58,
    turbo: false,
    defaultColor: '#c81d25',
    accentColor: '#f3f4f6',
    wheelRadius: 0.33,
    wheelbase: 2.58,
    trackWidth: 1.58
  },
  {
    id: 'kurokaze-rs4',
    name: 'Kurokaze RS-4',
    manufacturer: 'Kurokaze Works',
    classTier: 'B',
    drivetrain: 'AWD',
    bodyStyle: 'jdm',
    price: 38000,
    collectible: false,
    unlockHint: 'Dealership — 38,000 Cr.',
    description: 'Twin-turbo all-wheel-drive mountain weapon engineered for wet switchbacks and explosive corner exits.',
    mass: 1380,
    peakPowerHp: 395,
    maxRpm: 8200,
    redlineRpm: 7600,
    idleRpm: 900,
    dragCoeff: 0.32,
    frontalArea: 2.12,
    baseDownforceF: 44,
    baseDownforceR: 72,
    baseGrip: 1.12,
    gearRatios: [3.35, 2.18, 1.55, 1.17, 0.92, 0.75],
    finalDrive: 4.05,
    brakeForce: 19500,
    fuelCapacityL: 64,
    turbo: true,
    defaultColor: '#1d4ed8',
    accentColor: '#e5e7eb',
    wheelRadius: 0.335,
    wheelbase: 2.66,
    trackWidth: 1.62
  },
  {
    id: 'valkyr-gt',
    name: 'Valkyr M-Sport GT',
    manufacturer: 'Valkyr Motorsport',
    classTier: 'B',
    drivetrain: 'RWD',
    bodyStyle: 'v8gt',
    price: 54000,
    collectible: false,
    unlockHint: 'Dealership — 54,000 Cr.',
    description: 'Long-hood naturally aspirated V8 grand tourer with muscular midrange torque and high-speed poise.',
    mass: 1420,
    peakPowerHp: 470,
    maxRpm: 8400,
    redlineRpm: 7800,
    idleRpm: 850,
    dragCoeff: 0.30,
    frontalArea: 2.16,
    baseDownforceF: 48,
    baseDownforceR: 68,
    baseGrip: 1.11,
    gearRatios: [3.18, 2.08, 1.49, 1.15, 0.94, 0.77],
    finalDrive: 3.72,
    brakeForce: 21000,
    fuelCapacityL: 70,
    turbo: false,
    defaultColor: '#7c8594',
    accentColor: '#e11d2a',
    wheelRadius: 0.34,
    wheelbase: 2.74,
    trackWidth: 1.66
  },
  {
    id: 'sirocco-v10',
    name: 'Sirocco V10 Corsa',
    manufacturer: 'Officina Sirocco',
    classTier: 'A',
    drivetrain: 'RWD',
    bodyStyle: 'supercar',
    price: 92000,
    collectible: false,
    unlockHint: 'Dealership — 92,000 Cr.',
    description: 'Mid-engine V10 Italian supercar screaming past 8,800 RPM with razor-sharp aero balance.',
    mass: 1320,
    peakPowerHp: 625,
    maxRpm: 9000,
    redlineRpm: 8600,
    idleRpm: 1050,
    dragCoeff: 0.29,
    frontalArea: 1.98,
    baseDownforceF: 85,
    baseDownforceR: 120,
    baseGrip: 1.18,
    gearRatios: [3.08, 2.05, 1.48, 1.14, 0.91, 0.74],
    finalDrive: 3.68,
    brakeForce: 24500,
    fuelCapacityL: 76,
    turbo: false,
    defaultColor: '#d97706',
    accentColor: '#111827',
    wheelRadius: 0.34,
    wheelbase: 2.65,
    trackWidth: 1.72
  },
  {
    id: 'nordic-rallye',
    name: 'Nordic Apex Rallye',
    manufacturer: 'Nordic Motorsport',
    classTier: 'A',
    drivetrain: 'AWD',
    bodyStyle: 'rally',
    price: 110000,
    collectible: true,
    unlockHint: 'Series 3 Collectible Reward (or 110,000 Cr.)',
    description: 'Homologation widebody AWD special built with long-travel suspension and relentless snow/wet traction.',
    mass: 1230,
    peakPowerHp: 540,
    maxRpm: 8500,
    redlineRpm: 7900,
    idleRpm: 1000,
    dragCoeff: 0.34,
    frontalArea: 2.15,
    baseDownforceF: 95,
    baseDownforceR: 145,
    baseGrip: 1.24,
    gearRatios: [3.42, 2.25, 1.62, 1.24, 0.98, 0.81],
    finalDrive: 4.15,
    brakeForce: 23500,
    fuelCapacityL: 68,
    turbo: true,
    defaultColor: '#e5e7eb',
    accentColor: '#0ea5e9',
    wheelRadius: 0.34,
    wheelbase: 2.59,
    trackWidth: 1.74
  },
  {
    id: 'monolith-gt3',
    name: 'Monolith GT3-R',
    manufacturer: 'Monolith Racing',
    classTier: 'S',
    drivetrain: 'RWD',
    bodyStyle: 'gt3',
    price: 165000,
    collectible: false,
    unlockHint: 'Dealership — 165,000 Cr.',
    description: 'FIA GT3 endurance machine with carbon swan-neck rear wing, flat underfloor, and endurance fuel cell.',
    mass: 1245,
    peakPowerHp: 690,
    maxRpm: 8800,
    redlineRpm: 8300,
    idleRpm: 1100,
    dragCoeff: 0.33,
    frontalArea: 2.08,
    baseDownforceF: 175,
    baseDownforceR: 255,
    baseGrip: 1.29,
    gearRatios: [2.98, 1.98, 1.44, 1.12, 0.90, 0.74],
    finalDrive: 3.78,
    brakeForce: 28000,
    fuelCapacityL: 105,
    turbo: true,
    defaultColor: '#0f5132',
    accentColor: '#d4a64a',
    wheelRadius: 0.345,
    wheelbase: 2.72,
    trackWidth: 1.78
  },
  {
    id: 'solstice-lmp',
    name: 'Solstice LMP-X',
    manufacturer: 'Solstice Endurance',
    classTier: 'S+',
    drivetrain: 'AWD',
    bodyStyle: 'lmp',
    price: 260000,
    collectible: true,
    unlockHint: 'Series 6 Collectible Reward (or 260,000 Cr.)',
    description: 'Closed-cockpit hybrid Le Mans prototype generating immense ground-effect downforce through fast sweeps.',
    mass: 930,
    peakPowerHp: 835,
    maxRpm: 9400,
    redlineRpm: 8900,
    idleRpm: 1200,
    dragCoeff: 0.28,
    frontalArea: 1.76,
    baseDownforceF: 310,
    baseDownforceR: 410,
    baseGrip: 1.38,
    gearRatios: [2.92, 1.96, 1.42, 1.10, 0.88, 0.72],
    finalDrive: 3.55,
    brakeForce: 32000,
    fuelCapacityL: 92,
    turbo: true,
    defaultColor: '#e5e7eb',
    accentColor: '#e11d2a',
    wheelRadius: 0.34,
    wheelbase: 2.86,
    trackWidth: 1.82
  },
  {
    id: 'hyperion-v12',
    name: 'Linea Hyperion V12',
    manufacturer: 'Linea Bespoke',
    classTier: 'X',
    drivetrain: 'RWD',
    bodyStyle: 'hypercar',
    price: 420000,
    collectible: true,
    unlockHint: 'Series 8 World Finale Reward (or 420,000 Cr.)',
    description: 'Flagship 1,050 HP active-aero track hypercar engineered to shatter 380 km/h on high-banked ovals.',
    mass: 1080,
    peakPowerHp: 1050,
    maxRpm: 9800,
    redlineRpm: 9300,
    idleRpm: 1150,
    dragCoeff: 0.265,
    frontalArea: 1.84,
    baseDownforceF: 280,
    baseDownforceR: 380,
    baseGrip: 1.41,
    gearRatios: [2.85, 1.92, 1.39, 1.07, 0.85, 0.68],
    finalDrive: 3.42,
    brakeForce: 35000,
    fuelCapacityL: 88,
    turbo: false,
    defaultColor: '#1e242b',
    accentColor: '#d4a64a',
    wheelRadius: 0.345,
    wheelbase: 2.78,
    trackWidth: 1.82
  }
];

export const DEFAULT_TUNING = {
  aeroFront: 50,
  aeroRear: 55,
  finalDrive: 1.0,
  gearScale: 1.0,
  brakeBalance: 56,
  rideHeight: 50,
  stiffness: 55
};

export const DEFAULT_UPGRADES = {
  engine: 0,
  weight: 0,
  suspension: 0,
  brakes: 0,
  transmission: 0
};

export function createDefaultCustomization(car) {
  return {
    paintFinish: 'metallic',
    primaryColor: car.defaultColor,
    accentColor: car.accentColor,
    wheelStyle: car.bodyStyle === 'gt3' || car.bodyStyle === 'lmp' ? 'gt3-ten-spoke' : 'five-spoke',
    wheelColor: '#2a2f38',
    caliperColor: '#e11d2a',
    livery: car.bodyStyle === 'gt3' || car.bodyStyle === 'lmp' ? 'endurance-number' : 'clean',
    raceNumber: '07',
    upgrades: { ...DEFAULT_UPGRADES },
    tuning: { ...DEFAULT_TUNING }
  };
}

export function getCarById(id) {
  return CARS.find((c) => c.id === id) || CARS[0];
}

export function computeEffectiveCarSpec(car, custom = {}) {
  const upgrades = { ...DEFAULT_UPGRADES, ...(custom.upgrades || {}) };
  const tuning = { ...DEFAULT_TUNING, ...(custom.tuning || {}) };

  const engSpec = UPGRADE_CATALOG.engine[upgrades.engine || 0] || UPGRADE_CATALOG.engine[0];
  const wSpec = UPGRADE_CATALOG.weight[upgrades.weight || 0] || UPGRADE_CATALOG.weight[0];
  const suspSpec = UPGRADE_CATALOG.suspension[upgrades.suspension || 0] || UPGRADE_CATALOG.suspension[0];
  const brkSpec = UPGRADE_CATALOG.brakes[upgrades.brakes || 0] || UPGRADE_CATALOG.brakes[0];
  const transSpec = UPGRADE_CATALOG.transmission[upgrades.transmission || 0] || UPGRADE_CATALOG.transmission[0];

  const mass = Math.max(760, Math.round(car.mass * wSpec.massMult + (engSpec.massDelta || 0)));
  const peakPowerHp = Math.round(car.peakPowerHp * engSpec.powerMult * transSpec.effMult);

  // Aero sliders 0..100 scale base downforce between 0.55x and 1.65x
  const fScale = 0.55 + (tuning.aeroFront / 100) * 1.1;
  const rScale = 0.55 + (tuning.aeroRear / 100) * 1.1;
  const downforceF = (car.baseDownforceF + suspSpec.aeroBonus * 0.45) * fScale;
  const downforceR = (car.baseDownforceR + suspSpec.aeroBonus * 0.55) * rScale;
  const totalDownforce = downforceF + downforceR;

  // Higher aero adds proportional induced drag; lower ride height slightly reduces drag
  const avgAero = (tuning.aeroFront + tuning.aeroRear) * 0.005;
  const rideDragDelta = (tuning.rideHeight - 50) * 0.0004;
  const dragCoeff = Math.max(0.22, car.dragCoeff * (0.9 + avgAero * 0.24) + rideDragDelta);

  const grip = +(car.baseGrip + suspSpec.gripBonus + (tuning.stiffness - 50) * 0.0008).toFixed(3);
  const brakeForce = Math.round(car.brakeForce * brkSpec.brakeMult);
  const brakeBalance = Math.min(75, Math.max(35, tuning.brakeBalance));

  const finalDrive = +(car.finalDrive * tuning.finalDrive).toFixed(3);
  const gearRatios = car.gearRatios.map((r, i) => {
    const spread = 1 + (i - 2.5) * 0.04 * (tuning.gearScale - 1);
    return +(r * spread).toFixed(3);
  });

  // Top speed estimate where wheel/aero drag meets peak power
  const airFactor = 0.5 * 1.225 * dragCoeff * car.frontalArea;
  const peakWatts = peakPowerHp * 745.7 * 0.88;
  const aeroTopMps = Math.cbrt(peakWatts / Math.max(0.18, airFactor));
  const topGearRatio = gearRatios[gearRatios.length - 1] * finalDrive;
  const gearLimitedMps = ((car.redlineRpm / 60) / topGearRatio) * (2 * Math.PI * car.wheelRadius);
  const estTopSpeedKmh = Math.round(Math.min(aeroTopMps, gearLimitedMps * 1.03) * 3.6);

  // 0-100 km/h estimate
  const pwrToWeight = peakPowerHp / (mass / 1000);
  const launchBonus = car.drivetrain === 'AWD' ? 0.86 : 1.0;
  const estZeroToHundred = +(Math.max(1.9, (920 / Math.max(120, pwrToWeight)) * launchBonus * (1 / grip))).toFixed(2);

  // Performance Points (PP)
  const pp = Math.round(
    240 +
    pwrToWeight * 0.62 +
    grip * 110 +
    totalDownforce * 0.14 -
    dragCoeff * 120
  );

  return {
    ...car,
    mass,
    peakPowerHp,
    downforceF,
    downforceR,
    totalDownforce,
    dragCoeff,
    grip,
    brakeForce,
    brakeBalance,
    finalDrive,
    gearRatios,
    shiftTime: transSpec.shiftTime,
    rideHeightMm: Math.round(55 + tuning.rideHeight * 0.9),
    stiffness: tuning.stiffness,
    estTopSpeedKmh,
    estZeroToHundred,
    pp
  };
}
