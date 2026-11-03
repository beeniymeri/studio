# Old templates vs PROFIN catalogue

**Method.** The 8,150 old template files (3,610 standard and 4,540 handleless) were grouped into **195 designs**. A design is the unit type, the front layout and the options, with sizes and colours removed. For each design, the template closest to 600 mm wide was taken as the example. PROFIN rebuilt that example at the same outer size, with the same board thicknesses, bottom and top construction, shelves, dividers, legs and door gaps. PROFIN tried each template of a matching type, and also rebuilt it with the old front layout typed in. The part lists were then compared group by group: sides, bottom, top and rails, back, shelves, dividers, fronts, drawer boxes, glass, frames, corner panels and end panels. Sizes within 2.5 mm count as the same.

The comparison leaves out two kinds of part. The kickboard is one: PROFIN cuts it, while the old suite listed only the legs. The other is the aluminium handleless profiles and the drawer runners, which the old handleless files listed as parts and PROFIN lists as hardware.

The full per-design table is in `catalogue-comparison.csv`. The scripts are in `../tools/catalogue-compare/`.

## Result

The table below is the first run, with PROFIN's default channel profile. After the **Full channel 57.6 / 70.2** profile was added (item 1 below), the comparison was run again with that profile for the handleless designs (`PROFILE=GP-FULL node compare.mjs`). That run gives **85 designs and 4,759 old files identical**, against 66 and 2,751 in the first run. 16 handleless designs (1,946 files) still differ, only because PROFIN sets the top and rails back 24.5 mm behind the channel; the old files let them overlap the profile. `catalogue-comparison.csv` holds the second run.


| Result | Designs | Old template files |
|---|---:|---:|
| Same parts and sizes | 66 | 2,751 |
| Handleless channel geometry differs | 37 | 4,102 |
| Glass-frame doors: frame width differs | 27 | 487 |
| Corner units: built differently | 29 | 155 |
| Oven, microwave and fridge housings: supports differ | 16 | 94 |
| Drawer boxes: box height and length rule differs | 7 | 67 |
| Other small differences (island back, wardrobe door split, lift-up wall units) | 11 | 486 |
| Old files with no parts (reference models only) | 2 | 8 |

Nothing was found that PROFIN cannot build at all. Every difference is either a construction rule that PROFIN does differently, or a default setting.

## Classic series (catalogue entries for missing designs)

17 designs could be built in PROFIN with the old front layout but had no catalogue entry. They are now the **Classic series** category, with 132 entries, one for every old size. The handleless colour variants share one entry per size. The 17 designs are:
- 5-drawer base units;
- 600 mm island units;
- tall units with glass doors (1800 to 2200 high);
- glass-door base and display units;
- the handleless versions of these.

`tools/catalogue-compare/classic.mjs` generates the series and checks each entry part by part against its old template. None differ in part count. 13 are identical. The rest differ only by the PROFIN rules listed below:
- glass panes 4 mm larger (an 8 mm rebate instead of 6);
- the wooden drawer box rule (item 3);
- island backs and end panels (item 7);
- the top set back behind the handleless channel.

The glass frames are 40 mm, as in the old templates. The handleless tall glass units follow each old series: TF has no channel on the glass doors, and TL has a 30 mm vertical channel.

With the series, **137 of 195 designs (7,201 of 8,150 old files, 88 %) have a ready-made catalogue entry with the same parts.** The other 58 designs are the corner, appliance-tower, divider-wardrobe and glass-top wall-unit families below.

## Differences that need your decision

1. **Handleless channel: how much shorter the front is** (37 designs, 4,102 old files) — **done:** the new channel profile **Full channel 57.6 / 70.2 (front under the profile)** gives the old front sizes exactly. It has a top channel on wall units (Channels & fittings ▸ Top channel on this wall unit), a 30 mm vertical channel on tall units, and no top channel when the vertical channel is on. It is the **default for new handleless units**: new units, the handleless catalogue series, handleless corners, the kitchen wizard, the Quick swap chip (first step) and old-project import. Units already saved in a project keep their own profile.
   - **Old:** the front stops below the whole profile, 57.6 mm under the top of the unit and 70.2 mm at a mid channel. A 720 mm base door is 658.4 mm tall.
   - **PROFIN:** the front is shortened only by the finger gap (about 30 mm) and overlaps the profile, so the same door is 686 mm tall.
   - **Wall units:** PROFIN wall units have no channel at all, while the old handleless wall units did.
   - **Tall handleless units:** PROFIN sets the top back 24 mm for the channel; the old suite didn't.
   - **Possible fix:** a PROFIN channel option that keeps the old geometry, and a channel for wall units.
2. **Appliance supports in towers** (16 designs)
   - **Old:** a microwave or oven niche rests on two half-depth boards (564×300), which leaves room behind the appliance for ventilation.
   - **PROFIN:** it uses full-depth fixed shelves (564×560), and its default door heights differ (an upper door of 800 mm and a lower one of 910, against 615 and 1,095).
3. **Drawer boxes** (7 designs, wooden boxes only)
   - **Old:** every box has 120 mm sides and is the unit depth minus 50 mm long (510 mm in a 560 mm unit).
   - **PROFIN:** the side height follows the drawer front (90–220 mm), and the box is the depth minus 15 mm long (545 mm).
4. **Glass-frame doors** (27 designs)
   - **Old:** the frames are cut board, 40 mm wide.
   - **PROFIN:** the default frame is 60 mm. The width is a setting, so only the default would change.
5. **Blind corners**
   - **Old:** the blind panel (380 mm) and the corner post (70 mm) are carcass parts fitted inside, 684 mm tall.
   - **PROFIN:** they are front-height panels, 716 mm tall. PROFIN also uses two posts and adds a runner support panel and a fixed shelf.
6. **Other corner units** (L-corners with two doors at 90°, folding L-corners, link corners, wall corners). PROFIN sizes these by their arm lengths, not by width and depth, so the automatic comparison could not line them up. **They need a manual check, one family at a time.**
7. **Island back**
   - **Old:** a 4 mm back with 18 mm end panels.
   - **PROFIN:** an 18 mm finished back panel.

## No action needed

- `WR-07` (bedroom master) and the kitchen vitrine reference: the old files hold no parts, only a SketchUp model reference.
- Wardrobes with several doors on one width, lift-up wall units, and drawer-plus-door islands: they differ only in default door split or shelf position, which are settings in PROFIN.
