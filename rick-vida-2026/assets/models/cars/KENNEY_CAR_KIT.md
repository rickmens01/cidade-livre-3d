# Kenney Car Kit assets

Five GLB models from Kenney's **Car Kit 3.1**, downloaded from the official asset page: https://kenney.nl/assets/car-kit

**License:** CC0 1.0 Universal. The original `License.txt` from the pack is included beside these files. Kenney states that use/credit is unrestricted and attribution is appreciated but not required. Official CC0 deed: https://creativecommons.org/publicdomain/zero/1.0/

| In-game file | Original pack file | Size |
|---|---|---:|
| `vermillion_f40.glb` | `race.glb` | 167,272 bytes |
| `stuttgart_911.glb` | `sedan-sports.glb` | 177,676 bytes |
| `metro_hatch.glb` | `hatchback-sports.glb` | 197,804 bytes |
| `monarch_suv.glb` | `suv-luxury.glb` | 175,908 bytes |
| `vcpd_interceptor.glb` | `police.glb` | 195,336 bytes |

The five GLBs all reference the same `Textures/colormap.png`; that shared 512×512 texture (12,371 bytes) is included at the relative path expected by GLTFLoader. The existing local loader selects the GLBs by archetype filename. No code path or fallback was changed; missing/failed models still resolve to the existing procedural fallback. Models are fetched only when their corresponding archetype is selected.

Source credit: Kenney — https://kenney.nl
