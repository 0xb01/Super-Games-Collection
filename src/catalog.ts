export interface HotspotRect {
  left: number
  top: number
  width: number
  height: number
}

export interface GameEntry {
  id: number
  page: number
  slot: number
  title: string
  romFile: string
  romPath: string
  hotspot: HotspotRect
}

export interface GamePage {
  page: number
  imagePath: string | null
  games: GameEntry[]
}

interface PageInput {
  /** Optional photo filename inside public/images/ (e.g. 'p11.png'). Omit for plain text page. */
  image?: string
  /** Folder name inside public/roms/ (defaults to page number, e.g. '11'). */
  romFolder?: string
  /** List of [Game Title, romFilename.nes] */
  games: ReadonlyArray<readonly [string, string]>
  /** Optional custom [left, top, right, bottom] bounds on 480x360. Auto-calculated if omitted. */
  hotspots?: ReadonlyArray<readonly [number, number, number, number]>
}

const CANVAS_W = 480
const CANVAS_H = 360

function defaultHotspot(
  slotIndex: number,
  title: string,
  left = 62,
  topStart = 93
): readonly [number, number, number, number] {
  const top = Math.round(topStart + slotIndex * 19.5)
  const slotChars = slotIndex >= 9 ? 3 : 2
  const width = Math.max(58, Math.round((slotChars + title.length) * 8.2 + 12))
  return [left, top, Math.min(300, left + width), top + 15]
}

