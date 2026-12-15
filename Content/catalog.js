const catalog={
  "barrel": [
    "Oak barrel",
    "Architecture",
    [
      0.8,
      1.18,
      0.8
    ]
  ],
  "beam": [
    "Beam",
    "Primitives",
    [
      3,
      0.25,
      0.25
    ]
  ],
  "block": [
    "Block",
    "Primitives",
    [
      1,
      1,
      1
    ]
  ],
  "crate": [
    "Timber crate",
    "Architecture",
    [
      1,
      1,
      1
    ]
  ],
  "hall": [
    "Longhall",
    "Architecture",
    [
      9,
      7,
      9
    ]
  ],
  "logstack": [
    "Log Stack",
    "Architecture",
    [
      1.28,
      0.93,
      0.9
    ]
  ],
  "pillar": [
    "Cylinder",
    "Primitives",
    [
      1,
      1,
      1
    ]
  ],
  "pine": [
    "Snow pine",
    "Nature",
    [
      2,
      6,
      2
    ]
  ],
  "player": [
    "Viking",
    "Gameplay",
    [
      0.82,
      1.98,
      0.6
    ]
  ],
  "rock": [
    "Boulder",
    "Nature",
    [
      1.8,
      1.24,
      1.6
    ]
  ],
  "spruce": [
    "Fir sapling",
    "Nature",
    [
      1,
      3,
      1
    ]
  ],
  "staticmesh": [
    "Static mesh",
    "Architecture",
    [
      1,
      1,
      1
    ]
  ],
  "target": [
    "NPC",
    "Gameplay",
    [
      0.95,
      2,
      0.7
    ]
  ],
  "wall": [
    "Palisade",
    "Architecture",
    [
      3,
      1.7,
      0.4
    ]
  ]
};
const frostvale={"version":3,"name":"Frostvale","objects":[{"id":"player-1","type":"player","name":"Viking","pos":[0,0,4],"rot":[0,0,0],"scale":[1,1,1],"solid":true,"locked":false,"visible":true,"components":{"skeletal":{"source":"Viking","scale":1},"animator":{"rate":1,"walkSpeed":1.6,"runSpeed":3.5,"blend":0.18},"abilities":{"enabled":true,"capacity":100,"regen":10,"items":[{"id":"starter-sprint","name":"Sprint","trigger":"Key 1","triggerValue":"","effect":"Speed multiplier","amount":1.5,"duration":3,"cost":20,"cooldown":5,"grant":"Movement.Sprint","require":"","block":"Movement.Sprint","target":"Self","clip":""}]}}},{"id":"target-2","type":"target","name":"NPC 1","pos":[1.75,0,0.05],"rot":[0,0,0],"scale":[1,1,1],"solid":false,"locked":false,"visible":true,"components":{"skeletal":{"source":"Viking","scale":1},"animator":{"rate":1,"walkSpeed":1.6,"runSpeed":3.5,"blend":0.18},"agent":{"enabled":true,"behavior":"Passive","pause":0,"speed":3.5,"patrol":1.6,"stop":1.35,"leash":24,"vision":12,"fov":130,"memory":4,"sight":true,"debug":true},"health":{"max":100},"movement":{"collision":true,"radius":0.385}},"npcVersion":1,"useAllWaypoints":false,"routeIds":[]},{"id":"hall-3","type":"hall","name":"Forge longhall","pos":[-4,0,-11.5],"rot":[0,0,0],"scale":[1,1,1],"solid":true,"locked":false,"visible":true},{"id":"crate-4","type":"crate","name":"Supply crate","pos":[2.8,0,-4],"rot":[0,0,0],"scale":[1.3,0.85,1.3],"solid":true,"locked":false,"visible":true},{"id":"crate-5","type":"crate","name":"Tall crate","pos":[2.6,0,-5.3],"rot":[0,0,0],"scale":[1,1.45,1],"solid":true,"locked":false,"visible":true},{"id":"crate-6","type":"crate","name":"Timber step 01","pos":[-5.9,0,-1],"rot":[0,0,0],"scale":[0.94,0.38,1.7],"solid":true,"locked":false,"visible":true},{"id":"crate-7","type":"crate","name":"Timber step 02","pos":[-4.95,0,-1],"rot":[0,0,0],"scale":[0.94,0.65,1.7],"solid":true,"locked":false,"visible":true},{"id":"crate-8","type":"crate","name":"Timber step 03","pos":[-4,0,-1],"rot":[0,0,0],"scale":[0.94,0.92,1.7],"solid":true,"locked":false,"visible":true},{"id":"crate-9","type":"crate","name":"Timber step 04","pos":[-3.05,0,-1],"rot":[0,0,0],"scale":[0.94,1.19,1.7],"solid":true,"locked":false,"visible":true},{"id":"block-10","type":"block","name":"Stone barrier 01","pos":[9,1.8,-1],"rot":[0,0,0],"scale":[0.5,0.7,1.6],"solid":true,"locked":false,"visible":true},{"id":"block-11","type":"block","name":"Stone barrier 02","pos":[9,1.8,0.65],"rot":[0,0,0],"scale":[0.5,0.7,1.6],"solid":true,"locked":false,"visible":true},{"id":"block-12","type":"block","name":"Stone barrier 03","pos":[9,1.8,2.3],"rot":[0,0,0],"scale":[0.5,0.7,1.6],"solid":true,"locked":false,"visible":true},{"id":"block-13","type":"block","name":"Stone barrier 04","pos":[9,1.8,3.95],"rot":[0,0,0],"scale":[0.5,0.7,1.6],"solid":true,"locked":false,"visible":true},{"id":"block-14","type":"block","name":"Stone barrier 05","pos":[9,1.8,5.6],"rot":[0,0,0],"scale":[0.5,0.7,1.6],"solid":true,"locked":false,"visible":true},{"id":"pine-15","type":"pine","name":"Snow pine 01","pos":[6,0.72,-7],"rot":[0,0,0],"scale":[1,1,1],"solid":true,"locked":false,"visible":true},{"id":"pine-16","type":"pine","name":"Snow pine 02","pos":[9,1.8,-5],"rot":[0,0,0],"scale":[1.17,1.17,1.17],"solid":true,"locked":false,"visible":true},{"id":"pine-17","type":"pine","name":"Snow pine 03","pos":[12,2.52,2],"rot":[0,0,0],"scale":[1.5,1.5,1.5],"solid":true,"locked":false,"visible":true},{"id":"pine-18","type":"pine","name":"Snow pine 04","pos":[-9,0,1],"rot":[0,0,0],"scale":[1.33,1.33,1.33],"solid":true,"locked":false,"visible":true},{"id":"pine-19","type":"pine","name":"Snow pine 05","pos":[-8,0,5],"rot":[0,0,0],"scale":[0.83,0.83,0.83],"solid":true,"locked":false,"visible":true},{"id":"pine-20","type":"pine","name":"Snow pine 06","pos":[3,0,-12],"rot":[0,0,0],"scale":[1.17,1.17,1.17],"solid":true,"locked":false,"visible":true},{"id":"pine-21","type":"pine","name":"Snow pine 07","pos":[-12,0.7,-6],"rot":[0,0,0],"scale":[1.67,1.67,1.67],"solid":true,"locked":false,"visible":true},{"id":"barrel-22","type":"barrel","name":"Forge barrel","pos":[-2,0,-5],"rot":[0,0,0],"scale":[1,1,1],"solid":true,"locked":false,"visible":true},{"id":"rock-23","type":"rock","name":"Granite outcrop","pos":[4.8,0.288,2],"rot":[0,0,0],"scale":[1,1,1],"solid":true,"locked":false,"visible":true},{"id":"logs-24","type":"logstack","name":"Log Stack 1","pos":[-7.19,0,-6.61],"rot":[0,0,0],"scale":[1,1,1],"solid":true,"locked":false,"visible":true},{"id":"logs-25","type":"logstack","name":"Log Stack 2","pos":[-0.81,0,-6.61],"rot":[0,0,0],"scale":[1,1,1],"solid":true,"locked":false,"visible":true}]};
