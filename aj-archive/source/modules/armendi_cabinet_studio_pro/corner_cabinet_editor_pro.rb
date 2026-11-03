# encoding: UTF-8
require 'sketchup.rb'
require 'json'

module ArmendiCabinetStudioPro
  module CornerCabinetEditorPro
    extend self

    VERSION='5.6.113'.freeze
    DICT='AJ_CORNER_EDITOR_PRO'.freeze
    FAMILIES=[
      {'id'=>'CORNER-BLIND-900-L','name'=>'Kënd i verbër — majtas (legacy)','kind'=>'blind','side'=>'left','source'=>'catalog'},
      {'id'=>'CORNER-BLIND-900-R','name'=>'Kënd i verbër — djathtas (legacy)','kind'=>'blind','side'=>'right','source'=>'catalog'},
      {'id'=>'CORNER-BLIND-PRO-900-L-1D','name'=>'BLIND PRO 900 — MAJTAS — 1 derë','kind'=>'blind','side'=>'left','source'=>'catalog','layout'=>'1d'},
      {'id'=>'CORNER-BLIND-PRO-900-R-1D','name'=>'BLIND PRO 900 — DJATHTAS — 1 derë','kind'=>'blind','side'=>'right','source'=>'catalog','layout'=>'1d'},
      {'id'=>'CORNER-BLIND-PRO-900-L-1DR1D','name'=>'BLIND PRO 900 — MAJTAS — 1 sirtar + derë','kind'=>'blind','side'=>'left','source'=>'catalog','layout'=>'1dr1d'},
      {'id'=>'CORNER-BLIND-PRO-900-R-1DR1D','name'=>'BLIND PRO 900 — DJATHTAS — 1 sirtar + derë','kind'=>'blind','side'=>'right','source'=>'catalog','layout'=>'1dr1d'},
      {'id'=>'CORNER-BLIND-PRO-900-L-2DR1D','name'=>'BLIND PRO 900 — MAJTAS — 2 sirtarë + derë','kind'=>'blind','side'=>'left','source'=>'catalog','layout'=>'2dr1d'},
      {'id'=>'CORNER-BLIND-PRO-900-R-2DR1D','name'=>'BLIND PRO 900 — DJATHTAS — 2 sirtarë + derë','kind'=>'blind','side'=>'right','source'=>'catalog','layout'=>'2dr1d'},
      {'id'=>'CORNER-BLIND-PRO-900-L-3DR','name'=>'BLIND PRO 900 — MAJTAS — 3 sirtarë','kind'=>'blind','side'=>'left','source'=>'catalog','layout'=>'3dr'},
      {'id'=>'CORNER-BLIND-PRO-900-R-3DR','name'=>'BLIND PRO 900 — DJATHTAS — 3 sirtarë','kind'=>'blind','side'=>'right','source'=>'catalog','layout'=>'3dr'},
      {'id'=>'G25-CORNER-BLIND-PRO-900-L-1D-ANTH','name'=>'GOLA BLIND PRO — MAJTAS — 1 derë','kind'=>'blind','side'=>'left','source'=>'gola','layout'=>'1d'},
      {'id'=>'G25-CORNER-BLIND-PRO-900-R-1D-BLACK','name'=>'GOLA BLIND PRO — DJATHTAS — 1 derë','kind'=>'blind','side'=>'right','source'=>'gola','layout'=>'1d'},
      {'id'=>'G25-CORNER-BLIND-PRO-900-L-1DR1D-ANTH','name'=>'GOLA BLIND PRO — MAJTAS — 1 sirtar + derë','kind'=>'blind','side'=>'left','source'=>'gola','layout'=>'1dr1d'},
      {'id'=>'G25-CORNER-BLIND-PRO-900-R-1DR1D-BLACK','name'=>'GOLA BLIND PRO — DJATHTAS — 1 sirtar + derë','kind'=>'blind','side'=>'right','source'=>'gola','layout'=>'1dr1d'},
      {'id'=>'G25-CORNER-BLIND-PRO-900-L-2DR1D-ANTH','name'=>'GOLA BLIND PRO — MAJTAS — 2 sirtarë + derë','kind'=>'blind','side'=>'left','source'=>'gola','layout'=>'2dr1d'},
      {'id'=>'G25-CORNER-BLIND-PRO-900-R-2DR1D-BLACK','name'=>'GOLA BLIND PRO — DJATHTAS — 2 sirtarë + derë','kind'=>'blind','side'=>'right','source'=>'gola','layout'=>'2dr1d'},
      {'id'=>'G25-CORNER-BLIND-PRO-900-L-3DR-ANTH','name'=>'GOLA BLIND PRO — MAJTAS — 3 sirtarë','kind'=>'blind','side'=>'left','source'=>'gola','layout'=>'3dr'},
      {'id'=>'G25-CORNER-BLIND-PRO-900-R-3DR-BLACK','name'=>'GOLA BLIND PRO — DJATHTAS — 3 sirtarë','kind'=>'blind','side'=>'right','source'=>'gola','layout'=>'3dr'},
      {'id'=>'CORNER-FAME-805-L','name'=>'Kënd L 805 × 805 — majtas','kind'=>'l','side'=>'left','source'=>'catalog'},
      {'id'=>'CORNER-FAME-805-R','name'=>'Kënd L 805 × 805 — djathtas','kind'=>'l','side'=>'right','source'=>'catalog'},
      {'id'=>'CORNER-RLINE-756-L','name'=>'Kënd L palosës 756 × 756 — majtas','kind'=>'fold','side'=>'left','source'=>'catalog'},
      {'id'=>'CORNER-RLINE-756-R','name'=>'Kënd L palosës 756 × 756 — djathtas','kind'=>'fold','side'=>'right','source'=>'catalog'},
      {'id'=>'CORNER-LINK-800-L-1D','name'=>'LINK 800 — MAJTAS — 1 derë','kind'=>'blind','side'=>'left','source'=>'catalog','layout'=>'1d' },
      {'id'=>'G25-CORNER-LINK-800-L-1D-ANTH','name'=>'GOLA LINK 800 — MAJTAS — 1 derë','kind'=>'blind','side'=>'left','source'=>'gola','layout'=>'1d' },
      {'id'=>'CORNER-LINK-800-L-1DR1D','name'=>'LINK 800 — MAJTAS — 1 sirtar + derë','kind'=>'blind','side'=>'left','source'=>'catalog','layout'=>'1dr1d' },
      {'id'=>'G25-CORNER-LINK-800-L-1DR1D-ANTH','name'=>'GOLA LINK 800 — MAJTAS — 1 sirtar + derë','kind'=>'blind','side'=>'left','source'=>'gola','layout'=>'1dr1d' },
      {'id'=>'CORNER-LINK-800-L-2DR1D','name'=>'LINK 800 — MAJTAS — 2 sirtarë + derë','kind'=>'blind','side'=>'left','source'=>'catalog','layout'=>'2dr1d' },
      {'id'=>'G25-CORNER-LINK-800-L-2DR1D-ANTH','name'=>'GOLA LINK 800 — MAJTAS — 2 sirtarë + derë','kind'=>'blind','side'=>'left','source'=>'gola','layout'=>'2dr1d' },
      {'id'=>'CORNER-LINK-800-L-3DR','name'=>'LINK 800 — MAJTAS — 3 sirtarë','kind'=>'blind','side'=>'left','source'=>'catalog','layout'=>'3dr' },
      {'id'=>'G25-CORNER-LINK-800-L-3DR-ANTH','name'=>'GOLA LINK 800 — MAJTAS — 3 sirtarë','kind'=>'blind','side'=>'left','source'=>'gola','layout'=>'3dr' },
      {'id'=>'CORNER-LINK-800-R-1D','name'=>'LINK 800 — DJATHTAS — 1 derë','kind'=>'blind','side'=>'right','source'=>'catalog','layout'=>'1d' },
      {'id'=>'G25-CORNER-LINK-800-R-1D-ANTH','name'=>'GOLA LINK 800 — DJATHTAS — 1 derë','kind'=>'blind','side'=>'right','source'=>'gola','layout'=>'1d' },
      {'id'=>'CORNER-LINK-800-R-1DR1D','name'=>'LINK 800 — DJATHTAS — 1 sirtar + derë','kind'=>'blind','side'=>'right','source'=>'catalog','layout'=>'1dr1d' },
      {'id'=>'G25-CORNER-LINK-800-R-1DR1D-ANTH','name'=>'GOLA LINK 800 — DJATHTAS — 1 sirtar + derë','kind'=>'blind','side'=>'right','source'=>'gola','layout'=>'1dr1d' },
      {'id'=>'CORNER-LINK-800-R-2DR1D','name'=>'LINK 800 — DJATHTAS — 2 sirtarë + derë','kind'=>'blind','side'=>'right','source'=>'catalog','layout'=>'2dr1d' },
      {'id'=>'G25-CORNER-LINK-800-R-2DR1D-ANTH','name'=>'GOLA LINK 800 — DJATHTAS — 2 sirtarë + derë','kind'=>'blind','side'=>'right','source'=>'gola','layout'=>'2dr1d' },
      {'id'=>'CORNER-LINK-800-R-3DR','name'=>'LINK 800 — DJATHTAS — 3 sirtarë','kind'=>'blind','side'=>'right','source'=>'catalog','layout'=>'3dr' },
      {'id'=>'G25-CORNER-LINK-800-R-3DR-ANTH','name'=>'GOLA LINK 800 — DJATHTAS — 3 sirtarë','kind'=>'blind','side'=>'right','source'=>'gola','layout'=>'3dr' },
      {'id'=>'CORNER-LINK-900-L-1D','name'=>'LINK 900 — MAJTAS — 1 derë','kind'=>'blind','side'=>'left','source'=>'catalog','layout'=>'1d' },
      {'id'=>'G25-CORNER-LINK-900-L-1D-ANTH','name'=>'GOLA LINK 900 — MAJTAS — 1 derë','kind'=>'blind','side'=>'left','source'=>'gola','layout'=>'1d' },
      {'id'=>'CORNER-LINK-900-L-1DR1D','name'=>'LINK 900 — MAJTAS — 1 sirtar + derë','kind'=>'blind','side'=>'left','source'=>'catalog','layout'=>'1dr1d' },
      {'id'=>'G25-CORNER-LINK-900-L-1DR1D-ANTH','name'=>'GOLA LINK 900 — MAJTAS — 1 sirtar + derë','kind'=>'blind','side'=>'left','source'=>'gola','layout'=>'1dr1d' },
      {'id'=>'CORNER-LINK-900-L-2DR1D','name'=>'LINK 900 — MAJTAS — 2 sirtarë + derë','kind'=>'blind','side'=>'left','source'=>'catalog','layout'=>'2dr1d' },
      {'id'=>'G25-CORNER-LINK-900-L-2DR1D-ANTH','name'=>'GOLA LINK 900 — MAJTAS — 2 sirtarë + derë','kind'=>'blind','side'=>'left','source'=>'gola','layout'=>'2dr1d' },
      {'id'=>'CORNER-LINK-900-L-3DR','name'=>'LINK 900 — MAJTAS — 3 sirtarë','kind'=>'blind','side'=>'left','source'=>'catalog','layout'=>'3dr' },
      {'id'=>'G25-CORNER-LINK-900-L-3DR-ANTH','name'=>'GOLA LINK 900 — MAJTAS — 3 sirtarë','kind'=>'blind','side'=>'left','source'=>'gola','layout'=>'3dr' },
      {'id'=>'CORNER-LINK-900-R-1D','name'=>'LINK 900 — DJATHTAS — 1 derë','kind'=>'blind','side'=>'right','source'=>'catalog','layout'=>'1d' },
      {'id'=>'G25-CORNER-LINK-900-R-1D-ANTH','name'=>'GOLA LINK 900 — DJATHTAS — 1 derë','kind'=>'blind','side'=>'right','source'=>'gola','layout'=>'1d' },
      {'id'=>'CORNER-LINK-900-R-1DR1D','name'=>'LINK 900 — DJATHTAS — 1 sirtar + derë','kind'=>'blind','side'=>'right','source'=>'catalog','layout'=>'1dr1d' },
      {'id'=>'G25-CORNER-LINK-900-R-1DR1D-ANTH','name'=>'GOLA LINK 900 — DJATHTAS — 1 sirtar + derë','kind'=>'blind','side'=>'right','source'=>'gola','layout'=>'1dr1d' },
      {'id'=>'CORNER-LINK-900-R-2DR1D','name'=>'LINK 900 — DJATHTAS — 2 sirtarë + derë','kind'=>'blind','side'=>'right','source'=>'catalog','layout'=>'2dr1d' },
      {'id'=>'G25-CORNER-LINK-900-R-2DR1D-ANTH','name'=>'GOLA LINK 900 — DJATHTAS — 2 sirtarë + derë','kind'=>'blind','side'=>'right','source'=>'gola','layout'=>'2dr1d' },
      {'id'=>'CORNER-LINK-900-R-3DR','name'=>'LINK 900 — DJATHTAS — 3 sirtarë','kind'=>'blind','side'=>'right','source'=>'catalog','layout'=>'3dr' },
      {'id'=>'G25-CORNER-LINK-900-R-3DR-ANTH','name'=>'GOLA LINK 900 — DJATHTAS — 3 sirtarë','kind'=>'blind','side'=>'right','source'=>'gola','layout'=>'3dr' },
      {'id'=>'CORNER-LINK-1000-L-1D','name'=>'LINK 1000 — MAJTAS — 1 derë','kind'=>'blind','side'=>'left','source'=>'catalog','layout'=>'1d' },
      {'id'=>'G25-CORNER-LINK-1000-L-1D-ANTH','name'=>'GOLA LINK 1000 — MAJTAS — 1 derë','kind'=>'blind','side'=>'left','source'=>'gola','layout'=>'1d' },
      {'id'=>'CORNER-LINK-1000-L-1DR1D','name'=>'LINK 1000 — MAJTAS — 1 sirtar + derë','kind'=>'blind','side'=>'left','source'=>'catalog','layout'=>'1dr1d' },
      {'id'=>'G25-CORNER-LINK-1000-L-1DR1D-ANTH','name'=>'GOLA LINK 1000 — MAJTAS — 1 sirtar + derë','kind'=>'blind','side'=>'left','source'=>'gola','layout'=>'1dr1d' },
      {'id'=>'CORNER-LINK-1000-L-2DR1D','name'=>'LINK 1000 — MAJTAS — 2 sirtarë + derë','kind'=>'blind','side'=>'left','source'=>'catalog','layout'=>'2dr1d' },
      {'id'=>'G25-CORNER-LINK-1000-L-2DR1D-ANTH','name'=>'GOLA LINK 1000 — MAJTAS — 2 sirtarë + derë','kind'=>'blind','side'=>'left','source'=>'gola','layout'=>'2dr1d' },
      {'id'=>'CORNER-LINK-1000-L-3DR','name'=>'LINK 1000 — MAJTAS — 3 sirtarë','kind'=>'blind','side'=>'left','source'=>'catalog','layout'=>'3dr' },
      {'id'=>'G25-CORNER-LINK-1000-L-3DR-ANTH','name'=>'GOLA LINK 1000 — MAJTAS — 3 sirtarë','kind'=>'blind','side'=>'left','source'=>'gola','layout'=>'3dr' },
      {'id'=>'CORNER-LINK-1000-R-1D','name'=>'LINK 1000 — DJATHTAS — 1 derë','kind'=>'blind','side'=>'right','source'=>'catalog','layout'=>'1d' },
      {'id'=>'G25-CORNER-LINK-1000-R-1D-ANTH','name'=>'GOLA LINK 1000 — DJATHTAS — 1 derë','kind'=>'blind','side'=>'right','source'=>'gola','layout'=>'1d' },
      {'id'=>'CORNER-LINK-1000-R-1DR1D','name'=>'LINK 1000 — DJATHTAS — 1 sirtar + derë','kind'=>'blind','side'=>'right','source'=>'catalog','layout'=>'1dr1d' },
      {'id'=>'G25-CORNER-LINK-1000-R-1DR1D-ANTH','name'=>'GOLA LINK 1000 — DJATHTAS — 1 sirtar + derë','kind'=>'blind','side'=>'right','source'=>'gola','layout'=>'1dr1d' },
      {'id'=>'CORNER-LINK-1000-R-2DR1D','name'=>'LINK 1000 — DJATHTAS — 2 sirtarë + derë','kind'=>'blind','side'=>'right','source'=>'catalog','layout'=>'2dr1d' },
      {'id'=>'G25-CORNER-LINK-1000-R-2DR1D-ANTH','name'=>'GOLA LINK 1000 — DJATHTAS — 2 sirtarë + derë','kind'=>'blind','side'=>'right','source'=>'gola','layout'=>'2dr1d' },
      {'id'=>'CORNER-LINK-1000-R-3DR','name'=>'LINK 1000 — DJATHTAS — 3 sirtarë','kind'=>'blind','side'=>'right','source'=>'catalog','layout'=>'3dr' },
      {'id'=>'G25-CORNER-LINK-1000-R-3DR-ANTH','name'=>'GOLA LINK 1000 — DJATHTAS — 3 sirtarë','kind'=>'blind','side'=>'right','source'=>'gola','layout'=>'3dr' },
      {'id'=>'CORNER-LINK-1100-L-1D','name'=>'LINK 1100 — MAJTAS — 1 derë','kind'=>'blind','side'=>'left','source'=>'catalog','layout'=>'1d' },
      {'id'=>'G25-CORNER-LINK-1100-L-1D-ANTH','name'=>'GOLA LINK 1100 — MAJTAS — 1 derë','kind'=>'blind','side'=>'left','source'=>'gola','layout'=>'1d' },
      {'id'=>'CORNER-LINK-1100-L-1DR1D','name'=>'LINK 1100 — MAJTAS — 1 sirtar + derë','kind'=>'blind','side'=>'left','source'=>'catalog','layout'=>'1dr1d' },
      {'id'=>'G25-CORNER-LINK-1100-L-1DR1D-ANTH','name'=>'GOLA LINK 1100 — MAJTAS — 1 sirtar + derë','kind'=>'blind','side'=>'left','source'=>'gola','layout'=>'1dr1d' },
      {'id'=>'CORNER-LINK-1100-L-2DR1D','name'=>'LINK 1100 — MAJTAS — 2 sirtarë + derë','kind'=>'blind','side'=>'left','source'=>'catalog','layout'=>'2dr1d' },
      {'id'=>'G25-CORNER-LINK-1100-L-2DR1D-ANTH','name'=>'GOLA LINK 1100 — MAJTAS — 2 sirtarë + derë','kind'=>'blind','side'=>'left','source'=>'gola','layout'=>'2dr1d' },
      {'id'=>'CORNER-LINK-1100-L-3DR','name'=>'LINK 1100 — MAJTAS — 3 sirtarë','kind'=>'blind','side'=>'left','source'=>'catalog','layout'=>'3dr' },
      {'id'=>'G25-CORNER-LINK-1100-L-3DR-ANTH','name'=>'GOLA LINK 1100 — MAJTAS — 3 sirtarë','kind'=>'blind','side'=>'left','source'=>'gola','layout'=>'3dr' },
      {'id'=>'CORNER-LINK-1100-R-1D','name'=>'LINK 1100 — DJATHTAS — 1 derë','kind'=>'blind','side'=>'right','source'=>'catalog','layout'=>'1d' },
      {'id'=>'G25-CORNER-LINK-1100-R-1D-ANTH','name'=>'GOLA LINK 1100 — DJATHTAS — 1 derë','kind'=>'blind','side'=>'right','source'=>'gola','layout'=>'1d' },
      {'id'=>'CORNER-LINK-1100-R-1DR1D','name'=>'LINK 1100 — DJATHTAS — 1 sirtar + derë','kind'=>'blind','side'=>'right','source'=>'catalog','layout'=>'1dr1d' },
      {'id'=>'G25-CORNER-LINK-1100-R-1DR1D-ANTH','name'=>'GOLA LINK 1100 — DJATHTAS — 1 sirtar + derë','kind'=>'blind','side'=>'right','source'=>'gola','layout'=>'1dr1d' },
      {'id'=>'CORNER-LINK-1100-R-2DR1D','name'=>'LINK 1100 — DJATHTAS — 2 sirtarë + derë','kind'=>'blind','side'=>'right','source'=>'catalog','layout'=>'2dr1d' },
      {'id'=>'G25-CORNER-LINK-1100-R-2DR1D-ANTH','name'=>'GOLA LINK 1100 — DJATHTAS — 2 sirtarë + derë','kind'=>'blind','side'=>'right','source'=>'gola','layout'=>'2dr1d' },
      {'id'=>'CORNER-LINK-1100-R-3DR','name'=>'LINK 1100 — DJATHTAS — 3 sirtarë','kind'=>'blind','side'=>'right','source'=>'catalog','layout'=>'3dr' },
      {'id'=>'G25-CORNER-LINK-1100-R-3DR-ANTH','name'=>'GOLA LINK 1100 — DJATHTAS — 3 sirtarë','kind'=>'blind','side'=>'right','source'=>'gola','layout'=>'3dr' },
      {'id'=>'WALL-CORNER-L-600-L','name'=>'MURI L 600 × 600 — MAJTAS • krah 330','kind'=>'l','side'=>'left','source'=>'catalog','installation'=>'wall'},
      {'id'=>'WALL-CORNER-L-600-R','name'=>'MURI L 600 × 600 — DJATHTAS • krah 330','kind'=>'l','side'=>'right','source'=>'catalog','installation'=>'wall'},
      {'id'=>'WALL-CORNER-L-650-L','name'=>'MURI L 650 × 650 — MAJTAS • krah 330','kind'=>'l','side'=>'left','source'=>'catalog','installation'=>'wall'},
      {'id'=>'WALL-CORNER-L-650-R','name'=>'MURI L 650 × 650 — DJATHTAS • krah 330','kind'=>'l','side'=>'right','source'=>'catalog','installation'=>'wall'},
      {'id'=>'WALL-CORNER-L-700-L','name'=>'MURI L 700 × 700 — MAJTAS • krah 330','kind'=>'l','side'=>'left','source'=>'catalog','installation'=>'wall'},
      {'id'=>'WALL-CORNER-L-700-R','name'=>'MURI L 700 × 700 — DJATHTAS • krah 330','kind'=>'l','side'=>'right','source'=>'catalog','installation'=>'wall'},
      {'id'=>'WALL-CORNER-L-800-L','name'=>'MURI L 800 × 800 — MAJTAS • krah 330','kind'=>'l','side'=>'left','source'=>'catalog','installation'=>'wall'},
      {'id'=>'WALL-CORNER-L-800-R','name'=>'MURI L 800 × 800 — DJATHTAS • krah 330','kind'=>'l','side'=>'right','source'=>'catalog','installation'=>'wall'},
      {'id'=>'WALL-CORNER-FOLD-600-L','name'=>'MURI L PALOSËS 600 × 600 — MAJTAS','kind'=>'fold','side'=>'left','source'=>'catalog','installation'=>'wall'},
      {'id'=>'WALL-CORNER-FOLD-600-R','name'=>'MURI L PALOSËS 600 × 600 — DJATHTAS','kind'=>'fold','side'=>'right','source'=>'catalog','installation'=>'wall'},
      {'id'=>'WALL-CORNER-FOLD-650-L','name'=>'MURI L PALOSËS 650 × 650 — MAJTAS','kind'=>'fold','side'=>'left','source'=>'catalog','installation'=>'wall'},
      {'id'=>'WALL-CORNER-FOLD-650-R','name'=>'MURI L PALOSËS 650 × 650 — DJATHTAS','kind'=>'fold','side'=>'right','source'=>'catalog','installation'=>'wall'},
      {'id'=>'WALL-CORNER-FOLD-700-L','name'=>'MURI L PALOSËS 700 × 700 — MAJTAS','kind'=>'fold','side'=>'left','source'=>'catalog','installation'=>'wall'},
      {'id'=>'WALL-CORNER-FOLD-700-R','name'=>'MURI L PALOSËS 700 × 700 — DJATHTAS','kind'=>'fold','side'=>'right','source'=>'catalog','installation'=>'wall'},
      {'id'=>'WALL-CORNER-FOLD-800-L','name'=>'MURI L PALOSËS 800 × 800 — MAJTAS','kind'=>'fold','side'=>'left','source'=>'catalog','installation'=>'wall'},
      {'id'=>'WALL-CORNER-FOLD-800-R','name'=>'MURI L PALOSËS 800 × 800 — DJATHTAS','kind'=>'fold','side'=>'right','source'=>'catalog','installation'=>'wall'},
      {'id'=>'WALL-CORNER-BLIND-800-L','name'=>'MURI BLIND 800 — MAJTAS','kind'=>'blind','side'=>'left','source'=>'catalog','installation'=>'wall'},
      {'id'=>'WALL-CORNER-BLIND-800-R','name'=>'MURI BLIND 800 — DJATHTAS','kind'=>'blind','side'=>'right','source'=>'catalog','installation'=>'wall'},
      {'id'=>'WALL-CORNER-BLIND-900-L','name'=>'MURI BLIND 900 — MAJTAS','kind'=>'blind','side'=>'left','source'=>'catalog','installation'=>'wall'},
      {'id'=>'WALL-CORNER-BLIND-900-R','name'=>'MURI BLIND 900 — DJATHTAS','kind'=>'blind','side'=>'right','source'=>'catalog','installation'=>'wall'},
      {'id'=>'UNDER-STAIRS-SLOPE-L','name'=>'Nën shkall — pjerrësi, e lartë MAJTAS','kind'=>'under_stairs_slope','side'=>'left'},
      {'id'=>'UNDER-STAIRS-SLOPE-R','name'=>'Nën shkall — pjerrësi, e lartë DJATHTAS','kind'=>'under_stairs_slope','side'=>'right'},
      {'id'=>'UNDER-STAIRS-STEP-L','name'=>'Nën shkall — me shkallë, e lartë MAJTAS','kind'=>'under_stairs_step','side'=>'left'},
      {'id'=>'UNDER-STAIRS-STEP-R','name'=>'Nën shkall — me shkallë, e lartë DJATHTAS','kind'=>'under_stairs_step','side'=>'right'}
    ].freeze
    HARDWARE=[
      {'id'=>'none','name'=>'Pa mekanizëm — rafte standarde','note'=>'Konstrukti i korpusit vetëm.'},
      {'id'=>'lemans45','name'=>'LeMans II — front 450','min_width'=>820,'front'=>450,'note'=>'Blind corner pull-out; dimensionet varen nga konfigurimi final.'},
      {'id'=>'lemans50','name'=>'LeMans II — front 500','min_width'=>920,'front'=>500,'note'=>'Blind corner pull-out; kontrollo setin e saktë të prodhuesit.'},
      {'id'=>'lemans60','name'=>'LeMans II — front 600','min_width'=>965,'front'=>600,'note'=>'Blind corner pull-out.'},
      {'id'=>'carousel800','name'=>'Carousel 3/4 — 800 × 800 / Ø700','min_width'=>800,'front'=>0,'note'=>'Hettich/Kesseböhmer 3/4 carousel family.'},
      {'id'=>'carousel900','name'=>'Carousel 3/4 — 900 × 900 / Ø820','min_width'=>900,'front'=>0,'note'=>'Hettich/Kesseböhmer 3/4 carousel family.'},
      {'id'=>'revo800','name'=>'Revo 90° — 800 × 800','min_width'=>800,'front'=>0,'note'=>'Folding-door corner carousel family.'},
      {'id'=>'revo900','name'=>'Revo 90° — 900 × 900','min_width'=>900,'front'=>0,'note'=>'Folding-door corner carousel family.'},
      {'id'=>'space_corner','name'=>'Blum SPACE CORNER — 900–1200','min_width'=>900,'front'=>0,'note'=>'Full-extension corner drawers; recommended cabinet width range 900–1200 mm.'},
      {'id'=>'half_carousel900','name'=>'Half carousel — korpus 900','min_width'=>900,'front'=>0,'note'=>'Gjysmë-karusel për blind corner; verifiko diametrin/setin final.'},
      {'id'=>'half_carousel1000','name'=>'Half carousel — korpus 1000','min_width'=>1000,'front'=>0,'note'=>'Gjysmë-karusel për blind corner; verifiko diametrin/setin final.'},
      {'id'=>'orta450','name'=>'Hettich Orta — front 400–600','min_width'=>0,'front'=>450,'note'=>'Pull-out corner fitting; preset dimensionimi, montimi final sipas artikullit.'},
      {'id'=>'moving_corner500','name'=>'Hettich Moving Corner — front 450–600','min_width'=>0,'front'=>500,'note'=>'Pull-out corner fitting; preset dimensionimi, montimi final sipas artikullit.'},
      {'id'=>'salso500','name'=>'Hettich Salso — front 450–600','min_width'=>0,'front'=>500,'note'=>'Corner fitting; preset dimensionimi, montimi final sipas artikullit.'}
    ].freeze

    def aj;::AJCabinetProductionSystem;end
    def pid(e);e.respond_to?(:persistent_id) ? e.persistent_id : e.entityID;rescue;nil;end
    def find_target(id=nil)
      m=Sketchup.active_model
      if id.to_i>0 && m.respond_to?(:find_entity_by_persistent_id)
        x=m.find_entity_by_persistent_id(id.to_i) rescue nil; return x if x.is_a?(Sketchup::ComponentInstance)&&x.valid?
      end
      x=ArmendiCabinetStudioPro.selected_cabinet rescue nil; return x if x.is_a?(Sketchup::ComponentInstance)&&x.valid?;nil
    end
    def corner_definition?(d)
      return false unless d
      t=[d.name,d.get_attribute(aj::DICT,'code',''),d.get_attribute(aj::DICT,'name',''),d.get_attribute(aj::DICT,'category',''),d.get_attribute(aj::DICT,'cabinet_type','')].join(' ').downcase
      !!(t =~ /(corner|k[eë]nd|under[- _]?stairs|n[eë]n shkall)/) || (d.get_attribute(DICT,'enabled',false) rescue false)
    rescue;false;end

    def quick_dims(inst)
      q=aj.quick_payload(inst);[q['width'].to_f,q['height'].to_f,q['depth'].to_f,q['panel_thickness_mm'].to_f]
    end

    def settings_for(d)
      JSON.parse(d.get_attribute(DICT,'settings_json','{}').to_s) rescue {}
    end

    def role_x_width_mm(definition, role)
      vals=(aj.part_entities_recursive(definition.entities) rescue []).select do |e|
        (e.get_attribute(aj::PART_DICT,'role','') rescue '').to_s==role.to_s
      end.map{|e|e.bounds.width.to_mm.abs rescue 0.0}.select{|v|v>0.1}
      vals.empty? ? 0.0 : vals.max
    rescue
      0.0
    end

    def stored_or_geometry_zone_width(definition, settings, setting_key, attr_key, role, fallback)
      sv=settings[setting_key].to_f
      return sv if sv>0.1
      av=definition.get_attribute(aj::DICT,attr_key,0).to_f rescue 0.0
      return av if av>0.1
      gv=role_x_width_mm(definition,role)
      return gv if gv>0.1
      fallback.to_f
    end

    def role_outer_gap_mm(definition, role, side, total_w, fallback=2.0)
      vals=(aj.part_entities_recursive(definition.entities) rescue []).select do |e|
        (e.get_attribute(aj::PART_DICT,'role','') rescue '').to_s==role.to_s
      end
      return fallback.to_f if vals.empty?
      if side.to_s=='right'
        gap=total_w.to_f-vals.map{|e|e.bounds.max.x.to_mm rescue total_w.to_f}.max.to_f
      else
        gap=vals.map{|e|e.bounds.min.x.to_mm rescue fallback.to_f}.min.to_f
      end
      [[gap,0.0].max,20.0].min
    rescue
      fallback.to_f
    end

    def payload(inst)
      w,h,dep,t=quick_dims(inst);d=inst.definition;s=settings_for(d);code=d.get_attribute(aj::DICT,'code','').to_s
      current=FAMILIES.find{|f|f['id']==code} || FAMILIES.first
      side=(current && current['side']).to_s
      post_w=stored_or_geometry_zone_width(d,s,'post_width','corner_post_width_mm','CornerPost',70.0)
      front_w=stored_or_geometry_zone_width(d,s,'front_width','corner_front_width_mm','Front',[w-post_w-50.0,50.0].max*0.5)
      blind_w=stored_or_geometry_zone_width(d,s,'blind_width','corner_blind_width_mm','CornerBlindPanel',[w-post_w-front_w,50.0].max)
      door_gap=(s.key?('door_post_gap') ? s['door_post_gap'].to_f : d.get_attribute(aj::DICT,'corner_door_post_gap_mm',4.0).to_f)
      door_gap=4.0 if door_gap<=0.0
      outer_gap=(s.key?('front_side_gap') ? s['front_side_gap'].to_f : d.get_attribute(aj::DICT,'corner_front_side_gap_mm',0.0).to_f)
      outer_gap=role_outer_gap_mm(d,'Front',side,w,2.0) if outer_gap<=0.0
      blind_locked=s.key?('blind_locked') ? truthy?(s['blind_locked']) : true
      installation_default=(current && current['installation'].to_s=='wall') ? 'wall' : 'base'
      second_post_enabled=s.key?('second_post_enabled') ? truthy?(s['second_post_enabled']) : false
      second_post_length=(s['second_post_length'].to_f>0 ? s['second_post_length'].to_f : post_w)
      second_post_thickness=(s['second_post_thickness'].to_f>0 ? s['second_post_thickness'].to_f : (t>0 ? t : 18.0))
      second_post_offset=s['second_post_offset'].to_f
      if current && current['kind'].to_s=='blind'
        expected=front_w+post_w+blind_w+door_gap+outer_gap
        if (expected-w).abs>1.0
          # W reale është autoriteti. BLIND mbetet statik; DERË mbyll vetëm diferencën.
          front_w=[w-post_w-blind_w-door_gap-outer_gap,50.0].max
        end
      end
      {'pid'=>pid(inst),'name'=>d.get_attribute(aj::DICT,'name',d.name).to_s,'code'=>code,'source'=>d.get_attribute(aj::DICT,'source','catalog').to_s,
       'is_corner'=>corner_definition?(d),'width'=>w,'height'=>h,'depth'=>dep,'panel'=>(t>0 ? t : 18),'family'=>(s['family'].to_s.empty? ? current['id'] : s['family'].to_s),
       'front_width'=>front_w,'blind_width'=>blind_w,'post_width'=>post_w,'door_post_gap'=>door_gap,'front_side_gap'=>outer_gap,'blind_locked'=>blind_locked,
       'blind_auto_width'=>(s.key?('blind_auto_width') ? !!s['blind_auto_width'] : true),'zone_total_auto'=>(s.key?('zone_total_auto') ? !!s['zone_total_auto'] : true),'blind_offset'=>s['blind_offset'].to_f,'blind_front_setback'=>s['blind_front_setback'].to_f,
       'second_post_enabled'=>second_post_enabled,'second_post_length'=>second_post_length,'second_post_thickness'=>second_post_thickness,'second_post_offset'=>second_post_offset,
       'return_enabled'=>(s.key?('return_enabled') ? !!s['return_enabled'] : false),'return_width'=>(s['return_width'].to_f>0 ? s['return_width'].to_f : 100.0),'return_height'=>(s['return_height'].to_f>0 ? s['return_height'].to_f : h),'return_thickness'=>(s['return_thickness'].to_f>0 ? s['return_thickness'].to_f : (t>0?t:18.0)),'return_offset'=>s['return_offset'].to_f,'return_angle'=>(s['return_angle'].to_f.abs>0.01 ? s['return_angle'].to_f : 90.0),
       'top_traverse_depth'=>(s['top_traverse_depth'].to_f>0 ? s['top_traverse_depth'].to_f : 100.0),
       'shelf_count'=>(s['shelf_count'].to_i>0 ? s['shelf_count'].to_i : 1),'shelf_depth'=>(s['shelf_depth'].to_f>0 ? s['shelf_depth'].to_f : [dep-10,100].max),
       'hardware'=>(s['hardware'].to_s.empty? ? 'none' : s['hardware'].to_s),'installation'=>(s['installation'].to_s.empty? ? installation_default : s['installation'].to_s),
       'low_height'=>(s['low_height'].to_f>0 ? s['low_height'].to_f : [[h*0.45,450].max,h-150].min),
       'step_count'=>(s['step_count'].to_i>0 ? s['step_count'].to_i : 4),'door_count'=>(s['door_count'].to_i>0 ? s['door_count'].to_i : 3),'front_gap'=>(s.key?('front_gap') ? s['front_gap'].to_f : 2.0),
       'families'=>FAMILIES,'hardware_options'=>HARDWARE,'custom_parts'=>Array(s['custom_parts'])}
    end

    def html_path;File.join(__dir__,'aj_cabinet','ui','corner_cabinet_editor_pro.html');end
    def show(inst=nil)
      inst||=find_target;raise 'Selekto një korpus. Editor Këndi mund ta konvertojë në familje industriale këndi.' unless inst&&inst.valid?
      @target_pid=pid(inst)
      if @dialog&&@dialog.visible?;@dialog.bring_to_front;push;return;end
      @dialog=UI::HtmlDialog.new(dialog_title:'ARMENDI — Corner Cabinet Editor PRO',preferences_key:'ArmendiCornerCabinetEditor_v5662',scrollable:true,resizable:true,width:1240,height:800,min_width:980,min_height:650,style:UI::HtmlDialog::STYLE_DIALOG)
      @dialog.set_file(html_path)
      @dialog.add_action_callback('cornerReady'){|_c,_|push}
      @dialog.add_action_callback('cornerApply') do |_c,raw|
        begin
          r=apply(JSON.parse(raw.to_s));@target_pid=r['pid'];r['bootstrap']=payload(find_target(@target_pid));@dialog.execute_script("window.CornerPro.result(#{JSON.generate(r)})")
        rescue=>e;@dialog.execute_script("window.CornerPro.error(#{JSON.generate(e.message)})") rescue nil;end
      end
      @dialog.add_action_callback('cornerDoorEditor') do |_c,_|
        i=find_target(@target_pid);ArmendiCabinetStudioPro::DoorEditorPro.show(i) if i&&defined?(ArmendiCabinetStudioPro::DoorEditorPro)
      end
      @dialog.add_action_callback('cornerDrawerEditor') do |_c,_|
        i=find_target(@target_pid)
        if i
          src=i.definition.get_attribute(aj::DICT,'source','catalog').to_s
          src=='gola' ? aj.show_gola_drawer_editor(i) : aj.show_standard_drawer_editor(i)
        end
      end
      @dialog.add_action_callback('cornerMaterialEditor') do |_c,_|
        i=find_target(@target_pid);aj.show_module_editor(i,'materials') if i
      end
      @dialog.add_action_callback('cornerResetGenerated') do |_c,_|
        begin
          i=find_target(@target_pid);n=remove_generated(i.definition);i.definition.set_attribute(DICT,'settings_json','{}');Sketchup.active_model.active_view.invalidate;r={'ok'=>true,'pid'=>pid(i),'message'=>"U hoqën #{n} pjesë shtesë të Corner Editor."};r['bootstrap']=payload(i);@dialog.execute_script("window.CornerPro.result(#{JSON.generate(r)})")
        rescue=>e;@dialog.execute_script("window.CornerPro.error(#{JSON.generate(e.message)})") rescue nil;end
      end
      @dialog.add_action_callback('cornerCreateLibraryFolder') do |_c,_|
        begin; path=ArmendiCabinetStudioPro::UserComponentLibrary.create_folder;@dialog.execute_script("window.CornerPro.libraryResult(#{JSON.generate(path ? "Folderi u krijua: #{path}" : 'Veprimi u anulua.')})") if @dialog
        rescue=>e;@dialog.execute_script("window.CornerPro.error(#{JSON.generate(e.message)})") rescue nil;end
      end
      @dialog.add_action_callback('cornerSaveLibraryComponent') do |_c,_|
        begin;i=find_target(@target_pid);path=ArmendiCabinetStudioPro::UserComponentLibrary.save_component(i);@dialog.execute_script("window.CornerPro.libraryResult(#{JSON.generate(path ? "Komponenti u ruajt: #{path}" : 'Ruajtja u anulua.')})") if @dialog
        rescue=>e;@dialog.execute_script("window.CornerPro.error(#{JSON.generate(e.message)})") rescue nil;end
      end
      @dialog.add_action_callback('cornerOpenLibrary') do |_c,_|
        begin;path=ArmendiCabinetStudioPro::UserComponentLibrary.open_root;@dialog.execute_script("window.CornerPro.libraryResult(#{JSON.generate("Biblioteka: #{path}")})") if @dialog
        rescue=>e;@dialog.execute_script("window.CornerPro.error(#{JSON.generate(e.message)})") rescue nil;end
      end
      @dialog.show
    rescue=>e;UI.messagebox("Corner Cabinet Editor PRO nuk u hap.\n\n#{e.message}");end
    def push;i=find_target(@target_pid);@dialog.execute_script("window.CornerPro.boot(#{JSON.generate(payload(i))})") if i&&@dialog;rescue;nil;end

    def remove_generated(definition)
      v=aj.part_entities_recursive(definition.entities).select{|e|(e.get_attribute(DICT,'generated',false) rescue false)};v.each{|e|e.erase! if e.valid?};v.length
    rescue;0;end

    def add_part(definition,x,y,z,dx,dy,dz,role,code,name,material=nil,extra={})
      material ||= aj.material_for(Sketchup.active_model,'AJ_CORNER_BODY','#E6E8EB')
      dims=[dx.abs,dy.abs,dz.abs].sort.reverse
      edge=extra['edge']||{'front'=>'1 mm','back'=>'Pa bordurë','left'=>'0.4 mm','right'=>'0.4 mm'}
      meta={'code'=>code,'name'=>name,'role'=>role,'material'=>extra['material'].to_s,'decor'=>extra['decor'].to_s,'grain'=>'auto','edge_json'=>JSON.generate(edge),'cut_length_mm'=>dims[0].round(3),'cut_width_mm'=>dims[1].round(3),'cut_thickness_mm'=>dims[2].round(3),'nestable'=>true,'source'=>'corner_editor_pro','corner_editor'=>true}
      g=aj.add_poly_box(definition.entities,aj.box_vertices_mm(x,y,z,dx,dy,dz),material,meta);i = g.respond_to?(:to_component) ? g.to_component : g
      meta.each{|k,v|i.set_attribute(aj::PART_DICT,k,v) rescue nil};i.set_attribute(DICT,'generated',true);i.set_attribute(DICT,'version',VERSION)
      if i.is_a?(Sketchup::ComponentInstance);i.name=name;i.definition.name="AJ Corner #{code}";meta.each{|k,v|i.definition.set_attribute(aj::PART_DICT,k,v) rescue nil};i.definition.set_attribute(DICT,'generated_definition',true);end;i
    end

    def visual_mat_for_role(definition,roles)
      e=aj.part_entities_recursive(definition.entities).find{|x|roles.include?(x.get_attribute(aj::PART_DICT,'role','').to_s)} rescue nil
      m=e.material rescue nil
      kids = e.is_a?(Sketchup::Group) ? e.entities : (e.is_a?(Sketchup::ComponentInstance) ? e.definition.entities : nil) rescue nil
      m ||= kids.grep(Sketchup::Face).map{|f|f.material}.compact.first rescue nil if kids;m
    rescue;nil;end

    def under_stairs_family?(family_id)
      family_id.to_s.start_with?('UNDER-STAIRS-')
    end

    def add_polygon_prism_y(definition, poly_xz, y0, depth, role, code, name, material=nil, extra={})
      material ||= aj.material_for(Sketchup.active_model,'AJ_CORNER_BODY','#E6E8EB')
      poly=Array(poly_xz).map{|xz|[xz[0].to_f,xz[1].to_f]}
      raise 'Paneli poligonal kërkon së paku 3 pika.' if poly.length<3
      y1=y0.to_f+depth.to_f
      g=definition.entities.add_group
      p0=poly.map{|x,z|Geom::Point3d.new(x.mm,y0.to_f.mm,z.mm)}
      p1=poly.map{|x,z|Geom::Point3d.new(x.mm,y1.mm,z.mm)}
      faces=[]
      f=g.entities.add_face(p0);faces<<f if f
      f=g.entities.add_face(p1.reverse);faces<<f if f
      poly.length.times do |i|
        j=(i+1)%poly.length
        f=g.entities.add_face(p0[i],p0[j],p1[j],p1[i]);faces<<f if f
      end
      faces.compact.each{|fa|fa.material=material;fa.back_material=material rescue nil}
      xs=poly.map{|q|q[0]};zs=poly.map{|q|q[1]}
      default_l=[xs.max-xs.min,zs.max-zs.min,depth.to_f.abs].max
      default_w=[xs.max-xs.min,zs.max-zs.min,depth.to_f.abs].sort.reverse[1]
      cut_l=extra['cut_length_mm'].to_f>0 ? extra['cut_length_mm'].to_f : default_l
      cut_w=extra['cut_width_mm'].to_f>0 ? extra['cut_width_mm'].to_f : default_w
      cut_t=extra['cut_thickness_mm'].to_f>0 ? extra['cut_thickness_mm'].to_f : [depth.to_f.abs,1.0].max
      edge=extra['edge']||{'front'=>'1 mm','back'=>'Pa bordurë','left'=>'0.4 mm','right'=>'0.4 mm'}
      meta={'code'=>code,'name'=>name,'role'=>role,'material'=>extra['material'].to_s,'decor'=>extra['decor'].to_s,'grain'=>'auto','edge_json'=>JSON.generate(edge),'cut_length_mm'=>cut_l.round(3),'cut_width_mm'=>cut_w.round(3),'cut_thickness_mm'=>cut_t.round(3),'nestable'=>true,'source'=>'corner_editor_pro','corner_editor'=>true,'shape'=>(extra['shape']||'POLYGON').to_s,'cut_angle_deg'=>extra['cut_angle_deg'].to_f.round(3),'cut_angle_edge'=>(extra['cut_angle_edge']||'').to_s,'slope_side'=>(extra['slope_side']||'').to_s}
      i=g.respond_to?(:to_component) ? g.to_component : g
      meta.each{|k,v|i.set_attribute(aj::PART_DICT,k,v) rescue nil};i.set_attribute(DICT,'generated',true);i.set_attribute(DICT,'version',VERSION)
      if i.is_a?(Sketchup::ComponentInstance);i.name=name;i.definition.name="AJ Corner #{code}";meta.each{|k,v|i.definition.set_attribute(aj::PART_DICT,k,v) rescue nil};i.definition.set_attribute(DICT,'generated_definition',true);end
      i
    end

    def build_under_stairs_definition(fam,req)
      w=req['width'].to_f;h=req['height'].to_f;dep=req['depth'].to_f;t=[[req['panel'].to_f,6.0].max,40.0].min
      low=req['low_height'].to_f;low=[[low,t*4].max,h-t*3].min
      front_t=t;back_t=[8.0,t].min;gap=[[req['front_gap'].to_f,0.0].max,10.0].min
      count=[[req['door_count'].to_i,1].max,8].min;steps=[[req['step_count'].to_i,2].max,10].min
      high_left=fam['side'].to_s=='left';kind=fam['kind'].to_s
      model=Sketchup.active_model;d=model.definitions.add(aj.unique_definition_name("#{fam['name']} — Corner PRO"))
      body=aj.material_for(model,'AJ_UNDER_STAIRS_BODY','#E7EAEE');front=aj.material_for(model,'AJ_UNDER_STAIRS_FRONT','#F4F2EE');backm=aj.material_for(model,'AJ_UNDER_STAIRS_BACK','#D4D8DC')
      delta=[h-low,1.0].max;angle=Math.atan2(delta,w)*180.0/Math::PI;slope_len=Math.sqrt(w*w+delta*delta)
      top_at=lambda do |x|
        high_left ? (h-delta*(x.to_f/w)) : (low+delta*(x.to_f/w))
      end
      # Bottom and side panels.
      add_part(d,t,0,0,[w-2*t,1].max,dep,t,'Bottom','US-BOTTOM','Fundi nën shkall',body)
      lh=top_at.call(0);rh=top_at.call(w)
      add_part(d,0,0,0,t,dep,[lh-t,1].max,'SideLeft','US-SIDE-L','Ana majtas nën shkall',body,{'edge'=>{'front'=>'1 mm','back'=>'Pa bordurë','left'=>'Pa bordurë','right'=>'Pa bordurë'}})
      add_part(d,w-t,0,0,t,dep,[rh-t,1].max,'SideRight','US-SIDE-R','Ana djathtas nën shkall',body,{'edge'=>{'front'=>'1 mm','back'=>'Pa bordurë','left'=>'Pa bordurë','right'=>'Pa bordurë'}})
      if kind=='under_stairs_slope'
        # Sloped top is a true trapezoid strip; cut length is the hypotenuse and the angle is preserved for Shop Drawing/CNC notes.
        poly=[[0,lh-t],[w,rh-t],[w,rh],[0,lh]]
        add_polygon_prism_y(d,poly,0,dep,'Top','US-TOP-SLOPE','Tavani pjerrët nën shkall',body,{'shape'=>'SLOPED_STRIP','cut_length_mm'=>slope_len,'cut_width_mm'=>dep,'cut_thickness_mm'=>t,'cut_angle_deg'=>angle,'cut_angle_edge'=>'Tavani / skaji pjerrët','slope_side'=>(high_left ? 'left' : 'right')})
        back_poly=[[t,t],[w-t,t],[w-t,[rh-t,2*t].max],[t,[lh-t,2*t].max]]
        add_polygon_prism_y(d,back_poly,dep-back_t,back_t,'Back','US-BACK-TRAP','Shpina trapezoidale',backm,{'shape'=>'TRAPEZOID','cut_length_mm'=>[h,low].max-2*t,'cut_width_mm'=>w-2*t,'cut_thickness_mm'=>back_t,'cut_angle_deg'=>angle,'cut_angle_edge'=>'Skaji sipër','slope_side'=>(high_left ? 'left' : 'right'),'edge'=>{}})
        # Fronts follow the stair slope. Each segment is a separate trapezoid with its real top cut angle.
        seg=w/count.to_f
        count.times do |i|
          x0=i*seg+gap/2.0;x1=(i+1)*seg-gap/2.0
          z0=[top_at.call(x0)-gap/2.0,20.0].max;z1=[top_at.call(x1)-gap/2.0,20.0].max
          polyf=[[x0,gap/2.0],[x1,gap/2.0],[x1,z1],[x0,z0]]
          add_polygon_prism_y(d,polyf,-front_t,front_t,'Front',"US-FRONT-#{i+1}","Dera nën shkall #{i+1}",front,{'shape'=>'TRAPEZOID','cut_length_mm'=>[z0,z1].max-gap/2.0,'cut_width_mm'=>[x1-x0,1].max,'cut_thickness_mm'=>front_t,'cut_angle_deg'=>angle,'cut_angle_edge'=>'Skaji sipër','slope_side'=>(high_left ? 'left' : 'right')})
        end
      else
        # Stepped top: horizontal tops and vertical risers, production-ready rectangular panels.
        sw=w/steps.to_f
        steps.times do |i|
          x0=i*sw;x1=(i+1)*sw;xc=(x0+x1)/2.0;zh=top_at.call(xc)
          add_part(d,x0,0,[zh-t,t].max,[sw,1].max,dep,t,'Top',"US-STEP-TOP-#{i+1}","Tavan shkalle #{i+1}",body)
          if i<steps-1
            next_h=top_at.call((i+1.5)*sw)
            lo=[zh,next_h].min;hi=[zh,next_h].max
            add_part(d,[x1-t/2.0,0].max,0,lo,t,dep,[hi-lo,1].max,'Divider',"US-STEP-RISER-#{i+1}","Ngritja e shkallës #{i+1}",body)
          end
        end
        back_points=[[t,t],[w-t,t]]
        if high_left
          steps.downto(1){|j|x=[j*sw,w-t].min;back_points<<[x,[top_at.call([x-sw/2.0,0].max)-t,2*t].max]}
          back_points<<[t,[lh-t,2*t].max]
        else
          steps.times{|j|x=[j*sw,t].max;back_points<<[x,[top_at.call([x+sw/2.0,w].min)-t,2*t].max]}
          back_points<<[w-t,[rh-t,2*t].max]
        end
        # Back of stepped units uses the outer silhouette; if polygon creation fails, side/front parts still remain usable.
        begin;add_polygon_prism_y(d,back_points,dep-back_t,back_t,'Back','US-BACK-STEP','Shpina nën shkall — shkallë',backm,{'shape'=>'STEP','cut_thickness_mm'=>back_t,'edge'=>{}});rescue;end
        swf=w/steps.to_f
        steps.times do |i|
          x0=i*swf+gap/2.0;x1=(i+1)*swf-gap/2.0;zh=[top_at.call((x0+x1)/2.0)-gap/2.0,40.0].max
          add_part(d,x0,-front_t,gap/2.0,[x1-x0,1].max,front_t,zh,'Front',"US-STEP-FRONT-#{i+1}","Dera nën shkall #{i+1}",front)
        end
      end
      # Internal shelves: stay below the low side for full-width shelves; no collision with slope.
      shelves=[[req['shelf_count'].to_i,0].max,12].min
      if shelves>1
        (1...shelves).each do |i|
          z=t+(low-2*t)*i/shelves.to_f
          add_part(d,t,0,z,[w-2*t,1].max,[req['shelf_depth'].to_f,dep-t].min,t,'Shelf',"US-SHELF-#{i}","Raft nën shkall #{i}",body)
        end
      end
      # Cabinet / editor metadata consumed by the rest of AJ Cabinet and technical reports.
      d.set_attribute(aj::DICT,'name',fam['name']);d.set_attribute(aj::DICT,'code',fam['id']);d.set_attribute(aj::DICT,'source','corner_editor_pro');d.set_attribute(aj::DICT,'category','Nën shkall');d.set_attribute(aj::DICT,'cabinet_type','under_stairs')
      d.set_attribute(aj::DICT,'width_mm',w);d.set_attribute(aj::DICT,'height_mm',h);d.set_attribute(aj::DICT,'depth_mm',dep);d.set_attribute(aj::DICT,'panel_thickness_mm',t);d.set_attribute(aj::DICT,'part_count',generated_rows(d).length)
      d.set_attribute(DICT,'under_stairs',true);d.set_attribute(DICT,'slope_angle_deg',angle.round(3));d.set_attribute(DICT,'slope_side',high_left ? 'left' : 'right');d.set_attribute(DICT,'family_kind',kind)
      d
    end

    def blind_family?(fam)
      fam && fam['kind'].to_s=='blind'
    end

    # v5.6.109 — professional BLIND LOCK engine.
    # BLIND remains fixed when total W changes. Door/post/gap can be edited independently.
    def truthy?(value)
      value == true || %w[true 1 yes on po].include?(value.to_s.strip.downcase)
    end

    def validate_zone_math!(total, blind, post, door, gap, outer)
      vals={'W total'=>total,'BLIND'=>blind,'Shtylla'=>post,'Dera'=>door,'Gap dera/shtylla'=>gap,'Gap anësor'=>outer}
      vals.each{|k,v|raise "#{k} nuk është valid." unless v.to_f.finite?}
      raise 'W totale duhet të jetë pozitive.' if total.to_f<=0
      raise 'Pjesa BLIND duhet të jetë së paku 50 mm.' if blind.to_f<50
      raise 'Shtylla duhet të jetë së paku 10 mm.' if post.to_f<10
      raise 'Dera duhet të jetë së paku 50 mm.' if door.to_f<50
      raise 'Gap dera/shtylla duhet të jetë 0–20 mm.' unless gap.to_f.between?(0,20)
      raise 'Gap anësor duhet të jetë 0–20 mm.' unless outer.to_f.between?(0,20)
      diff=(total.to_f-(blind.to_f+post.to_f+door.to_f+gap.to_f+outer.to_f)).abs
      raise "Zonat nuk përputhen me W totale (diferenca #{diff.round(2)} mm)." if diff>1.0
      true
    end

    def merge_apply_scope(inst, incoming)
      req=(incoming || {}).dup
      scope=req['apply_scope'].to_s
      return req if scope.empty? || scope=='all'

      current=payload(inst).dup
      merged=current.dup
      merged['pid']=req['pid'] || pid(inst)
      merged['apply_scope']=scope
      merged['family']=current['family']
      merged['installation']=current['installation']
      merged['height']=current['height']
      merged['depth']=current['depth']
      merged['panel']=current['panel']

      cur_total=current['width'].to_f
      cur_blind=[current['blind_width'].to_f,50.0].max
      cur_post=[current['post_width'].to_f,10.0].max
      cur_gap=[[current['door_post_gap'].to_f,0.0].max,20.0].min
      cur_outer=[[current['front_side_gap'].to_f,0.0].max,20.0].min
      raise 'Gjerësia totale e korpusit nuk është valide.' if cur_total<=0

      total=cur_total; blind=cur_blind; post=cur_post; gap=cur_gap; outer=cur_outer; door=current['front_width'].to_f
      case scope
      when 'blind'
        blind=[req['blind_width'].to_f,50.0].max
        door=total-outer-gap-post-blind
      when 'door'
        # BLIND LOCK: dera ndryshohet, BLIND mbetet identik dhe W totale përshtatet.
        door=[req['front_width'].to_f,50.0].max
        total=outer+gap+post+blind+door
      when 'post'
        post=[req['post_width'].to_f,10.0].max
        gap=[[req.key?('door_post_gap') ? req['door_post_gap'].to_f : cur_gap,0.0].max,20.0].min
        outer=[[req.key?('front_side_gap') ? req['front_side_gap'].to_f : cur_outer,0.0].max,20.0].min
        merged['second_post_enabled']=truthy?(req['second_post_enabled']) if req.key?('second_post_enabled')
        merged['second_post_length']=req['second_post_length'].to_f if req.key?('second_post_length')
        merged['second_post_thickness']=req['second_post_thickness'].to_f if req.key?('second_post_thickness')
        merged['second_post_offset']=req['second_post_offset'].to_f if req.key?('second_post_offset')
        door=total-outer-gap-post-blind
      when 'total'
        total=[req['width'].to_f,100.0].max
        # BLIND LOCK: vetëm dera merr diferencën e W totale.
        door=total-outer-gap-post-blind
      when 'zones'
        total=[req['width'].to_f,100.0].max
        blind=[req['blind_width'].to_f,50.0].max
        post=[req['post_width'].to_f,10.0].max
        gap=[[req['door_post_gap'].to_f,0.0].max,20.0].min
        outer=[[req['front_side_gap'].to_f,0.0].max,20.0].min
        door=total-outer-gap-post-blind
      else
        return req
      end
      if scope=='zones'
        merged['second_post_enabled']=truthy?(req['second_post_enabled']) if req.key?('second_post_enabled')
        merged['second_post_length']=req['second_post_length'].to_f if req.key?('second_post_length')
        merged['second_post_thickness']=req['second_post_thickness'].to_f if req.key?('second_post_thickness')
        merged['second_post_offset']=req['second_post_offset'].to_f if req.key?('second_post_offset')
      end
      validate_zone_math!(total,blind,post,door,gap,outer)
      merged['width']=total
      merged['blind_width']=blind
      merged['post_width']=post
      merged['front_width']=door
      merged['door_post_gap']=gap
      merged['front_side_gap']=outer
      merged['blind_locked']=true
      merged['blind_auto_width']=false
      merged['zone_total_auto']=false
      merged['blind_offset']=req['blind_offset'] if req.key?('blind_offset')
      merged['blind_front_setback']=req['blind_front_setback'] if req.key?('blind_front_setback')
      merged['top_traverse_depth']=req['top_traverse_depth'] if req.key?('top_traverse_depth')
      merged
    end

    def normalize_blind_zones!(req)
      fam=FAMILIES.find{|f| f['id'].to_s==req['family'].to_s}
      return req unless blind_family?(fam)
      total=[req['width'].to_f,100.0].max
      bw=[req['blind_width'].to_f,50.0].max
      pw=[req['post_width'].to_f,10.0].max
      gap=[[req.key?('door_post_gap') ? req['door_post_gap'].to_f : 4.0,0.0].max,20.0].min
      outer=[[req.key?('front_side_gap') ? req['front_side_gap'].to_f : 2.0,0.0].max,20.0].min
      fw=total-outer-gap-pw-bw
      validate_zone_math!(total,bw,pw,fw,gap,outer)
      req['width']=total; req['front_width']=fw; req['blind_width']=bw; req['post_width']=pw
      req['door_post_gap']=gap; req['front_side_gap']=outer; req['blind_locked']=true
      req['blind_auto_width']=false; req['zone_total_auto']=false
      req
    end

    def copy_part_attrs(entity, role, dx, dy, dz)
      dims=[dx.abs,dy.abs,dz.abs].sort.reverse
      {
        'code'=>entity.get_attribute(aj::PART_DICT,'code','').to_s,
        'name'=>entity.get_attribute(aj::PART_DICT,'name',role).to_s,
        'role'=>role,
        'material'=>entity.get_attribute(aj::PART_DICT,'material','').to_s,
        'decor'=>entity.get_attribute(aj::PART_DICT,'decor','').to_s,
        'grain'=>entity.get_attribute(aj::PART_DICT,'grain','').to_s,
        'edge_json'=>entity.get_attribute(aj::PART_DICT,'edge_json','{}').to_s,
        'front_function'=>entity.get_attribute(aj::PART_DICT,'front_function','').to_s,
        'category'=>entity.get_attribute(aj::PART_DICT,'category',(role=='Front' ? 'Front' : 'Panel')).to_s,
        'cut_length_mm'=>dims[0].round(3),'cut_width_mm'=>dims[1].round(3),'cut_thickness_mm'=>dims[2].round(3),
        'nestable'=>true,'source'=>'corner_editor_pro'
      }
    end

    def replace_rect_part(definition, entity, x, y, z, dx, dy, dz, role)
      attrs=copy_part_attrs(entity,role,dx,dy,dz)
      material=visual_mat_for_role(definition,[role]) || (entity.material rescue nil)
      entity.erase! if entity && entity.valid?
      aj.add_poly_box(definition.entities,aj.box_vertices_mm(x,y,z,dx,dy,dz),material,attrs)
    end

    # Real blind-corner geometry rule. It prevents the old overlap/gap problem where
    # only Cut List dimensions changed while the SketchUp front/post/blind stayed put.
    def apply_blind_corner_geometry!(definition, fam, req)
      return unless blind_family?(fam)
      w=req['width'].to_f;fw=[req['front_width'].to_f,50.0].max;pw=[req['post_width'].to_f,10.0].max;bw=[req['blind_width'].to_f,50.0].max
      gap=[[req.key?('door_post_gap') ? req['door_post_gap'].to_f : 4.0,0.0].max,20.0].min
      outer=[[req.key?('front_side_gap') ? req['front_side_gap'].to_f : 2.0,0.0].max,20.0].min
      validate_zone_math!(w,bw,pw,fw,gap,outer)
      side=fam['side'].to_s
      ents=aj.part_entities_recursive(definition.entities)
      fronts=ents.select{|e|(e.get_attribute(aj::PART_DICT,'role','') rescue '').to_s=='Front'}
      post=ents.find{|e|(e.get_attribute(aj::PART_DICT,'role','') rescue '').to_s=='CornerPost'}
      blind=ents.find{|e|(e.get_attribute(aj::PART_DICT,'role','') rescue '').to_s=='CornerBlindPanel'}
      if side=='left'
        front_x=outer
        post_x=front_x+fw+gap
        blind_x=post_x+pw
      else
        blind_x=0.0
        post_x=bw
        front_x=post_x+pw+gap
      end
      fronts.each do |e|
        bb=e.bounds;y0=bb.min.y.to_mm+req['blind_front_setback'].to_f;dy=[bb.depth.to_mm.abs,1.0].max;z0=bb.min.z.to_mm;dz=bb.height.to_mm.abs
        replace_rect_part(definition,e,front_x,y0,z0,fw,dy,dz,'Front')
      end
      if post && post.valid?
        bb=post.bounds;y0=bb.min.y.to_mm;dy=[bb.depth.to_mm.abs,1.0].max;z0=bb.min.z.to_mm;dz=bb.height.to_mm.abs
        replace_rect_part(definition,post,post_x,y0,z0,pw,dy,dz,'CornerPost')
      end
      if blind && blind.valid?
        bb=blind.bounds;y0=bb.min.y.to_mm+req['blind_offset'].to_f;dy=[bb.depth.to_mm.abs,1.0].max;z0=bb.min.z.to_mm;dz=bb.height.to_mm.abs
        replace_rect_part(definition,blind,blind_x,y0,z0,bw,dy,dz,'CornerBlindPanel')
      end
      definition.set_attribute(aj::DICT,'corner_blind_geometry_engine','LOCAL_AXIS_ANCHOR_V4_GAP')
      definition.set_attribute(aj::DICT,'corner_side',side)
      definition.set_attribute(aj::DICT,'corner_front_width_mm',fw)
      definition.set_attribute(aj::DICT,'corner_post_width_mm',pw)
      definition.set_attribute(aj::DICT,'corner_blind_width_mm',bw)
      definition.set_attribute(aj::DICT,'corner_door_post_gap_mm',gap)
      definition.set_attribute(aj::DICT,'corner_front_side_gap_mm',outer)
    end

    # Optional second corner post connected at 90 degrees to the existing CornerPost.
    # It is a real production part (Cut List / Nesting / CNC) and is regenerated only
    # when its own settings change, leaving the cabinet carcass untouched.
    def add_second_post_90(definition,fam,req)
      return 0 unless blind_family?(fam)
      remove_generated_role(definition,'CornerPost90')
      enabled=truthy?(req['second_post_enabled'])
      unless enabled
        definition.set_attribute(aj::DICT,'corner_second_post_90_json',JSON.generate({'enabled'=>false})) rescue nil
        return 0
      end
      post=(aj.part_entities_recursive(definition.entities) rescue []).find do |e|
        (e.get_attribute(aj::PART_DICT,'role','') rescue '').to_s=='CornerPost'
      end
      raise 'Shtylla kryesore e këndit nuk u gjet për SHTYLLËN 90°.' unless post && post.valid?
      bb=post.bounds
      len=[[req['second_post_length'].to_f,10.0].max,[req['depth'].to_f+50.0,1000.0].min].min
      th=[[req['second_post_thickness'].to_f,1.0].max,60.0].min
      off=req['second_post_offset'].to_f
      ph=[bb.height.to_mm.abs,10.0].max
      side=fam['side'].to_s
      # Main post sits on the FRONT of the cabinet (negative/local Y in AJ corner templates).
      # The second post must be OUTSIDE the carcass, never inside it.  Therefore its Y span
      # finishes at the outer/front face of CornerPost and extends further toward -Y.
      # X stays locked to the corresponding end of the existing post so both pieces form one L.
      x = side=='left' ? (bb.max.x.to_mm-th) : bb.min.x.to_mm
      y = bb.min.y.to_mm - off - len
      z = bb.min.z.to_mm
      mat=(post.material rescue nil) || visual_mat_for_role(definition,%w[CornerPost CornerBlindPanel SideLeft SideRight]) || aj.material_for(Sketchup.active_model,'AJ_CORNER_BODY','#E6E8EB')
      material_name=(post.get_attribute(aj::PART_DICT,'material','') rescue '').to_s
      decor=(post.get_attribute(aj::PART_DICT,'decor','') rescue '').to_s
      extra={'material'=>material_name,'decor'=>decor,'edge'=>{'front'=>'1 mm','back'=>'1 mm','left'=>'1 mm','right'=>'1 mm'}}
      p90=add_part(definition,x,y,z,th,len,ph,'CornerPost90','CE-CORNER-POST-90','Shtylla shtesë 90°',mat,extra)
      p90.set_attribute(DICT,'corner_second_post_90',true) rescue nil
      definition.set_attribute(aj::DICT,'corner_second_post_90_json',JSON.generate({
        'enabled'=>true,'side'=>side,'length_mm'=>len.round(3),'thickness_mm'=>th.round(3),
        'offset_mm'=>off.round(3),'connected_to'=>'CornerPost','angle_deg'=>90.0,'placement'=>'OUTSIDE_FRONT'
      })) rescue nil
      1
    end

    def add_return_panel(definition,fam,req)
      return 0 unless blind_family?(fam)
      enabled=req['return_enabled']==true || req['return_enabled'].to_s=='true'
      return 0 unless enabled
      t=[req['return_thickness'].to_f,1.0].max;rw=[req['return_width'].to_f,10.0].max;rh=[req['return_height'].to_f,10.0].max
      w=req['width'].to_f;fw=req['front_width'].to_f;pw=req['post_width'].to_f;bw=req['blind_width'].to_f;side=fam['side'].to_s
      x = side=='left' ? (fw+pw-t) : bw
      y = [req['return_offset'].to_f,0.0].max
      z = 18.0
      rh=[rh,[req['height'].to_f-36.0,10.0].max].min
      mat=visual_mat_for_role(definition,%w[CornerPost CornerBlindPanel SideLeft SideRight])||aj.material_for(Sketchup.active_model,'AJ_CORNER_BODY','#E6E8EB')
      add_part(definition,x,y,z,t,rw,rh,'CornerReturnPanel','CE-RETURN-PANEL','Panel kthyes / lidhës këndi',mat,{'edge'=>{'front'=>'1 mm','back'=>'Pa bordurë','left'=>'1 mm','right'=>'1 mm'}})
      definition.set_attribute(aj::DICT,'corner_return_panel_json',JSON.generate({'enabled'=>true,'side'=>side,'width_mm'=>rw,'height_mm'=>rh,'thickness_mm'=>t,'offset_mm'=>y,'angle_deg'=>req['return_angle'].to_f}))
      1
    end

    def family_overrides(payload,req)
      over={};fw=req['front_width'].to_f;bw=req['blind_width'].to_f;pw=req['post_width'].to_f;pt=req['panel'].to_f
      Array(payload['parts']).each do |p|
        role=p['role'].to_s;h={}
        h['thickness']=pt if pt>0 && !%w[Back DrawerBottom].include?(role)
        h['width']=fw if role=='Front'&&fw>0
        h['width']=bw if role=='CornerBlindPanel'&&bw>0
        h['width']=pw if role=='CornerPost'&&pw>0
        over[p['code'].to_s]=h unless h.empty?
      end;over
    end

    def rebuild_family(inst,req)
      code=req['family'].to_s;fam=FAMILIES.find{|f|f['id']==code};raise 'Familja e këndit nuk njihet.' unless fam
      w=req['width'].to_f;h=req['height'].to_f;dep=req['depth'].to_f;raise 'Dimensionet duhet të jenë pozitive.' if [w,h,dep].any?{|v|v<=0}
      old=inst.definition;m=Sketchup.active_model;tr=inst.transformation;floor=inst.bounds.min.z
      if under_stairs_family?(code)
        nd=build_under_stairs_definition(fam,req)
      else
        src=fam['source'].to_s.empty? ? 'catalog' : fam['source'].to_s
        p=aj.load_template(code,src);pres=aj.preserved_definition_overrides(old) rescue {}
        pres['part_overrides']=family_overrides(p,req) if src=='catalog'
        pres['panel_thickness_mm']=req['panel'].to_f if req['panel'].to_f>0
        pres['plinth_enabled']=false if req['installation'].to_s=='wall'
        nd=src=='gola' ? aj.build_gola_definition(p,[w,h,dep],pres) : aj.build_parametric_definition(p,[w,h,dep],pres)
        apply_blind_corner_geometry!(nd,fam,req) if blind_family?(fam)
        ensure_base_corner_traverses!(nd,req) if blind_family?(fam)
        nd.name=aj.unique_definition_name("#{src=='gola' ? p['n'] : p['name']} — Corner PRO") rescue "Corner PRO #{code}"
      end
      ni=m.active_entities.add_instance(nd,tr);dz=floor-ni.bounds.min.z;ni.transform!(Geom::Transformation.translation([0,0,dz])) if dz.abs>0.001
      m.selection.clear;m.selection.add(ni);inst.erase!;aj.reapply_role_texture_materials(ni) rescue nil;ni
    end

    def add_extra_shelves(definition,req)
      count=[[req['shelf_count'].to_i,0].max,12].min
      return 0 if count<=1
      body_t=[req['panel'].to_f,1].max
      all=aj.part_entities_recursive(definition.entities) rescue []
      shelf_src=all.select{|e| %w[CornerShelfA CornerShelfB Shelf].include?((e.get_attribute(aj::PART_DICT,'role','') rescue '').to_s)}
      # L / pie-cut families normally have two shelf segments. Blind corners normally have one.
      preferred=shelf_src.select{|e| %w[CornerShelfA CornerShelfB].include?((e.get_attribute(aj::PART_DICT,'role','') rescue '').to_s)}
      templates=preferred.empty? ? shelf_src.first(1) : preferred.first(2)
      bb=definition.bounds; h=bb.height.to_mm
      if templates.empty?
        dep=[req['shelf_depth'].to_f,60].max; w=bb.width.to_mm
        mat=visual_mat_for_role(definition,%w[Bottom SideLeft SideRight])||aj.material_for(Sketchup.active_model,'AJ_CORNER_BODY','#E6E8EB')
        n=0
        (count-1).times do |i|
          z=(i+1)*h/count.to_f
          add_part(definition,body_t,0,z,[w-2*body_t,50].max,[dep,bb.depth.to_mm].min,body_t,'Shelf',"CE-SHELF-#{i+1}","Raft shtesë këndi #{i+1}",mat);n+=1
        end
        return n
      end
      n=0
      (count-1).times do |level|
        z=(level+1)*h/count.to_f
        templates.each_with_index do |src,seg|
          b=src.bounds; role=(src.get_attribute(aj::PART_DICT,'role','Shelf') rescue 'Shelf').to_s
          # Keep plan footprint of the factory/template shelf; only copy it to the requested Z level.
          dx=b.width.to_mm;dy=b.depth.to_mm
          t=[b.height.to_mm,body_t].min; t=body_t if t<=0.2
          mat=visual_mat_for_role(definition,[role])||visual_mat_for_role(definition,%w[Shelf Bottom])||aj.material_for(Sketchup.active_model,'AJ_CORNER_BODY','#E6E8EB')
          add_part(definition,b.min.x.to_mm,b.min.y.to_mm,z,dx,dy,t,role,"CE-SHELF-#{level+1}-#{seg+1}","Raft shtesë këndi #{level+1}.#{seg+1}",mat)
          n+=1
        end
      end
      n
    end

    def add_custom_parts(definition,parts)
      mat=visual_mat_for_role(definition,%w[SideLeft SideRight Bottom])||aj.material_for(Sketchup.active_model,'AJ_CORNER_BODY','#E6E8EB');n=0
      Array(parts).first(40).each_with_index do |p,i|
        dx=p['dx'].to_f;dy=p['dy'].to_f;dz=p['dz'].to_f;next if [dx,dy,dz].any?{|v|v<=0}
        add_part(definition,p['x'].to_f,p['y'].to_f,p['z'].to_f,dx,dy,dz,p['role'].to_s.empty? ? 'CustomPanel' : p['role'].to_s,"CE-CUSTOM-#{i+1}",p['name'].to_s.empty? ? "Panel shtesë #{i+1}" : p['name'].to_s,mat);n+=1
      end;n
    end

    # v5.6.108 — surgical zone edit.
    # BLIND/DOOR partial applies never rebuild the whole cabinet.
    def zone_role?(role)
      %w[Front CornerPost CornerPost90 CornerBlindPanel CornerReturnPanel].include?(role.to_s)
    end

    def non_zone_entity_ids(definition)
      (aj.part_entities_recursive(definition.entities) rescue []).reject do |e|
        zone_role?((e.get_attribute(aj::PART_DICT,'role','') rescue '').to_s)
      end.map{|e| (e.persistent_id rescue e.object_id)}.sort
    end

    def validate_blind_zone_roles!(definition)
      ents=aj.part_entities_recursive(definition.entities) rescue []
      fronts=ents.select{|e|(e.get_attribute(aj::PART_DICT,'role','') rescue '').to_s=='Front'}
      post=ents.find{|e|(e.get_attribute(aj::PART_DICT,'role','') rescue '').to_s=='CornerPost'}
      blind=ents.find{|e|(e.get_attribute(aj::PART_DICT,'role','') rescue '').to_s=='CornerBlindPanel'}
      missing=[]
      missing << 'Front' if fronts.empty?
      missing << 'CornerPost' unless post
      missing << 'CornerBlindPanel' unless blind
      raise "Ky model nuk ka strukturën e plotë BLIND për editim të sigurt (mungon: #{missing.join(', ')})." unless missing.empty?
      true
    end

    def remove_generated_role(definition, role)
      list=(aj.part_entities_recursive(definition.entities) rescue []).select do |e|
        (e.get_attribute(aj::PART_DICT,'role','') rescue '').to_s==role.to_s &&
          (e.get_attribute(DICT,'generated',false) rescue false)
      end
      list.each{|e|e.erase! if e.valid?}
      list.length
    rescue
      0
    end

    def settings_hash(req)
      {'family'=>req['family'].to_s,'width'=>req['width'].to_f,'height'=>req['height'].to_f,'depth'=>req['depth'].to_f,'panel'=>req['panel'].to_f,
       'front_width'=>req['front_width'].to_f,'blind_width'=>req['blind_width'].to_f,'post_width'=>req['post_width'].to_f,
       'door_post_gap'=>req['door_post_gap'].to_f,'front_side_gap'=>req['front_side_gap'].to_f,'blind_locked'=>true,
       'blind_auto_width'=>(req['blind_auto_width']==true||req['blind_auto_width'].to_s=='true'),
       'zone_total_auto'=>truthy?(req.key?('zone_total_auto') ? req['zone_total_auto'] : false),
       'blind_offset'=>req['blind_offset'].to_f,'blind_front_setback'=>req['blind_front_setback'].to_f,
       'second_post_enabled'=>truthy?(req['second_post_enabled']),'second_post_length'=>req['second_post_length'].to_f,
       'second_post_thickness'=>req['second_post_thickness'].to_f,'second_post_offset'=>req['second_post_offset'].to_f,
       'return_enabled'=>(req['return_enabled']==true||req['return_enabled'].to_s=='true'),
       'return_width'=>req['return_width'].to_f,'return_height'=>req['return_height'].to_f,'return_thickness'=>req['return_thickness'].to_f,
       'return_offset'=>req['return_offset'].to_f,'return_angle'=>req['return_angle'].to_f,
       'top_traverse_depth'=>req['top_traverse_depth'].to_f,
       'shelf_count'=>req['shelf_count'].to_i,'shelf_depth'=>req['shelf_depth'].to_f,'hardware'=>req['hardware'].to_s,
       'installation'=>req['installation'].to_s,'low_height'=>req['low_height'].to_f,'step_count'=>req['step_count'].to_i,
       'door_count'=>req['door_count'].to_i,'front_gap'=>req['front_gap'].to_f,'custom_parts'=>Array(req['custom_parts'])}
    end

    def sync_part_cut_dims_from_bounds!(entity)
      bb=entity.bounds
      dims=[bb.width.to_mm.abs,bb.depth.to_mm.abs,bb.height.to_mm.abs].sort.reverse
      targets=[entity]
      targets << entity.definition if entity.is_a?(Sketchup::ComponentInstance)
      targets.each do |t|
        t.set_attribute(aj::PART_DICT,'cut_length_mm',dims[0].round(3)) rescue nil
        t.set_attribute(aj::PART_DICT,'cut_width_mm',dims[1].round(3)) rescue nil
        t.set_attribute(aj::PART_DICT,'cut_thickness_mm',dims[2].round(3)) rescue nil
      end
      entity
    end

    def resize_part_x_in_place!(entity, target_x_mm, target_width_mm)
      raise 'Pjesa e zonës nuk është e vlefshme.' unless entity && entity.valid?
      bb=entity.bounds
      current=[bb.width.to_mm.abs,0.001].max
      target=[target_width_mm.to_f,0.1].max
      sx=target/current
      origin=bb.min
      entity.transform!(Geom::Transformation.scaling(origin,sx,1.0,1.0))
      dx=target_x_mm.to_f.mm-entity.bounds.min.x
      entity.transform!(Geom::Transformation.translation([dx,0,0])) if dx.abs>0.000001
      sync_part_cut_dims_from_bounds!(entity)
    end

    def root_part_entities(definition)
      definition.entities.select do |e|
        e.respond_to?(:get_attribute) && !(e.get_attribute(aj::PART_DICT,'role','') rescue '').to_s.empty?
      end
    rescue
      []
    end

    def resize_root_part_axis_x!(entity, new_min, new_max)
      aj.resize_entity_parent_axis_bounds!(entity,0,new_min.to_f,new_max.to_f)
      sync_part_cut_dims_from_bounds!(entity)
      entity
    end

    # Resize only structural X-dependent parts. BLIND/POST/FRONT are handled separately.
    def resize_carcass_width_in_place!(definition, old_w, new_w)
      old_w=old_w.to_f;new_w=new_w.to_f
      return 0 if (old_w-new_w).abs<0.01
      raise 'W e re e korpusit është shumë e vogël.' if new_w<200.0
      changed=0
      root_part_entities(definition).each do |e|
        role=(e.get_attribute(aj::PART_DICT,'role','') rescue '').to_s
        next if zone_role?(role)
        x0,x1=aj.entity_axis_bounds_mm(e,0) rescue [e.bounds.min.x.to_mm,e.bounds.max.x.to_mm]
        span=(x1-x0).abs
        case role
        when 'SideRight'
          resize_root_part_axis_x!(e,new_w-span,new_w);changed+=1
        when 'SideLeft'
          next
        when 'Bottom','Shelf','Back','Top','Stretcher','DrawerFrontBack','DrawerBottom','GolaAssembly'
          # Only parts that genuinely follow the cabinet width are resized.
          next if span < [old_w*0.28,80.0].max
          left_margin=[x0,0.0].max
          right_margin=[old_w-x1,0.0].max
          nx1=new_w-right_margin
          next if nx1-left_margin<20.0
          resize_root_part_axis_x!(e,left_margin,nx1);changed+=1
        end
      end
      definition.set_attribute(aj::DICT,'width_mm',new_w.round(3)) rescue nil
      definition.set_attribute(DICT,'corner_safe_width_resize_from_mm',old_w.round(3))
      definition.set_attribute(DICT,'corner_safe_width_resize_to_mm',new_w.round(3))
      changed
    end

    def remove_corner_top_traverses(definition)
      list=root_part_entities(definition).select do |e|
        role=(e.get_attribute(aj::PART_DICT,'role','') rescue '').to_s
        code=(e.get_attribute(aj::PART_DICT,'code','') rescue '').to_s
        role=='Stretcher' && (code.start_with?('CE-TOP-TRAVERSE-') || code.include?('TOP-TR-') || (e.get_attribute(DICT,'corner_top_traverse',false) rescue false))
      end
      list.each{|e|e.erase! if e.valid?};list.length
    rescue
      0
    end

    # Base corner cabinets use two stretchers like normal base cabinets — never a full top.
    # Idempotent/surgical: if two valid top stretchers already exist, resize them in place
    # instead of deleting/recreating them. This preserves PID, materials, edgeband and CNC metadata.
    def ensure_base_corner_traverses!(definition, req)
      return 0 unless req['installation'].to_s!='wall'
      parts=root_part_entities(definition)
      tops=parts.select{|e|(e.get_attribute(aj::PART_DICT,'role','') rescue '').to_s=='Top'}
      top_stretchers=parts.select do |e|
        role=(e.get_attribute(aj::PART_DICT,'role','') rescue '').to_s
        code=(e.get_attribute(aj::PART_DICT,'code','') rescue '').to_s
        role=='Stretcher' && (code.start_with?('CE-TOP-TRAVERSE-') || code.include?('TOP-TR-') || (e.get_attribute(DICT,'corner_top_traverse',false) rescue false))
      end

      w=req['width'].to_f;h=req['height'].to_f;dep=req['depth'].to_f;t=[req['panel'].to_f,1.0].max
      left=parts.find{|e|(e.get_attribute(aj::PART_DICT,'role','') rescue '').to_s=='SideLeft'}
      right=parts.find{|e|(e.get_attribute(aj::PART_DICT,'role','') rescue '').to_s=='SideRight'}
      x0=left && left.valid? ? left.bounds.max.x.to_mm : t
      x1=right && right.valid? ? right.bounds.min.x.to_mm : (w-t)
      x0=t if x0<0 || x0>w
      x1=w-t if x1<=x0 || x1>w+1
      td=[[req['top_traverse_depth'].to_f>0 ? req['top_traverse_depth'].to_f : 100.0,60.0].max,[dep/2.0-5.0,160.0].min].min
      td=100.0 if td<=0

      # Preferred path: keep the existing two top stretchers and only resize/reposition them.
      if tops.empty? && top_stretchers.length>=2
        ordered=top_stretchers.sort_by{|e| ((e.bounds.min.y+e.bounds.max.y)/2.0).to_mm rescue 0.0}
        front=ordered.first; rear=ordered.last
        [[front,0.0,td],[rear,[dep-td,0.0].max,dep]].each do |e,ymin,ymax|
          aj.resize_entity_parent_axis_bounds!(e,0,x0,x1)
          aj.resize_entity_parent_axis_bounds!(e,1,ymin,ymax)
          sync_part_cut_dims_from_bounds!(e)
          e.set_attribute(DICT,'corner_top_traverse',true) rescue nil
        end
        definition.set_attribute(aj::DICT,'corner_top_mode','TWO_STRETCHERS')
        definition.set_attribute(aj::DICT,'corner_top_traverse_depth_mm',td.round(3))
        definition.set_attribute(DICT,'corner_top_update_mode','SURGICAL_KEEP_PID')
        return 2
      end

      # Migration/fallback: old cabinets with a full top are converted once.
      sample=tops.first || parts.find{|e|(e.get_attribute(aj::PART_DICT,'role','') rescue '').to_s=='Bottom'}
      mat=(sample.material rescue nil) || visual_mat_for_role(definition,%w[Bottom SideLeft SideRight]) || aj.material_for(Sketchup.active_model,'AJ_CORNER_BODY','#E6E8EB')
      material_name=(sample.get_attribute(aj::PART_DICT,'material','') rescue '').to_s
      decor=(sample.get_attribute(aj::PART_DICT,'decor','') rescue '').to_s
      tops.each{|e|e.erase! if e.valid?}
      remove_corner_top_traverses(definition)
      tw=[x1-x0,20.0].max
      z=[h-t,0.0].max
      extra={'material'=>material_name,'decor'=>decor,'edge'=>{'front'=>'1 mm','back'=>'Pa bordurë','left'=>'0.4 mm','right'=>'0.4 mm'}}
      a=add_part(definition,x0,0,z,tw,td,t,'Stretcher','CE-TOP-TRAVERSE-F','Traversa sipër — përpara',mat,extra)
      b=add_part(definition,x0,[dep-td,0.0].max,z,tw,td,t,'Stretcher','CE-TOP-TRAVERSE-R','Traversa sipër — prapa',mat,extra)
      [a,b].each{|e|e.set_attribute(DICT,'corner_top_traverse',true) rescue nil}
      definition.set_attribute(aj::DICT,'corner_top_mode','TWO_STRETCHERS')
      definition.set_attribute(aj::DICT,'corner_top_traverse_depth_mm',td.round(3))
      definition.set_attribute(DICT,'corner_top_update_mode','MIGRATED_FROM_TOP')
      2
    end


    # Non-destructive geometry path used by BLIND/DOOR/POST/W TOTAL APPLY.
    # Existing entities are resized in place, preserving materials, front design, edgeband and CNC metadata.
    def apply_blind_corner_geometry_surgical!(definition, fam, req)
      w=req['width'].to_f;fw=[req['front_width'].to_f,50.0].max;pw=[req['post_width'].to_f,10.0].max;bw=[req['blind_width'].to_f,50.0].max
      gap=[[req.key?('door_post_gap') ? req['door_post_gap'].to_f : 4.0,0.0].max,20.0].min
      outer=[[req.key?('front_side_gap') ? req['front_side_gap'].to_f : 2.0,0.0].max,20.0].min
      validate_zone_math!(w,bw,pw,fw,gap,outer)
      side=fam['side'].to_s
      ents=aj.part_entities_recursive(definition.entities)
      fronts=ents.select{|e|(e.get_attribute(aj::PART_DICT,'role','') rescue '').to_s=='Front'}
      post=ents.find{|e|(e.get_attribute(aj::PART_DICT,'role','') rescue '').to_s=='CornerPost'}
      blind=ents.find{|e|(e.get_attribute(aj::PART_DICT,'role','') rescue '').to_s=='CornerBlindPanel'}
      raise 'Fronti i BLIND corner nuk u gjet.' if fronts.empty?
      raise 'Shtylla e BLIND corner nuk u gjet.' unless post
      raise 'Paneli i verbër nuk u gjet.' unless blind
      if side=='left'
        front_x=outer;post_x=front_x+fw+gap;blind_x=post_x+pw
      else
        blind_x=0.0;post_x=bw;front_x=post_x+pw+gap
      end
      fronts.each{|e|resize_part_x_in_place!(e,front_x,fw)}
      resize_part_x_in_place!(post,post_x,pw)
      resize_part_x_in_place!(blind,blind_x,bw)
      definition.set_attribute(aj::DICT,'corner_blind_geometry_engine','SURGICAL_RESIZE_V4_LOCKED_BLIND')
      definition.set_attribute(aj::DICT,'corner_side',side)
      definition.set_attribute(aj::DICT,'corner_front_width_mm',fw)
      definition.set_attribute(aj::DICT,'corner_post_width_mm',pw)
      definition.set_attribute(aj::DICT,'corner_blind_width_mm',bw)
      definition.set_attribute(aj::DICT,'corner_door_post_gap_mm',gap)
      definition.set_attribute(aj::DICT,'corner_front_side_gap_mm',outer)
      definition
    end

    def apply_zone_in_place(inst, req)
      scope=req['apply_scope'].to_s
      fam=FAMILIES.find{|f|f['id'].to_s==req['family'].to_s}
      raise 'Ky veprim vlen vetëm për korpus BLIND.' unless blind_family?(fam)
      before=payload(inst)
      old_w=before['width'].to_f

      # Prevent a shared component definition from changing another cabinet instance.
      inst.make_unique if inst.respond_to?(:make_unique) && inst.definition.instances.length>1
      definition=inst.definition
      validate_blind_zone_roles!(definition)
      untouched_before=non_zone_entity_ids(definition)

      body_changed=resize_carcass_width_in_place!(definition,old_w,req['width'].to_f)
      apply_blind_corner_geometry_surgical!(definition,fam,req)

      # Base corner cabinets are always open on top with two real stretchers.
      nt=ensure_base_corner_traverses!(definition,req)

      # Optional 90° post and return panel follow the edited corner zone only.
      np90=add_second_post_90(definition,fam,req)
      remove_generated_role(definition,'CornerReturnPanel')
      nr=add_return_panel(definition,fam,req)

      untouched_after=non_zone_entity_ids(definition)
      # PIDs can change only for generated top traverses/return panel; other structural entities stay the same.
      stable_before=untouched_before
      stable_after=untouched_after
      if body_changed==0 && (req['width'].to_f-old_w).abs>0.01
        raise 'Mbrojtja e korpusit ndaloi APPLY: W totale nuk mundi të ndryshohej në mënyrë të sigurt.'
      end

      s=settings_hash(req)
      definition.set_attribute(DICT,'enabled',true)
      definition.set_attribute(DICT,'version',VERSION)
      definition.set_attribute(DICT,'settings_json',JSON.generate(s))
      definition.set_attribute(aj::DICT,'corner_hardware_preset',req['hardware'].to_s)
      definition.set_attribute(aj::DICT,'corner_editor_ready',true)
      definition.set_attribute(aj::DICT,'corner_zone_apply_mode','SURGICAL_V4_LOCKED_BLIND')
      definition.set_attribute(aj::DICT,'corner_blind_locked',true)
      definition.set_attribute(aj::DICT,'corner_total_width_mm',req['width'].to_f)

      Sketchup.active_model.active_view.invalidate
      aj.reapply_role_texture_materials(inst) rescue nil
      aj.refresh_ui rescue nil
      label={'blind'=>'PJESA E VERBËR','door'=>'PJESA ME DERË','post'=>'SHTYLLA + GAP','total'=>'W TOTAL','zones'=>'ZONAT'}[scope] || scope
      {'ok'=>true,'pid'=>pid(inst),'message'=>"Corner PRO: #{label} u aplikua pa rindërtuar korpusin. BLIND LOCK=#{req['blind_width'].to_f.round(1)} mm • W=#{req['width'].to_f.round(1)} • Derë AUTO=#{req['front_width'].to_f.round(1)} • Shtyllë=#{req['post_width'].to_f.round(1)} • Gap=#{req['door_post_gap'].to_f.round(1)} mm. Traversat sipër=#{nt}; shtyllë 90°=#{np90}; return=#{nr}."}
    end

    def apply(req)
      inst=find_target(req['pid']||@target_pid);raise 'Korpusi nuk u gjet.' unless inst
      req=merge_apply_scope(inst,req)
      normalize_blind_zones!(req)
      m=Sketchup.active_model;m.start_operation('Corner Cabinet Editor PRO — Apliko',true)
      scope=req['apply_scope'].to_s
      if %w[blind door post total zones].include?(scope)
        result=apply_zone_in_place(inst,req)
        m.commit_operation
        return result
      end
      ni=rebuild_family(inst,req);is_under=under_stairs_family?(req['family']);remove_generated(ni.definition) unless is_under
      fam=FAMILIES.find{|f|f['id']==req['family'].to_s};np90=is_under ? 0 : add_second_post_90(ni.definition,fam,req);nr=is_under ? 0 : add_return_panel(ni.definition,fam,req)
      ns=is_under ? 0 : add_extra_shelves(ni.definition,req);nc=add_custom_parts(ni.definition,req['custom_parts'])
      settings=settings_hash(req)
      d=ni.definition;d.set_attribute(DICT,'enabled',true);d.set_attribute(DICT,'version',VERSION);d.set_attribute(DICT,'settings_json',JSON.generate(settings));d.set_attribute(aj::DICT,'corner_hardware_preset',req['hardware'].to_s);d.set_attribute(aj::DICT,'corner_editor_ready',true);d.set_attribute(aj::DICT,'under_stairs',is_under);d.set_attribute(aj::DICT,'cut_angle_deg',d.get_attribute(DICT,'slope_angle_deg',0).to_f) if is_under
      m.commit_operation;m.active_view.invalidate;aj.refresh_ui rescue nil
      scope_label={'blind'=>'vetëm PJESA E VERBËR','door'=>'vetëm PJESA ME DERË','zones'=>'BLIND + DERË','all'=>'i gjithë korpusi'}[scope] || 'i gjithë korpusi'
      {'ok'=>true,'pid'=>pid(ni),'message'=>"Corner PRO: u aplikua #{scope_label}. W=#{req['width'].to_f.round(1)} mm • Derë=#{req['front_width'].to_f.round(1)} • Shtyllë=#{req['post_width'].to_f.round(1)} • Blind=#{req['blind_width'].to_f.round(1)}. Shtyllë 90°: #{np90}; return panel: #{nr}; rafte shtesë: #{ns}; panele custom: #{nc}."}
    rescue=>e;m.abort_operation rescue nil;raise e;end

    def enabled_definition?(d);d&&(d.get_attribute(DICT,'enabled',false) rescue false) ? true:false;end
    def with_disabled(d);old=d.get_attribute(DICT,'enabled',false) rescue false;d.set_attribute(DICT,'enabled',false) rescue nil;yield;ensure;d.set_attribute(DICT,'enabled',old) rescue nil;end
    def generated_rows(d)
      aj.part_entities_recursive(d.entities).select{|e|(e.get_attribute(DICT,'generated',false) rescue false)}.map do |e|
        edge=JSON.parse(e.get_attribute(aj::PART_DICT,'edge_json','{}').to_s) rescue {}
        {'code'=>e.get_attribute(aj::PART_DICT,'code','').to_s,'name'=>e.get_attribute(aj::PART_DICT,'name','Panel këndi').to_s,'role'=>e.get_attribute(aj::PART_DICT,'role','CustomPanel').to_s,
         'length'=>e.get_attribute(aj::PART_DICT,'cut_length_mm',0).to_f,'width'=>e.get_attribute(aj::PART_DICT,'cut_width_mm',0).to_f,'thickness'=>e.get_attribute(aj::PART_DICT,'cut_thickness_mm',0).to_f,'quantity'=>1,
         'material'=>e.get_attribute(aj::PART_DICT,'material','').to_s,'decor'=>e.get_attribute(aj::PART_DICT,'decor','').to_s,'grain'=>'auto','edge'=>edge,'category'=>'Panel',
         'shape'=>e.get_attribute(aj::PART_DICT,'shape','RECT').to_s,'cut_angle_deg'=>e.get_attribute(aj::PART_DICT,'cut_angle_deg',0).to_f,'cut_angle_edge'=>e.get_attribute(aj::PART_DICT,'cut_angle_edge','').to_s,'slope_side'=>e.get_attribute(aj::PART_DICT,'slope_side','').to_s,
         'notes'=>(e.get_attribute(aj::PART_DICT,'cut_angle_deg',0).to_f.abs>0.01 ? "Corner Editor PRO — kënd prerjeje #{e.get_attribute(aj::PART_DICT,'cut_angle_deg',0).to_f.round(2)}° • #{e.get_attribute(aj::PART_DICT,'cut_angle_edge','')}" : 'Corner Editor PRO — komponent real'),'ops'=>[],'nestable'=>true,'source'=>'corner_editor_pro'}
      end
    end
    def merge_rows(inst,base_rows)
      rows=Array(base_rows)+generated_rows(inst.definition);hw=inst.definition.get_attribute(aj::DICT,'corner_hardware_preset','none').to_s
      if hw!='none';rows<<{'code'=>"CORNER-HW-#{hw.upcase}",'name'=>"Mekanizëm këndi #{hw}",'role'=>'CornerHardware','length'=>0,'width'=>0,'thickness'=>0,'quantity'=>1,'material'=>'Hardware','decor'=>'','grain'=>'','edge'=>{},'category'=>'Hardware','notes'=>'Preset nga Corner Cabinet Editor PRO; verifiko artikullin final të prodhuesit.','ops'=>[],'nestable'=>false,'source'=>'corner_editor_pro'};end
      rows
    end
  end
end