const PAGES_CONFIG: ReadonlyArray<PageInput> = [
  {
    image: 'p1.png',
    games: [
      ['1942', '1_TT_1942.nes'],
      ['1943', '2_TT_1943.nes'],
      ['Adventure Island', '3_TT_AdventureIsland.nes'],
      ['Battle City', '4_TT_BattleCity.nes'],
      ['Twin Bee', '5_TT_TwinBee.nes'],
      ['Bomber Man', '6_TT_BomberMan.nes'],
      ['Bomb Jack', '7_TT_BombJack.nes'],
      ['Shufflepuck Cafe', '8_TT_ShufflepuckCafe.nes'],
      ['Circus', '9_TT_Circus.nes'],
      ['Contra', '10_TT_Contra.nes'],
    ],
    hotspots: [[70,93,125,108],[70,112,125,127],[70,132,220,147],[70,151,170,166],[70,171,160,186],[70,191,190,206],[70,210,175,225],[70,229,220,244],[70,248,140,263],[70,268,150,283]],
  },
  {
    image: 'p2.png',
    games: [
      ['Dhexdes', '1_TT_Dhexdes.nes'],
      ['Space Hospital', '2_TT_SpaceHospital.nes'],
      ['Fire Dragon', '3_TT_FireDragon.nes'],
      ['Galg', '4_TT_Galg.nes'],
      ['Jewelry', '5_TT_Jewelry.nes'],
      ['Super Mario', '6_TT_SuperMario.nes'],
      ['Pooyan', '7_TT_Pooyan.nes'],
      ['Rainbow Island', '8_TT_RainbowIsland.nes'],
      ['Tank 2', '9_TT_Tank2.nes'],
      ['Tetris', '10_TT_Tetris.nes'],
    ],
    hotspots: [[63,95,148,110],[63,114,193,129],[63,134,173,149],[63,153,118,168],[63,173,138,188],[63,193,178,208],[63,212,138,227],[63,231,203,246],[63,250,133,265],[63,270,133,285]],
  },
  {
    image: 'p3.png',
    games: [
      ['10 Yard Fighter', '1_TT_10YardFighter.nes'],
      ['Arabian', '2_TT_Arabian.nes'],
      ['Argus', '3_TT_Argus.nes'],
      ['Arkaniod', '4_TT_Arkanoid.nes'],
      ['Binary Land', '5_TT_BinaryLand.nes'],
      ['Bloon Fight', '6_TT_BalloonFight.nes'],
      ['Burger Time', '7_TT_BurgerTime.nes'],
      ['B-wings', '8_TT_BWings.nes'],
      ['Route', '9_TT_Route.nes'],
      ['Chess', '10_TT_Chess.nes'],
    ],
    hotspots: [[63,95,203,110],[63,114,143,129],[63,134,128,149],[63,153,158,168],[63,173,178,188],[63,193,173,208],[63,212,183,227],[63,231,143,246],[63,250,128,265],[63,270,138,285]],
  },
  {
    image: 'p4.png',
    games: [
      ['Clu Land', '1_TT_CluLand.nes'],
      ['Combat', '2_TT_Combat.nes'],
      ['Digdug', '3_TT_Digdug.nes'],
      ['Donkey 1', '4_TT_Donkey1.nes'],
      ['Donkey 2', '5_TT_Donkey2.nes'],
      ['Donkey 3', '6_TT_Donkey3.nes'],
      ['Double Dribble', '7_TT_DoubleDribble.nes'],
      ['Dragon Unit', '8_TT_DragonUnit.nes'],
      ['Elevator', '9_TT_Elevator.nes'],
      ['Exerion', '10_TT_Exerion.nes'],
    ],
    hotspots: [[66,96,156,111],[66,115,146,130],[66,135,141,150],[66,154,156,169],[66,174,156,189],[66,193,156,208],[66,212,201,227],[66,232,181,247],[66,251,151,266],[66,271,156,286]],
  },
  {
    image: 'p5.png',
    games: [
      ['Fire', '1_TT_Fire.nes'],
      ['Formation 2', '2_TT_Formation2.nes'],
      ['Front Line', '3_TT_FrontLine.nes'],
      ['Galage', '4_TT_Galage.nes'],
      ['Golf', '5_TT_Golf.nes'],
      ['Goones 2', '6_TT_Goones2.nes'],
      ['Gradius', '7_TT_Gradius.nes'],
      ['Green Ruslin Attack', '8_TT_GreenRuslinAttack.nes'],
      ['Gygroone', '9_TT_Gygroone.nes'],
      ['Hely', '10_TT_Hely.nes'],
    ],
    hotspots: [[60,96,110,111],[60,115,175,130],[60,135,160,150],[60,154,135,169],[60,174,115,189],[60,193,150,208],[60,212,145,227],[60,232,235,247],[60,251,155,266],[60,271,125,286]],
  },
  {
    image: 'p6.png',
    games: [
      ["Hogan's Alley", '1_TT_HogansAlley.nes'],
      ['Ice Climber', '2_TT_IceClimber.nes'],
      ['Ice Hockey', '3_TT_IceHockey.nes'],
      ['Jackal', '4_TT_Jackal.nes'],
      ['Jianqai', '5_TT_Jianqai.nes'],
      ['Legend Kage', '6_TT_LegendKage.nes'],
      ['Karateke', '7_TT_Karateke.nes'],
      ['Knit', '8_TT_Knit.nes'],
      ['Yie Ar Kung-Fu', '9_TT_YieArKungFu.nes'],
      ['The Little Lady Mermaid', '10_TT_TheLittleLadyMermaid.nes'],
    ],
    hotspots: [[62,91,187,106],[62,110,172,125],[62,130,167,145],[62,149,132,164],[62,169,137,184],[62,188,182,203],[62,207,152,222],[62,227,117,242],[62,246,207,261],[62,266,287,281]],
  },
  {
    image: 'p7.png',
    games: [
      ['Lode Running', '1_TT_LodeRunning.nes'],
      ['Lode Running 2', '2_TT_LodeRunning2.nes'],
      ['Lot Lot', '3_TT_LotLot.nes'],
      ['Lunar Ball', '4_TT_LunarBall.nes'],
      ['Magmax', '5_TT_Magmax.nes'],
      ['Mahj4', '6_TT_Mahj4.nes'],
      ['Majong', '7_TT_Majong.nes'],
      ['Mappy', '8_TT_Mappy.nes'],
      ['Mr mary', '9_TT_Mrmary.nes'],
      ['Millipede', '10_TT_Millipede.nes'],
    ],
    hotspots: [[56,94,186,109],[56,113,196,128],[56,133,136,148],[56,152,156,167],[56,172,141,187],[56,191,126,206],[56,210,131,225],[56,230,126,245],[56,249,146,264],[56,269,156,284]],
  },
  {
    image: 'p8.png',
    games: [
      ['Mirror', '1_TT_Mirror.nes'],
      ['Knit 2', '2_TT_Knit2.nes'],
      ['Nuts Milk', '3_TT_NutsMilk.nes'],
      ['Othello', '4_TT_Othello.nes'],
      ['Pacman', '5_TT_Pacman.nes'],
      ['Pacland', '6_TT_Pacland.nes'],
      ['Antarctic Adventure', '7_TT_AntarcticAdventure.nes'],
      ['Poke', '8_TT_Poke.nes'],
      ['Animal Town', '9_TT_AnimalTown.nes'],
      ['Popeye', '10_TT_Popeye.nes'],
    ],
    hotspots: [[64,91,139,106],[64,110,134,125],[64,130,159,145],[64,149,139,164],[64,169,149,184],[64,188,149,203],[64,208,244,223],[64,227,124,242],[64,247,184,262],[64,267,144,282]],
  },
  {
    image: 'p9.png',
    games: [
      ['Road Fighter', '1_TT_RoadFighter.nes'],
      ['Rock Man', '2_TT_RockMan.nes'],
      ['Sasa', '3_TT_Sasa.nes'],
      ['Star Juster', '4_TT_StarJuster.nes'],
      ['Shadow', '5_TT_Shadow.nes'],
      ['Side Pocket', '6_TT_SidePocket.nes'],
      ['Sky Destroyer', '7_TT_SkyDestroyer.nes'],
      ['Sloon', '8_TT_Sloon.nes'],
      ['Gun Smoke', '9_TT_GunSmoke.nes'],
      ['Space', '10_TT_Space.nes'],
    ],
    hotspots: [[60,93,180,108],[60,112,160,127],[60,132,110,147],[60,151,160,166],[60,171,135,186],[60,190,165,205],[60,210,185,225],[60,229,120,244],[60,249,170,264],[60,269,135,284]],
  },
  {
    image: 'p10.png',
    games: [
      ['Spelunk', '1_TT_Spelunk.nes'],
      ['Star Force', '2_TT_StarForce.nes'],
      ['Star Gate', '3_TT_StarGate.nes'],
      ['Star Soldier', '4_TT_StarSoldier.nes'],
      ['Blades Steet', '5_TT_BladesSteet.nes'],
      ['Tennis', '6_TT_Tennis.nes'],
      ['Jerra Presta', '7_TT_JerraPresta.nes'],
      ['Wrecking Crew', '8_TT_WreckingCrew.nes'],
      ['Wres', '9_TT_Wres.nes'],
      ['Iron Fighter', '10_TT_IronFighter.nes'],
    ],
    hotspots: [[64,93,144,108],[64,112,164,127],[64,132,159,147],[64,151,174,166],[64,171,174,186],[64,190,134,205],[64,210,174,225],[64,229,204,244],[64,249,124,264],[64,269,184,284]],
  },
  {
    image: 'p11.png',
    games: [
      ['Badminton', '1_TT_Badminton.nes'],
      ['Bokosuka', '2_TT_Bokosuka.nes'],
      ['Dough Boy', '3_TT_DoughBoy.nes'],
      ['Flappy', '4_TT_Flappy.nes'],
      ['Geimos', '5_TT_Geimos.nes'],
      ['Penguin Ball', '6_TT_PenguinBall.nes'],
      ['Seicross', '7_TT_Seicross.nes'],
      ['Chack Pop', '8_TT_ChackPop.nes'],
      ['Joust', '9_TT_Joust.nes'],
      ['Macro', '10_TT_Macross.nes'],
    ],
  },
  {
    image: 'p12.png',
    games: [
      ['Majiang2', '1_TT_Maijang2.nes'],
      ['Hector', '2_TT_Hector.nes'],
      ['Wrestling', '3_TT_Wrestling.nes'],
      ['China Chess', '4_TT_ChinaChess.nes'],
      ['Dark Chess', '5_TT_DarkChess.nes'],
      ['Baseball', '6_TT_Baseball.nes'],
      ['Card Game', '7_TT_CardGame.nes'],
      ['Space Ship', '8_TT_SpaceShip.nes'],
      ['Kero', '9_TT_Kero.nes'],
      ['King Knight', '10_TT_KingKnight.nes'],
    ],
  },
  {
    image: 'p13.png',
    games: [
      ['Moal', '1_TT_Moal.nes'],
      ['80 Day Navigation', '2_TT_80DayNavigation.nes'],
      ['Puzzle', '3_TT_Puzzle.nes'],
      ['Squar Shoot', '4_TT_SquarShoot.nes'],
      ['The New Type', '5_TT_TheNewType.nes'],
      ['Sumo', '6_TT_Sumo.nes'],
      ['King Rail', '7_TT_KingRail.nes'],
      ['Toco', '8_TT_Toco.nes'],
      ['Mickey', '9_TT_Mickey.nes'],
      ['4wd Battle', '10_TT_4wdBattle.nes'],
    ],
  },
  {
    image: 'p14.png',
    games: [
      ['ASO', '1_TT_ASO.nes'],
      ['Ashura', '2_TT_Ashura.nes'],
      ['Battle Life', '3_TT_Commando.nes'],
      ['Buggy Pop', '4_TT_BuggyPop.nes'],
      ['Champion', '5_TT_Champion.nes'],
      ['Lost World', '6_TT_LostWorld.nes'],
      ['Karate', '7_TT_Karate.nes'],
      ['Gambling', '8_TT_Gambling.nes'],
      ['Maze', '9_TT_Maze.nes'],
      ['Mteal Gear', '10_TT_MTealGear.nes'],
    ],
  },
  {
    image: 'p15.png',
    games: [
      ['Space Hot', '1_TT_SpaceHot.nes'],
      ['Tennis2', '2_TT_Tennis2.nes'],
      ['Tiger', '3_TT_Tiger.nes'],
      ['Pyramid', '4_TT_Pyramid.nes'],
      ['Brush', '5_TT_Brush.nes'],
      ['Donkey Math', '6_TT_DonkeyMath.nes'],
      ['Son Son', '7_TT_SonSon.nes'],
      ['Exed Exes', '8_TT_ExedExes.nes'],
      ['Volley Ball', '9_TT_VolleyBall.nes'],
      ['Volguard', '10_TT_Volguard.nes'],
    ],
  },
]

let nextId = 1

export const GAME_PAGES: readonly GamePage[] = PAGES_CONFIG.map((cfg, pageIdx) => {
  const page = pageIdx + 1
  const folder = cfg.romFolder ?? String(page)
  return {
    page,
    imagePath: cfg.image ? `./images/${cfg.image}` : null,
    games: cfg.games.map(([title, romFile], slotIdx) => {
      const slot = slotIdx + 1
      const [l, t, r, b] =
        cfg.hotspots?.[slotIdx] ?? defaultHotspot(slotIdx, title)
      return {
        id: nextId++,
        page,
        slot,
        title,
        romFile,
        romPath: `./roms/${folder}/${romFile}`,
        hotspot: {
          left: (l / CANVAS_W) * 100,
          top: (t / CANVAS_H) * 100,
          width: ((r - l) / CANVAS_W) * 100,
          height: ((b - t) / CANVAS_H) * 100,
        },
      }
    }),
  }
})

export const ALL_GAMES: readonly GameEntry[] = GAME_PAGES.flatMap((p) => p.games)
