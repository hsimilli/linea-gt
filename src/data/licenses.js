export const LICENSE_TIERS = [
  {
    id: 'B',
    name: 'National B License',
    subtitle: 'Foundational Braking, Launches & Apex Precision',
    rewardCarId: null,
    tests: [
      {
        id: 'B-1', tier: 'B', code: 'B-1', title: 'Threshold Braking Zone',
        description: 'Accelerate cleanly down the straight and stop inside the Milano braking box.',
        circuitId: 'milano', carId: 'aurelia-240', weather: 'clear',
        type: 'braking', startS: 0.92, endS: 0.14, rollingSpeedKmh: 0,
        goldTime: 10.6, silverTime: 12.2, bronzeTime: 14.5,
        creditsReward: [4000, 2200, 1200], maxOffTrackSec: 0.6
      },
      {
        id: 'B-2', tier: 'B', code: 'B-2', title: 'Alpine Switchback Exit',
        description: 'Nail the Tornante Nord hairpin entry and maximize exit drive uphill.',
        circuitId: 'stelvio', carId: 'aurelia-240', weather: 'clear',
        type: 'sector', startS: 0.06, endS: 0.25, rollingSpeedKmh: 120,
        goldTime: 12.8, silverTime: 14.6, bronzeTime: 17.0,
        creditsReward: [4200, 2400, 1300], maxOffTrackSec: 0.8
      },
      {
        id: 'B-3', tier: 'B', code: 'B-3', title: 'Coastal High-Speed Arc',
        description: 'Carry confident minimum speed through Capo Vista without lifting unnecessarily.',
        circuitId: 'azzurra', carId: 'aurelia-240', weather: 'clear',
        type: 'sector', startS: 0.09, endS: 0.30, rollingSpeedKmh: 155,
        goldTime: 11.4, silverTime: 13.0, bronzeTime: 15.2,
        creditsReward: [4400, 2500, 1400], maxOffTrackSec: 0.8
      },
      {
        id: 'B-4', tier: 'B', code: 'B-4', title: 'Canyon Precision Slalom',
        description: 'Maintain balanced weight transfer through the Redrock canyon cones.',
        circuitId: 'redrock', carId: 'kurokaze-rs4', weather: 'clear',
        type: 'slalom', startS: 0.94, endS: 0.14, rollingSpeedKmh: 110,
        goldTime: 12.2, silverTime: 14.0, bronzeTime: 16.5,
        creditsReward: [4600, 2600, 1500], maxOffTrackSec: 0.5
      },
      {
        id: 'B-5', tier: 'B', code: 'B-5', title: 'Oval Banking Draft Line',
        description: 'Hug the lower banked groove cleanly through the North Bowl.',
        circuitId: 'monza-oval', carId: 'valkyr-gt', weather: 'clear',
        type: 'sector', startS: 0.10, endS: 0.38, rollingSpeedKmh: 210,
        goldTime: 13.2, silverTime: 14.8, bronzeTime: 17.0,
        creditsReward: [4800, 2800, 1600], maxOffTrackSec: 0.8
      },
      {
        id: 'B-6', tier: 'B', code: 'B-6', title: 'Eau Haute Compression',
        description: 'Commit smoothly through the uphill compression without unsettling the rear.',
        circuitId: 'ardennes', carId: 'kurokaze-rs4', weather: 'overcast',
        type: 'sector', startS: 0.08, endS: 0.28, rollingSpeedKmh: 165,
        goldTime: 11.8, silverTime: 13.4, bronzeTime: 15.6,
        creditsReward: [5000, 2900, 1700], maxOffTrackSec: 0.6
      },
      {
        id: 'B-7', tier: 'B', code: 'B-7', title: 'Snow Grip Modulation',
        description: 'Tame AWD slip on studded tires through Col de Neige in falling snow.',
        circuitId: 'glacier', carId: 'nordic-rallye', weather: 'snow',
        type: 'wet-control', startS: 0.08, endS: 0.30, rollingSpeedKmh: 95,
        goldTime: 13.8, silverTime: 15.6, bronzeTime: 18.2,
        creditsReward: [5200, 3000, 1800], maxOffTrackSec: 1.0
      },
      {
        id: 'B-8', tier: 'B', code: 'B-8', title: 'B License Final Exam',
        description: 'Complete a clean flying lap around Passo Stelvio Crest.',
        circuitId: 'stelvio', carId: 'aurelia-240', weather: 'clear',
        type: 'full-lap', startS: 0.96, endS: 0.96, rollingSpeedKmh: 130,
        goldTime: 66.0, silverTime: 72.5, bronzeTime: 82.0,
        creditsReward: [8000, 4500, 2500], maxOffTrackSec: 1.5
      }
    ]
  },
  {
    id: 'A',
    name: 'National A License',
    subtitle: 'Trail Braking, Wet Puddles & Traffic Overtaking',
    rewardCarId: null,
    tests: [
      {
        id: 'A-1', tier: 'A', code: 'A-1', title: 'Wet Threshold Braking',
        description: 'Modulate braking pressure in heavy rain into the Ardennes Bus Stop.',
        circuitId: 'ardennes', carId: 'valkyr-gt', weather: 'rain',
        type: 'braking', startS: 0.72, endS: 0.92, rollingSpeedKmh: 160,
        goldTime: 13.2, silverTime: 15.0, bronzeTime: 17.5,
        creditsReward: [6000, 3400, 1900], maxOffTrackSec: 0.7
      },
      {
        id: 'A-2', tier: 'A', code: 'A-2', title: 'Desert Double Apex',
        description: 'Rotate the V10 supercar cleanly into Sandstone Hairpin under heat shimmer.',
        circuitId: 'redrock', carId: 'sirocco-v10', weather: 'heat',
        type: 'sector', startS: 0.31, endS: 0.51, rollingSpeedKmh: 170,
        goldTime: 12.6, silverTime: 14.3, bronzeTime: 16.8,
        creditsReward: [6200, 3600, 2000], maxOffTrackSec: 0.7
      },
      {
        id: 'A-3', tier: 'A', code: 'A-3', title: 'Milano Chicane Attack',
        description: 'Thread Piazza Chicane cleanly between the city concrete barriers.',
        circuitId: 'milano', carId: 'valkyr-gt', weather: 'sunset',
        type: 'sector', startS: 0.11, endS: 0.29, rollingSpeedKmh: 185,
        goldTime: 10.4, silverTime: 12.0, bronzeTime: 14.4,
        creditsReward: [6400, 3700, 2100], maxOffTrackSec: 0.5
      },
      {
        id: 'A-4', tier: 'A', code: 'A-4', title: 'Rainbow Bridge Night Arc',
        description: 'Carry 220+ km/h balance across the illuminated Tokyo Bay suspension sweep.',
        circuitId: 'tokyo-bay', carId: 'sirocco-v10', weather: 'night',
        type: 'sector', startS: 0.11, endS: 0.34, rollingSpeedKmh: 215,
        goldTime: 11.8, silverTime: 13.4, bronzeTime: 15.8,
        creditsReward: [6600, 3800, 2200], maxOffTrackSec: 0.7
      },
      {
        id: 'A-5', tier: 'A', code: 'A-5', title: 'Slipstream Overtake Drill',
        description: 'Use the draft down the Monza-X straight to overtake two rivals before Exit.',
        circuitId: 'monza-oval', carId: 'valkyr-gt', weather: 'clear',
        type: 'overtake', startS: 0.42, endS: 0.70, rollingSpeedKmh: 205,
        goldTime: 14.2, silverTime: 16.0, bronzeTime: 18.5, aiTargets: 2,
        creditsReward: [6800, 4000, 2300], maxOffTrackSec: 0.8
      },
      {
        id: 'A-6', tier: 'A', code: 'A-6', title: 'Corniche Wet Esses',
        description: 'Balance throttle oversteer through wet coastal elevation changes.',
        circuitId: 'azzurra', carId: 'kurokaze-rs4', weather: 'rain',
        type: 'wet-control', startS: 0.53, endS: 0.74, rollingSpeedKmh: 150,
        goldTime: 12.9, silverTime: 14.6, bronzeTime: 17.0,
        creditsReward: [7000, 4100, 2400], maxOffTrackSec: 0.7
      },
      {
        id: 'A-7', tier: 'A', code: 'A-7', title: 'Glacier Ruthless Hairpin',
        description: 'Carve inside the frozen ruts at Icebowl Sweep and accelerate cleanly.',
        circuitId: 'glacier', carId: 'nordic-rallye', weather: 'snow',
        type: 'sector', startS: 0.54, endS: 0.77, rollingSpeedKmh: 120,
        goldTime: 14.0, silverTime: 15.8, bronzeTime: 18.4,
        creditsReward: [7400, 4300, 2500], maxOffTrackSec: 0.9
      },
      {
        id: 'A-8', tier: 'A', code: 'A-8', title: 'A License Final Exam',
        description: 'Deliver a decisive clean flying lap around Costa Azzurra Corniche.',
        circuitId: 'azzurra', carId: 'sirocco-v10', weather: 'sunset',
        type: 'full-lap', startS: 0.96, endS: 0.96, rollingSpeedKmh: 165,
        goldTime: 56.5, silverTime: 62.5, bronzeTime: 70.5,
        creditsReward: [11000, 6500, 3800], maxOffTrackSec: 1.5
      }
    ]
  },
  {
    id: 'IB',
    name: 'International B License',
    subtitle: 'GT3 Aero Commitment, Fuel Strategy & Monsoon Control',
    rewardCarId: null,
    tests: [
      {
        id: 'IB-1', tier: 'IB', code: 'IB-1', title: 'Pouhon Wet Downforce',
        description: 'Trust GT3 ground-effect aero through the rain-soaked Pouhon double-left.',
        circuitId: 'ardennes', carId: 'monolith-gt3', weather: 'rain',
        type: 'wet-control', startS: 0.52, endS: 0.75, rollingSpeedKmh: 185,
        goldTime: 12.1, silverTime: 13.7, bronzeTime: 15.8,
        creditsReward: [8500, 5000, 3000], maxOffTrackSec: 0.6
      },
      {
        id: 'IB-2', tier: 'IB', code: 'IB-2', title: 'Street Wall Confidence',
        description: 'Thread Neo-Milano Torre Hairpin inches from the barriers.',
        circuitId: 'milano', carId: 'monolith-gt3', weather: 'clear',
        type: 'sector', startS: 0.54, endS: 0.75, rollingSpeedKmh: 165,
        goldTime: 11.2, silverTime: 12.8, bronzeTime: 14.9,
        creditsReward: [9000, 5200, 3100], maxOffTrackSec: 0.4
      },
      {
        id: 'IB-3', tier: 'IB', code: 'IB-3', title: 'Odaiba Loop Night Attack',
        description: 'Nail the braking zone under floodlights and clip the inner harbor apex.',
        circuitId: 'tokyo-bay', carId: 'monolith-gt3', weather: 'night',
        type: 'sector', startS: 0.35, endS: 0.57, rollingSpeedKmh: 220,
        goldTime: 11.9, silverTime: 13.5, bronzeTime: 15.8,
        creditsReward: [9400, 5400, 3200], maxOffTrackSec: 0.6
      },
      {
        id: 'IB-4', tier: 'IB', code: 'IB-4', title: 'Eco-Map Fuel Conservation',
        description: 'Use Engine Map 1 (Eco) and lift-and-coast to finish the oval stint fast.',
        circuitId: 'monza-oval', carId: 'monolith-gt3', weather: 'clear',
        type: 'fuel-eco', startS: 0.05, endS: 0.65, rollingSpeedKmh: 230,
        goldTime: 24.5, silverTime: 27.5, bronzeTime: 31.5,
        creditsReward: [9800, 5600, 3400], maxOffTrackSec: 0.8
      },
      {
        id: 'IB-5', tier: 'IB', code: 'IB-5', title: 'Alpine GT3 Climb',
        description: 'Maintain momentum through Stelvio Crest Sweeper without scrubbing speed.',
        circuitId: 'stelvio', carId: 'monolith-gt3', weather: 'overcast',
        type: 'sector', startS: 0.48, endS: 0.70, rollingSpeedKmh: 170,
        goldTime: 12.5, silverTime: 14.2, bronzeTime: 16.5,
        creditsReward: [10200, 5900, 3500], maxOffTrackSec: 0.6
      },
      {
        id: 'IB-6', tier: 'IB', code: 'IB-6', title: 'Canyon Pack Overtake',
        description: 'Pass three slower GT rivals cleanly through Mesa Arch and Canyon Bowl.',
        circuitId: 'redrock', carId: 'sirocco-v10', weather: 'heat',
        type: 'overtake', startS: 0.54, endS: 0.82, rollingSpeedKmh: 175,
        goldTime: 15.2, silverTime: 17.2, bronzeTime: 19.8, aiTargets: 3,
        creditsReward: [10600, 6200, 3700], maxOffTrackSec: 0.7
      },
      {
        id: 'IB-7', tier: 'IB', code: 'IB-7', title: 'Glacier Midnight Rallye',
        description: 'Drive on the limit of studded ice adhesion from Col de Neige to S-Bend.',
        circuitId: 'glacier', carId: 'nordic-rallye', weather: 'snow',
        type: 'sector', startS: 0.10, endS: 0.50, rollingSpeedKmh: 110,
        goldTime: 22.8, silverTime: 25.5, bronzeTime: 29.0,
        creditsReward: [11000, 6500, 3900], maxOffTrackSec: 0.9
      },
      {
        id: 'IB-8', tier: 'IB', code: 'IB-8', title: 'IB License Final Exam',
        description: 'Set a blistering clean GT3 flying lap at Ardennes Forest GP in wet conditions.',
        circuitId: 'ardennes', carId: 'monolith-gt3', weather: 'rain',
        type: 'full-lap', startS: 0.96, endS: 0.96, rollingSpeedKmh: 175,
        goldTime: 56.8, silverTime: 62.8, bronzeTime: 70.5,
        creditsReward: [16000, 9500, 5500], maxOffTrackSec: 1.5
      }
    ]
  },
  {
    id: 'S',
    name: 'Super License',
    subtitle: 'LMP-X Prototype & Hypercar Full-Circuit Mastery',
    rewardCarId: null,
    tests: [
      {
        id: 'S-1', tier: 'S', code: 'S-1', title: '360 km/h Oval Threshold',
        description: 'Pilot the Hyperion V12 flat-out through the steep South Parabolica bank.',
        circuitId: 'monza-oval', carId: 'hyperion-v12', weather: 'clear',
        type: 'sector', startS: 0.58, endS: 0.88, rollingSpeedKmh: 310,
        goldTime: 11.4, silverTime: 12.8, bronzeTime: 14.8,
        creditsReward: [13000, 7500, 4500], maxOffTrackSec: 0.5
      },
      {
        id: 'S-2', tier: 'S', code: 'S-2', title: 'Prototype Monsoon Storm',
        description: 'Command the Solstice LMP-X through blinding lightning and deep puddles.',
        circuitId: 'tokyo-bay', carId: 'solstice-lmp', weather: 'storm',
        type: 'wet-control', startS: 0.58, endS: 0.85, rollingSpeedKmh: 215,
        goldTime: 14.2, silverTime: 16.0, bronzeTime: 18.5,
        creditsReward: [13500, 7800, 4700], maxOffTrackSec: 0.6
      },
      {
        id: 'S-3', tier: 'S', code: 'S-3', title: 'Stelvio Hypercar Time Attack',
        description: 'Link the mountain switchbacks cleanly with 1,050 HP.',
        circuitId: 'stelvio', carId: 'hyperion-v12', weather: 'sunset',
        type: 'sector', startS: 0.24, endS: 0.56, rollingSpeedKmh: 165,
        goldTime: 16.8, silverTime: 18.9, bronzeTime: 21.8,
        creditsReward: [14000, 8200, 4900], maxOffTrackSec: 0.5
      },
      {
        id: 'S-4', tier: 'S', code: 'S-4', title: 'Redrock Mirage Attack',
        description: 'Complete a full supersonic lap of Redrock Mesa Canyon in the Solstice LMP-X.',
        circuitId: 'redrock', carId: 'solstice-lmp', weather: 'heat',
        type: 'full-lap', startS: 0.96, endS: 0.96, rollingSpeedKmh: 210,
        goldTime: 46.5, silverTime: 51.8, bronzeTime: 58.5,
        creditsReward: [16000, 9500, 5800], maxOffTrackSec: 1.2
      },
      {
        id: 'S-5', tier: 'S', code: 'S-5', title: 'Milano Street Precision',
        description: 'Deliver a millimeter-perfect city lap with zero barrier impacts.',
        circuitId: 'milano', carId: 'solstice-lmp', weather: 'night',
        type: 'full-lap', startS: 0.96, endS: 0.96, rollingSpeedKmh: 195,
        goldTime: 44.2, silverTime: 49.5, bronzeTime: 56.0,
        creditsReward: [17000, 10000, 6000], maxOffTrackSec: 0.8
      },
      {
        id: 'S-6', tier: 'S', code: 'S-6', title: 'Glacier Prototype Challenge',
        description: 'Tame 835 HP AWD hybrid power on the frozen Val d\'Isère circuit.',
        circuitId: 'glacier', carId: 'solstice-lmp', weather: 'snow',
        type: 'full-lap', startS: 0.96, endS: 0.96, rollingSpeedKmh: 145,
        goldTime: 49.0, silverTime: 54.5, bronzeTime: 61.5,
        creditsReward: [18000, 10500, 6400], maxOffTrackSec: 1.2
      },
      {
        id: 'S-7', tier: 'S', code: 'S-7', title: 'Ardennes Night Storm Lap',
        description: 'Master night monsoon conditions at full prototype racing speed.',
        circuitId: 'ardennes', carId: 'solstice-lmp', weather: 'storm',
        type: 'full-lap', startS: 0.96, endS: 0.96, rollingSpeedKmh: 195,
        goldTime: 50.5, silverTime: 56.0, bronzeTime: 63.0,
        creditsReward: [20000, 11500, 7000], maxOffTrackSec: 1.2
      },
      {
        id: 'S-8', tier: 'S', code: 'S-8', title: 'Super License Grand Exam',
        description: 'Set an unforgettable benchmark lap on Tokyo Bay Expressway in the Hyperion V12.',
        circuitId: 'tokyo-bay', carId: 'hyperion-v12', weather: 'night',
        type: 'full-lap', startS: 0.96, endS: 0.96, rollingSpeedKmh: 230,
        goldTime: 44.0, silverTime: 49.0, bronzeTime: 55.5,
        creditsReward: [30000, 18000, 10000], maxOffTrackSec: 1.0
      }
    ]
  }
];

export function getAllLicenseTests() {
  return LICENSE_TIERS.flatMap((t) => t.tests);
}

export function getLicenseTestById(id) {
  return getAllLicenseTests().find((t) => t.id === id) || null;
}
