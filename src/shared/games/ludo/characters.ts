// Characters a player can pick as their horse before a Ludo match. Purely cosmetic: they never
// affect the rules. `badge` is the short text drawn on the token, `color` its hex colour and
// `effect` the projectile animation played when this character captures ('ball' | 'skill' |
// 'rocket'; unknown values fall back to 'ball' in the client). Colours are strong, mid-to-dark
// shades so tokens, frames and pills stand out on the light boards (no pastels, whites or greys).
// Ids are stored on room members, so they must stay stable and lowercase. The 3D board draws a toy-style figure per id (see
// src/web/games/ludo/three/Figures.tsx); 'horse' is the plain piece painted in the seat colour.
import type { MemberChoiceOption } from '../types'

export const LUDO_CHARACTERS: ReadonlyArray<MemberChoiceOption> = [
  // Original ids (kept for rooms that already stored them).
  { id: 'ronaldo', label: 'Ronaldo', badge: 'CR7', effect: 'ball', color: '#d7263d' },
  { id: 'messi', label: 'Messi', badge: 'M10', effect: 'ball', color: '#3a86ff' },
  { id: 'faker', label: 'Faker', badge: 'T1', effect: 'skill', color: '#8338ec' },
  { id: 'neymar', label: 'Neymar', badge: 'N10', effect: 'ball', color: '#d99a00' },
  { id: 'mbappe', label: 'Mbappé', badge: 'KM7', effect: 'rocket', color: '#059669' },
  { id: 'haaland', label: 'Haaland', badge: 'EH9', effect: 'rocket', color: '#0e7490' },
  { id: 'quanghai', label: 'Quang Hải', badge: 'QH19', effect: 'ball', color: '#ff7f11' },
  { id: 'son', label: 'Son Heung-min', badge: 'S7', effect: 'skill', color: '#ef476f' },
  // Added for the 3D board.
  { id: 'naruto', label: 'Naruto', badge: 'NR', effect: 'skill', color: '#f97316' },
  { id: 'sasuke', label: 'Sasuke', badge: 'SK', effect: 'skill', color: '#312e81' },
  { id: 'sakura', label: 'Sakura', badge: 'SA', effect: 'skill', color: '#f472b6' },
  { id: 'doraemon', label: 'Doraemon', badge: 'DR', effect: 'rocket', color: '#0ea5e9' },
  { id: 'nobita', label: 'Nobita', badge: 'NB', effect: 'ball', color: '#b8860b' },
  { id: 'xuka', label: 'Xuka', badge: 'XK', effect: 'ball', color: '#fb7185' },
  { id: 'trump', label: 'Donald Trump', badge: 'DT', effect: 'rocket', color: '#1e3a8a' },
  { id: 'vuong', label: 'Phạm Nhật Vượng', badge: 'PNV', effect: 'rocket', color: '#0f766e' },
  { id: 'ironman', label: 'Iron Man', badge: 'IM', effect: 'rocket', color: '#b91c1c' },
  { id: 'captain', label: 'Captain America', badge: 'CA', effect: 'skill', color: '#1d4ed8' },
  { id: 'thor', label: 'Thor', badge: 'TH', effect: 'skill', color: '#3b5b8c' },
  { id: 'batman', label: 'Batman', badge: 'BM', effect: 'skill', color: '#374151' },
  { id: 'superman', label: 'Superman', badge: 'SM', effect: 'rocket', color: '#2563eb' },
  { id: 'wonderwoman', label: 'Wonder Woman', badge: 'WW', effect: 'skill', color: '#dc2626' },
  { id: 'jensen', label: 'Jensen Huang', badge: 'JH', effect: 'rocket', color: '#76b900' },
  { id: 'kratos', label: 'Kratos', badge: 'KR', effect: 'skill', color: '#9f1239' },
  { id: 'spiderman', label: 'Spider-Man', badge: 'SP', effect: 'skill', color: '#e11d48' },
  // K-pop group members.
  { id: 'gdragon', label: 'G-Dragon', badge: 'GD', effect: 'skill', color: '#4d7c0f' },
  { id: 'taeyang', label: 'Taeyang', badge: 'TY', effect: 'rocket', color: '#ea580c' },
  { id: 'daesung', label: 'Daesung', badge: 'DS', effect: 'ball', color: '#a16207' },
  { id: 'top', label: 'T.O.P', badge: 'TOP', effect: 'skill', color: '#7c3aed' },
  { id: 'jennie', label: 'Jennie', badge: 'JN', effect: 'skill', color: '#ec4899' },
  { id: 'jisoo', label: 'Jisoo', badge: 'JS', effect: 'ball', color: '#be123c' },
  // Team members.
  { id: 'vuphan', label: 'Vu Phan', badge: 'VU', effect: 'skill', color: '#0891b2' },
  { id: 'vuongpham', label: 'Vuong Pham', badge: 'VG', effect: 'rocket', color: '#65a30d' },
  { id: 'dacbui', label: 'Dac Bui', badge: 'DB', effect: 'ball', color: '#b45309' },
  { id: 'tranhung', label: 'Tran Hung', badge: 'TRH', effect: 'rocket', color: '#4338ca' },
  { id: 'thudoan', label: 'Thu Doan', badge: 'TD', effect: 'skill', color: '#db2777' },
  { id: 'cuongvu', label: 'Cuong Vu', badge: 'CV', effect: 'ball', color: '#0d9488' },
  { id: 'thuthu', label: 'Thu Thu', badge: 'TT', effect: 'skill', color: '#c026d3' },
  { id: 'trananhtin', label: 'Tran Anh Tin', badge: 'TAT', effect: 'skill', color: '#0c4a6e' },
  // Anime and manga.
  { id: 'goku', label: 'Goku', badge: 'GK', effect: 'ball', color: '#d4570b' },
  { id: 'luffy', label: 'Luffy', badge: 'LF', effect: 'skill', color: '#ef4444' },
  { id: 'conan', label: 'Conan', badge: 'CN', effect: 'ball', color: '#3b82f6' },
  { id: 'shinchan', label: 'Shin-chan', badge: 'SC', effect: 'ball', color: '#d97706' },
  { id: 'tanjiro', label: 'Tanjiro', badge: 'TJ', effect: 'skill', color: '#15803d' },
  { id: 'gojo', label: 'Gojo', badge: 'GJ', effect: 'skill', color: '#0284c7' },
  // Games and cartoons.
  { id: 'pikachu', label: 'Pikachu', badge: 'PK', effect: 'skill', color: '#c79a00' },
  { id: 'elsa', label: 'Elsa', badge: 'EL', effect: 'skill', color: '#0369a1' },
  // Heroes and villains.
  { id: 'hulk', label: 'Hulk', badge: 'HK', effect: 'rocket', color: '#16a34a' },
  { id: 'blackpanther', label: 'Black Panther', badge: 'BP', effect: 'skill', color: '#581c87' },
  { id: 'joker', label: 'Joker', badge: 'JK', effect: 'ball', color: '#a21caf' },
  { id: 'deadpool', label: 'Deadpool', badge: 'DP', effect: 'rocket', color: '#991b1b' },
  // Vietnamese folk and legend.
  { id: 'thanhgiong', label: 'Thánh Gióng', badge: 'TG', effect: 'rocket', color: '#92400e' },
  { id: 'wukong', label: 'Tôn Ngộ Không', badge: 'NK', effect: 'skill', color: '#ca8a04' },
  { id: 'horse', label: 'Ngựa', badge: 'NG', effect: 'ball', color: '#c08457' },
]
