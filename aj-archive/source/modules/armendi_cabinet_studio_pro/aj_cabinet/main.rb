# encoding: UTF-8
require 'sketchup.rb'
require 'json'
require 'fileutils'
require 'csv'
require 'securerandom'
require 'cgi'
require 'digest'
require 'uri'
require 'base64'
require 'rexml/document'
require 'rexml/formatters/default'
require 'zlib'
require 'time'

module AJCabinetProductionSystem
  extend self

  EXTENSION_NAME = 'AJ Cabinet Production System'.freeze unless const_defined?(:EXTENSION_NAME)
  EXTENSION_VERSION = '5.6.106'.freeze unless const_defined?(:EXTENSION_VERSION)
  DICT = 'AJ_CABINET_SYSTEM'.freeze
  PART_DICT = 'AJ_CABINET_PART'.freeze
  MODEL_DICT = 'AJ_CABINET_PROJECT'.freeze
  DATA_DIR = File.join(__dir__, 'data').freeze
  UI_FILE = File.join(__dir__, 'ui', 'index.html').freeze
  QUICK_UI_FILE = File.join(__dir__, 'ui', 'quick_editor.html').freeze
  PART_QUICK_UI_FILE = File.join(__dir__, 'ui', 'part_quick_editor.html').freeze
  MODULE_UI_FILE = File.join(__dir__, 'ui', 'module_editor.html').freeze
  CNC_FRONT_UI_FILE = File.join(__dir__, 'ui', 'cnc_front_editor.html').freeze
  FRONT_EDITOR_UI_FILE = File.join(__dir__, 'ui', 'front_editor.html').freeze
  MATERIAL_EDITOR_UI_FILE = File.join(__dir__, 'ui', 'material_editor.html').freeze
  DRAWER_GOLA_UI_FILE = File.join(__dir__, 'ui', 'drawer_gola_editor.html').freeze
  DRAWER_STANDARD_UI_FILE = File.join(__dir__, 'ui', 'drawer_standard_editor.html').freeze
  MACHINE_EXPORT_UI_FILE = File.join(__dir__, 'ui', 'machine_export.html').freeze
  MACHINE_EXPORT_PROFILES = [
    {'id'=>'generic_beam','maker'=>'UNIVERSAL','family'=>'Beam / Panel Saw','models'=>'Çdo sharrë horizontale me import listash','type'=>'Beam saw','compat'=>'adaptive','bridge'=>'Adaptive CSV / PTX / DXF / TXT','note'=>'Profil universal. Për format native përdor sample real nga software-i i makinës.'},
    {'id'=>'generic_vertical','maker'=>'UNIVERSAL','family'=>'Vertical Panel Saw','models'=>'Çdo sharrë vertikale panelesh','type'=>'Vertical saw','compat'=>'adaptive','bridge'=>'Adaptive CSV / PTX / TXT','note'=>'Listë operatori + bridge i konfigurueshëm.'},

    {'id'=>'homag_cutrite','maker'=>'HOMAG','family'=>'Cut Rite V11 / V12','models'=>'Cut Rite / Magi-Cut — Parts & Boards','type'=>'Optimizer software','compat'=>'ptx_verified','bridge'=>'PTX Pattern Exchange V1.16 / CSV / XLS(X)','note'=>'REKOMANDUAR: PTX Parts & Boards. CSV kërkon mapping sipas instalimit të Cut Rite.'},
    {'id'=>'homag_s100','maker'=>'HOMAG','family'=>'SAWTEQ','models'=>'S-100 / B-130','type'=>'Beam saw','compat'=>'ptx_verified','bridge'=>'Cut Rite PTX / intelliDivide / CADmatic','note'=>'PTX dërgon parts + boards te Cut Rite; .SAW gjenerohet nga software HOMAG.'},
    {'id'=>'homag_s200','maker'=>'HOMAG','family'=>'SAWTEQ','models'=>'S-200','type'=>'Beam saw','compat'=>'ptx_verified','bridge'=>'Cut Rite PTX / intelliDivide / CADmatic','note'=>'PTX V1.16 për Cut Rite. Mos përdor CSV universal pa mapping.'},
    {'id'=>'homag_s300','maker'=>'HOMAG','family'=>'SAWTEQ','models'=>'S-300','type'=>'Beam saw','compat'=>'ptx_verified','bridge'=>'Cut Rite PTX / intelliDivide / CADmatic','note'=>'PTX V1.16 për parts + boards; controller .SAW mbetet vendor-generated.'},
    {'id'=>'homag_s400','maker'=>'HOMAG','family'=>'SAWTEQ','models'=>'S-400','type'=>'Beam saw','compat'=>'ptx_verified','bridge'=>'Cut Rite PTX / intelliDivide','note'=>'PTX V1.16 është profili primar i importit në Cut Rite.'},
    {'id'=>'homag_s500','maker'=>'HOMAG','family'=>'SAWTEQ','models'=>'S-500 / high performance','type'=>'Beam saw','compat'=>'ptx_verified','bridge'=>'Cut Rite PTX / intelliDivide','note'=>'PTX V1.16 për Cut Rite; .SAW nuk fabrikohet pa workflow HOMAG.'},
    {'id'=>'homag_holzma','maker'=>'HOMAG / HOLZMA','family'=>'Legacy panel saws','models'=>'HPP / HPL / HKL families','type'=>'Beam saw','compat'=>'ptx_verified','bridge'=>'Cut Rite / HolzLink / CadLink PTX','note'=>'Cut Rite V8+ mund të importojë PTX; transferi te saw varet nga HolzLink/CadLink/CADmatic.'},

    {'id'=>'biesse_bopti','maker'=>'BIESSE','family'=>'B_OPTI / OptiPlanning','models'=>'Biesse optimizers / cutting list workflow','type'=>'Optimizer software','compat'=>'xml_bridge','bridge'=>'Cut-list import / OSI XML Link','note'=>'B_OPTI importon cutting lists; XML OSI kërkon opsionin XML import të aktivizuar.'},
    {'id'=>'biesse_sk4','maker'=>'BIESSE','family'=>'SELCO','models'=>'SK 4','type'=>'Beam saw','compat'=>'xml_bridge','bridge'=>'OptiPlanning / OSI XML Link','note'=>'XML CutList bridge. PROGRAM XML direkt ka Chk vendor dhe nuk fabrikohet.'},
    {'id'=>'biesse_sk6','maker'=>'BIESSE','family'=>'SELCO','models'=>'SK 6','type'=>'Beam saw','compat'=>'xml_bridge','bridge'=>'OptiPlanning / OSI XML Link','note'=>'XML CutList bridge; XML import duhet të jetë aktiv në OSI.'},
    {'id'=>'biesse_wn2','maker'=>'BIESSE','family'=>'SELCO','models'=>'WN 2','type'=>'Beam saw','compat'=>'xml_bridge','bridge'=>'OptiPlanning / OSI XML Link','note'=>'XML CutList bridge; PTX mund të përdoret vetëm kur instalimi e mbështet.'},
    {'id'=>'biesse_wn6','maker'=>'BIESSE','family'=>'SELCO','models'=>'WN 6','type'=>'Beam saw','compat'=>'xml_bridge','bridge'=>'OptiPlanning / OSI XML Link','note'=>'XML CutList bridge me material, grain dhe edge metadata.'},

    {'id'=>'holzher_tectra','maker'=>'HOLZ-HER','family'=>'TECTRA / CUT CONTROL 2','models'=>'TECTRA 6120 classic / lift / power / dynamic','type'=>'Beam saw','compat'=>'csv_verified','bridge'=>'EASY-PLAN / OPTI-CUT / OPTI-PRO / OPTI-BASE','note'=>'HOLZ-HER dokumenton CSV interface. Për kolonat ekzakte të instalimit përdor Learn From Sample.'},
    {'id'=>'holzher_zentrex','maker'=>'HOLZ-HER','family'=>'ZENTREX / CUT CONTROL 2','models'=>'ZENTREX 6215 families','type'=>'Beam saw','compat'=>'csv_verified','bridge'=>'EASY-PLAN / OPTI-CUT / OPTI-PRO','note'=>'CSV import është i dokumentuar në CUT CONTROL 2.'},
    {'id'=>'holzher_sector','maker'=>'HOLZ-HER','family'=>'SECTOR / Opti-Base V-Cut','models'=>'SECTOR 1255 / 1257 / 1260 / 1262 families','type'=>'Vertical saw','compat'=>'csv_verified','bridge'=>'Opti-Base V-Cut CSV','note'=>'Parts lists mund të importohen nga CSV / branch programs.'},
    {'id'=>'holzher_cut85','maker'=>'HOLZ-HER','family'=>'CUT 85 / Template Native','models'=>'CUT 85 — HHA / NCR sipas template-it real','type'=>'Panel saw','compat'=>'template_native','bridge'=>'template real / ZIP ose import një-nga-një','note'=>'Ngarko HHA/NCR real nga makina ose ZIP. Template-at ruhen vetëm intern; eksporti krijon vetëm fajllat e rinj nga Cut List dhe nuk kopjon template statik.'},

    {'id'=>'scm_maestro','maker'=>'SCM','family'=>'Maestro Optiwise / Converter Cut','models'=>'SCM beam saw software','type'=>'Optimizer software','compat'=>'csv_ptx_verified','bridge'=>'Optiwise CSV / Converter CUT PTX (pas optimizimit)','note'=>'Importi i listës: CSV. Maestro Converter Cut përdor PTX si urë nga një optimizer i jashtëm pas optimizimit; PTX parts-only nuk pretendohet si program direkt i sharrës.'},
    {'id'=>'scm_gabbiani_p','maker'=>'SCM','family'=>'Gabbiani P','models'=>'Gabbiani P series','type'=>'Beam saw','compat'=>'csv_ptx_verified','bridge'=>'Maestro Optiwise CSV / Converter CUT','note'=>'CSV për cut-list import; PTX përdoret në workflow-in e Converter Cut nga optimizer i jashtëm.'},
    {'id'=>'scm_gabbiani_s','maker'=>'SCM','family'=>'Gabbiani S','models'=>'Gabbiani S series','type'=>'Beam saw','compat'=>'csv_ptx_verified','bridge'=>'Maestro Optiwise CSV / Converter CUT','note'=>'CSV për cut-list import; PTX bridge është workflow pas optimizimit me Converter Cut.'},
    {'id'=>'scm_gabbiani_g2','maker'=>'SCM','family'=>'Gabbiani G2 / GT2','models'=>'G2 / GT2','type'=>'Beam saw','compat'=>'csv_ptx_verified','bridge'=>'Maestro Optiwise CSV / Converter CUT','note'=>'CSV për cut-list import; PTX bridge kur Converter Cut është i licencuar dhe merr output nga optimizer.'},

    {'id'=>'giben_optisave','maker'=>'GIBEN','family'=>'Optisave / G-Vision','models'=>'Giben beam saw families','type'=>'Beam saw','compat'=>'vendor_bridge','bridge'=>'Optisave AC/AD / CPOUT → Optilink','note'=>'AC/AD/CPOUT janë vendor workflows; pa sample/spec nuk fabrikohet native. Përdor Learn From Sample ose PTX/CSV vetëm nëse software-i yt e importon.'},
    {'id'=>'schelling_hpo','maker'=>'SCHELLING','family'=>'HPO / saw controllers','models'=>'fh / fx families','type'=>'Beam saw','compat'=>'vendor_bridge','bridge'=>'HPO / PRV','note'=>'PRV/HPO janë version-specifikë. Kërkohet sample real nga instalimi.'},
    {'id'=>'sigma_wincut','maker'=>'SCM / SIGMA','family'=>'WinCut','models'=>'Sigma saws — WinCut 5 / 12 families','type'=>'Beam saw','compat'=>'vendor_bridge','bridge'=>'Sigma90 / WinCut 12','note'=>'Output-i ndryshon sipas versionit WinCut; përdor sample real.'},
    {'id'=>'format4_ardis','maker'=>'FORMAT4 / FELDER','family'=>'kappa / Ardis','models'=>'kappa automatic / sliding saw families','type'=>'Beam saw','compat'=>'adaptive','bridge'=>'Ardis Cutting Optimisation','note'=>'Import/export varet nga konfigurimi Ardis; përdor sample mapping.'},
    {'id'=>'striebig','maker'=>'STRIEBIG','family'=>'Vertical panel saws','models'=>'STANDARD / EVOLUTION / CONTROL families','type'=>'Vertical saw','compat'=>'adaptive','bridge'=>'CSV / office optimizer bridge','note'=>'CSV neutral/custom; verifiko template-in e kontrollorit.'},

    {'id'=>'blue_elephant','maker'=>'BLUE ELEPHANT','family'=>'Computer Beam Saw','models'=>'ELECNC 280 / 330 / 380 / 420 families','type'=>'China beam saw','compat'=>'adaptive','bridge'=>'Optimization software / intelligent data import','note'=>'Prodhuesi dokumenton compatibility me optimization software, por jo skemën publike. Përdor Adaptive CSV + Learn From Sample.'},
    {'id'=>'nanxing','maker'=>'NANXING','family'=>'Computer Panel Saw','models'=>'NP / NPL computer saw families','type'=>'China beam saw','compat'=>'adaptive','bridge'=>'Open software interface / program import','note'=>'Nanxing dokumenton open interface/program import; skema ndryshon sipas software-it. Përdor sample real.'},
    {'id'=>'kdt','maker'=>'KDT','family'=>'Panel / Beam Saw','models'=>'KDT panel saw families','type'=>'China beam saw','compat'=>'adaptive','bridge'=>'ERP / optimizer interface','note'=>'Profil adaptiv; për native output kërkohet sample nga kontrollori/software-i.'},
    {'id'=>'hold_china','maker'=>'HOLD / HICAS / CHINA OEM','family'=>'Computer Beam Saw','models'=>'OEM beam saw families','type'=>'China beam saw','compat'=>'adaptive','bridge'=>'Adaptive CSV / XML-template learning','note'=>'Shumë OEM përdorin software të ndryshëm. Mos supozo format; përdor sample real.'},
    {'id'=>'radeka_unknown','maker'=>'RADEKA? / CHINA OEM','family'=>'Model i paidentifikuar — Adaptive','models'=>'Emri/modeli duhet verifikuar nga etiketa ose sample','type'=>'China beam saw','compat'=>'adaptive','bridge'=>'Adaptive CSV / PTX / sample mapping','note'=>'Nuk u gjet një skemë publike e verifikueshme për emrin Radeka; përdor sample real nga software-i i sharrës.'},
    {'id'=>'china_oem','maker'=>'CHINA OEM / TJETËR','family'=>'Beam Saw — Adaptive','models'=>'Blue Elephant / Nanxing / KDT / HOLD / marka tjera','type'=>'China beam saw','compat'=>'adaptive','bridge'=>'Adaptive CSV / PTX / sample mapping','note'=>'Për marka të paidentifikuara (p.sh. emër/model i panjohur), ngarko sample nga software-i i makinës.'},
    {'id'=>'custom','maker'=>'TJETER / CUSTOM','family'=>'Makineri tjetër','models'=>'Çdo prodhues/model','type'=>'Custom','compat'=>'adaptive','bridge'=>'CSV / PTX / DXF / TXT / Print / JSON','note'=>'Përdor sample real për mapping; formatet native pronësore nuk shpiken.'}
  ].freeze

  USER_DATA_DIR = File.join((ENV['LOCALAPPDATA'] || ENV['APPDATA'] || Dir.home), 'AJ_Cabinet_Production_System').freeze
  USER_MATERIAL_DIR = File.join(USER_DATA_DIR, 'Materialet_Perdoruesit').freeze
  USER_MATERIAL_INDEX = File.join(USER_DATA_DIR, 'materialet_perdoruesit.json').freeze
  USER_MATERIAL_FOLDER_INDEX = File.join(USER_DATA_DIR, 'material_library_folders.json').freeze
  MACHINE_MATERIAL_DB_FILE = File.join(USER_DATA_DIR, 'machine_materials.json').freeze
  GLOBAL_PRODUCTION_PREFS_FILE = File.join(USER_DATA_DIR, 'production_material_defaults.json').freeze
  DEFAULT_MATERIAL_DIR = File.join(__dir__, 'assets', 'materials', 'default').freeze
  CATALOG_INDEX_FILE = File.join(DATA_DIR, 'catalog_index.json').freeze
  GOLA_INDEX_FILE = File.join(DATA_DIR, 'gola_index.json').freeze
  AUX_FILE = File.join(DATA_DIR, 'aux_data.json').freeze
  HANDLES_DB_FILE = File.join(DATA_DIR, 'handles.json').freeze
  ICON_DIR = File.join(__dir__, 'icons').freeze
  REFERENCE_DIR = File.join(__dir__, 'reference_models').freeze
  REFERENCE_MODELS = {
    'base_300' => File.join(REFERENCE_DIR, 'G25_BZ_300_1D_ANOD_REFERENCE.skp'),
    'fridge_177' => File.join(REFERENCE_DIR, 'G25_FR_177_1D_2100_BLACK_REFERENCE.skp')
  }.freeze

  WARDROBE_REFERENCE_DIR = File.join(REFERENCE_DIR, 'wardrobes').freeze
  WARDROBE_REFERENCE_MODELS = {
    'WR-01' => {'file'=>File.join(WARDROBE_REFERENCE_DIR, 'WR-01-NDARJE-RAFTE.skp'),'name'=>'Dollap me ndarje dhe rafte'},
    'WR-02' => {'file'=>File.join(WARDROBE_REFERENCE_DIR, 'WR-02-NDARJE-POSHT-RAFTE.skp'),'name'=>'Dollap me ndarje poshtë dhe rafte'},
    'WR-03' => {'file'=>File.join(WARDROBE_REFERENCE_DIR, 'WR-03-RAFT-VARRESE.skp'),'name'=>'Dollap me një raft dhe varëse'},
    'WR-04' => {'file'=>File.join(WARDROBE_REFERENCE_DIR, 'WR-04-RAFTE-3-FIOKA.skp'),'name'=>'Dollap me rafte dhe 3 fioka'},
    'WR-05' => {'file'=>File.join(WARDROBE_REFERENCE_DIR, 'WR-05-RAFTE.skp'),'name'=>'Dollap me rafte'},
    'WR-06' => {'file'=>File.join(WARDROBE_REFERENCE_DIR, 'WR-06-XHAM-RAFTE.skp'),'name'=>'Dollap me dyer xhami dhe rafte'},
    'WR-07' => {'file'=>File.join(WARDROBE_REFERENCE_DIR, 'WR-07-50CM.skp'),'name'=>'Dollap 50 cm'},
    'KMXH40-K250' => {'file'=>File.join(REFERENCE_DIR, 'glass', 'KMXH40CM_K250.skp'),'name'=>'Vitrinë KMXH 400 — kornizë e zezë / xham i tymosur'}
  }.freeze
  WARDROBE_REFERENCE_SHA256 = {
    'WR-01' => 'aea58f8988f2db2f1ab0b2029b3d5ba371800b09e84c00d02bc2884ca31a92f8',
    'WR-02' => '91835deaa0731642e71aef05c37e459c9775fa30b64dc98e19e14ad30f2e3616',
    'WR-03' => '1205b747975136b2bdd6abd734f93461b27f01f4ed8024a854ca7f4b2194b29c',
    'WR-04' => '293de0d9cc7e29e430f6164cdc5b27eb8fb59eeba00427098a156767bbba80ae',
    'WR-05' => 'a6f7de375feeeaa187b7da1514b684d3a17930891b4a581dd6867a54e2f7773c',
    'WR-06' => '106b4d086838dc44f2a50327ce8d41da07f87f77e3dd1d6d0549ee2ab46d2570',
    'WR-07' => '06eff0b18e51b43a3daf7c8da608a135568184f05e4d45592627ee03e15f2363',
    'KMXH40-K250' => 'b6b10c6543eabbb42b488217bbc5df2bd78a4ed7c91a0b90d70f66bb7949be93'
  }.freeze

  REFERENCE_MASTER_SHA256 = {
    'base_300' => '8b00dd3d6579ed7cfe160f416275c3aa1eca82bd8d9c246a2764744b75c08e1c',
    'fridge_177' => '3baddbeb420df63507419a71187a9027508dc60c6427bc7ea0808bb6db0f8601'
  }.freeze

  REFERENCE_MASTER_DIMS = {
    'base_300' => [300.0, 720.0, 560.0],
    'fridge_177' => [600.0, 2100.0, 560.0]
  }.freeze

  GOLA_FINISH_COLORS = {
    'ANOD' => '#AEB3B6',
    'BLACK' => '#202124',
    'GOLD' => '#C8A85A',
    'ANTH' => '#4B5055',
    'WHITE' => '#F0F0ED',
    'CHAMP' => '#C8B18C',
    'FRONT' => '#D7D7D7'
  }.freeze

  GOLA_FINISH_OPTIONS = [
    {'code'=>'ANOD','name'=>'Alumin i anodizuar mat'},
    {'code'=>'BLACK','name'=>'E zezë mat'},
    {'code'=>'GOLD','name'=>'Gold / Ari anodizuar'},
    {'code'=>'ANTH','name'=>'Antracit'},
    {'code'=>'WHITE','name'=>'E bardhë mat'},
    {'code'=>'CHAMP','name'=>'Shampanjë'},
    {'code'=>'FRONT','name'=>'Sipas ngjyrës së derës'}
  ].freeze



  # DOREZA / HANDLE LIBRARY v1.9.0 — 50 modele origjinale gjenerike.
  # Modelet ndryshohen parametrikisht nga paneli i korpusit dhe ruhen si hardware,
  # jo si panele për Nesting.
  HANDLE_MODELS = [
    {'code'=>'H01','name'=>'Lineare tubolare 96 mm','style'=>'bar_round','length_mm'=>96,'spacing_mm'=>64,'projection_mm'=>30,'diameter_mm'=>10,'orientation'=>'auto'},
    {'code'=>'H02','name'=>'Lineare tubolare 128 mm','style'=>'bar_round','length_mm'=>128,'spacing_mm'=>96,'projection_mm'=>30,'diameter_mm'=>10,'orientation'=>'auto'},
    {'code'=>'H03','name'=>'Lineare tubolare 160 mm','style'=>'bar_round','length_mm'=>160,'spacing_mm'=>128,'projection_mm'=>30,'diameter_mm'=>10,'orientation'=>'auto'},
    {'code'=>'H04','name'=>'Lineare tubolare 192 mm','style'=>'bar_round','length_mm'=>192,'spacing_mm'=>160,'projection_mm'=>30,'diameter_mm'=>10,'orientation'=>'auto'},
    {'code'=>'H05','name'=>'Lineare tubolare 224 mm','style'=>'bar_round','length_mm'=>224,'spacing_mm'=>192,'projection_mm'=>30,'diameter_mm'=>10,'orientation'=>'auto'},
    {'code'=>'H06','name'=>'Lineare tubolare 256 mm','style'=>'bar_round','length_mm'=>256,'spacing_mm'=>224,'projection_mm'=>30,'diameter_mm'=>10,'orientation'=>'auto'},
    {'code'=>'H07','name'=>'Lineare tubolare 320 mm','style'=>'bar_round','length_mm'=>320,'spacing_mm'=>288,'projection_mm'=>30,'diameter_mm'=>10,'orientation'=>'auto'},
    {'code'=>'H08','name'=>'Lineare tubolare 384 mm','style'=>'bar_round','length_mm'=>384,'spacing_mm'=>352,'projection_mm'=>30,'diameter_mm'=>10,'orientation'=>'auto'},
    {'code'=>'H09','name'=>'Lineare tubolare 448 mm','style'=>'bar_round','length_mm'=>448,'spacing_mm'=>416,'projection_mm'=>30,'diameter_mm'=>10,'orientation'=>'auto'},
    {'code'=>'H10','name'=>'Lineare tubolare 512 mm','style'=>'bar_round','length_mm'=>512,'spacing_mm'=>480,'projection_mm'=>30,'diameter_mm'=>10,'orientation'=>'auto'},
    {'code'=>'H11','name'=>'Lineare katrore 96 mm','style'=>'bar_square','length_mm'=>96,'spacing_mm'=>64,'projection_mm'=>28,'diameter_mm'=>10,'orientation'=>'auto'},
    {'code'=>'H12','name'=>'Lineare katrore 128 mm','style'=>'bar_square','length_mm'=>128,'spacing_mm'=>96,'projection_mm'=>28,'diameter_mm'=>10,'orientation'=>'auto'},
    {'code'=>'H13','name'=>'Lineare katrore 160 mm','style'=>'bar_square','length_mm'=>160,'spacing_mm'=>128,'projection_mm'=>28,'diameter_mm'=>10,'orientation'=>'auto'},
    {'code'=>'H14','name'=>'Lineare katrore 192 mm','style'=>'bar_square','length_mm'=>192,'spacing_mm'=>160,'projection_mm'=>28,'diameter_mm'=>10,'orientation'=>'auto'},
    {'code'=>'H15','name'=>'Lineare katrore 224 mm','style'=>'bar_square','length_mm'=>224,'spacing_mm'=>192,'projection_mm'=>28,'diameter_mm'=>10,'orientation'=>'auto'},
    {'code'=>'H16','name'=>'Lineare katrore 256 mm','style'=>'bar_square','length_mm'=>256,'spacing_mm'=>224,'projection_mm'=>28,'diameter_mm'=>10,'orientation'=>'auto'},
    {'code'=>'H17','name'=>'Lineare katrore 288 mm','style'=>'bar_square','length_mm'=>288,'spacing_mm'=>256,'projection_mm'=>28,'diameter_mm'=>10,'orientation'=>'auto'},
    {'code'=>'H18','name'=>'Lineare katrore 320 mm','style'=>'bar_square','length_mm'=>320,'spacing_mm'=>288,'projection_mm'=>28,'diameter_mm'=>10,'orientation'=>'auto'},
    {'code'=>'H19','name'=>'T-Bar 64 mm','style'=>'t_bar','length_mm'=>64,'spacing_mm'=>40,'projection_mm'=>30,'diameter_mm'=>9,'orientation'=>'auto'},
    {'code'=>'H20','name'=>'T-Bar 96 mm','style'=>'t_bar','length_mm'=>96,'spacing_mm'=>72,'projection_mm'=>30,'diameter_mm'=>9,'orientation'=>'auto'},
    {'code'=>'H21','name'=>'T-Bar 128 mm','style'=>'t_bar','length_mm'=>128,'spacing_mm'=>104,'projection_mm'=>30,'diameter_mm'=>9,'orientation'=>'auto'},
    {'code'=>'H22','name'=>'T-Bar 160 mm','style'=>'t_bar','length_mm'=>160,'spacing_mm'=>136,'projection_mm'=>30,'diameter_mm'=>9,'orientation'=>'auto'},
    {'code'=>'H23','name'=>'T-Bar 192 mm','style'=>'t_bar','length_mm'=>192,'spacing_mm'=>168,'projection_mm'=>30,'diameter_mm'=>9,'orientation'=>'auto'},
    {'code'=>'H24','name'=>'T-Bar 256 mm','style'=>'t_bar','length_mm'=>256,'spacing_mm'=>232,'projection_mm'=>30,'diameter_mm'=>9,'orientation'=>'auto'},
    {'code'=>'H25','name'=>'Knob rrethore Ø20 mm','style'=>'knob_round','length_mm'=>20,'spacing_mm'=>0,'projection_mm'=>28,'diameter_mm'=>20,'orientation'=>'auto'},
    {'code'=>'H26','name'=>'Knob rrethore Ø24 mm','style'=>'knob_round','length_mm'=>24,'spacing_mm'=>0,'projection_mm'=>28,'diameter_mm'=>24,'orientation'=>'auto'},
    {'code'=>'H27','name'=>'Knob rrethore Ø28 mm','style'=>'knob_round','length_mm'=>28,'spacing_mm'=>4,'projection_mm'=>28,'diameter_mm'=>28,'orientation'=>'auto'},
    {'code'=>'H28','name'=>'Knob rrethore Ø32 mm','style'=>'knob_round','length_mm'=>32,'spacing_mm'=>8,'projection_mm'=>28,'diameter_mm'=>32,'orientation'=>'auto'},
    {'code'=>'H29','name'=>'Knob rrethore Ø36 mm','style'=>'knob_round','length_mm'=>36,'spacing_mm'=>12,'projection_mm'=>28,'diameter_mm'=>36,'orientation'=>'auto'},
    {'code'=>'H30','name'=>'Knob rrethore Ø40 mm','style'=>'knob_round','length_mm'=>40,'spacing_mm'=>16,'projection_mm'=>28,'diameter_mm'=>40,'orientation'=>'auto'},
    {'code'=>'H31','name'=>'Knob katrore 20 mm','style'=>'knob_square','length_mm'=>20,'spacing_mm'=>0,'projection_mm'=>27,'diameter_mm'=>20,'orientation'=>'auto'},
    {'code'=>'H32','name'=>'Knob katrore 25 mm','style'=>'knob_square','length_mm'=>25,'spacing_mm'=>1,'projection_mm'=>27,'diameter_mm'=>25,'orientation'=>'auto'},
    {'code'=>'H33','name'=>'Knob katrore 30 mm','style'=>'knob_square','length_mm'=>30,'spacing_mm'=>6,'projection_mm'=>27,'diameter_mm'=>30,'orientation'=>'auto'},
    {'code'=>'H34','name'=>'Knob katrore 35 mm','style'=>'knob_square','length_mm'=>35,'spacing_mm'=>11,'projection_mm'=>27,'diameter_mm'=>35,'orientation'=>'auto'},
    {'code'=>'H35','name'=>'Cup / guaskë 64 mm','style'=>'cup','length_mm'=>64,'spacing_mm'=>40,'projection_mm'=>24,'diameter_mm'=>8,'orientation'=>'horizontal'},
    {'code'=>'H36','name'=>'Cup / guaskë 96 mm','style'=>'cup','length_mm'=>96,'spacing_mm'=>72,'projection_mm'=>24,'diameter_mm'=>8,'orientation'=>'horizontal'},
    {'code'=>'H37','name'=>'Cup / guaskë 128 mm','style'=>'cup','length_mm'=>128,'spacing_mm'=>104,'projection_mm'=>24,'diameter_mm'=>8,'orientation'=>'horizontal'},
    {'code'=>'H38','name'=>'Cup / guaskë 160 mm','style'=>'cup','length_mm'=>160,'spacing_mm'=>136,'projection_mm'=>24,'diameter_mm'=>8,'orientation'=>'horizontal'},
    {'code'=>'H39','name'=>'Cup / guaskë 192 mm','style'=>'cup','length_mm'=>192,'spacing_mm'=>168,'projection_mm'=>24,'diameter_mm'=>8,'orientation'=>'horizontal'},
    {'code'=>'H40','name'=>'Edge Pull 100 mm','style'=>'edge_pull','length_mm'=>100,'spacing_mm'=>80,'projection_mm'=>18,'diameter_mm'=>6,'orientation'=>'horizontal'},
    {'code'=>'H41','name'=>'Edge Pull 150 mm','style'=>'edge_pull','length_mm'=>150,'spacing_mm'=>130,'projection_mm'=>18,'diameter_mm'=>6,'orientation'=>'horizontal'},
    {'code'=>'H42','name'=>'Edge Pull 200 mm','style'=>'edge_pull','length_mm'=>200,'spacing_mm'=>180,'projection_mm'=>18,'diameter_mm'=>6,'orientation'=>'horizontal'},
    {'code'=>'H43','name'=>'Edge Pull 300 mm','style'=>'edge_pull','length_mm'=>300,'spacing_mm'=>280,'projection_mm'=>18,'diameter_mm'=>6,'orientation'=>'horizontal'},
    {'code'=>'H44','name'=>'Edge Pull 450 mm','style'=>'edge_pull','length_mm'=>450,'spacing_mm'=>430,'projection_mm'=>18,'diameter_mm'=>6,'orientation'=>'horizontal'},
    {'code'=>'H45','name'=>'Hark klasik 96 mm','style'=>'arch','length_mm'=>96,'spacing_mm'=>68,'projection_mm'=>32,'diameter_mm'=>9,'orientation'=>'horizontal'},
    {'code'=>'H46','name'=>'Hark klasik 128 mm','style'=>'arch','length_mm'=>128,'spacing_mm'=>100,'projection_mm'=>32,'diameter_mm'=>9,'orientation'=>'horizontal'},
    {'code'=>'H47','name'=>'Hark klasik 160 mm','style'=>'arch','length_mm'=>160,'spacing_mm'=>132,'projection_mm'=>32,'diameter_mm'=>9,'orientation'=>'horizontal'},
    {'code'=>'H48','name'=>'Recessed 96 mm','style'=>'recessed','length_mm'=>96,'spacing_mm'=>76,'projection_mm'=>12,'diameter_mm'=>6,'orientation'=>'horizontal'},
    {'code'=>'H49','name'=>'Tab minimal 40 mm','style'=>'tab','length_mm'=>40,'spacing_mm'=>32,'projection_mm'=>16,'diameter_mm'=>5,'orientation'=>'horizontal'},
    {'code'=>'H50','name'=>'Tab minimal 80 mm','style'=>'tab','length_mm'=>80,'spacing_mm'=>64,'projection_mm'=>16,'diameter_mm'=>5,'orientation'=>'horizontal'}
  ].freeze

  HANDLE_FINISH_COLORS = {
    'INOX'=>'#A9ADB0','BLACK'=>'#202124','GOLD'=>'#C8A85A','CHROME'=>'#D5D9DD',
    'BRONZE'=>'#8A6542','WHITE'=>'#F2F2EF','ANTH'=>'#4B5055','FRONT'=>'#D7D7D7'
  }.freeze

  HANDLE_FINISH_OPTIONS = [
    {'code'=>'INOX','name'=>'Inox / nikel i krehur'},
    {'code'=>'BLACK','name'=>'E zezë mat'},
    {'code'=>'GOLD','name'=>'Gold / Ari'},
    {'code'=>'CHROME','name'=>'Krom'},
    {'code'=>'BRONZE','name'=>'Bronz'},
    {'code'=>'WHITE','name'=>'E bardhë mat'},
    {'code'=>'ANTH','name'=>'Antracit'},
    {'code'=>'FRONT','name'=>'Sipas ngjyrës së derës'}
  ].freeze

  DEFAULT_MATERIALS = [
    {'id'=>'DEFAULT-WHITE','name'=>'E bardhë','folder'=>'Ngjyrat bazë','manufacturer'=>'AJ Default','code'=>'WHITE','hex'=>'#F4F4F2','file'=>'E_BARDHE.png','default'=>true},
    {'id'=>'DEFAULT-BLACK','name'=>'E zezë','folder'=>'Ngjyrat bazë','manufacturer'=>'AJ Default','code'=>'BLACK','hex'=>'#1C1C1C','file'=>'E_ZEZE.png','default'=>true},
    {'id'=>'DEFAULT-LIGHT-GREY','name'=>'Gri e hapur','folder'=>'Ngjyrat bazë','manufacturer'=>'AJ Default','code'=>'LIGHT-GREY','hex'=>'#C9CDD1','file'=>'GRI_E_HAPUR.png','default'=>true},
    {'id'=>'DEFAULT-ANTHRACITE','name'=>'Antracit','folder'=>'Ngjyrat bazë','manufacturer'=>'AJ Default','code'=>'ANTHRACITE','hex'=>'#4A4F55','file'=>'ANTRACIT.png','default'=>true},
    {'id'=>'DEFAULT-BEIGE','name'=>'Bezhë','folder'=>'Ngjyrat bazë','manufacturer'=>'AJ Default','code'=>'BEIGE','hex'=>'#D8C3A5','file'=>'BEZHE.png','default'=>true},
    {'id'=>'DEFAULT-CREAM','name'=>'Krem','folder'=>'Ngjyrat bazë','manufacturer'=>'AJ Default','code'=>'CREAM','hex'=>'#EEE3C8','file'=>'KREM.png','default'=>true},
    {'id'=>'DEFAULT-BROWN','name'=>'Kafe','folder'=>'Ngjyrat bazë','manufacturer'=>'AJ Default','code'=>'BROWN','hex'=>'#7A5B43','file'=>'KAFE.png','default'=>true},
    {'id'=>'DEFAULT-NAVY','name'=>'Blu e errët','folder'=>'Ngjyrat bazë','manufacturer'=>'AJ Default','code'=>'NAVY','hex'=>'#263A5A','file'=>'BLU_E_ERRET.png','default'=>true},
    {'id'=>'DEFAULT-OLIVE','name'=>'Jeshile ulliri','folder'=>'Ngjyrat bazë','manufacturer'=>'AJ Default','code'=>'OLIVE','hex'=>'#6F7452','file'=>'JESHILE_ULIRI.png','default'=>true},
    {'id'=>'DEFAULT-BURGUNDY','name'=>'Bordo','folder'=>'Ngjyrat bazë','manufacturer'=>'AJ Default','code'=>'BURGUNDY','hex'=>'#6F2C3A','file'=>'BORDO.png','default'=>true}
  ].freeze


  # GOLA STANDARD CLEAN PROFILE ENGINE v1.8.4
  # User-approved visual rule: all horizontal GOLA cabinets use ONE clean
  # profile family without internal decorative/fixing ribs. Finish (aluminium,
  # black, gold, etc.) changes only the material/colour, never the geometry.
  # Upper/undertop and central profiles remain two installation sections of the
  # same clean family because they occupy different functional positions.
  GOLA_TECH = {
    'upper_clean' => {
      'manufacturer'=>'AJ Cabinet','code'=>'AJ-GOLA-U57-CLEAN','name'=>'GOLA Upper Clean',
      'section_height_mm'=>57.6,'section_depth_mm'=>24.5,
      'machining_height_mm'=>57.6,'machining_depth_mm'=>24.5,'machining_radius_mm'=>5.0,
      'wall_mm'=>1.6,'assembly'=>'Nën banak / upper — profil i pastër pa vija','stock_lengths_mm'=>[3900,4100],
      'reference'=>'Sipas korpusit SKP referencë: Upper 57.6 × 24.5 mm, vertikal në prerjen e anësores'
    },
    'central_clean' => {
      'manufacturer'=>'AJ Cabinet','code'=>'AJ-GOLA-C60-CLEAN','name'=>'GOLA Central Clean',
      'section_height_mm'=>73.0,'section_depth_mm'=>26.0,
      'machining_height_mm'=>73.0,'machining_depth_mm'=>26.0,'machining_radius_mm'=>5.0,
      'wall_mm'=>1.6,'assembly'=>'Mes fronteve / sirtarëve — profil i pastër pa vija','stock_lengths_mm'=>[3900,4100],
      'reference'=>'Sipas skemave teknike të përdoruesit: Central 73 × 26 mm'
    },

    # v1.9.3 — profile të tjera AJ, të zgjedhshme pa ndryshuar Standard Clean.
    # Janë variante gjeometrike të bibliotekës AJ; standardi ekzistues mbetet default.
    'upper_flat57' => {
      'manufacturer'=>'AJ Cabinet','code'=>'AJ-GOLA-U57-FLAT','name'=>'GOLA Upper Flat 57',
      'section_height_mm'=>57.0,'section_depth_mm'=>19.6,
      'machining_height_mm'=>57.0,'machining_depth_mm'=>19.6,'machining_radius_mm'=>4.0,
      'wall_mm'=>1.5,'assembly'=>'Upper i rrafshët / i cekët','stock_lengths_mm'=>[3900,4100]
    },
    'central_flat60' => {
      'manufacturer'=>'AJ Cabinet','code'=>'AJ-GOLA-C60-FLAT','name'=>'GOLA Central Flat 60',
      'section_height_mm'=>60.0,'section_depth_mm'=>24.3,
      'machining_height_mm'=>60.0,'machining_depth_mm'=>24.3,'machining_radius_mm'=>4.6,
      'wall_mm'=>1.5,'assembly'=>'Central i rrafshët 60 mm','stock_lengths_mm'=>[3900,4100]
    },
    'upper_slim45' => {
      'manufacturer'=>'AJ Cabinet','code'=>'AJ-GOLA-U45-SLIM','name'=>'GOLA Upper Slim 45',
      'section_height_mm'=>45.0,'section_depth_mm'=>20.0,
      'machining_height_mm'=>45.0,'machining_depth_mm'=>20.0,'machining_radius_mm'=>4.0,
      'wall_mm'=>1.5,'assembly'=>'Upper slim','stock_lengths_mm'=>[3900,4100]
    },
    'central_slim60' => {
      'manufacturer'=>'AJ Cabinet','code'=>'AJ-GOLA-C60-SLIM','name'=>'GOLA Central Slim 60',
      'section_height_mm'=>60.0,'section_depth_mm'=>22.0,
      'machining_height_mm'=>60.0,'machining_depth_mm'=>22.0,'machining_radius_mm'=>4.0,
      'wall_mm'=>1.5,'assembly'=>'Central slim','stock_lengths_mm'=>[3900,4100]
    },
    'upper_deep57' => {
      'manufacturer'=>'AJ Cabinet','code'=>'AJ-GOLA-U57-DEEP','name'=>'GOLA Upper Deep 57',
      'section_height_mm'=>57.6,'section_depth_mm'=>27.0,
      'machining_height_mm'=>57.6,'machining_depth_mm'=>27.0,'machining_radius_mm'=>5.0,
      'wall_mm'=>1.6,'assembly'=>'Upper deep','stock_lengths_mm'=>[3900,4100]
    },
    'central_deep73' => {
      'manufacturer'=>'AJ Cabinet','code'=>'AJ-GOLA-C73-DEEP','name'=>'GOLA Central Deep 73',
      'section_height_mm'=>73.0,'section_depth_mm'=>30.0,
      'machining_height_mm'=>73.0,'machining_depth_mm'=>30.0,'machining_radius_mm'=>5.0,
      'wall_mm'=>1.6,'assembly'=>'Central deep','stock_lengths_mm'=>[3900,4100]
    },
    'upper_soft60' => {
      'manufacturer'=>'AJ Cabinet','code'=>'AJ-GOLA-U60-SOFT','name'=>'GOLA Upper Soft C 60',
      'section_height_mm'=>60.0,'section_depth_mm'=>24.3,
      'machining_height_mm'=>60.0,'machining_depth_mm'=>24.3,'machining_radius_mm'=>6.0,
      'wall_mm'=>1.6,'assembly'=>'Upper me kthesë të butë','stock_lengths_mm'=>[3900,4100]
    },
    'central_soft73' => {
      'manufacturer'=>'AJ Cabinet','code'=>'AJ-GOLA-C73-SOFT','name'=>'GOLA Central Soft C 73',
      'section_height_mm'=>73.0,'section_depth_mm'=>26.0,
      'machining_height_mm'=>73.0,'machining_depth_mm'=>26.0,'machining_radius_mm'=>7.0,
      'wall_mm'=>1.6,'assembly'=>'Central me kthesë të butë','stock_lengths_mm'=>[3900,4100]
    },
    'upper_square50' => {
      'manufacturer'=>'AJ Cabinet','code'=>'AJ-GOLA-U50-SQUARE','name'=>'GOLA Upper Square 50',
      'section_height_mm'=>50.0,'section_depth_mm'=>22.0,
      'machining_height_mm'=>50.0,'machining_depth_mm'=>22.0,'machining_radius_mm'=>2.0,
      'wall_mm'=>1.6,'assembly'=>'Upper me kënde të drejta','stock_lengths_mm'=>[3900,4100]
    },
    'central_square68' => {
      'manufacturer'=>'AJ Cabinet','code'=>'AJ-GOLA-C68-SQUARE','name'=>'GOLA Central Square 68',
      'section_height_mm'=>68.0,'section_depth_mm'=>24.0,
      'machining_height_mm'=>68.0,'machining_depth_mm'=>24.0,'machining_radius_mm'=>2.0,
      'wall_mm'=>1.6,'assembly'=>'Central me kënde të drejta','stock_lengths_mm'=>[3900,4100]
    },
    'upper_round58' => {
      'manufacturer'=>'AJ Cabinet','code'=>'AJ-GOLA-U58-ROUND','name'=>'GOLA Upper Round C 58',
      'section_height_mm'=>58.0,'section_depth_mm'=>25.0,
      'machining_height_mm'=>58.0,'machining_depth_mm'=>25.0,'machining_radius_mm'=>10.0,
      'wall_mm'=>1.6,'assembly'=>'Upper C i rrumbullakosur','stock_lengths_mm'=>[3900,4100]
    },
    'central_round72' => {
      'manufacturer'=>'AJ Cabinet','code'=>'AJ-GOLA-C72-ROUND','name'=>'GOLA Central Round C 72',
      'section_height_mm'=>72.0,'section_depth_mm'=>27.0,
      'machining_height_mm'=>72.0,'machining_depth_mm'=>27.0,'machining_radius_mm'=>10.0,
      'wall_mm'=>1.6,'assembly'=>'Central C i rrumbullakosur','stock_lengths_mm'=>[3900,4100]
    },
    'upper_mini40' => {
      'manufacturer'=>'AJ Cabinet','code'=>'AJ-GOLA-U40-MINI','name'=>'GOLA Upper Mini 40',
      'section_height_mm'=>40.0,'section_depth_mm'=>18.0,
      'machining_height_mm'=>40.0,'machining_depth_mm'=>18.0,'machining_radius_mm'=>3.0,
      'wall_mm'=>1.4,'assembly'=>'Upper kompakt','stock_lengths_mm'=>[3000,3900,4100]
    },
    'central_mini52' => {
      'manufacturer'=>'AJ Cabinet','code'=>'AJ-GOLA-C52-MINI','name'=>'GOLA Central Mini 52',
      'section_height_mm'=>52.0,'section_depth_mm'=>20.0,
      'machining_height_mm'=>52.0,'machining_depth_mm'=>20.0,'machining_radius_mm'=>3.0,
      'wall_mm'=>1.4,'assembly'=>'Central kompakt','stock_lengths_mm'=>[3000,3900,4100]
    },
    'upper_wide65' => {
      'manufacturer'=>'AJ Cabinet','code'=>'AJ-GOLA-U65-WIDE','name'=>'GOLA Upper Wide 65',
      'section_height_mm'=>65.0,'section_depth_mm'=>26.0,
      'machining_height_mm'=>65.0,'machining_depth_mm'=>26.0,'machining_radius_mm'=>6.0,
      'wall_mm'=>1.8,'assembly'=>'Upper i gjerë','stock_lengths_mm'=>[3900,4100]
    },
    'central_wide80' => {
      'manufacturer'=>'AJ Cabinet','code'=>'AJ-GOLA-C80-WIDE','name'=>'GOLA Central Wide 80',
      'section_height_mm'=>80.0,'section_depth_mm'=>28.0,
      'machining_height_mm'=>80.0,'machining_depth_mm'=>28.0,'machining_radius_mm'=>6.0,
      'wall_mm'=>1.8,'assembly'=>'Central i gjerë','stock_lengths_mm'=>[3900,4100]
    },
    'upper_j52' => {
      'manufacturer'=>'AJ Cabinet','code'=>'AJ-GOLA-U52-J','name'=>'GOLA Upper J 52',
      'section_height_mm'=>52.0,'section_depth_mm'=>23.0,
      'machining_height_mm'=>52.0,'machining_depth_mm'=>23.0,'machining_radius_mm'=>4.0,
      'wall_mm'=>1.6,'assembly'=>'Upper tip J','stock_lengths_mm'=>[3900,4100]
    },
    'central_j66' => {
      'manufacturer'=>'AJ Cabinet','code'=>'AJ-GOLA-C66-J','name'=>'GOLA Central J 66',
      'section_height_mm'=>66.0,'section_depth_mm'=>25.0,
      'machining_height_mm'=>66.0,'machining_depth_mm'=>25.0,'machining_radius_mm'=>4.0,
      'wall_mm'=>1.6,'assembly'=>'Central tip J','stock_lengths_mm'=>[3900,4100]
    },
    # v3.1.0 — Profile L. Këto janë zgjedhje SHTESË; modelet ekzistuese
    # nuk ndryshohen automatikisht. Shape=L përdoret nga motori i profilit.
    'upper_l57' => {
      'manufacturer'=>'AJ Cabinet','code'=>'AJ-GOLA-U57-L','name'=>'GOLA Upper L Classic 57',
      'section_height_mm'=>57.0,'section_depth_mm'=>25.0,
      'machining_height_mm'=>57.0,'machining_depth_mm'=>25.0,'machining_radius_mm'=>2.0,
      'wall_mm'=>1.6,'shape'=>'L','return_mm'=>12.0,'assembly'=>'Upper profil L klasik','stock_lengths_mm'=>[3900,4100]
    },
    'central_l73' => {
      'manufacturer'=>'AJ Cabinet','code'=>'AJ-GOLA-C73-L','name'=>'GOLA Central L Double 73',
      'section_height_mm'=>73.0,'section_depth_mm'=>26.0,
      'machining_height_mm'=>73.0,'machining_depth_mm'=>26.0,'machining_radius_mm'=>2.0,
      'wall_mm'=>1.6,'shape'=>'L_DOUBLE','return_mm'=>13.0,'assembly'=>'Central profil L i dyfishtë','stock_lengths_mm'=>[3900,4100]
    },
    'upper_l45' => {
      'manufacturer'=>'AJ Cabinet','code'=>'AJ-GOLA-U45-L','name'=>'GOLA Upper L Slim 45',
      'section_height_mm'=>45.0,'section_depth_mm'=>20.0,
      'machining_height_mm'=>45.0,'machining_depth_mm'=>20.0,'machining_radius_mm'=>1.5,
      'wall_mm'=>1.5,'shape'=>'L','return_mm'=>10.0,'assembly'=>'Upper profil L slim','stock_lengths_mm'=>[3000,3900,4100]
    },
    'central_l60' => {
      'manufacturer'=>'AJ Cabinet','code'=>'AJ-GOLA-C60-L','name'=>'GOLA Central L Double 60',
      'section_height_mm'=>60.0,'section_depth_mm'=>22.0,
      'machining_height_mm'=>60.0,'machining_depth_mm'=>22.0,'machining_radius_mm'=>1.5,
      'wall_mm'=>1.5,'shape'=>'L_DOUBLE','return_mm'=>11.0,'assembly'=>'Central profil L slim','stock_lengths_mm'=>[3000,3900,4100]
    },
    'upper_l60_deep' => {
      'manufacturer'=>'AJ Cabinet','code'=>'AJ-GOLA-U60-LD','name'=>'GOLA Upper L Deep 60',
      'section_height_mm'=>60.0,'section_depth_mm'=>28.0,
      'machining_height_mm'=>60.0,'machining_depth_mm'=>28.0,'machining_radius_mm'=>2.0,
      'wall_mm'=>1.8,'shape'=>'L','return_mm'=>14.0,'assembly'=>'Upper profil L deep','stock_lengths_mm'=>[3900,4100]
    },
    'central_l80_deep' => {
      'manufacturer'=>'AJ Cabinet','code'=>'AJ-GOLA-C80-LD','name'=>'GOLA Central L Double 80',
      'section_height_mm'=>80.0,'section_depth_mm'=>30.0,
      'machining_height_mm'=>80.0,'machining_depth_mm'=>30.0,'machining_radius_mm'=>2.0,
      'wall_mm'=>1.8,'shape'=>'L_DOUBLE','return_mm'=>15.0,'assembly'=>'Central profil L deep','stock_lengths_mm'=>[3900,4100]
    },
    # Compatibility aliases: old projects may still reference the previous keys.
    # They all resolve to the SAME clean geometry in v1.8.3.
    'upper' => {
      'manufacturer'=>'AJ Cabinet','code'=>'AJ-GOLA-U57-CLEAN','name'=>'GOLA Upper Clean',
      'section_height_mm'=>57.6,'section_depth_mm'=>24.5,
      'machining_height_mm'=>57.6,'machining_depth_mm'=>24.5,'machining_radius_mm'=>5.0,
      'wall_mm'=>1.6,'assembly'=>'Nën banak / upper — profil i pastër pa vija','stock_lengths_mm'=>[3900,4100]
    },
    'central' => {
      'manufacturer'=>'AJ Cabinet','code'=>'AJ-GOLA-C60-CLEAN','name'=>'GOLA Central Clean',
      'section_height_mm'=>73.0,'section_depth_mm'=>26.0,
      'machining_height_mm'=>73.0,'machining_depth_mm'=>26.0,'machining_radius_mm'=>5.0,
      'wall_mm'=>1.6,'assembly'=>'Mes fronteve / sirtarëve — profil i pastër pa vija','stock_lengths_mm'=>[3900,4100]
    },
    'upper_flat' => {
      'manufacturer'=>'AJ Cabinet','code'=>'AJ-GOLA-U57-CLEAN','name'=>'GOLA Upper Clean',
      'section_height_mm'=>57.6,'section_depth_mm'=>24.5,
      'machining_height_mm'=>57.6,'machining_depth_mm'=>24.5,'machining_radius_mm'=>5.0,
      'wall_mm'=>1.6,'assembly'=>'Nën banak / upper — profil i pastër pa vija','stock_lengths_mm'=>[3900,4100]
    },
    'central_flat' => {
      'manufacturer'=>'AJ Cabinet','code'=>'AJ-GOLA-C60-CLEAN','name'=>'GOLA Central Clean',
      'section_height_mm'=>73.0,'section_depth_mm'=>26.0,
      'machining_height_mm'=>73.0,'machining_depth_mm'=>26.0,'machining_radius_mm'=>5.0,
      'wall_mm'=>1.6,'assembly'=>'Mes fronteve / sirtarëve — profil i pastër pa vija','stock_lengths_mm'=>[3900,4100]
    },
    'gola_r_central' => {
      'manufacturer'=>'AJ Cabinet','code'=>'AJ-GOLA-C60-CLEAN','name'=>'GOLA Central Clean',
      'section_height_mm'=>73.0,'section_depth_mm'=>26.0,'wall_mm'=>1.6,
      'machining_height_mm'=>73.0,'machining_depth_mm'=>26.0,'machining_radius_mm'=>5.0,
      'assembly'=>'Mes fronteve / sirtarëve — profil i pastër pa vija','stock_lengths_mm'=>[3900,4100]
    },
    'upper_smooth' => {
      'manufacturer'=>'AJ Cabinet','code'=>'AJ-GOLA-U57-CLEAN','name'=>'GOLA Upper Clean',
      'section_height_mm'=>57.6,'section_depth_mm'=>24.5,
      'machining_height_mm'=>57.6,'machining_depth_mm'=>24.5,'machining_radius_mm'=>5.0,
      'wall_mm'=>1.6,'assembly'=>'Nën banak / upper — profil i pastër pa vija','stock_lengths_mm'=>[3900,4100]
    },
    'central_smooth' => {
      'manufacturer'=>'AJ Cabinet','code'=>'AJ-GOLA-C60-CLEAN','name'=>'GOLA Central Clean',
      'section_height_mm'=>73.0,'section_depth_mm'=>26.0,
      'machining_height_mm'=>73.0,'machining_depth_mm'=>26.0,'machining_radius_mm'=>5.0,
      'wall_mm'=>1.6,'assembly'=>'Mes fronteve / sirtarëve — profil i pastër pa vija','stock_lengths_mm'=>[3900,4100]
    },
    'vertical_oven' => {
      'manufacturer'=>'AJ Cabinet','code'=>'AJ-GOLA-V-CLEAN','name'=>'GOLA vertikale Clean',
      'projection_mm'=>30.0,'section_envelope_mm'=>37.0,'panel_thickness_mm'=>[16,18],
      'wall_mm'=>1.6,'assembly'=>'Vertikale jashtë anësores — profil i pastër','stock_lengths_mm'=>[4500]
    },
    'vertical_side_18' => {
      'manufacturer'=>'AJ Cabinet','code'=>'AJ-GOLA-V-CLEAN','name'=>'GOLA vertikale Clean',
      'projection_mm'=>30.0,'overall_width_mm'=>48.3,'overall_depth_mm'=>36.5,'panel_thickness_mm'=>18.0,
      'wall_mm'=>1.6,'assembly'=>'Vertikale jashtë anësores — frigorifer/kolonë','stock_lengths_mm'=>[4500]
    },
    'gola_top' => {'width_mm'=>21.3,'lip_mm'=>18.6,'groove_depth_mm'=>8.0,'machining_mm'=>3.0,'board_mm'=>18.0,'assembly'=>'Top','stock_lengths_mm'=>[2350]},
    'vertical' => {'spacer_mm'=>30.0,'recommended_screw'=>'4.2 x 25 mm','assembly'=>['Side','Centre'],'stock_lengths_mm'=>[4500]}
  }.freeze

  # v1.9.3 — Standard Clean mbetet default; modelet e tjera janë zgjedhje shtesë.
  GOLA_PROFILE_SYSTEMS = {
    'AJ_STANDARD_CLEAN' => {
      'label'=>'AJ Standard Clean — Upper 57.6×24.5 / Central 73×26',
      'upper'=>'upper_clean','central'=>'central_clean','vertical_fridge'=>'vertical_side_18','vertical_tall'=>'vertical_oven'
    },
    'AJ_FLAT_57_60' => {
      'label'=>'AJ Flat — Upper 57×19.6 / Central 60×24.3',
      'upper'=>'upper_flat57','central'=>'central_flat60','vertical_fridge'=>'vertical_side_18','vertical_tall'=>'vertical_oven'
    },
    'AJ_SLIM_45_60' => {
      'label'=>'AJ Slim — Upper 45×20 / Central 60×22',
      'upper'=>'upper_slim45','central'=>'central_slim60','vertical_fridge'=>'vertical_side_18','vertical_tall'=>'vertical_oven'
    },
    'AJ_DEEP_57_73' => {
      'label'=>'AJ Deep — Upper 57.6×27 / Central 73×30',
      'upper'=>'upper_deep57','central'=>'central_deep73','vertical_fridge'=>'vertical_side_18','vertical_tall'=>'vertical_oven'
    },
    'AJ_SOFT_C' => {
      'label'=>'AJ Soft C — Upper 60×24.3 / Central 73×26',
      'upper'=>'upper_soft60','central'=>'central_soft73','vertical_fridge'=>'vertical_side_18','vertical_tall'=>'vertical_oven'
    },
    'AJ_SQUARE_C' => {
      'label'=>'AJ Square C — Upper 50×22 / Central 68×24',
      'upper'=>'upper_square50','central'=>'central_square68','vertical_fridge'=>'vertical_side_18','vertical_tall'=>'vertical_oven'
    },
    'AJ_ROUND_C' => {
      'label'=>'AJ Round C — Upper 58×25 / Central 72×27',
      'upper'=>'upper_round58','central'=>'central_round72','vertical_fridge'=>'vertical_side_18','vertical_tall'=>'vertical_oven'
    },
    'AJ_MINI' => {
      'label'=>'AJ Mini — Upper 40×18 / Central 52×20',
      'upper'=>'upper_mini40','central'=>'central_mini52','vertical_fridge'=>'vertical_side_18','vertical_tall'=>'vertical_oven'
    },
    'AJ_WIDE' => {
      'label'=>'AJ Wide — Upper 65×26 / Central 80×28',
      'upper'=>'upper_wide65','central'=>'central_wide80','vertical_fridge'=>'vertical_side_18','vertical_tall'=>'vertical_oven'
    },
    'AJ_J_PULL' => {
      'label'=>'AJ J — Upper 52×23 / Central 66×25',
      'upper'=>'upper_j52','central'=>'central_j66','vertical_fridge'=>'vertical_side_18','vertical_tall'=>'vertical_oven'
    },
    'AJ_L_CLASSIC' => {
      'label'=>'AJ L Classic — Upper L 57×25 / Central L 73×26',
      'upper'=>'upper_l57','central'=>'central_l73','vertical_fridge'=>'vertical_side_18','vertical_tall'=>'vertical_oven'
    },
    'AJ_L_SLIM' => {
      'label'=>'AJ L Slim — Upper L 45×20 / Central L 60×22',
      'upper'=>'upper_l45','central'=>'central_l60','vertical_fridge'=>'vertical_side_18','vertical_tall'=>'vertical_oven'
    },
    'AJ_L_DEEP' => {
      'label'=>'AJ L Deep — Upper L 60×28 / Central L 80×30',
      'upper'=>'upper_l60_deep','central'=>'central_l80_deep','vertical_fridge'=>'vertical_side_18','vertical_tall'=>'vertical_oven'
    }
  }.freeze



  MATERIAL_ROLE_PRESETS = {
    'body' => ['Iverpllak melamin', 'Pllakë melamine', 'Melamine', 'Iverpllak / Particleboard', 'Plywood', 'MDF'],
    'front' => ['MDF', 'MDF i veshur', 'Melamine', 'Akril', 'Furnir', 'Xham'],
    'back' => ['HDF', 'HDF 3mm', 'HDF 4mm', 'HDF / material shpine', 'MDF 3mm', 'Plywood 4mm'],
    'plinth' => ['PVC', 'Iverpllak melamin', 'MDF', 'Melamin', 'Melamine', 'Aluminium'],
    'worktop' => ['Compact', 'HPL', 'Quartz', 'Granite', 'Dekton'],
    'profile' => ['Aluminium GOLA'],
    'backsplash' => ['Compact', 'HPL', 'MDF', 'Quartz', 'Granite', 'Dekton', 'Xham'],
    'sink' => ['Inox', 'Granit kompozit', 'Qeramikë', 'Solid Surface']
  }.freeze

  INDUSTRIAL_DEFAULTS = {
    'body_material' => 'Iverpllak melamin',
    'front_material' => 'MDF',
    'back_material' => 'HDF',
    'plinth_material' => 'PVC',
    'body_thickness_mm' => 18.0,
    'front_thickness_mm' => 18.0,
    'back_thickness_mm' => 3.0,
    'white_hex' => '#FFFFFF'
  }.freeze


  PROJECT_ROLE_MATERIALS_KEY = 'project_role_materials_json'.freeze
  PROJECT_ROLE_TEXTURES_KEY = 'project_role_textures_json'.freeze
  PROJECT_PRODUCTION_MATERIAL_MODE_KEY = 'project_production_material_mode'.freeze
  PROJECT_PRODUCTION_MATERIAL_MACHINE_KEY = 'project_production_material_machine'.freeze

  # v5.6.98 — GLOBAL PRODUCTION MATERIAL MEMORY
  # Zgjedhjet reale ruhen jashtë SKP-së dhe bëhen default për çdo projekt të ri
  # derisa përdoruesi t'i ndryshojë përsëri. Projekti aktual mban gjithashtu kopjen e vet.
  def global_production_preferences
    FileUtils.mkdir_p(USER_DATA_DIR)
    return {} unless File.file?(GLOBAL_PRODUCTION_PREFS_FILE)
    raw = JSON.parse(File.binread(GLOBAL_PRODUCTION_PREFS_FILE).force_encoding('UTF-8')) rescue {}
    raw.is_a?(Hash) ? raw : {}
  rescue
    {}
  end

  def save_global_production_preferences(patch)
    data = global_production_preferences
    (patch || {}).each { |k,v| data[k.to_s] = v }
    FileUtils.mkdir_p(USER_DATA_DIR)
    tmp = GLOBAL_PRODUCTION_PREFS_FILE + '.tmp'
    File.binwrite(tmp, JSON.pretty_generate(data).encode('UTF-8'))
    FileUtils.mv(tmp, GLOBAL_PRODUCTION_PREFS_FILE)
    data
  rescue => e
    puts("AJ Cabinet global material preferences warning: #{e.message}")
    global_production_preferences
  end

  def global_production_material_settings
    g = global_production_preferences['production_materials']
    g = {} unless g.is_a?(Hash)
    mode = g['mode'].to_s == 'real' ? 'real' : 'basic'
    machine = g['machine_id'].to_s.strip
    machine = 'holzher_cut85' if machine.empty?
    {'mode'=>mode, 'machine_id'=>machine}
  end

  def project_production_material_settings
    model = Sketchup.active_model
    global = global_production_material_settings
    raw_mode = model.get_attribute(MODEL_DICT, PROJECT_PRODUCTION_MATERIAL_MODE_KEY, nil)
    raw_machine = model.get_attribute(MODEL_DICT, PROJECT_PRODUCTION_MATERIAL_MACHINE_KEY, nil)
    mode = raw_mode.nil? || raw_mode.to_s.strip.empty? ? global['mode'].to_s : raw_mode.to_s
    mode = mode == 'real' ? 'real' : 'basic'
    machine = raw_machine.nil? || raw_machine.to_s.strip.empty? ? global['machine_id'].to_s : raw_machine.to_s.strip
    machine = 'holzher_cut85' if machine.empty?
    {'mode'=>mode, 'machine_id'=>machine}
  rescue
    global_production_material_settings
  end

  def save_project_production_material_settings(mode, machine_id)
    m = mode.to_s == 'real' ? 'real' : 'basic'
    mid = machine_id.to_s.strip
    mid = 'holzher_cut85' if mid.empty?
    model = Sketchup.active_model
    model.set_attribute(MODEL_DICT, PROJECT_PRODUCTION_MATERIAL_MODE_KEY, m)
    model.set_attribute(MODEL_DICT, PROJECT_PRODUCTION_MATERIAL_MACHINE_KEY, mid)
    save_global_production_preferences('production_materials'=>{'mode'=>m,'machine_id'=>mid,'updated_at'=>Time.now.iso8601})
    {'mode'=>m, 'machine_id'=>mid}
  end

  def default_role_material_profile
    {
      'body'=>{'material'=>INDUSTRIAL_DEFAULTS['body_material'],'decor'=>'Sipas Material Editor','thickness'=>INDUSTRIAL_DEFAULTS['body_thickness_mm']},
      'front'=>{'material'=>INDUSTRIAL_DEFAULTS['front_material'],'decor'=>'Sipas Material Editor','thickness'=>INDUSTRIAL_DEFAULTS['front_thickness_mm']},
      'back'=>{'material'=>INDUSTRIAL_DEFAULTS['back_material'],'decor'=>'Sipas Material Editor','thickness'=>INDUSTRIAL_DEFAULTS['back_thickness_mm']},
      'plinth'=>{'material'=>INDUSTRIAL_DEFAULTS['plinth_material'],'decor'=>'Sipas Material Editor','thickness'=>18.0},
      'filler'=>{'material'=>INDUSTRIAL_DEFAULTS['body_material'],'decor'=>'Sipas Material Editor','thickness'=>INDUSTRIAL_DEFAULTS['body_thickness_mm']},
      'worktop'=>{'material'=>'','decor'=>'','thickness'=>0.0}
    }
  end

  def normalize_role_material_profile(value)
    raw = value
    raw = JSON.parse(raw.to_s) if raw.is_a?(String) && !raw.to_s.strip.empty?
    raw = {} unless raw.is_a?(Hash)
    base = default_role_material_profile
    base.each_with_object({}) do |(role, defaults), out|
      incoming = raw[role].is_a?(Hash) ? raw[role] : {}
      out[role] = {
        'material'=>(incoming['material'].to_s.strip.empty? ? defaults['material'] : incoming['material'].to_s),
        'decor'=>(incoming['decor'].to_s.strip.empty? ? defaults['decor'] : incoming['decor'].to_s),
        'thickness'=>(incoming['thickness'].to_f > 0 ? incoming['thickness'].to_f : defaults['thickness'].to_f)
      }
    end
  rescue
    default_role_material_profile
  end

  def global_role_material_profile
    raw = global_production_preferences['role_materials']
    raw.is_a?(Hash) && !raw.empty? ? normalize_role_material_profile(raw) : default_role_material_profile
  rescue
    default_role_material_profile
  end

  def project_role_material_profile
    raw = Sketchup.active_model.get_attribute(MODEL_DICT, PROJECT_ROLE_MATERIALS_KEY, '')
    raw.to_s.strip.empty? ? global_role_material_profile : normalize_role_material_profile(raw)
  rescue
    global_role_material_profile
  end

  def save_project_role_material_profile(profile)
    data = normalize_role_material_profile(profile)
    Sketchup.active_model.set_attribute(MODEL_DICT, PROJECT_ROLE_MATERIALS_KEY, JSON.generate(data))
    save_global_production_preferences('role_materials'=>data)
    data
  end

  def global_role_texture_profile
    raw = global_production_preferences['role_textures']
    raw.is_a?(Hash) ? raw : {}
  rescue
    {}
  end

  def project_role_texture_profile
    raw = Sketchup.active_model.get_attribute(MODEL_DICT, PROJECT_ROLE_TEXTURES_KEY, '')
    parsed = raw.to_s.strip.empty? ? global_role_texture_profile : JSON.parse(raw)
    parsed.is_a?(Hash) ? parsed : {}
  rescue
    global_role_texture_profile
  end

  def save_project_role_texture(role, record, orientation, mapping_mode, texture_scale)
    map = project_role_texture_profile
    map[role.to_s] = {
      'material_id'=>record['id'].to_s,
      'name'=>record['name'].to_s,
      'orientation'=>orientation.to_s,
      'mode'=>mapping_mode.to_s,
      'scale'=>texture_scale.to_f
    }
    Sketchup.active_model.set_attribute(MODEL_DICT, PROJECT_ROLE_TEXTURES_KEY, JSON.generate(map))
    save_global_production_preferences('role_textures'=>map)
    map
  end

  def role_material_profile_for_definition(definition)
    # v5.6.99 — GLOBAL REAL MATERIAL TRUTH
    # Kur projekti është në REAL mode, profili i projektit është autoritativ për ÇDO korpus.
    # Nuk lejojmë role_materials_json të vjetër brenda definition-it të rikthejë materialet default.
    return project_role_material_profile if project_production_material_settings['mode'].to_s == 'real'
    saved = parse_json_attribute(definition, 'role_materials_json', {})
    saved.to_h.empty? ? project_role_material_profile : normalize_role_material_profile(saved)
  rescue
    project_role_material_profile
  end

  def merge_project_role_profile_into_request(req)
    r = (req || {}).dup
    profile = if r['role_materials_json'].to_s.strip.empty?
                project_role_material_profile
              else
                normalize_role_material_profile(r['role_materials_json'])
              end
    r['role_materials_json'] = JSON.generate(profile)
    r['material'] = profile.dig('body','material').to_s if r['material'].to_s.strip.empty?
    r['decor'] = profile.dig('body','decor').to_s if r['decor'].to_s.strip.empty?
    r['plinth_material'] = profile.dig('plinth','material').to_s if r['plinth_material'].to_s.strip.empty?
    r['plinth_thickness_mm'] = profile.dig('plinth','thickness').to_f if r['plinth_thickness_mm'].to_f <= 0
    r
  end

  def apply_project_saved_textures(inst)
    return inst unless inst && inst.valid?
    map = project_role_texture_profile
    return inst if map.empty?
    map.each do |role, cfg|
      next unless MATERIAL_ROLES.include?(role.to_s)
      id = cfg['material_id'].to_s
      next if id.empty?
      begin
        apply_user_material({
          'pid'=>persistent_id(inst), 'role'=>role, 'material_id'=>id,
          'orientation'=>cfg['orientation'], 'mode'=>cfg['mode'], 'scale'=>cfg['scale'],
          'save_project'=>false
        })
        inst = selected_cabinet_instance || inst
      rescue
        next
      end
    end
    inst
  end


  ACCESSORY_PRESETS = {
    'leg_heights_mm' => [0, 100, 150],
    'leg_diameter_mm' => 48.0,
    'plinth_heights_mm' => [100, 150],
    'plinth_materials' => ['PVC', 'Iverpllak melamin', 'MDF', 'Melamin', 'Melamine', 'Aluminium'],
    'filler_sides' => ['none', 'left', 'right', 'both']
  }.freeze

  @dialog = nil
  @quick_dialog = nil
  @quick_pid = nil
  @part_quick_dialog = nil
  @part_quick_pid = nil
  @part_quick_code = nil
  @catalog_index = nil
  @gola_index = nil
  @aux = nil
  @template_cache = {}
  @gola_cache = {}
  @handle_models = nil

  def json_file(path)
    JSON.parse(File.binread(path).force_encoding('UTF-8'))
  end

  # Raw built-in AJ catalog. This remains the parametric/template engine,
  # but the visible cabinet database can be supplied by Component Finder.
  def raw_catalog_index
    @catalog_index ||= json_file(CATALOG_INDEX_FILE)
  end

  def catalog_index
    if defined?(::ArmendiCabinetStudioPro::IntegrationBridge) &&
       ::ArmendiCabinetStudioPro::IntegrationBridge.respond_to?(:finder_catalog_index)
      idx = ::ArmendiCabinetStudioPro::IntegrationBridge.finder_catalog_index
      return idx if idx.is_a?(Hash) && idx['items'].is_a?(Array)
    end
    raw_catalog_index
  rescue
    raw_catalog_index
  end

  def handle_models
    @handle_models ||= begin
      data = File.file?(HANDLES_DB_FILE) ? json_file(HANDLES_DB_FILE) : {}
      rows = data.is_a?(Hash) ? data['items'] : nil
      rows = HANDLE_MODELS if !rows.is_a?(Array) || rows.empty?
      rows
    rescue
      HANDLE_MODELS
    end
  end

  def raw_gola_index
    @gola_index ||= File.file?(GOLA_INDEX_FILE) ? json_file(GOLA_INDEX_FILE) : {'count' => 0, 'items' => []}
  end

  def gola_index
    if defined?(::ArmendiCabinetStudioPro::IntegrationBridge) &&
       ::ArmendiCabinetStudioPro::IntegrationBridge.respond_to?(:finder_gola_index)
      idx = ::ArmendiCabinetStudioPro::IntegrationBridge.finder_gola_index
      return idx if idx.is_a?(Hash) && idx['items'].is_a?(Array)
    end
    raw_gola_index
  rescue
    raw_gola_index
  end

  def aux_data
    @aux ||= json_file(AUX_FILE)
  end

  def template_path(file_name)
    File.join(DATA_DIR, 'templates', File.basename(file_name.to_s))
  end

  def gola_path(file_name)
    File.join(DATA_DIR, 'gola', File.basename(file_name.to_s))
  end

  def index_item(code, source = 'catalog')
    list = source == 'gola' ? gola_index['items'] : catalog_index['items']
    list.find { |item| item['code'] == code }
  end

  def load_template(code, source = 'catalog')
    item = index_item(code, source)
    raise "Modeli nuk u gjet: #{code}" unless item

    finder_path = item['finder_path'].to_s
    if !finder_path.empty? && defined?(::ArmendiCabinetStudioPro::IntegrationBridge)
      bridge = ::ArmendiCabinetStudioPro::IntegrationBridge
      if bridge.virtual_component_path?(finder_path)
        actual_source, actual_code = bridge.parse_virtual_path(finder_path)
        raw_index = actual_source == 'gola' ? raw_gola_index : raw_catalog_index
        raw_item = Array(raw_index['items']).find { |x| x['code'].to_s == actual_code.to_s }
        raise "Modeli parametrik AJ nuk u gjet: #{actual_code}" unless raw_item
        cache = actual_source == 'gola' ? @gola_cache : @template_cache
        return cache[actual_code] if cache.key?(actual_code)
        path = actual_source == 'gola' ? gola_path(raw_item['file']) : template_path(raw_item['file'])
        cache[actual_code] = json_file(path)
        cache.shift if cache.length > 80
        return cache[actual_code]
      end
      return bridge.finder_preview_payload(item)
    end

    cache = source == 'gola' ? @gola_cache : @template_cache
    return cache[code] if cache.key?(code)
    path = source == 'gola' ? gola_path(item['file']) : template_path(item['file'])
    cache[code] = json_file(path)
    cache.shift if cache.length > 80
    cache[code]
  end

  # v5.6.37 — EDITOR PARITY BRIDGE
  # GOLA variants are generated from a catalogue source model (source_code), but older
  # GOLA payloads intentionally omitted hidden ApplianceVolume groups. That made the
  # Column Editor lose the oven/microwave inputs even though the standard cabinet had them.
  # Resolve the original built-in template and use it as canonical editor metadata.
  def builtin_catalog_template_by_code(code)
    code = code.to_s.strip
    return nil if code.empty?
    item = Array(raw_catalog_index['items']).find { |x| x['code'].to_s == code }
    return nil unless item
    @template_cache ||= {}
    cache_key = "EDITOR_SOURCE:#{code}"
    return @template_cache[cache_key] if @template_cache.key?(cache_key)
    payload = json_file(template_path(item['file']))
    @template_cache[cache_key] = payload
    @template_cache.shift if @template_cache.length > 120
    payload
  rescue => e
    puts("AJ Cabinet editor source bridge warning: #{e.message}")
    nil
  end

  def canonical_editor_source_payload(definition, payload = nil)
    return nil unless definition
    source_code = payload.is_a?(Hash) ? payload['source_code'].to_s : ''
    source_code = definition.get_attribute(DICT,'source_code','').to_s if source_code.empty?
    # Standard catalogue definitions already are their own canonical source.
    if source_code.empty? && definition.get_attribute(DICT,'source','catalog').to_s != 'gola'
      source_code = definition.get_attribute(DICT,'code','').to_s
    end
    builtin_catalog_template_by_code(source_code)
  rescue
    nil
  end

  def definition_dims_mm(definition, fallback = nil)
    if fallback.is_a?(Array) && fallback.length >= 3
      return [fallback[0].to_f, fallback[1].to_f, fallback[2].to_f]
    end
    [
      definition.get_attribute(DICT,'width_mm',definition.bounds.width.to_mm).to_f,
      definition.get_attribute(DICT,'height_mm',definition.bounds.depth.to_mm).to_f,
      definition.get_attribute(DICT,'depth_mm',definition.bounds.height.to_mm).to_f
    ]
  rescue
    fallback.is_a?(Array) ? fallback.map(&:to_f) : [0.0,0.0,0.0]
  end

  # Inject only HIDDEN technical volumes. They are not cabinet panels and do not alter
  # visible geometry, Cut List or nesting. Their sole purpose is to give every editor the
  # same semantic appliance zones for standard and GOLA variants.
  def ensure_column_appliance_placeholders!(definition, dims = nil, payload = nil)
    return [] unless definition
    existing = part_entities_recursive(definition.entities).select do |e|
      e.respond_to?(:get_attribute) && e.get_attribute(PART_DICT,'role','').to_s == 'ApplianceVolume'
    end
    return existing unless existing.empty?

    src = canonical_editor_source_payload(definition, payload)
    return [] unless src.is_a?(Hash)
    boxes = Array(src['boxes']).select { |b| b['role'].to_s == 'ApplianceVolume' }
    return [] if boxes.empty?

    base_dims = Array(src['base_dims']).map(&:to_f)
    if base_dims.length < 3
      spec = src['spec'] || {}
      base_dims = [spec['width_mm'].to_f, spec['height_mm'].to_f, spec['depth_mm'].to_f]
    end
    target_dims = definition_dims_mm(definition, dims)
    target_dims = base_dims if target_dims.any? { |v| v <= 0 }

    created = boxes.map do |box|
      vertices = points_from_template_box(box, target_dims, base_dims)
      g = add_poly_box(definition.entities, vertices, nil, {
        'code'=>box['code'].to_s,
        'name'=>(box['label'] || box['name'] || box['code']).to_s,
        'role'=>'ApplianceVolume',
        'category'=>'Hardware',
        'technical_placeholder'=>true,
        'editor_source_code'=>src['code'].to_s,
        'nestable'=>false
      })
      if g && g.valid?
        g.hidden = true
        g.set_attribute(PART_DICT,'technical_placeholder',true)
        g.set_attribute(PART_DICT,'editor_parity_bridge','V5.6.37')
      end
      g
    end.compact
    unless created.empty?
      definition.set_attribute(DICT,'editor_canonical_source_code',src['code'].to_s)
      definition.set_attribute(DICT,'editor_parity_engine','STANDARD_GOLA_UNIFIED_V5637')
    end
    created
  rescue => e
    puts("AJ Cabinet appliance parity bridge warning: #{e.message}")
    []
  end

  def refresh_component_finder_library!
    return unless @dialog && @dialog.visible?
    execute_js('window.AJ.refreshLibraryData', {catalog: catalog_index, gola: gola_index})
  rescue
    nil
  end

  def execute_js(function, payload)
    return unless @dialog
    @dialog.execute_script("#{function}(#{JSON.generate(payload)})")
  end

  def show_dialog(tab = nil)
    if @dialog && @dialog.visible?
      @dialog.bring_to_front
      execute_js('window.AJ.activateTab', tab) if tab
      return
    end

    @dialog = UI::HtmlDialog.new(
      dialog_title: 'AJ Cabinet Production System — SketchUp',
      preferences_key: 'AJCabinetProductionSystemFull_v560',
      scrollable: true,
      resizable: true,
      width: 1420,
      height: 860,
      min_width: 1100,
      min_height: 700,
      style: UI::HtmlDialog::STYLE_DIALOG
    )
    @dialog.set_file(UI_FILE)
    bind_callbacks(@dialog)
    @dialog.show
    UI.start_timer(0.25, false) do
      execute_js('window.AJ.activateTab', tab) if tab
      sync_selection_to_ui
    end
  end

  def bind_callbacks(dialog)
    dialog.add_action_callback('boot') do |_ctx, _payload|
      execute_js('window.AJ.bootData', {
        version: EXTENSION_VERSION,
        catalog: catalog_index,
        gola: gola_index,
        aux: aux_data.merge('gola_technical' => GOLA_TECH, 'gola_profile_systems' => GOLA_PROFILE_SYSTEMS.map { |k,v| {'code'=>k,'name'=>v['label'],'upper_key'=>v['upper'],'central_key'=>v['central'],'upper'=>GOLA_TECH[v['upper']],'central'=>GOLA_TECH[v['central']]} }, 'material_role_presets' => MATERIAL_ROLE_PRESETS, 'project_role_materials' => project_role_material_profile, 'project_role_textures' => project_role_texture_profile, 'project_production_materials' => project_production_material_settings, 'accessory_presets' => ACCESSORY_PRESETS, 'gola_finish_options' => GOLA_FINISH_OPTIONS, 'handle_models' => handle_models, 'handle_finish_options' => HANDLE_FINISH_OPTIONS, 'user_materials' => user_materials),
        project: project_data,
        cabinets: model_cabinets,
        offers: offers_data,
        machine_profiles: MACHINE_EXPORT_PROFILES.map { |x| {'id'=>x['id'],'maker'=>x['maker'],'family'=>x['family'],'models'=>x['models']} },
        machine_materials: machine_material_db_payload
      })
    end

    dialog.add_action_callback('loadTemplate') do |_ctx, raw|
      req = JSON.parse(raw)
      execute_js('window.AJ.receiveTemplate', load_template(req['code'], req['source'] || 'catalog'))
    rescue => e
      execute_js('window.AJ.error', "Nuk u hap modeli: #{e.message}")
    end

    dialog.add_action_callback('insertCabinet') do |_ctx, raw|
      req = JSON.parse(raw)
      insert_cabinet(req)
    rescue => e
      execute_js('window.AJ.error', "Gabim gjatë vendosjes: #{e.message}")
    end
    dialog.add_action_callback('insertCabinetAuto') do |_ctx, raw|
      req = JSON.parse(raw)
      insert_cabinet_auto(req)
    rescue => e
      execute_js('window.AJ.error', "Gabim gjatë vendosjes automatike: #{e.message}")
    end

    dialog.add_action_callback('refreshModel') { |_ctx, _| refresh_ui }
    dialog.add_action_callback('refreshFinderDatabase') do |_ctx|
      if defined?(::ArmendComponentFinder) && ::ArmendComponentFinder.respond_to?(:refresh_component_index!)
        ::ArmendComponentFinder.refresh_component_index!
      elsif defined?(::ArmendiCabinetStudioPro::IntegrationBridge)
        ::ArmendiCabinetStudioPro::IntegrationBridge.ensure_component_finder_loaded
        if defined?(::ArmendComponentFinder) && ::ArmendComponentFinder.respond_to?(:refresh_component_index!)
          ::ArmendComponentFinder.refresh_component_index!
        else
          ::ArmendiCabinetStudioPro::IntegrationBridge.invalidate_finder_indexes!
        end
      end
      refresh_component_finder_library!
    rescue => e
      execute_js('window.AJ.error', "Component Finder nuk u rifreskua: #{e.message}")
    end
    dialog.add_action_callback('newProject') { |_ctx, _| new_project }
    dialog.add_action_callback('saveProject') { |_ctx, raw| save_project_data(JSON.parse(raw)); refresh_ui }
    dialog.add_action_callback('deleteProject') { |_ctx, _| delete_project }
    dialog.add_action_callback('selectCabinet') { |_ctx, raw| select_cabinet(JSON.parse(raw)['pid']) }
    dialog.add_action_callback('deleteCabinet') { |_ctx, raw| delete_cabinet(JSON.parse(raw)['pid']) }
    dialog.add_action_callback('duplicateCabinet') { |_ctx, raw| duplicate_cabinet(JSON.parse(raw)['pid']) }
    dialog.add_action_callback('updateCabinet') { |_ctx, raw| update_cabinet(JSON.parse(raw)) }
    dialog.add_action_callback('arrangeLinear') { |_ctx, _| arrange_linear }
    dialog.add_action_callback('viewCommand') { |_ctx, raw| view_command(JSON.parse(raw)['command']) }
    dialog.add_action_callback('applyMaterial') { |_ctx, raw| apply_material(JSON.parse(raw)) }
    dialog.add_action_callback('machineMaterialsStatus') do |_ctx, raw|
      req=JSON.parse(raw.to_s) rescue {}; execute_js('window.AJ.receiveMachineMaterials', machine_material_db_payload(req['machine_id']))
    rescue => e; execute_js('window.AJ.error', "Materialet e makinës: #{e.message}"); end
    dialog.add_action_callback('importMachineMaterialFile') do |_ctx, raw|
      req=JSON.parse(raw.to_s) rescue {}; result=import_machine_material_file(req['machine_id']); execute_js('window.AJ.receiveMachineMaterials', result)
    rescue => e; execute_js('window.AJ.error', "Importi i materialeve të makinës dështoi: #{e.message}"); end
    dialog.add_action_callback('importMachineMaterialFolder') do |_ctx, raw|
      req=JSON.parse(raw.to_s) rescue {}; result=import_machine_material_folder(req['machine_id']); execute_js('window.AJ.receiveMachineMaterials', result)
    rescue => e; execute_js('window.AJ.error', "Importi i folderit të materialeve dështoi: #{e.message}"); end
    dialog.add_action_callback('saveMachineMaterialAlias') do |_ctx, raw|
      req=JSON.parse(raw.to_s) rescue {}; result=save_machine_material_alias(req); execute_js('window.AJ.receiveMachineMaterials', result)
    rescue => e; execute_js('window.AJ.error', "Ruajtja e emrit të materialit dështoi: #{e.message}"); end
    dialog.add_action_callback('getCutList') { |_ctx, _| execute_js('window.AJ.receiveCutList', cut_list_data) }
    dialog.add_action_callback('exportCutListCsv') { |_ctx, _| export_cutlist_csv }
    dialog.add_action_callback('exportBomCsv') { |_ctx, _| export_bom_csv }
    dialog.add_action_callback('exportCncJson') { |_ctx, _| export_cnc_json }
    dialog.add_action_callback('exportProjectJson') { |_ctx, _| export_project_json }
    dialog.add_action_callback('importProjectJson') { |_ctx, _| import_project_json }
    dialog.add_action_callback('saveComponentSkp') { |_ctx, raw| save_component_skp(JSON.parse(raw)['pid']) }
    dialog.add_action_callback('saveOffer') { |_ctx, raw| save_offer(JSON.parse(raw)) }
    dialog.add_action_callback('deleteOffer') { |_ctx, raw| delete_offer(JSON.parse(raw)['id']) }
    dialog.add_action_callback('printOffer') { |_ctx, raw| print_offer(JSON.parse(raw)) }
    dialog.add_action_callback('openDataFolder') { |_ctx, _| open_data_folder }
    dialog.add_action_callback('undo') { |_ctx, _| Sketchup.active_model.undo; refresh_ui }
    dialog.add_action_callback('redo') { |_ctx, _| Sketchup.active_model.redo; refresh_ui }
    dialog.add_action_callback('frontVisibility') { |_ctx, raw| req=JSON.parse(raw); set_front_visibility(req['pid'], req['visible']) }
    dialog.add_action_callback('rotateCabinet') { |_ctx, raw| req=JSON.parse(raw); rotate_cabinet(req['pid'], req['degrees']) }
    dialog.add_action_callback('moveCabinet') { |_ctx, raw| req=JSON.parse(raw); move_cabinet(req['pid'], req['dx'], req['dy'], req['dz'], req['mode']) }
    dialog.add_action_callback('mirrorCabinet') { |_ctx, raw| req=JSON.parse(raw); mirror_cabinet(req['pid'], req['axis']) }
    dialog.add_action_callback('placeOnFloor') { |_ctx, raw| req=JSON.parse(raw); place_on_floor(req['pid']) }
    dialog.add_action_callback('getCabinetParts') { |_ctx, raw| req=JSON.parse(raw); execute_js('window.AJ.receiveCabinetParts', cabinet_parts_payload(req['pid'])) }
    dialog.add_action_callback('updatePart') { |_ctx, raw| update_part(JSON.parse(raw)) }
    dialog.add_action_callback('resetPart') { |_ctx, raw| reset_part_override(JSON.parse(raw)) }
    dialog.add_action_callback('setPartEdge') { |_ctx, raw| set_part_edge(JSON.parse(raw)) }
    dialog.add_action_callback('setPartsEdgeBatch') { |_ctx, raw| set_parts_edge_batch(JSON.parse(raw)) }
    dialog.add_action_callback('applyPartMaterial') { |_ctx, raw| apply_part_material(JSON.parse(raw)) }
    dialog.add_action_callback('applyRoleMaterials') do |_ctx, raw|
      req = JSON.parse(raw)
      if bool_value(req['apply_all'], false)
        apply_role_materials_to_project(req)
      else
        apply_role_materials(req)
      end
      execute_js('window.AJ.productionMaterialsChanged', {'message'=>'Materialet e prodhimit u ruajtën globalisht dhe u sinkronizuan në Cut List / Optimizer.','project_role_materials'=>project_role_material_profile,'project_production_materials'=>project_production_material_settings}) rescue nil
    rescue => e
      execute_js('window.AJ.error', e.message) rescue nil
    end
    dialog.add_action_callback('syncSketchupMaterials') { |_ctx, raw| sync_sketchup_materials(JSON.parse(raw)) }
    dialog.add_action_callback('exportPanelLabels') { |_ctx, _| export_panel_labels }
    dialog.add_action_callback('exportGolaOptimizationCsv') { |_ctx, _| export_gola_optimization_csv }
    dialog.add_action_callback('autoEdgeFronts') { |_ctx, raw| auto_edge_fronts(JSON.parse(raw)) }
    dialog.add_action_callback('autoEdgeProject') { |_ctx, raw| auto_edge_project(JSON.parse(raw)) }
    dialog.add_action_callback('applyHardwareSystem') { |_ctx, raw| apply_hardware_system(JSON.parse(raw)) }
    dialog.add_action_callback('clearHardwareSystem') { |_ctx, raw| clear_hardware_system(JSON.parse(raw)) }
    dialog.add_action_callback('selectPartInModel') { |_ctx, raw| req=JSON.parse(raw); select_part_in_model(req['pid'], req['code']) }
    dialog.add_action_callback('getProjectOfferBundle') { |_ctx, _| execute_js('window.AJ.receiveProjectOfferBundle', offer_project_bundle) }
    dialog.add_action_callback('insertReferenceCabinet') { |_ctx, raw| req=JSON.parse(raw); insert_reference_cabinet(req['kind']) }
    dialog.add_action_callback('exportNestingCsv') { |_ctx, raw| export_nesting_csv(JSON.parse(raw)) }
    dialog.add_action_callback('exportNestingDxf') { |_ctx, raw| export_nesting_dxf(JSON.parse(raw)) }
    dialog.add_action_callback('importUserMaterial') { |_ctx, _| import_user_material; execute_js('window.AJ.receiveUserMaterials', user_materials) }
    dialog.add_action_callback('importUserMaterialFolder') { |_ctx, _| import_user_material_folder; execute_js('window.AJ.receiveUserMaterials', user_materials) }
    dialog.add_action_callback('refreshUserMaterials') do |_ctx, _|
      execute_js('window.AJ.receiveUserMaterials', user_materials(true))
    end
    dialog.add_action_callback('requestMaterialPreview') do |_ctx, raw|
      req = JSON.parse(raw.to_s) rescue {}
      id = req['id'].to_s
      execute_js('window.AJ.receiveMaterialPreview', {'id'=>id, 'data_url'=>material_preview_data_uri(id)})
    end
    dialog.add_action_callback('applyUserMaterial') do |_ctx, raw|
      req = JSON.parse(raw)
      if bool_value(req['apply_all'], false)
        apply_user_material_to_project(req)
      else
        apply_user_material(req)
      end
    rescue => e
      execute_js('window.AJ.error', e.message) rescue nil
    end
    dialog.add_action_callback('openModuleEditor') do |_ctx, kind|
      inst = selected_cabinet_instance
      if inst && kind.to_s == 'custom_parts' && defined?(::ArmendiCabinetStudioPro::CustomCabinetPartEditorPro)
        ::ArmendiCabinetStudioPro::CustomCabinetPartEditorPro.show(inst)
      else
        show_module_editor(inst, kind.to_s) if inst
      end
    end
    dialog.add_action_callback('openGolaDrawerEditor') do |_ctx, _raw|
      inst = selected_cabinet_instance
      show_gola_drawer_editor(inst) if inst
    end
    dialog.add_action_callback('openStandardDrawerEditor') do |_ctx, _raw|
      inst = selected_cabinet_instance
      show_standard_drawer_editor(inst) if inst
    end
    dialog.add_action_callback('openRoleMaterialFinder') do |_ctx, role|
      inst = selected_cabinet_instance
      open_material_finder_for_role(inst, role.to_s) if inst
    end
    dialog.add_action_callback('deleteUserMaterial') { |_ctx, raw| delete_user_material(JSON.parse(raw)['id']); execute_js('window.AJ.receiveUserMaterials', user_materials) }
    dialog.add_action_callback('deleteUserMaterialFolder') { |_ctx, raw| delete_user_material_folder(JSON.parse(raw)['folder']); execute_js('window.AJ.receiveUserMaterials', user_materials) }
    dialog.add_action_callback('deleteAllUserMaterialFolders') { |_ctx, _| delete_all_user_material_folders; execute_js('window.AJ.receiveUserMaterials', user_materials) }
    dialog.add_action_callback('setGolaFinish') { |_ctx, raw| set_gola_finish(JSON.parse(raw)) }
    dialog.add_action_callback('printCutListReport') { |_ctx, _| print_cut_list_report }
    dialog.add_action_callback('printSummaryCutListReport') { |_ctx, _| print_summary_cut_list_report }
    dialog.add_action_callback('exportSummaryCutListCsv') { |_ctx, _| export_summary_cut_list_csv }
    dialog.add_action_callback('printNestingReport') { |_ctx, raw| print_nesting_report(JSON.parse(raw)) }
    dialog.add_action_callback('printAbsReport') { |_ctx, _| print_abs_report }
    dialog.add_action_callback('printRequirementsReport') { |_ctx, raw| begin; print_requirements_report(raw.to_s.strip.empty? ? nil : JSON.parse(raw)); rescue JSON::ParserError; print_requirements_report(nil); end }
    dialog.add_action_callback('exportRequirementsCsv') { |_ctx, raw| begin; export_requirements_csv(raw.to_s.strip.empty? ? nil : JSON.parse(raw)); rescue JSON::ParserError; export_requirements_csv(nil); end }
    dialog.add_action_callback('printAssemblyReport') { |_ctx, _| print_assembly_report }
    dialog.add_action_callback('printTechnicalExplodedReport') { |_ctx, _| print_technical_exploded_report }
    dialog.add_action_callback('printTechnicalShopDrawingReport') do |_ctx, raw|
      req = begin
        txt = raw.to_s.strip
        txt.empty? ? {} : JSON.parse(txt)
      rescue JSON::ParserError
        {}
      end
      print_technical_shop_drawing_report(nil, req)
    end
    dialog.add_action_callback('printPackingReport') { |_ctx, _| print_packing_report }
    dialog.add_action_callback('printProductionReport') { |_ctx, _| print_production_report }
    dialog.add_action_callback('printHardwareReport') { |_ctx, _| print_hardware_report }
    dialog.add_action_callback('printMaterialReport') { |_ctx, _| print_material_report }
    dialog.add_action_callback('printCncOperationsReport') { |_ctx, _| print_cnc_operations_report }
    dialog.add_action_callback('openHardwareSource') { |_ctx, raw| open_hardware_source(JSON.parse(raw)) }
    dialog.add_action_callback('exportDxfBatch') { |_ctx, _| export_dxf_batch }
    dialog.add_action_callback('openMachineExportCenter') { |_ctx, _| show_machine_export_center }
    dialog.add_action_callback('addWorktopAccessory') { |_ctx, raw| add_worktop_accessory(JSON.parse(raw)) }
    dialog.add_action_callback('addBacksplashAccessory') { |_ctx, raw| add_backsplash_accessory(JSON.parse(raw)) }
    dialog.add_action_callback('addSinkAccessory') { |_ctx, raw| add_sink_accessory(JSON.parse(raw)) }
    dialog.add_action_callback('generateLayoutProductionSet') { |_ctx, raw| generate_layout_production_set(JSON.parse(raw || '{}')) }
    dialog.add_action_callback('openLastLayoutSet') { |_ctx, _| open_last_layout_set }
    dialog.add_action_callback('openLayoutOutputFolder') { |_ctx, _| open_layout_output_folder }
  end

  def project_data
    model = Sketchup.active_model
    raw = model.get_attribute(MODEL_DICT, 'project_json', '')
    return JSON.parse(raw) unless raw.to_s.empty?
    data = {
      'id' => "PRJ-#{SecureRandom.hex(6).upcase}",
      'name' => 'Kuzhina e re',
      'client' => 'Klient',
      'order_no' => '',
      'created_at' => Time.now.strftime('%Y-%m-%d %H:%M')
    }
    model.set_attribute(MODEL_DICT, 'project_json', JSON.generate(data))
    data
  rescue
    {'id'=>'PRJ-NEW','name'=>'Kuzhina e re','client'=>'Klient','order_no'=>''}
  end

  def save_project_data(data)
    current = project_data
    current['name'] = data['name'].to_s
    current['client'] = data['client'].to_s
    current['order_no'] = data['order_no'].to_s
    current['updated_at'] = Time.now.strftime('%Y-%m-%d %H:%M')
    Sketchup.active_model.set_attribute(MODEL_DICT, 'project_json', JSON.generate(current))
  end

  def new_project
    model = Sketchup.active_model
    return unless UI.messagebox('Të fillojë projekt i ri? Korpuset AJ Cabinet në model do të fshihen.', MB_YESNO) == IDYES
    model.start_operation('AJ Cabinet - Projekt i ri', true)
    model_cabinet_instances.each { |inst| inst.erase! if inst.valid? }
    data = {'id'=>"PRJ-#{SecureRandom.hex(6).upcase}",'name'=>'Projekt i ri','client'=>'Klient','order_no'=>'','created_at'=>Time.now.strftime('%Y-%m-%d %H:%M')}
    model.set_attribute(MODEL_DICT, 'project_json', JSON.generate(data))
    model.set_attribute(MODEL_DICT, 'offers_json', '[]')
    model.delete_attribute(MODEL_DICT, PROJECT_ROLE_MATERIALS_KEY) rescue nil
    model.delete_attribute(MODEL_DICT, PROJECT_ROLE_TEXTURES_KEY) rescue nil
    model.commit_operation
    refresh_ui
  end

  def delete_project
    return unless UI.messagebox('Fshi projektin aktual dhe të gjithë korpuset AJ Cabinet nga modeli?', MB_YESNO) == IDYES
    new_project
  end

  def component_instance?(entity)
    return false unless entity.is_a?(Sketchup::ComponentInstance)
    return true if entity.definition.get_attribute(DICT, 'aj_component', false)

    source_path = entity.definition.get_attribute('ArmendiLibrary', 'source_path', '').to_s
    if !source_path.empty? && defined?(::ArmendiCabinetStudioPro::IntegrationBridge)
      ::ArmendiCabinetStudioPro::IntegrationBridge.adopt_library_instance(entity, source_path)
      return entity.definition.get_attribute(DICT, 'aj_component', false) ? true : false
    end
    false
  rescue
    false
  end

  def model_cabinet_instances
    Sketchup.active_model.entities.grep(Sketchup::ComponentInstance).select { |e| component_instance?(e) }
  end

  def persistent_id(entity)
    entity.respond_to?(:persistent_id) ? entity.persistent_id : entity.entityID
  end

  def find_instance(pid)
    id = pid.to_i
    model_cabinet_instances.find { |e| persistent_id(e) == id }
  end

  def model_cabinets
    model_cabinet_instances.each_with_index.map do |inst, index|
      d = inst.definition
      live_dims = component_finder_source?(d) ? component_finder_instance_dims_mm(inst) : nil
      {
        'pid' => persistent_id(inst),
        'position' => index + 1,
        'code' => d.get_attribute(DICT, 'code', ''),
        'source' => d.get_attribute(DICT, 'source', 'catalog'),
        'name' => d.get_attribute(DICT, 'name', d.name),
        'category' => d.get_attribute(DICT, 'category', ''),
        'cabinet_type' => d.get_attribute(DICT, 'cabinet_type', ''),
        'width' => (live_dims ? live_dims[0] : d.get_attribute(DICT, 'width_mm', 0).to_f),
        'height' => (live_dims ? live_dims[1] : d.get_attribute(DICT, 'height_mm', 0).to_f),
        'depth' => (live_dims ? live_dims[2] : d.get_attribute(DICT, 'depth_mm', 0).to_f),
        'panel_thickness_mm' => d.get_attribute(DICT, 'panel_thickness_mm', (parse_json_attribute(d, 'role_materials_json', {}).dig('body','thickness') rescue INDUSTRIAL_DEFAULTS['body_thickness_mm'])).to_f,
        'back_mount_mode' => d.get_attribute(DICT, 'back_mount_mode', 'external').to_s,
        'back_groove_depth_mm' => d.get_attribute(DICT, 'back_groove_depth_mm', 0).to_f,
        'back_inset_mm' => d.get_attribute(DICT, 'back_inset_mm', 8).to_f,
        'back_calculated_width_mm' => d.get_attribute(DICT, 'back_calculated_width_mm', 0).to_f,
        'back_calculated_height_mm' => d.get_attribute(DICT, 'back_calculated_height_mm', 0).to_f,
        'material' => d.get_attribute(DICT, 'material', ''),
        'decor' => d.get_attribute(DICT, 'decor', ''),
        'system' => d.get_attribute(DICT, 'system', ''),
        'series' => d.get_attribute(DICT, 'series', ''),
        'profile_finish' => d.get_attribute(DICT, 'profile_finish', ''),
        'profile_finish_code' => d.get_attribute(DICT, 'profile_finish_code', ''),
        'gola_orientation' => d.get_attribute(DICT, 'gola_orientation', ''),
        'gola_placement' => d.get_attribute(DICT, 'gola_placement', ''),
        'gola_profile_system' => d.get_attribute(DICT, 'gola_profile_system', ''),
        'gola_upper_gap_mm' => d.get_attribute(DICT, 'gola_upper_gap_mm', 0).to_f,
        'gola_central_gap_mm' => d.get_attribute(DICT, 'gola_central_gap_mm', 0).to_f,
        'gola_vertical_spacer_mm' => d.get_attribute(DICT, 'gola_vertical_spacer_mm', 0).to_f,
        'gola_side' => d.get_attribute(DICT, 'gola_side', ''),
        'gola_mount_mode' => d.get_attribute(DICT, 'gola_mount_mode', ''),
        'gola_enabled' => d.get_attribute(DICT, 'gola_enabled', d.get_attribute(DICT,'source','catalog') == 'gola') ? true : false,
        'gola_front_extension_mm' => d.get_attribute(DICT, 'gola_front_extension_mm', d.get_attribute(DICT,'source','catalog') == 'gola' ? 15 : 0).to_f,
        'handle_enabled' => d.get_attribute(DICT, 'handle_enabled', false) ? true : false,
        'handle_model_code' => d.get_attribute(DICT, 'handle_model_code', 'H03').to_s,
        'handle_model_name' => d.get_attribute(DICT, 'handle_model_name', '').to_s,
        'handle_finish_code' => d.get_attribute(DICT, 'handle_finish_code', 'INOX').to_s,
        'handle_position' => d.get_attribute(DICT, 'handle_position', 'auto').to_s,
        'handle_side' => d.get_attribute(DICT, 'handle_side', 'auto').to_s,
        'handle_offset_mm' => d.get_attribute(DICT, 'handle_offset_mm', 45).to_f,
        'handle_top_offset_mm' => d.get_attribute(DICT, 'handle_top_offset_mm', d.get_attribute(DICT, 'handle_offset_mm', 45)).to_f,
        'handle_side_offset_mm' => d.get_attribute(DICT, 'handle_side_offset_mm', d.get_attribute(DICT, 'handle_offset_mm', 45)).to_f,
        'handle_custom_length_mm' => d.get_attribute(DICT, 'handle_custom_length_mm', 0).to_f,
        'handle_rotation_deg' => d.get_attribute(DICT, 'handle_rotation_deg', 0).to_i,
        'handle_count' => d.get_attribute(DICT, 'handle_count', 0).to_i,
        'hardware_config' => hardware_config_for(d),
        'leg_height_mm' => d.get_attribute(DICT, 'leg_height_mm', 0).to_f,
        'leg_count' => d.get_attribute(DICT, 'leg_count', 0).to_i,
        'plinth_enabled' => d.get_attribute(DICT, 'plinth_enabled', false) ? true : false,
        'plinth_height_mm' => d.get_attribute(DICT, 'plinth_height_mm', 0).to_f,
        'plinth_setback_mm' => d.get_attribute(DICT, 'plinth_setback_mm', 60).to_f,
        'plinth_thickness_mm' => d.get_attribute(DICT, 'plinth_thickness_mm', 18).to_f,
        'plinth_material' => d.get_attribute(DICT, 'plinth_material', INDUSTRIAL_DEFAULTS['plinth_material']).to_s,
        'filler_side' => d.get_attribute(DICT, 'filler_side', 'none').to_s,
        'filler_thickness_mm' => d.get_attribute(DICT, 'filler_thickness_mm', 18).to_f,
        'filler_depth_mm' => d.get_attribute(DICT, 'filler_depth_mm', 0).to_f,
        'filler_to_floor' => d.get_attribute(DICT, 'filler_to_floor', false) ? true : false,
        'role_materials' => parse_json_attribute(d, 'role_materials_json', {}),
        'role_textures' => parse_json_attribute(d, 'role_texture_materials_json', {}),

        'part_override_count' => part_overrides_for(d).length,
        'parts' => d.get_attribute(DICT, 'part_count', 0).to_i,
        'x' => inst.transformation.origin.x.to_mm.round(1),
        'y' => inst.transformation.origin.y.to_mm.round(1),
        'z' => inst.transformation.origin.z.to_mm.round(1)
      }
    end
  end

  def refresh_ui
    execute_js('window.AJ.refreshData', {project: project_data, cabinets: model_cabinets, offers: offers_data})
  end

  # v5.6.49 — SAFE PERFORMANCE ENGINE
  # Coalesces repeated heavy UI serializations triggered by a single placement/edit action.
  # It does NOT cache cabinet definitions, so different instances remain safe to edit independently.
  def schedule_refresh_ui(delay = 0.08)
    @aj_refresh_ui_ticket = (@aj_refresh_ui_ticket || 0) + 1
    ticket = @aj_refresh_ui_ticket
    UI.start_timer(delay.to_f, false) do
      refresh_ui if ticket == @aj_refresh_ui_ticket
    end
    true
  rescue
    refresh_ui
  end

  def insert_cabinet(req)
    req = merge_project_role_profile_into_request(req)
    normalize_panel_thickness_request!(req, nil)
    code = req.fetch('code')
    source = req['source'] || 'catalog'
    item = index_item(code, source)
    raise "Modeli nuk u gjet: #{code}" unless item
    dims = [req['width'].to_f, req['height'].to_f, req['depth'].to_f]
    defaults = [item['w'].to_f, item['h'].to_f, item['d'].to_f]
    dims = defaults.each_with_index.map { |v, i| dims[i] > 0 ? dims[i] : v }

    finder_path = item['finder_path'].to_s
    if !finder_path.empty? && defined?(::ArmendiCabinetStudioPro::IntegrationBridge)
      bridge = ::ArmendiCabinetStudioPro::IntegrationBridge
      unless bridge.virtual_component_path?(finder_path)
        definition = bridge.finder_definition(finder_path)
        raise "Komponenta e Component Finder nuk u hap: #{item['name']}" unless definition
        callback = proc do |inst|
          bridge.adopt_library_instance(inst, finder_path)
          resize_component_finder_cabinet!(inst, dims, req) if dims.all? { |v| v > 0 }
          begin
            profile = project_role_material_profile
            apply_role_materials(role_material_request(profile).merge('pid'=>persistent_id(inst),'save_project'=>false))
            inst = selected_cabinet_instance || inst
          rescue
          end
          apply_project_saved_textures(inst)
          schedule_refresh_ui
        end
        Sketchup.active_model.select_tool(PlacementTool.new(definition, callback))
        execute_js('window.AJ.status', 'Kliko në workspace për ta vendosur korpusin nga Component Finder.')
        return
      end
      actual_source, actual_code = bridge.parse_virtual_path(finder_path)
      source = actual_source
      code = actual_code
      req = req.merge('code'=>code, 'source'=>source)
    end

    payload = load_template(code, source)
    model = Sketchup.active_model
    model.start_operation('AJ Cabinet - Vendos korpus', true)
    definition = source == 'gola' ? build_gola_definition(payload, dims, req) : build_parametric_definition(payload, dims, req)
    model.commit_operation
    callback = proc do |inst|
      apply_project_saved_textures(inst)
      schedule_refresh_ui
    end
    model.select_tool(PlacementTool.new(definition, callback))
    execute_js('window.AJ.status', 'Kliko në workspace të SketchUp për ta vendosur korpusin.')
  rescue
    model.abort_operation rescue nil
    raise
  end


  # v1.9.3 — double-click në katalog: vendosje automatike lineare pa PlacementTool.
  # Korpuset rreshtohen përgjatë boshtit global X, në Y=0 dhe Z=0, me gap 50 mm.
  def next_linear_insertion_point(definition, gap_mm = 50.0)
    items = model_cabinet_instances
    x = if items.empty?
      0.0
    else
      items.map { |i| i.bounds.max.x.to_mm }.max + gap_mm.to_f
    end
    Geom::Point3d.new((x - definition.bounds.min.x.to_mm).mm,
                      (-definition.bounds.min.y.to_mm).mm,
                      (-definition.bounds.min.z.to_mm).mm)
  end

  def insert_cabinet_auto(req)
    req = merge_project_role_profile_into_request(req)
    normalize_panel_thickness_request!(req, nil)
    code = req.fetch('code')
    source = req['source'] || 'catalog'
    item = index_item(code, source)
    raise "Modeli nuk u gjet: #{code}" unless item
    dims = [req['width'].to_f, req['height'].to_f, req['depth'].to_f]
    defaults = [item['w'].to_f, item['h'].to_f, item['d'].to_f]
    dims = defaults.each_with_index.map { |v, i| dims[i] > 0 ? dims[i] : v }

    finder_path = item['finder_path'].to_s
    if !finder_path.empty? && defined?(::ArmendiCabinetStudioPro::IntegrationBridge)
      bridge = ::ArmendiCabinetStudioPro::IntegrationBridge
      unless bridge.virtual_component_path?(finder_path)
        inst = bridge.insert_finder_component_auto(finder_path, dims, req, req['linear_gap_mm'].to_f > 0 ? req['linear_gap_mm'].to_f : 50.0)
        begin
          profile = project_role_material_profile
          apply_role_materials(role_material_request(profile).merge('pid'=>persistent_id(inst),'save_project'=>false))
          inst = selected_cabinet_instance || inst
        rescue
        end
        apply_project_saved_textures(inst)
        schedule_refresh_ui
        execute_js('window.AJ.status', "U vendos automatikisht #{item['name']} nga Component Finder.")
        return inst
      end
      actual_source, actual_code = bridge.parse_virtual_path(finder_path)
      source = actual_source
      code = actual_code
      req = req.merge('code'=>code, 'source'=>source)
    end

    payload = load_template(code, source)
    model = Sketchup.active_model
    model.start_operation('AJ Cabinet - Vendos linear automatik', true)
    definition = source == 'gola' ? build_gola_definition(payload, dims, req) : build_parametric_definition(payload, dims, req)
    point = next_linear_insertion_point(definition, req['linear_gap_mm'].to_f > 0 ? req['linear_gap_mm'].to_f : 50.0)
    inst = model.active_entities.add_instance(definition, Geom::Transformation.new(point))
    model.selection.clear; model.selection.add(inst)
    model.commit_operation
    apply_project_saved_textures(inst)
    schedule_refresh_ui
    execute_js('window.AJ.status', "U vendos automatikisht #{definition.name} në rresht.")
    inst
  rescue
    model.abort_operation rescue nil
    raise
  end

  def sanitized_name(text)
    text.to_s.gsub(/[\\\/:*?"<>|]/, '_')[0, 120]
  end

  def unique_definition_name(base)
    model = Sketchup.active_model
    n = sanitized_name(base)
    n = 'AJ Cabinet' if n.empty?
    try = n
    i = 1
    while model.definitions[try]
      i += 1
      try = "#{n} #{i}"
    end
    try
  end

  def color_from_hex(hex)
    s = hex.to_s.delete('#')
    return Sketchup::Color.new(210,210,210) unless s.length == 6
    Sketchup::Color.new(s[0,2].to_i(16), s[2,2].to_i(16), s[4,2].to_i(16))
  end

  def material_for(model, key, hex = '#D0D5DB', alpha = nil)
    name = "AJ_#{sanitized_name(key)}"
    mat = model.materials[name] || model.materials.add(name)
    mat.color = color_from_hex(hex)
    mat.alpha = alpha if alpha
    mat
  end

  def existing_or_aj_material(model, visual_name, fallback_key, hex, alpha = nil)
    name = visual_name.to_s.strip
    unless name.empty?
      existing = model.materials[name]
      existing ||= model.materials.find { |m| m.display_name.to_s == name }
      return existing if existing
    end
    material_for(model, fallback_key, hex, alpha)
  end

  def points_from_template_box(box, dims, base_dims)
    dw = dims[0] - base_dims[0]
    dh = dims[1] - base_dims[1]
    dd = dims[2] - base_dims[2]
    box['v'].each_with_index.map do |p, i|
      dvw = box.dig('dv','w',i) || [0,0,0]
      dvh = box.dig('dv','h',i) || [0,0,0]
      dvd = box.dig('dv','d',i) || [0,0,0]
      [
        p[0].to_f + dvw[0].to_f*dw + dvh[0].to_f*dh + dvd[0].to_f*dd,
        p[1].to_f + dvw[1].to_f*dw + dvh[1].to_f*dh + dvd[1].to_f*dd,
        p[2].to_f + dvw[2].to_f*dw + dvh[2].to_f*dh + dvd[2].to_f*dd
      ]
    end
  end

  FACE_IDS = [[0,3,2,1],[4,5,6,7],[0,1,5,4],[1,2,6,5],[2,3,7,6],[3,0,4,7]].freeze

  def add_poly_box(parent_entities, vertices_mm, material, attrs = {})
    group = parent_entities.add_group
    points = vertices_mm.map { |x,y,z| Geom::Point3d.new(x.to_f.mm, y.to_f.mm, z.to_f.mm) }
    FACE_IDS.each do |ids|
      begin
        face = group.entities.add_face(ids.map { |i| points[i] })
        next unless face
        face.material = material
        face.back_material = material
      rescue
        nil
      end
    end
    attrs.each { |k,v| group.set_attribute(PART_DICT, k.to_s, v) unless v.nil? }
    group.name = attrs['name'].to_s unless attrs['name'].to_s.empty?
    group
  end

  def add_poly_box_raw(parent_entities, vertices_mm, material)
    points = vertices_mm.map { |x,y,z| Geom::Point3d.new(x.to_f.mm, y.to_f.mm, z.to_f.mm) }
    FACE_IDS.each do |ids|
      begin
        face = parent_entities.add_face(ids.map { |i| points[i] })
        next unless face
        face.material = material
        face.back_material = material
      rescue
        nil
      end
    end
    true
  end


  # v5.6.40 — FRONT EDITOR / GENERATOR PRO
  # Frontet punohen në boshtin kanonik të AJ Cabinet: X=gjerësi, Y=thellësi, Z=lartësi.
  # Override-et ruhen për secilin front; rindërtimi i korpusit nis gjithmonë nga gjeometria
  # origjinale, prandaj inset-i dhe konturi nuk grumbullohen nga APPLY të përsëritura.
  FRONT_CORNER_KEYS = %w[top_left top_right bottom_right bottom_left].freeze unless const_defined?(:FRONT_CORNER_KEYS)

  def normalize_front_corner_config(raw)
    cfg = raw.is_a?(Hash) ? raw : {}
    FRONT_CORNER_KEYS.each_with_object({}) do |key, out|
      c = cfg[key].is_a?(Hash) ? cfg[key] : {}
      mode = c['mode'].to_s.downcase
      mode = 'square' unless %w[square round chamfer].include?(mode)
      value = [c['value_mm'].to_f, 0.0].max
      out[key] = {'mode'=>mode, 'value_mm'=>value.round(3)}
    end
  end

  def front_profile_polygon_mm(x0, x1, z0, z1, raw_cfg)
    cfg = normalize_front_corner_config(raw_cfg)
    width = [x1.to_f - x0.to_f, 0.1].max
    height = [z1.to_f - z0.to_f, 0.1].max
    max_value = [[width, height].min / 2.0 - 0.1, 0.0].max
    c = {}
    cfg.each { |k,v| c[k] = v.merge('value_mm'=>[v['value_mm'].to_f, max_value].min) }
    pts = []
    arc = lambda do |cx, cz, radius, a0, a1|
      steps = [[(radius.to_f / 8.0).ceil, 4].max, 18].min
      (0..steps).each do |i|
        a = (a0 + (a1-a0) * i.to_f / steps.to_f) * Math::PI / 180.0
        pts << [cx + radius*Math.cos(a), cz + radius*Math.sin(a)]
      end
    end
    corner = lambda do |key|
      mode = c[key]['mode']; v = c[key]['value_mm'].to_f
      case key
      when 'top_left'
        if mode == 'round' && v > 0.01
          arc.call(x0+v,z1-v,v,180.0,90.0)
        elsif mode == 'chamfer' && v > 0.01
          pts << [x0,z1-v] << [x0+v,z1]
        else
          pts << [x0,z1]
        end
      when 'top_right'
        if mode == 'round' && v > 0.01
          arc.call(x1-v,z1-v,v,90.0,0.0)
        elsif mode == 'chamfer' && v > 0.01
          pts << [x1-v,z1] << [x1,z1-v]
        else
          pts << [x1,z1]
        end
      when 'bottom_right'
        if mode == 'round' && v > 0.01
          arc.call(x1-v,z0+v,v,0.0,-90.0)
        elsif mode == 'chamfer' && v > 0.01
          pts << [x1,z0+v] << [x1-v,z0]
        else
          pts << [x1,z0]
        end
      when 'bottom_left'
        if mode == 'round' && v > 0.01
          arc.call(x0+v,z0+v,v,-90.0,-180.0)
        elsif mode == 'chamfer' && v > 0.01
          pts << [x0+v,z0] << [x0,z0+v]
        else
          pts << [x0,z0]
        end
      end
    end
    %w[top_left top_right bottom_right bottom_left].each { |key| corner.call(key) }
    # Remove consecutive duplicate points that can make add_face fail.
    pts.each_with_object([]) do |pt, out|
      out << pt if out.empty? || (out[-1][0]-pt[0]).abs > 0.001 || (out[-1][1]-pt[1]).abs > 0.001
    end
  end

  def front_entity_material(entity)
    return entity.material if entity.respond_to?(:material) && entity.material
    ents = entity.is_a?(Sketchup::Group) ? entity.entities : (entity.is_a?(Sketchup::ComponentInstance) ? entity.definition.entities : nil)
    return nil unless ents
    face = ents.grep(Sketchup::Face).find { |f| f.material || f.back_material }
    face && (face.material || face.back_material)
  rescue
    nil
  end

  def parent_entities_for_part(entities, target, visited = {})
    return nil unless entities
    entities.to_a.each do |e|
      return entities if e.equal?(target)
      next unless e.is_a?(Sketchup::Group) || e.is_a?(Sketchup::ComponentInstance)
      child = e.is_a?(Sketchup::Group) ? e.entities : e.definition.entities
      key = child.object_id
      next if visited[key]
      visited[key] = true
      found = parent_entities_for_part(child, target, visited)
      return found if found
    end
    nil
  rescue
    nil
  end

  def add_front_profile_group(parent_entities, polygon_xz_mm, y0_mm, y1_mm, material, attrs = {})
    group = parent_entities.add_group
    low = polygon_xz_mm.map { |x,z| Geom::Point3d.new(x.to_f.mm, y0_mm.to_f.mm, z.to_f.mm) }
    high = polygon_xz_mm.map { |x,z| Geom::Point3d.new(x.to_f.mm, y1_mm.to_f.mm, z.to_f.mm) }
    begin
      f0 = group.entities.add_face(low)
      f1 = group.entities.add_face(high.reverse)
      [f0,f1].compact.each { |f| f.material=material if material; f.back_material=material if material }
      polygon_xz_mm.length.times do |i|
        j=(i+1)%polygon_xz_mm.length
        f=group.entities.add_face([low[i],low[j],high[j],high[i]])
        next unless f
        f.material=material if material; f.back_material=material if material
      end
    rescue => e
      group.erase! rescue nil
      raise e
    end
    attrs.each { |k,v| group.set_attribute(PART_DICT,k.to_s,v) unless v.nil? }
    group.name = attrs['name'].to_s unless attrs['name'].to_s.empty?
    group
  end

  def front_editor_override_active?(ov)
    return false unless ov.is_a?(Hash)
    ov['front_width_mm'].to_f > 0 || ov['front_height_mm'].to_f > 0 || ov['front_inset_mm'].to_f.abs > 0.001 ||
      (ov['front_corners'].is_a?(Hash) && normalize_front_corner_config(ov['front_corners']).values.any? { |c| c['mode'] != 'square' && c['value_mm'].to_f > 0.01 })
  end

  def apply_front_editor_geometry!(definition, part_overrides)
    return definition unless definition && part_overrides.is_a?(Hash)
    fronts = part_entities_recursive(definition.entities).select do |e|
      e.respond_to?(:get_attribute) && e.get_attribute(PART_DICT,'role','').to_s == 'Front'
    end
    fronts.each do |front|
      code = front.get_attribute(PART_DICT,'code','').to_s
      ov = part_overrides[code]
      next unless front_editor_override_active?(ov)
      bb = front.bounds
      current_w = bb.width.to_mm.abs
      current_h = bb.height.to_mm.abs
      current_t = bb.depth.to_mm.abs
      next if current_w <= 0.01 || current_h <= 0.01 || current_t <= 0.01
      desired_w = ov['front_width_mm'].to_f > 0 ? ov['front_width_mm'].to_f : current_w
      desired_h = ov['front_height_mm'].to_f > 0 ? ov['front_height_mm'].to_f : current_h
      raise "Gjerësia/lartësia e frontit #{code} duhet të jetë pozitive." if desired_w <= 0 || desired_h <= 0

      x_anchor = ov['front_anchor_x'].to_s
      z_anchor = ov['front_anchor_z'].to_s
      x0_old=bb.min.x.to_mm; x1_old=bb.max.x.to_mm; z0_old=bb.min.z.to_mm; z1_old=bb.max.z.to_mm
      case x_anchor
      when 'left' then x0=x0_old; x1=x0+desired_w
      when 'right' then x1=x1_old; x0=x1-desired_w
      else cx=(x0_old+x1_old)/2.0; x0=cx-desired_w/2.0; x1=cx+desired_w/2.0
      end
      case z_anchor
      when 'bottom' then z0=z0_old; z1=z0+desired_h
      when 'top' then z1=z1_old; z0=z1-desired_h
      else cz=(z0_old+z1_old)/2.0; z0=cz-desired_h/2.0; z1=cz+desired_h/2.0
      end

      y0=bb.min.y.to_mm; y1=bb.max.y.to_mm
      inset=[ov['front_inset_mm'].to_f,0.0].max
      if inset > 0.001
        outside = handle_front_outside_info(front, definition)
        dy = -outside['sign'].to_f * inset
        y0 += dy; y1 += dy
      end
      corners=normalize_front_corner_config(ov['front_corners'])
      polygon=front_profile_polygon_mm(x0,x1,z0,z1,corners)
      parent=parent_entities_for_part(definition.entities,front) || definition.entities
      attrs={}
      dict=front.attribute_dictionary(PART_DICT,false) rescue nil
      dict.each_pair{|k,v|attrs[k]=v} if dict
      attrs['name']=front.respond_to?(:name) ? front.name.to_s : attrs['name'].to_s
      cut=[desired_w,desired_h,current_t].sort.reverse
      attrs['cut_length_mm']=cut[0].round(3); attrs['cut_width_mm']=cut[1].round(3); attrs['cut_thickness_mm']=cut[2].round(3)
      attrs['front_width_mm']=desired_w.round(3); attrs['front_height_mm']=desired_h.round(3); attrs['front_inset_mm']=inset.round(3)
      attrs['front_corners_json']=JSON.generate(corners)
      material=front_entity_material(front)
      replacement=add_front_profile_group(parent,polygon,y0,y1,material,attrs)
      replacement.hidden = front.hidden? rescue nil
      front.erase! if front.valid?
    end
    definition
  end

  def apply_front_row_override!(row, override)
    return row unless row.is_a?(Hash) && row['role'].to_s == 'Front' && override.is_a?(Hash)
    fw=override['front_width_mm'].to_f
    fh=override['front_height_mm'].to_f
    if fw>0 || fh>0
      # Existing row dimensions are sorted cut dimensions. For fronts thickness is the
      # smallest dimension; the other two are width/height. Persist explicit UI values
      # so reports and nesting follow the edited door, not the carcass formula.
      current_panel=[row['length'].to_f,row['width'].to_f].sort.reverse
      fw = current_panel[1] if fw<=0
      fh = current_panel[0] if fh<=0
      cut=[fw,fh].sort.reverse
      row['length']=cut[0].round(3); row['width']=cut[1].round(3)
      row['front_width_mm']=fw.round(3); row['front_height_mm']=fh.round(3)
    end
    inset=[override['front_inset_mm'].to_f,0.0].max
    corners=normalize_front_corner_config(override['front_corners'])
    row['front_inset_mm']=inset.round(3)
    row['front_corners']=corners
    if inset>0.001 || corners.values.any?{|c|c['mode']!='square' && c['value_mm'].to_f>0.01}
      row['ops']=Array(row['ops']) + [{'type'=>'FRONT_CONTOUR','inset_mm'=>inset.round(3),'corners'=>corners}]
    end
    row
  end

  def interpolated_part(part, dims, base_dims)
    delta = [dims[0]-base_dims[0], dims[1]-base_dims[1], dims[2]-base_dims[2]]
    values = [part['length'].to_f, part['width'].to_f, part['thickness'].to_f]
    %w[w h d].each_with_index do |axis, ai|
      deriv = part.dig('d',axis) || [0,0,0]
      3.times { |j| values[j] += deriv[j].to_f * delta[ai] }
    end
    values.map { |v| [v, 0.1].max.round(3) }
  end



  def parse_json_attribute(definition, key, fallback = {})
    raw = definition.get_attribute(DICT, key, '')
    return fallback if raw.to_s.empty?
    parsed = JSON.parse(raw)
    parsed.is_a?(Hash) ? parsed : fallback
  rescue
    fallback
  end

  def part_overrides_for(definition)
    parse_json_attribute(definition, 'part_overrides_json', {})
  end

  def bool_value(value, default = false)
    return value if value == true || value == false
    text = value.to_s.strip.downcase
    return default if text.empty?
    %w[1 true yes po on enabled aktiv].include?(text)
  end

  def hardware_config_for(definition)
    parse_json_attribute(definition, 'hardware_config_json', {'hinges'=>{}, 'drawer'=>{}, 'mechanisms'=>[]})
  end

  def hardware_config_from_request(overrides)
    raw = overrides['hardware_config'] || overrides['hardware_config_json']
    cfg = raw.is_a?(Hash) ? raw : (raw.to_s.empty? ? {} : JSON.parse(raw.to_s))
    cfg = {} unless cfg.is_a?(Hash)
    cfg['hinges'] = {} unless cfg['hinges'].is_a?(Hash)
    cfg['drawer'] = {} unless cfg['drawer'].is_a?(Hash)
    cfg['mechanisms'] = [] unless cfg['mechanisms'].is_a?(Array)
    cfg
  rescue
    {'hinges'=>{}, 'drawer'=>{}, 'mechanisms'=>[]}
  end

  # v4.7.0 — modelet funksionale të kuzhinës mund të sjellin një konfigurim
  # hardware default nga databaza. Override-i i përdoruesit ka gjithmonë prioritet.
  def resolved_hardware_config(overrides, payload = nil)
    cfg = hardware_config_from_request(overrides)
    empty = cfg['hinges'].empty? && cfg['drawer'].empty? && cfg['mechanisms'].empty?
    if empty && payload.is_a?(Hash) && payload['hardware_config'].is_a?(Hash)
      defaults = payload['hardware_config']
      cfg = {
        'hinges' => defaults['hinges'].is_a?(Hash) ? JSON.parse(JSON.generate(defaults['hinges'])) : {},
        'drawer' => defaults['drawer'].is_a?(Hash) ? JSON.parse(JSON.generate(defaults['drawer'])) : {},
        'mechanisms' => defaults['mechanisms'].is_a?(Array) ? JSON.parse(JSON.generate(defaults['mechanisms'])) : []
      }
    end
    cfg
  rescue
    hardware_config_from_request(overrides)
  end

  def aux_preset(mode, preset_code)
    list = aux_data[mode.to_s].to_a
    list.find { |row| row['preset_code'].to_s == preset_code.to_s }
  end

  def normalize_edge(edge)
    e = edge.is_a?(Hash) ? edge : {}
    {
      'top' => e['top'].to_s,
      'bottom' => e['bottom'].to_s,
      'left' => e['left'].to_s,
      'right' => e['right'].to_s,
      'material' => e['material'].to_s,
      'thickness_mm' => e['thickness_mm'].to_f,
      'color' => e['color'].to_s
    }
  end

  def edge_value_present?(value)
    v = value.to_s.strip
    !v.empty? && v.downcase != 'none' && v != '—'
  end

  def merged_part_overrides(definition, overrides)
    saved = part_overrides_for(definition)
    incoming = overrides['part_overrides']
    incoming = JSON.parse(incoming) if incoming.is_a?(String) && !incoming.empty?
    incoming = {} unless incoming.is_a?(Hash)
    saved.merge(incoming)
  rescue
    saved || {}
  end

  def part_override_map_from_request(overrides)
    raw = overrides['part_overrides'] || overrides['part_overrides_json']
    return raw if raw.is_a?(Hash)
    return JSON.parse(raw) if raw.is_a?(String) && !raw.empty?
    {}
  rescue
    {}
  end

  def apply_part_values(base, override)
    result = base.dup
    ov = override.is_a?(Hash) ? override : {}
    %w[length width thickness].each do |key|
      v = ov[key]
      result[key] = v.to_f.round(3) if !v.nil? && v.to_f > 0
    end
    %w[material decor grain notes visual_material visual_color].each do |key|
      result[key] = ov[key].to_s unless ov[key].nil? || ov[key].to_s.empty?
    end
    result['edge'] = normalize_edge(ov['edge']) if ov.key?('edge')
    result['ops'] = Array(result['ops']) + Array(ov['ops']) if ov.key?('ops')
    result
  end

  def scale_group_to_cut_dimensions(group, base_cut_dims, target_cut_dims)
    return group unless group && base_cut_dims && target_cut_dims
    base = base_cut_dims.map(&:to_f)
    target = target_cut_dims.map(&:to_f)
    return group if base.any? { |v| v <= 0 } || target.any? { |v| v <= 0 }
    bb = group.bounds
    axis_sizes = [bb.width.to_mm, bb.depth.to_mm, bb.height.to_mm]
    remaining = [0, 1, 2]
    mapping = []
    axis_sizes.each do |size|
      j = remaining.min_by { |idx| (base[idx] - size).abs }
      mapping << j
      remaining.delete(j)
    end
    factors = mapping.each_with_index.map do |dim_index, axis_index|
      current = axis_sizes[axis_index]
      current <= 0.0001 ? 1.0 : target[dim_index] / current
    end
    tr = Geom::Transformation.scaling(bb.min, factors[0], factors[1], factors[2])
    group.transform!(tr)
    group
  rescue
    group
  end

  def material_hex(material)
    return '#D0D5DB' unless material
    c = material.color
    format('#%02X%02X%02X', c.red, c.green, c.blue)
  rescue
    '#D0D5DB'
  end

  def group_material_signature(group)
    # Prefer the dominant face material because that is the real visible panel finish
    # when the user paints faces inside a component/group in SketchUp.
    ents = group.is_a?(Sketchup::ComponentInstance) ? group.definition.entities : group.entities
    face_mats = ents.grep(Sketchup::Face).map { |f| f.material || f.back_material }.compact
    mat = if face_mats.empty?
            group.material
          else
            face_mats.group_by { |m| m }.max_by { |_m, arr| arr.length }&.first
          end
    mat ||= group.material
    {
      'name' => mat ? mat.display_name.to_s : '',
      'color' => material_hex(mat),
      # Texture path is the stable physical finish identity. Generated AJ materials
      # often have different display names per role although the actual finish/color
      # is identical; nesting must not split those into separate sheets.
      'texture' => (mat && mat.texture ? mat.texture.filename.to_s : '')
    }
  rescue
    {'name'=>'','color'=>'#D0D5DB','texture'=>''}
  end

  def box_vertices_mm(x, y, z, dx, dy, dz)
    [
      [x,y,z], [x+dx,y,z], [x+dx,y+dy,z], [x,y+dy,z],
      [x,y,z+dz], [x+dx,y,z+dz], [x+dx,y+dy,z+dz], [x,y+dy,z+dz]
    ]
  end

  def accessory_material(definition, role, overrides, default_hex = '#D7D7D7')
    model = Sketchup.active_model
    name = overrides["#{role}_material"].to_s.strip
    name = overrides['material'].to_s.strip if name.empty?
    name = role.capitalize if name.empty?
    decor = overrides["#{role}_decor"].to_s.strip
    material_for(model, "#{role}_#{name}_#{decor}", default_hex)
  end

  def add_cylinder_part(parent_entities, x_mm, y_mm, z_mm, radius_mm, height_mm, material, attrs = {})
    g = parent_entities.add_group
    center = Geom::Point3d.new(x_mm.to_f.mm, y_mm.to_f.mm, z_mm.to_f.mm)
    edges = g.entities.add_circle(center, Z_AXIS, radius_mm.to_f.mm, 18)
    face = g.entities.add_face(edges)
    face.reverse! if face && face.normal.z < 0
    face.pushpull(height_mm.to_f.mm) if face
    g.material = material
    g.entities.grep(Sketchup::Face).each { |f| f.material = material; f.back_material = material }
    attrs.each { |k,v| g.set_attribute(PART_DICT, k.to_s, v) unless v.nil? }
    g.name = attrs['name'].to_s unless attrs['name'].to_s.empty?
    g
  rescue
    nil
  end

  # v5.6.77 — SMART GOLA OUTER-EDGE ALIGNMENT FOR DECORATIVE SIDE PANELS.
  # When a FillerPanel / panel anësor is enabled on the SAME side as a vertical GOLA,
  # its INNER face must sit at the OUTER edge of the real generated GOLA component.
  # This is placement-only: it does not alter the GOLA profile, carcass geometry,
  # panel dimensions, Cut List, Nesting or the opposite-side panel.
  def vertical_gola_outer_edge_for_filler(definition, side, cabinet_width_mm, overrides = {})
    return nil unless definition
    return nil unless bool_value(overrides.key?('gola_enabled') ? overrides['gola_enabled'] : true, true)
    wanted = side.to_s.downcase
    return nil unless %w[left right].include?(wanted)

    gola = definition.entities.find do |e|
      next false unless e.respond_to?(:valid?) && e.valid?
      role = (e.get_attribute(PART_DICT,'role','') rescue '').to_s
      code = (e.get_attribute(PART_DICT,'code','') rescue '').to_s
      name = (e.respond_to?(:name) ? e.name.to_s : '')
      role == 'GolaAssembly' || code.end_with?('-GOLA-ASSEMBLY') || name.upcase.start_with?('GOLA ')
    end
    return nil unless gola && gola.valid?

    orientation = overrides['gola_orientation'].to_s.downcase
    orientation = (gola.get_attribute(PART_DICT,'orientation','') rescue '').to_s.downcase if orientation.empty?
    return nil unless orientation.start_with?('vertical')

    bb = gola.bounds
    w = cabinet_width_mm.to_f
    if wanted == 'left'
      edge = bb.min.x.to_mm
      # Never pull the decorative panel inside the carcass. If the selected custom
      # GOLA is inset, the panel still remains outside the cabinet side.
      [edge, 0.0].min
    else
      edge = bb.max.x.to_mm
      [edge, w].max
    end
  rescue => e
    puts("AJ Cabinet GOLA filler outer-edge warning: #{e.message}")
    nil
  end

  def append_industrial_accessories(definition, payload, dims, overrides)
    w, h, d = dims.map(&:to_f)
    body_mat = accessory_material(definition, 'filler', overrides, '#D8D9DB')
    hardware_mat = existing_or_aj_material(Sketchup.active_model, overrides['leg_visual_material'].to_s, 'TECHNICAL_FEET_WHITE', INDUSTRIAL_DEFAULTS['white_hex'])
    leg_h = overrides['leg_height_mm'].to_f
    leg_h = 0.0 if leg_h < 0.0
    leg_h = [leg_h, 300.0].min
    leg_count = overrides['leg_count'].to_i
    leg_count = (w > 1000 ? 6 : 4) if leg_h > 0 && leg_count <= 0

    if leg_h > 0
      # AXES v1.9.2: catalog cabinets use X=width, Y=depth, Z=height.
      # The old implementation swapped X/Y, which made legs/cokëll look rotated
      # relative to the cabinet. Keep all accessories in the same coordinate frame.
      margin_x = [[w * 0.10, 45.0].max, 90.0].min
      margin_y = [[d * 0.12, 55.0].max, 90.0].min
      pts = [[margin_x, margin_y], [w-margin_x, margin_y], [margin_x, d-margin_y], [w-margin_x, d-margin_y]]
      if leg_count >= 6
        pts += [[w/2.0, margin_y], [w/2.0, d-margin_y]]
      end
      pts.first(leg_count).each_with_index do |(x,y),i|
        add_cylinder_part(definition.entities, x, y, -leg_h, ACCESSORY_PRESETS['leg_diameter_mm']/2.0, leg_h, hardware_mat, {
          'code'=>"LEG-#{i+1}",'name'=>"Këmbë niveluese H#{leg_h.round}",'role'=>'HardwareFoot','category'=>'Hardware',
          'cut_length_mm'=>leg_h,'cut_width_mm'=>ACCESSORY_PRESETS['leg_diameter_mm'],'cut_thickness_mm'=>ACCESSORY_PRESETS['leg_diameter_mm']
        })
      end
    end

    plinth_enabled = overrides['plinth_enabled'] == true || overrides['plinth_enabled'].to_s == 'true' || overrides['plinth_enabled'].to_s == '1'
    if plinth_enabled && leg_h > 0
      ph = overrides['plinth_height_mm'].to_f
      ph = leg_h if ph <= 0
      ph = [ph, leg_h].min
      setback = overrides['plinth_setback_mm'].to_f
      setback = 60.0 if setback <= 0
      pmaterial = overrides['plinth_material'].to_s.strip
      pmaterial = INDUSTRIAL_DEFAULTS['plinth_material'] if pmaterial.empty?
      pth = overrides['plinth_thickness_mm'].to_f
      pth = 18.0 if pth <= 0
      pth = [[pth, 3.0].max, 40.0].min
      pmat = existing_or_aj_material(Sketchup.active_model, overrides['plinth_visual_material'].to_s, "PLINTH_#{pmaterial}_#{overrides['decor']}", pmaterial.downcase.include?('aluminium') ? '#9EA4AA' : INDUSTRIAL_DEFAULTS['white_hex'])
      # Front plinth runs across cabinet WIDTH (X) and is recessed in DEPTH (Y).
      add_poly_box(definition.entities, box_vertices_mm(0, setback, -ph, w, pth, ph), pmat, {
        'code'=>'PLINTH-FRONT','name'=>"Cokëll H#{ph.round} T#{pth.round(1)}",'role'=>'Plinth','category'=>'Plinth',
        'material'=>pmaterial,'decor'=>overrides['decor'].to_s,'cut_length_mm'=>w,'cut_width_mm'=>ph,'cut_thickness_mm'=>pth
      })
    end

    filler_side = overrides['filler_side'].to_s.downcase
    ft = overrides['filler_thickness_mm'].to_f
    ft = 18.0 if ft <= 0
    fd = overrides['filler_depth_mm'].to_f
    fd = d + 20.0 if fd <= 0
    to_floor = overrides['filler_to_floor'] == true || overrides['filler_to_floor'].to_s == 'true' || overrides['filler_to_floor'].to_s == '1'
    fz = (to_floor && leg_h > 0) ? -leg_h : 0.0
    fh = h - fz
    filler_mat = existing_or_aj_material(Sketchup.active_model, overrides['filler_visual_material'].to_s, "FILLER_#{overrides['filler_material']}_#{overrides['filler_decor']}", INDUSTRIAL_DEFAULTS['white_hex'])

    # v5.6.77 — if the decorative side panel is on the active vertical-GOLA side,
    # calculate its placement from the ACTUAL generated GOLA bounds. The inner face
    # lands exactly on the profile's outside edge — never inside the finger channel.
    active_gola_side = overrides['gola_side'].to_s.downcase
    if active_gola_side.empty? || active_gola_side == 'auto'
      actual_gola = definition.entities.find { |e| (e.get_attribute(PART_DICT,'role','') rescue '').to_s == 'GolaAssembly' }
      placement = actual_gola ? (actual_gola.get_attribute(PART_DICT,'placement','') rescue '').to_s.downcase : ''
      placement = payload.is_a?(Hash) ? payload.dig('gola','placement').to_s.downcase : '' if placement.empty?
      active_gola_side = placement.include?('majtas') ? 'left' : (placement.include?('djathtas') ? 'right' : '')
    end
    gola_outer_left = active_gola_side == 'left' ? vertical_gola_outer_edge_for_filler(definition,'left',w,overrides) : nil
    gola_outer_right = active_gola_side == 'right' ? vertical_gola_outer_edge_for_filler(definition,'right',w,overrides) : nil
    filler_left_x = gola_outer_left.nil? ? -ft : [gola_outer_left.to_f - ft, -ft].min
    filler_right_x = gola_outer_right.nil? ? w : [gola_outer_right.to_f, w].max

    if %w[left both].include?(filler_side)
      g = add_poly_box(definition.entities, box_vertices_mm(filler_left_x, -20.0, fz, ft, fd, fh), filler_mat, {
        'code'=>'FILLER-L','name'=>'Panel anësor / veshje majtas','role'=>'FillerPanel','category'=>'Panel',
        'material'=>overrides['filler_material'].to_s.empty? ? (overrides['material'].to_s.empty? ? INDUSTRIAL_DEFAULTS['body_material'] : overrides['material'].to_s) : overrides['filler_material'].to_s,
        'decor'=>overrides['filler_decor'].to_s.empty? ? overrides['decor'].to_s : overrides['filler_decor'].to_s,
        'cut_length_mm'=>fh,'cut_width_mm'=>fd,'cut_thickness_mm'=>ft,
        'gola_outer_edge_aligned'=>(!gola_outer_left.nil?),
        'gola_outer_edge_mm'=>(gola_outer_left.nil? ? nil : gola_outer_left.to_f.round(3))
      })
      g.set_attribute(PART_DICT,'placement_rule','GOLA_OUTER_EDGE_LEFT') if g && !gola_outer_left.nil?
    end
    if %w[right both].include?(filler_side)
      g = add_poly_box(definition.entities, box_vertices_mm(filler_right_x, -20.0, fz, ft, fd, fh), filler_mat, {
        'code'=>'FILLER-R','name'=>'Panel anësor / veshje djathtas','role'=>'FillerPanel','category'=>'Panel',
        'material'=>overrides['filler_material'].to_s.empty? ? (overrides['material'].to_s.empty? ? INDUSTRIAL_DEFAULTS['body_material'] : overrides['material'].to_s) : overrides['filler_material'].to_s,
        'decor'=>overrides['filler_decor'].to_s.empty? ? overrides['decor'].to_s : overrides['filler_decor'].to_s,
        'cut_length_mm'=>fh,'cut_width_mm'=>fd,'cut_thickness_mm'=>ft,
        'gola_outer_edge_aligned'=>(!gola_outer_right.nil?),
        'gola_outer_edge_mm'=>(gola_outer_right.nil? ? nil : gola_outer_right.to_f.round(3))
      })
      g.set_attribute(PART_DICT,'placement_rule','GOLA_OUTER_EDGE_RIGHT') if g && !gola_outer_right.nil?
    end
  end

  def industrial_accessory_count(overrides, width_mm)
    count = 0
    leg_h = overrides['leg_height_mm'].to_f
    if leg_h > 0
      lc = overrides['leg_count'].to_i
      lc = width_mm.to_f > 1000 ? 6 : 4 if lc <= 0
      count += lc
    end
    plinth = overrides['plinth_enabled'] == true || overrides['plinth_enabled'].to_s == 'true' || overrides['plinth_enabled'].to_s == '1'
    count += 1 if plinth && leg_h > 0
    side = overrides['filler_side'].to_s.downcase
    count += 1 if %w[left right].include?(side)
    count += 2 if side == 'both'
    count
  end

  # Build a thin aluminium strip between two points of a 2D cross-section and
  # extrude it along the cabinet width. Geometry is written directly into the
  # single nested GOLA component (no WEB/LIP child groups).

  # ---------------------------------------------------------------------------
  # DOREZAT — 50 modele parametrike për korpuset normale (v1.9.0)
  # ---------------------------------------------------------------------------
  def handle_model(code)
    handle_models.find { |m| m['code'].to_s == code.to_s } || handle_models.first
  end

  def handle_finish_name(code)
    hit = HANDLE_FINISH_OPTIONS.find { |x| x['code'].to_s == code.to_s.upcase }
    hit ? hit['name'].to_s : code.to_s
  end

  def handle_config_from_request(overrides, spec = {}, source = 'catalog')
    defaults = spec.is_a?(Hash) && spec['handle'].is_a?(Hash) ? spec['handle'] : {}
    enabled = if overrides.key?('handle_enabled')
      bool_value(overrides['handle_enabled'], false)
    else
      bool_value(defaults['enabled'], false)
    end
    enabled = false unless source.to_s == 'catalog'
    model_code = overrides['handle_model_code'].to_s.strip
    model_code = defaults['model_code'].to_s.strip if model_code.empty?
    model_code = 'H03' if model_code.empty?
    finish_code = overrides['handle_finish_code'].to_s.strip.upcase
    finish_code = defaults['finish_code'].to_s.strip.upcase if finish_code.empty?
    finish_code = 'INOX' if finish_code.empty?
    position = overrides['handle_position'].to_s.strip.downcase
    position = defaults['position'].to_s.strip.downcase if position.empty?
    position = 'auto' if position.empty?
    # Pozicionimi industrial përdor dy dimensione të pavarura:
    # 1) nga lart dhe 2) nga ana majtas/djathtas. handle_offset_mm ruhet
    # vetëm për kompatibilitet me projektet e vjetra.
    side = overrides['handle_side'].to_s.strip.downcase
    side = defaults['side'].to_s.strip.downcase if side.empty? && defaults.key?('side')
    side = position if side.empty? && %w[left right center].include?(position)
    side = 'auto' unless %w[auto left right center].include?(side)
    if overrides.key?('handle_offset_mm')
      offset = overrides['handle_offset_mm'].to_f
    elsif defaults.key?('offset_mm')
      offset = defaults['offset_mm'].to_f
    else
      offset = 45.0
    end
    offset = 0.0 if offset.nan? || offset < 0
    top_offset = if overrides.key?('handle_top_offset_mm')
      overrides['handle_top_offset_mm'].to_f
    elsif defaults.key?('top_offset_mm')
      defaults['top_offset_mm'].to_f
    elsif %w[top auto].include?(position)
      offset
    else
      45.0
    end
    side_offset = if overrides.key?('handle_side_offset_mm')
      overrides['handle_side_offset_mm'].to_f
    elsif defaults.key?('side_offset_mm')
      defaults['side_offset_mm'].to_f
    elsif %w[left right].include?(position)
      offset
    else
      45.0
    end
    top_offset = 0.0 if top_offset.nan? || top_offset < 0
    side_offset = 0.0 if side_offset.nan? || side_offset < 0
    custom_length = overrides['handle_custom_length_mm'].to_f
    rotation = overrides['handle_rotation_deg'].to_i
    rotation = defaults['rotation_deg'].to_i if !overrides.key?('handle_rotation_deg') && defaults.key?('rotation_deg')
    rotation = ((rotation % 360) + 360) % 360
    rotation = [0,90,180,270].min_by { |v| (v-rotation).abs } unless [0,90,180,270].include?(rotation)
    {
      'enabled'=>enabled,
      'model_code'=>model_code,
      'finish_code'=>finish_code,
      'position'=>position,
      'side'=>side,
      'offset_mm'=>[[offset, 0.0].max, 2000.0].min,
      'top_offset_mm'=>[[top_offset, 0.0].max, 2000.0].min,
      'side_offset_mm'=>[[side_offset, 0.0].max, 2000.0].min,
      'custom_length_mm'=>[custom_length, 0.0].max,
      'rotation_deg'=>rotation
    }
  end

  def handle_material_for(definition, cfg)
    code = cfg['finish_code'].to_s.upcase
    if code == 'FRONT'
      fm = front_material_in_definition(definition)
      return fm if fm
    end
    material_for(Sketchup.active_model, "DOREZA_#{code}", HANDLE_FINISH_COLORS[code] || '#A9ADB0')
  end

  def apply_material_to_group(group, material)
    group.material = material if group.respond_to?(:material=)
    ents = group.respond_to?(:entities) ? group.entities : nil
    if ents
      ents.grep(Sketchup::Face).each { |f| f.material = material; f.back_material = material }
    end
    group
  rescue
    group
  end

  def handle_auto_orientation(front, model, position)
    fixed = model['orientation'].to_s
    return fixed if %w[horizontal vertical].include?(fixed)
    bb = front.bounds
    w = bb.width.to_mm
    h = bb.height.to_mm
    name = front.get_attribute(PART_DICT,'name',front.name).to_s.downcase
    return 'horizontal' if name.include?('sirtar') || name.include?('drawer')
    return 'horizontal' if %w[top bottom].include?(position.to_s)
    h > w * 1.20 ? 'vertical' : 'horizontal'
  end

  def handle_auto_position(front, orientation, cfg, spec)
    pos = cfg['position'].to_s
    return pos unless pos.empty? || pos == 'auto'
    name = front.get_attribute(PART_DICT,'name',front.name).to_s.downcase
    return 'top' if name.include?('sirtar') || name.include?('drawer')
    if orientation == 'vertical'
      opening = spec.dig('front_layout','opening').to_s.downcase
      return 'right' if opening.include?('majtas')
      return 'left' if opening.include?('djathtas')
      'right'
    else
      'top'
    end
  end

  def add_handle_box(entities, x, y, z, dx, dy, dz, material)
    g = add_poly_box(entities, box_vertices_mm(x,y,z,dx,dy,dz), material, {})
    apply_material_to_group(g, material)
  end

  def cabinet_body_y_center(definition)
    roles = %w[SideLeft SideRight Bottom Top Stretcher Shelf Back Divider]
    parts = part_entities_recursive(definition.entities).select do |e|
      roles.include?(e.get_attribute(PART_DICT,'role','').to_s)
    end
    parts = reference_entities(definition) if parts.empty?
    vals = parts.map { |e| e.bounds.center.y.to_mm rescue nil }.compact
    vals.empty? ? 0.0 : vals.sum / vals.length.to_f
  rescue
    0.0
  end

  def handle_front_outside_info(front, definition)
    bb = front.bounds
    body_y = cabinet_body_y_center(definition)
    front_y = bb.center.y.to_mm
    # Fronti është jashtë trupit. Në shumicën e korpuseve AJ është në Y negativ,
    # por kjo llogaritet dinamikisht që doreza të mos përfundojë brenda korpusit.
    sign = front_y <= body_y ? -1.0 : 1.0
    outer_y = sign < 0 ? bb.min.y.to_mm : bb.max.y.to_mm
    {'sign'=>sign,'outer_y'=>outer_y,'body_y'=>body_y,'front_y'=>front_y}
  rescue
    {'sign'=>-1.0,'outer_y'=>front.bounds.min.y.to_mm,'body_y'=>0.0,'front_y'=>front.bounds.center.y.to_mm}
  end

  def ensure_handle_outside_front!(assembly, front, definition, min_projection_mm = 8.0)
    return assembly unless assembly && assembly.valid?
    info = handle_front_outside_info(front, definition)
    sign = info['sign'].to_f
    outer = info['outer_y'].to_f
    bb = assembly.bounds
    visible = if sign < 0
      bb.min.y.to_mm <= outer - min_projection_mm.to_f
    else
      bb.max.y.to_mm >= outer + min_projection_mm.to_f
    end
    unless visible
      current = sign < 0 ? bb.min.y.to_mm : bb.max.y.to_mm
      target = outer + sign * [min_projection_mm.to_f + 12.0, 20.0].max
      delta = target - current
      assembly.transform!(Geom::Transformation.translation([0, delta.mm, 0]))
    end
    assembly
  rescue
    assembly
  end

  def create_handle_geometry(parent, front, model, cfg, material, spec = {}, definition = nil)
    bb = front.bounds
    xmin, xmax = bb.min.x.to_mm, bb.max.x.to_mm
    ymin = bb.min.y.to_mm
    zmin, zmax = bb.min.z.to_mm, bb.max.z.to_mm
    fw = [xmax-xmin, 1.0].max
    fh = [zmax-zmin, 1.0].max
    orientation = handle_auto_orientation(front, model, cfg['position'])
    pos = handle_auto_position(front, orientation, cfg, spec)
    offset = cfg['offset_mm'].to_f
    top_offset = cfg['top_offset_mm'].to_f
    side_offset = cfg['side_offset_mm'].to_f
    side = cfg['side'].to_s
    side = if side.empty? || side == 'auto'
      %w[left right center].include?(pos.to_s) ? pos.to_s : (orientation == 'vertical' ? 'right' : 'center')
    else
      side
    end
    length = cfg['custom_length_mm'].to_f > 0 ? cfg['custom_length_mm'].to_f : model['length_mm'].to_f
    max_len = orientation == 'vertical' ? [fh - 40.0, 20.0].max : [fw - 40.0, 20.0].max
    length = [[length, 20.0].max, max_len].min
    projection = [model['projection_mm'].to_f, 8.0].max
    dia = [model['diameter_mm'].to_f, 4.0].max
    style = model['style'].to_s

    # Pozicioni i faqes së jashtme llogaritet ndaj trupit të korpusit.
    # Kjo shmang rastin kur fronti/modeli ka orientim të kundërt dhe doreza
    # përfundon brenda korpusit ose nuk shihet fare.
    outside = definition ? handle_front_outside_info(front, definition) : {'sign'=>-1.0,'outer_y'=>ymin}
    outside_sign = outside['sign'].to_f
    outer_y = outside['outer_y'].to_f
    y_bar = outer_y + outside_sign * projection
    support_y0 = [outer_y, y_bar].min
    support_depth = (outer_y - y_bar).abs
    if orientation == 'vertical'
      # Doreza vertikale: dimensioni nga lart matet deri te fillimi i dorezës,
      # ndërsa dimensioni anësor matet deri te boshti i saj.
      z0 = zmax - top_offset - length
      z0 = [[z0, zmin + 5.0].max, zmax - length - 5.0].min
      xbar = case side
             when 'left' then xmin + side_offset + dia/2.0
             when 'right' then xmax - side_offset - dia/2.0
             when 'center' then (xmin+xmax)/2.0
             else xmax - side_offset - dia/2.0
             end
      xbar = [[xbar, xmin + dia/2.0 + 1.0].max, xmax - dia/2.0 - 1.0].min
      if %w[bar_round t_bar arch].include?(style)
        add_axis_cylinder_part(parent, [xbar,y_bar,z0], 'z', dia/2.0, length, material, {})
        support_positions = style == 't_bar' ? [z0+length/2.0] : [z0+12.0, z0+length-12.0]
        support_positions.each { |zz| add_axis_cylinder_part(parent,[xbar,(outside_sign < 0 ? y_bar : outer_y),zz],'y',[dia*0.38,2.0].max,projection,material,{}) }
      elsif style == 'bar_square'
        add_handle_box(parent,xbar-dia/2.0,y_bar,z0,dia,projection*0.22,length,material)
        [z0+12.0,z0+length-12.0].each { |zz| add_handle_box(parent,xbar-dia*0.28,support_y0,zz-dia*0.28,dia*0.56,support_depth,dia*0.56,material) }
      else
        # non-linear types are kept horizontal because their real mounting is horizontal
        orientation = 'horizontal'
      end
    end

    if orientation == 'horizontal'
      # Majtas/Djathtas: offset-i është distanca e saktë nga skaji deri te fillimi
      # i dorezës. Gjatësia manuale kontrollon skajin tjetër.
      x0 = case side
           when 'left' then xmin + side_offset
           when 'right' then xmax - side_offset - length
           else xmin + (fw - length) / 2.0
           end
      x0 = [[x0, xmin + 5.0].max, xmax - length - 5.0].min
      # Për dorezë horizontale, dimensioni nga lart matet deri te boshti i dorezës.
      zbar = zmax - top_offset
      zbar = [[zbar, zmin + dia/2.0 + 2.0].max, zmax - dia/2.0 - 2.0].min
      case style
      when 'bar_round', 'arch'
        add_axis_cylinder_part(parent,[x0,y_bar,zbar],'x',dia/2.0,length,material,{})
        [x0+12.0,x0+length-12.0].each { |xx| add_axis_cylinder_part(parent,[xx,(outside_sign < 0 ? y_bar : outer_y),zbar],'y',[dia*0.38,2.0].max,projection,material,{}) }
      when 't_bar'
        add_axis_cylinder_part(parent,[x0,y_bar,zbar],'x',dia/2.0,length,material,{})
        add_axis_cylinder_part(parent,[x0+length/2.0,(outside_sign < 0 ? y_bar : outer_y),zbar],'y',[dia*0.38,2.0].max,projection,material,{})
      when 'bar_square'
        add_handle_box(parent,x0,y_bar,zbar-dia/2.0,length,projection*0.22,dia,material)
        [x0+12.0,x0+length-12.0].each { |xx| add_handle_box(parent,xx-dia*0.28,support_y0,zbar-dia*0.28,dia*0.56,support_depth,dia*0.56,material) }
      when 'knob_round'
        cx=case side when 'left' then xmin+side_offset+dia/2.0 when 'right' then xmax-side_offset-dia/2.0 else (xmin+xmax)/2.0 end
        cz=[[zmax-top_offset,zmin+dia/2.0].max,zmax-dia/2.0].min
        stem_y = outside_sign < 0 ? outer_y-projection : outer_y
        cap_y = outside_sign < 0 ? outer_y-projection-7.0 : outer_y+projection
        add_axis_cylinder_part(parent,[cx,stem_y,cz],'y',[dia*0.22,2.0].max,projection,material,{})
        add_axis_cylinder_part(parent,[cx,cap_y,cz],'y',dia/2.0,7.0,material,{})
      when 'knob_square'
        cx=case side when 'left' then xmin+side_offset+dia/2.0 when 'right' then xmax-side_offset-dia/2.0 else (xmin+xmax)/2.0 end
        cz=[[zmax-top_offset,zmin+dia/2.0].max,zmax-dia/2.0].min
        cap_y = outside_sign < 0 ? outer_y-projection-7.0 : outer_y+projection
        stem_y = [outer_y,y_bar].min
        add_handle_box(parent,cx-dia/2.0,cap_y,cz-dia/2.0,dia,7.0,dia,material)
        add_handle_box(parent,cx-dia*0.18,stem_y,cz-dia*0.18,dia*0.36,support_depth,dia*0.36,material)
      when 'cup'
        shell_h=[dia*2.0,16.0].max
        add_handle_box(parent,x0,y_bar,zbar-shell_h/2.0,length,5.0,shell_h,material)
        add_handle_box(parent,x0,y_bar, zbar-shell_h/2.0,8.0,projection,shell_h,material)
        add_handle_box(parent,x0+length-8.0,y_bar,zbar-shell_h/2.0,8.0,projection,shell_h,material)
      when 'edge_pull'
        ztop=zmax-18.0
        y12 = outside_sign < 0 ? outer_y-12.0 : outer_y
        y18 = outside_sign < 0 ? outer_y-18.0 : outer_y
        add_handle_box(parent,x0,y12,ztop,length,12.0,18.0,material)
        add_handle_box(parent,x0,y18,zmax-6.0,length,18.0,6.0,material)
      when 'recessed'
        plate_h=28.0
        y8 = outside_sign < 0 ? outer_y-8.0 : outer_y
        y12 = outside_sign < 0 ? outer_y-12.0 : outer_y+8.0
        add_handle_box(parent,x0,y8,zbar-plate_h/2.0,length,8.0,plate_h,material)
        inner=[length-18.0,20.0].max
        add_handle_box(parent,x0+9.0,y12,zbar-5.0,inner,4.0,10.0,material)
      when 'tab'
        tab_h=22.0
        ytab = outside_sign < 0 ? outer_y-12.0 : outer_y
        add_handle_box(parent,x0,ytab,zmax-tab_h,length,12.0,tab_h,material)
      else
        add_axis_cylinder_part(parent,[x0,y_bar,zbar],'x',dia/2.0,length,material,{})
      end
    end
    {'orientation'=>orientation,'length_mm'=>length.round(2),'position'=>pos,'side'=>side,'top_offset_mm'=>top_offset.round(2),'side_offset_mm'=>side_offset.round(2)}
  end

  def entity_has_visible_geometry?(entity)
    ents = if entity.is_a?(Sketchup::Group)
      entity.entities
    elsif entity.is_a?(Sketchup::ComponentInstance)
      entity.definition.entities
    else
      return false
    end
    return true if ents.grep(Sketchup::Face).any?
    ents.to_a.any? { |c| (c.is_a?(Sketchup::Group) || c.is_a?(Sketchup::ComponentInstance)) && entity_has_visible_geometry?(c) }
  rescue
    false
  end

  def append_handle_system(definition, payload, dims, overrides)
    spec = payload['spec'] || {}
    cfg = handle_config_from_request(overrides, spec, 'catalog')
    return 0 unless cfg['enabled']
    model_spec = handle_model(cfg['model_code'])
    material = handle_material_for(definition, cfg)
    fronts = part_entities_recursive(definition.entities).select do |e|
      role = e.get_attribute(PART_DICT,'role','').to_s
      role == 'Front' || FRONT_ROLES.include?(role)
    end
    if fronts.empty?
      fronts = part_entities_recursive(definition.entities).select do |e|
        txt = [e.get_attribute(PART_DICT,'name',''), (e.respond_to?(:name) ? e.name : '')].join(' ').downcase
        txt.include?('front') || txt.include?('derë') || txt.include?('dere') || txt.include?('sirtar')
      end
    end
    definition.set_attribute(DICT,'handle_front_candidates',fronts.length)
    count = 0
    fronts.each do |front|
      next unless front && front.valid?
      assembly = definition.entities.add_group
      code = front.get_attribute(PART_DICT,'code','').to_s
      name = front.get_attribute(PART_DICT,'name',front.name).to_s
      geom = create_handle_geometry(assembly.entities, front, model_spec, cfg, material, spec, definition)
      # Safety fallback: every enabled front MUST receive visible geometry.
      # If an exotic style failed to create entities, add a simple horizontal bar
      # on the outside face instead of silently storing only metadata.
      unless entity_has_visible_geometry?(assembly)
        bb = front.bounds
        fw = [bb.width.to_mm, 40.0].max
        len = [[model_spec['length_mm'].to_f, 40.0].max, [fw-40.0,40.0].max].min
        x0 = bb.center.x.to_mm - len/2.0
        info = handle_front_outside_info(front, definition)
        proj = [model_spec['projection_mm'].to_f, 24.0].max
        y0 = info['sign'].to_f < 0 ? info['outer_y'].to_f - proj : info['outer_y'].to_f
        z0 = bb.max.z.to_mm - [cfg['top_offset_mm'].to_f, 45.0].max
        add_handle_box(assembly.entities, x0, y0, z0-5.0, len, 8.0, 10.0, material)
        geom = {'orientation'=>'horizontal','length_mm'=>len.round(2),'position'=>'top'}
      end
      ensure_handle_outside_front!(assembly, front, definition, 6.0)
      rotation_deg = cfg['rotation_deg'].to_i % 360
      if rotation_deg != 0 && assembly.valid? && entity_has_visible_geometry?(assembly)
        begin
          centre = assembly.bounds.center
          assembly.transform!(Geom::Transformation.rotation(centre, Y_AXIS, rotation_deg.degrees))
        rescue
          # Nëse transformimi i një forme ekzotike dështon, doreza mbetet e dukshme pa rrotullim.
        end
      end
      assembly.name = "Doreza #{model_spec['name']} — #{name}"
      handle_attrs = {
        'code'=>"HANDLE-#{code}",'name'=>"Doreza — #{model_spec['name']}",'role'=>'HardwareHandle',
        'category'=>'Hardware','handle_model_code'=>model_spec['code'],'target_part'=>code,
        'finish_code'=>cfg['finish_code'],'position'=>geom['position'],'orientation'=>geom['orientation'],'rotation_deg'=>cfg['rotation_deg'].to_i,
        'length_mm'=>geom['length_mm'],'drill_spacing_mm'=>model_spec['spacing_mm'].to_f,'projection_mm'=>model_spec['projection_mm'].to_f,
        'nestable'=>false
      }
      handle_attrs.each { |k,v| assembly.set_attribute(PART_DICT,k,v) }
      assembly.material = material
      # Doreza ruhet si komponent REAL, jo vetëm si metadata/grup i përkohshëm.
      begin
        hinst = assembly.to_component
        hinst.name = "Doreza #{model_spec['code']} — #{name}"
        hinst.definition.name = unique_definition_name("AJ Doreza #{model_spec['code']}")
        handle_attrs.each { |k,v| hinst.set_attribute(PART_DICT,k,v); hinst.definition.set_attribute(PART_DICT,k,v) }
        hinst.definition.set_attribute(PART_DICT,'is_handle_component',true)
      rescue
        # Nëse konvertimi dështon, grupi mbetet i dukshëm dhe i etiketuar.
      end
      count += 1
    end
    definition.set_attribute(DICT,'handle_count',count)
    definition.set_attribute(DICT,'handle_geometry_status', count > 0 ? 'OK_VISIBLE_COMPONENTS' : 'NO_FRONT_OR_GEOMETRY')
    definition.set_attribute(DICT,'handle_model_name',model_spec['name'])
    definition.set_attribute(DICT,'handle_drill_spacing_mm',model_spec['spacing_mm'].to_f)
    count
  end

  def handle_rows_for(inst)
    d = inst.definition
    return [] unless d.get_attribute(DICT,'handle_enabled',false)
    model = handle_model(d.get_attribute(DICT,'handle_model_code','H03'))
    count = d.get_attribute(DICT,'handle_count',0).to_i
    count = part_groups_by_role(d,'Front').length if count <= 0
    finish = handle_finish_name(d.get_attribute(DICT,'handle_finish_code','INOX'))
    [{
      'code'=>model['code'],'name'=>"Doreza #{model['name']}",'role'=>'HardwareHandle',
      'length'=>model['length_mm'].to_f,'width'=>model['diameter_mm'].to_f,'thickness'=>model['projection_mm'].to_f,
      'quantity'=>count,'material'=>'Doreza mobilieri','decor'=>finish,'grain'=>'','edge'=>{},'category'=>'Hardware',
      'notes'=>"Distanca vrimave #{model['spacing_mm'].to_f.round(1)} mm • pozicioni #{d.get_attribute(DICT,'handle_position','auto')} • rrotullim #{d.get_attribute(DICT,'handle_rotation_deg',0)}°",
      'ops'=>[{'type'=>'HANDLE_DRILL','spacing_mm'=>model['spacing_mm'].to_f,'model_code'=>model['code']}],
      'nestable'=>false,'sketchup_material'=>"AJ_DOREZA_#{d.get_attribute(DICT,'handle_finish_code','INOX')}",
      'sketchup_color'=>HANDLE_FINISH_COLORS[d.get_attribute(DICT,'handle_finish_code','INOX').to_s] || '#A9ADB0',
      'edge_m'=>0.0,'overridden'=>false
    }]
  end


  # v1.9.3 — standardi i vetëm i boshtit për krejt sistemin:
  # X = gjerësi, Y = thellësi, Z = lartësi.
  # Biblioteka historike GOLA ruan X=thellësi dhe Y=gjerësi; ky transformim
  # e kthen atë në të njëjtin bosht si korpuset normale pa ndryshuar raportet
  # gjeometrike mes GOLA-s, frontit dhe anësoreve.
  def gola_legacy_to_canonical_transform
    Geom::Transformation.axes(ORIGIN, Y_AXIS, X_AXIS, Z_AXIS)
  end

  def canonicalize_legacy_group_xy!(entity)
    entity.transform!(gola_legacy_to_canonical_transform) if entity && entity.valid?
    entity
  end

  def reference_gola_depth_sign
    return @reference_gola_depth_sign if defined?(@reference_gola_depth_sign) && @reference_gola_depth_sign
    model = Sketchup.active_model
    master = model.definitions.load(REFERENCE_MODELS['base_300'])
    raise 'Masteri GOLA nuk u ngarkua.' unless master
    xspan = master.bounds.width.to_mm.abs
    yspan = master.bounds.depth.to_mm.abs
    width, _height, depth = REFERENCE_MASTER_DIMS['base_300']
    legacy = ((xspan-depth).abs + (yspan-width).abs) < ((xspan-width).abs + (yspan-depth).abs)
    ents = reference_entities(master)
    front = ents.find { |e| entity_role(e) == 'Front' }
    gola = ents.find { |e| entity_role(e) == 'GolaAssembly' }
    body = ents.find { |e| %w[Bottom SideLeft SideRight Stretcher].include?(entity_role(e)) }
    raise 'Masteri GOLA nuk ka role Front/GolaAssembly/Body.' unless front && gola && body
    coord = lambda { |pt| (legacy ? pt.x : pt.y).to_mm }
    front_y = coord.call(front.bounds.center)
    body_min = legacy ? body.bounds.min.x.to_mm : body.bounds.min.y.to_mm
    body_max = legacy ? body.bounds.max.x.to_mm : body.bounds.max.y.to_mm
    front_plane = [body_min, body_max].min_by { |v| (v-front_y).abs }
    gola_y = coord.call(gola.bounds.center)
    @reference_gola_depth_sign = (gola_y - front_plane) < 0 ? -1.0 : 1.0
  rescue
    # Referenca AJ historikisht e ka frontin jashtë në Y negativ pas normalizimit.
    @reference_gola_depth_sign = -1.0
  end

  def align_generated_gola_to_reference!(definition, gola_component)
    return gola_component unless definition && gola_component && gola_component.valid?
    front = part_entities_recursive(definition.entities).find { |e| FRONT_ROLES.include?(e.get_attribute(PART_DICT,'role','').to_s) }
    body = part_entities_recursive(definition.entities).find { |e| %w[Bottom SideLeft SideRight Stretcher].include?(e.get_attribute(PART_DICT,'role','').to_s) }
    return gola_component unless front && body
    front_y = front.bounds.center.y.to_mm
    body_min = body.bounds.min.y.to_mm
    body_max = body.bounds.max.y.to_mm
    front_plane = [body_min, body_max].min_by { |v| (v-front_y).abs }
    actual_sign = (gola_component.bounds.center.y.to_mm - front_plane) < 0 ? -1.0 : 1.0
    expected_sign = reference_gola_depth_sign
    if actual_sign != expected_sign
      pivot = Geom::Point3d.new(0, front_plane.mm, 0)
      gola_component.transform!(Geom::Transformation.scaling(pivot, 1.0, -1.0, 1.0))
      gola_component.set_attribute(PART_DICT,'orientation_fix','MIRROR_Y_TO_MATCH_USER_MASTER')
    else
      gola_component.set_attribute(PART_DICT,'orientation_fix','ALREADY_MATCHED_USER_MASTER')
    end
    gola_component.set_attribute(PART_DICT,'reference_depth_sign',expected_sign)
    gola_component.set_attribute(PART_DICT,'front_plane_y_mm',front_plane.round(3))
    gola_component
  rescue => e
    gola_component.set_attribute(PART_DICT,'orientation_fix_error',e.message.to_s) rescue nil
    gola_component
  end

  def add_profile_strip_y(entities, p1, p2, thickness_mm, y0_mm, length_mm, material)
    x1,z1 = p1.map(&:to_f); x2,z2 = p2.map(&:to_f)
    dx = x2-x1; dz = z2-z1
    seg = Math.sqrt(dx*dx + dz*dz)
    return if seg < 0.01
    half = thickness_mm.to_f / 2.0
    nx = -dz/seg * half
    nz = dx/seg * half
    pts = [
      Geom::Point3d.new((x1+nx).mm, y0_mm.mm, (z1+nz).mm),
      Geom::Point3d.new((x2+nx).mm, y0_mm.mm, (z2+nz).mm),
      Geom::Point3d.new((x2-nx).mm, y0_mm.mm, (z2-nz).mm),
      Geom::Point3d.new((x1-nx).mm, y0_mm.mm, (z1-nz).mm)
    ]
    face = entities.add_face(pts)
    return unless face
    face.reverse! if face.normal.y < 0
    face.pushpull(length_mm.mm)
    entities.grep(Sketchup::Face).last(12).each { |f| f.material=material; f.back_material=material }
  rescue
    nil
  end

  def add_profile_strip_z(entities, p1, p2, thickness_mm, z0_mm, length_mm, material)
    x1,y1 = p1.map(&:to_f); x2,y2 = p2.map(&:to_f)
    dx = x2-x1; dy = y2-y1
    seg = Math.sqrt(dx*dx + dy*dy)
    return if seg < 0.01
    half = thickness_mm.to_f / 2.0
    nx = -dy/seg * half
    ny = dx/seg * half
    pts = [
      Geom::Point3d.new((x1+nx).mm, (y1+ny).mm, z0_mm.mm),
      Geom::Point3d.new((x2+nx).mm, (y2+ny).mm, z0_mm.mm),
      Geom::Point3d.new((x2-nx).mm, (y2-ny).mm, z0_mm.mm),
      Geom::Point3d.new((x1-nx).mm, (y1-ny).mm, z0_mm.mm)
    ]
    face = entities.add_face(pts)
    return unless face
    face.reverse! if face.normal.z < 0
    face.pushpull(length_mm.mm)
    entities.grep(Sketchup::Face).last(12).each { |f| f.material=material; f.back_material=material }
  rescue
    nil
  end

  def arc_points_2d(cx, cy, radius, a0_deg, a1_deg, steps=6)
    (0..steps).map do |i|
      a = (a0_deg + (a1_deg-a0_deg)*i.to_f/steps) * Math::PI/180.0
      [cx + Math.cos(a)*radius, cy + Math.sin(a)*radius]
    end
  end

  def add_polyline_profile_y(entities, points, thickness_mm, y0_mm, length_mm, material)
    points.each_cons(2) { |a,b| add_profile_strip_y(entities,a,b,thickness_mm,y0_mm,length_mm,material) }
  end

  def add_polyline_profile_z(entities, points, thickness_mm, z0_mm, length_mm, material)
    points.each_cons(2) { |a,b| add_profile_strip_z(entities,a,b,thickness_mm,z0_mm,length_mm,material) }
  end

  # AJ GOLA Upper Reference — 57.6 mm vertical × 24.5 mm depth.
  # Cross-section is X(depth)/Z(height), extruded along Y(cabinet width),
  # matching the orientation of the user's reference SKP and original GOLA JSON.
  def add_gola_upper_profile(entities, y0_mm, length_mm, z0_mm, material, spec=GOLA_TECH['upper_clean'])
    tmp = entities.add_group
    work = tmp.entities
    h = spec['section_height_mm'].to_f
    d = spec['section_depth_mm'].to_f
    t = spec['wall_mm'].to_f
    if spec['shape'].to_s == 'L'
      ret = [[spec['return_mm'].to_f, d-2.0].min, 6.0].max
      # v3.1.1 — ORIENTIMI I SAKTË I PROFILIT L.
      # Versioni 3.1.0 e kishte L-në 180° mbrapsht: krahu horizontal ishte sipër
      # dhe kthimi ishte nga ana e gabuar e frontit. Këtu profili rrotullohet
      # 180° brenda të njëjtit envelope (depth x height), pa ndryshuar prerjen.
      # Rezultati: krahu kryesor horizontal është POSHTË dhe kthimi është në
      # anën e kundërt, si orientimi i kërkuar për profilin L të korpusit.
      base_pts = [[-1.0,0.0],[-1.0,h],[-d,h],[-d,h-ret]]
      pts = base_pts.map { |x,z| [-(d + 1.0) - x, h - z] }
      add_polyline_profile_y(work,pts,t,y0_mm,length_mm,material)
      tmp.transform!(Geom::Transformation.translation([0,0,z0_mm.mm]))
      tmp.explode
      return
    end
    r = [[5.0, h/2.0 - 0.8].min, 2.0].max

    # Open asymmetric C/L silhouette: full upper leg, rounded nose, short lower return.
    pts = [[1.0,h],[d-r,h]]
    pts += arc_points_2d(d-r,h-r,r,90,0,10)[1..]
    pts << [d,r]
    pts += arc_points_2d(d-r,r,r,0,-90,10)[1..]
    pts << [d-22.0,0.0]
    # IMPORTANT v1.8.4: X=0 is the carcass FRONT PLANE. Fronts live at X<0.
    # The previous build used +X and pushed the whole GOLA 57 mm INTO the cabinet,
    # exactly the error visible in the user's SketchUp screenshot. Mirror the clean
    # section toward the fronts so its depth envelope is -57..-1 mm.
    pts = pts.map { |x,z| [-x, z] }
    add_polyline_profile_y(work,pts,t,y0_mm,length_mm,material)

    # Tiny retaining return near the carcass/front plane; no inner ribs.
    add_profile_strip_y(work,[-1.0,h],[-1.0,h-4.0],t,y0_mm,length_mm,material)
    tmp.transform!(Geom::Transformation.translation([0,0,z0_mm.mm]))
    tmp.explode
  end

  # AJ GOLA Central Reference — 73 mm vertical × 26 mm depth.
  # Cross-section is X(depth)/Z(height), extruded along Y(cabinet width).
  def add_gola_central_profile(entities, y0_mm, length_mm, z0_mm, material, spec=GOLA_TECH['central_clean'])
    tmp = entities.add_group
    work = tmp.entities
    h = spec['section_height_mm'].to_f
    d = spec['section_depth_mm'].to_f
    t = spec['wall_mm'].to_f
    if spec['shape'].to_s == 'L_DOUBLE'
      ret = [[spec['return_mm'].to_f, h/3.0].min, 6.0].max
      # v3.1.1 — Central L i dyfishtë me të njëjtin orientim fizik si Upper L.
      # Bëhet rotacion 180° në seksion, jo mirror i korpusit; kështu boshti dhe
      # gjatësia e profilit mbeten të pandryshuara, ndërsa kthimet kalojnë në
      # anën e saktë të fronteve.
      base_pts = [[-d,h-ret],[-d,h],[-1.0,h],[-1.0,0.0],[-d,0.0],[-d,ret]]
      pts = base_pts.map { |x,z| [-(d + 1.0) - x, h - z] }
      add_polyline_profile_y(work,pts,t,y0_mm,length_mm,material)
      tmp.transform!(Geom::Transformation.translation([0,0,z0_mm.mm]))
      tmp.explode
      return
    end
    r = (spec['machining_radius_mm'] || 4.6).to_f
    r = [[r, h/2.0 - 0.8].min, 2.0].max

    # Continuous clean C silhouette, open to the fronts.
    pts = [[1.0,h],[d-r,h]]
    pts += arc_points_2d(d-r,h-r,r,90,0,10)[1..]
    pts << [d,r]
    pts += arc_points_2d(d-r,r,r,0,-90,10)[1..]
    pts << [1.0,0.0]
    # Same front-plane rule as Upper: the C-profile must open behind the fronts,
    # not project into the cabinet interior. Keep the complete section at X<=0.
    pts = pts.map { |x,z| [-x, z] }
    add_polyline_profile_y(work,pts,t,y0_mm,length_mm,material)
    # Minimal returns at the carcass/front plane, not deep inside the cabinet.
    add_profile_strip_y(work,[-1.0,h],[-1.0,h-3.0],t,y0_mm,length_mm,material)
    add_profile_strip_y(work,[-1.0,0.0],[-1.0,3.0],t,y0_mm,length_mm,material)
    tmp.transform!(Geom::Transformation.translation([0,0,z0_mm.mm]))
    tmp.explode
  end

  # Compatibility wrappers: all former horizontal profile functions now call
  # the same clean standard geometry.
  def add_gola_smooth_profile(entities, y0_mm, length_mm, z0_mm, material, spec)
    if spec['section_height_mm'].to_f <= 25.0 || spec['code'].to_s.include?('-U')
      add_gola_upper_profile(entities,y0_mm,length_mm,z0_mm,material,spec)
    else
      add_gola_central_profile(entities,y0_mm,length_mm,z0_mm,material,spec)
    end
  end

  def add_gola_c60_profile(entities, y0_mm, length_mm, z0_mm, material, spec=GOLA_TECH['central_clean'])
    add_gola_central_profile(entities,y0_mm,length_mm,z0_mm,material,spec)
  end

  def add_gola_vertical_profile(entities, x0_mm, y0_mm, z0_mm, length_mm, material, side, spec)
    # Technical external-side vertical profile. Cross-section is in X/Y and is
    # extruded along Z. It remains one nested component along the full tall unit.
    t = (spec['wall_mm'] || 1.5).to_f
    projection = (spec['projection_mm'] || 30.0).to_f
    depth = (spec['overall_depth_mm'] || spec['section_envelope_mm'] || 37.0).to_f
    # A compact channel with rounded nose, open toward the cabinet front.
    pts = [[0.0,0.0],[projection-5.0,0.0]] + arc_points_2d(projection-5.0,5.0,5.0,-90,0,8)[1..] + [[projection,depth-5.0]] + arc_points_2d(projection-5.0,depth-5.0,5.0,0,90,8)[1..] + [[0.0,depth]]
    # Mirror for left-hand application, then translate outside the selected side.
    pts = pts.map{|x,y| [x,-y]} if side.to_s=='left'
    pts = pts.map{|x,y| [x+x0_mm.to_f,y+y0_mm.to_f]}
    add_polyline_profile_z(entities,pts,t,z0_mm,length_mm,material)
    # v1.8.4: no visible internal fixing rib; mounting is kept as metadata only.
  end

  def selected_gola_profile_system(overrides, payload)
    requested = overrides['gola_profile_system'].to_s.strip
    requested = payload.dig('gola','profile_system').to_s.strip if requested.empty? && payload.is_a?(Hash)
    GOLA_PROFILE_SYSTEMS.key?(requested) ? requested : 'AJ_STANDARD_CLEAN'
  end

  def resolved_gola_spec_key(kind, overrides, payload)
    sys = GOLA_PROFILE_SYSTEMS[selected_gola_profile_system(overrides,payload)] || GOLA_PROFILE_SYSTEMS['AJ_STANDARD_CLEAN']
    return sys['central'] if kind=='central'
    return sys['upper'] if kind=='upper'
    refrigerator_gola_payload?(payload) ? sys['vertical_fridge'] : sys['vertical_tall']
  end

  def gola_profile_kind(part)
    n = part['n'].to_s.downcase
    return 'central' if n.include?('central')
    return 'upper' if n.include?('upper')
    'vertical'
  end

  # v5.6.74 — dedicated GOLA drawer-front stack editor.
  # This is intentionally stored as one definition-level JSON state so a normal W/H/D,
  # material, edge or hardware rebuild cannot silently re-enable the template's old GOLA rows.
  def drawer_gola_config_from_overrides(overrides)
    ov = overrides.is_a?(Hash) ? overrides : {}
    raw = ov['drawer_gola_editor'] || ov['drawer_gola_editor_json']
    cfg = if raw.is_a?(Hash)
            JSON.parse(JSON.generate(raw))
          elsif raw.to_s.strip.empty?
            {}
          else
            JSON.parse(raw.to_s)
          end
    cfg.is_a?(Hash) ? cfg : {}
  rescue
    {}
  end

  def drawer_gola_editor_active?(overrides)
    cfg = drawer_gola_config_from_overrides(overrides)
    bool_value(cfg['enabled'], false) && cfg['rows'].is_a?(Array) && !cfg['rows'].empty?
  rescue
    false
  end

  # v5.6.106 — STANDARD drawer/front stack editor. Mirrors the GOLA editor's
  # manufacturing model, but uses normal visible front gaps and no GOLA profiles/notches.
  def drawer_standard_config_from_overrides(overrides)
    ov = overrides.is_a?(Hash) ? overrides : {}
    raw = ov['drawer_standard_editor'] || ov['drawer_standard_editor_json']
    cfg = if raw.is_a?(Hash)
            JSON.parse(JSON.generate(raw))
          elsif raw.to_s.strip.empty?
            {}
          else
            JSON.parse(raw.to_s)
          end
    cfg.is_a?(Hash) ? cfg : {}
  rescue
    {}
  end

  def drawer_standard_editor_active?(overrides)
    cfg = drawer_standard_config_from_overrides(overrides)
    bool_value(cfg['enabled'], false) && cfg['rows'].is_a?(Array) && !cfg['rows'].empty?
  rescue
    false
  end

  def drawer_standard_layout_bundle(dims, overrides = {})
    cfg = drawer_standard_config_from_overrides(overrides)
    return nil unless bool_value(cfg['enabled'], false)
    rows = cfg['rows'].to_a.select { |r| r.is_a?(Hash) }.first(12).map.with_index do |r,i|
      type = %w[drawer door].include?(r['type'].to_s.downcase) ? r['type'].to_s.downcase : 'drawer'
      code = r['code'].to_s.strip
      code = "AJSTD-FRONT-%02d" % (i+1) if code.empty?
      {
        'code'=>code,
        'name'=>(r['name'].to_s.strip.empty? ? (type=='drawer' ? "Sirtar #{i+1}" : "Derë #{i+1}") : r['name'].to_s.strip),
        'type'=>type,
        'height_mm'=>r['height_mm'].to_f,
        'auto_height'=>bool_value(r['auto_height'], false)
      }
    end
    return nil if rows.empty?

    top_reveal = [cfg['top_reveal_mm'].to_f, 0.0].max
    bottom_reveal = [cfg['bottom_reveal_mm'].to_f, 0.0].max
    gap = cfg['front_gap_mm'].to_f
    gap = 3.0 if gap <= 0.0
    auto_indexes = rows.each_index.select { |i| rows[i]['auto_height'] }
    if auto_indexes.length > 1
      keep = auto_indexes.max
      rows.each_with_index { |r,i| r['auto_height'] = (i == keep) }
      auto_indexes = [keep]
    end
    available_total = dims[1].to_f - top_reveal - bottom_reveal - gap * [rows.length-1,0].max
    if !auto_indexes.empty?
      ai = auto_indexes.first
      fixed = rows.each_with_index.inject(0.0) { |sum,(r,i)| sum + (i==ai ? 0.0 : [r['height_mm'].to_f,0.0].max) }
      rows[ai]['height_mm'] = [available_total-fixed, 10.0].max
    elsif rows.all? { |r| r['height_mm'].to_f <= 0.0 }
      each_h = [available_total / rows.length.to_f, 10.0].max
      rows.each { |r| r['height_mm'] = each_h }
    else
      rows.each { |r| r['height_mm'] = 140.0 if r['height_mm'].to_f <= 0.0 }
    end

    layout={}
    cursor = dims[1].to_f - top_reveal
    rows.each_with_index do |r,i|
      h=[r['height_mm'].to_f,10.0].max
      bottom=cursor-h
      layout[r['code']]={'z'=>bottom,'height'=>h,'front_type'=>r['type'],'index'=>i}
      cursor=bottom
      cursor-=gap if i < rows.length-1
    end
    {
      'config'=>cfg,'rows'=>rows,'layout'=>layout,'front_gap_mm'=>gap,
      'top_reveal_mm'=>top_reveal,'bottom_reveal_mm'=>bottom_reveal,
      'remaining_bottom_mm'=>cursor,'overflow'=>(cursor < bottom_reveal-0.5)
    }
  end

  def material_from_part_entity(entity, fallback=nil)
    return fallback unless entity && entity.valid?
    m = entity.material rescue nil
    return m if m
    ents = entity.is_a?(Sketchup::Group) ? entity.entities : (entity.is_a?(Sketchup::ComponentInstance) ? entity.definition.entities : nil)
    return fallback unless ents
    ents.grep(Sketchup::Face).each do |f|
      return f.material if f.material
      return f.back_material if f.back_material
    end
    fallback
  rescue
    fallback
  end

  def apply_standard_drawer_stack!(definition, dims, overrides)
    return definition unless drawer_standard_editor_active?(overrides)
    plan=drawer_standard_layout_bundle(dims,overrides)
    return definition unless plan
    raise 'Frontet STANDARD janë më të gjata se lartësia e korpusit.' if plan['overflow']
    fronts=part_groups_by_role(definition,'Front').select { |g| g && g.valid? }
    return definition if fronts.empty?
    x0=fronts.map{|g|g.bounds.min.x.to_mm}.min
    x1=fronts.map{|g|g.bounds.max.x.to_mm}.max
    y0=fronts.map{|g|g.bounds.min.y.to_mm}.min
    y1=fronts.map{|g|g.bounds.max.y.to_mm}.max
    template=fronts.sort_by{|g|-g.bounds.center.z.to_f}.first
    material=material_from_part_entity(template, front_material_in_definition(definition))
    base={
      'material'=>template.get_attribute(PART_DICT,'material','MDF').to_s,
      'decor'=>template.get_attribute(PART_DICT,'decor','').to_s,
      'grain'=>template.get_attribute(PART_DICT,'grain','Sipas gjatësisë').to_s,
      'edge_json'=>template.get_attribute(PART_DICT,'edge_json',JSON.generate({'front'=>'1 mm','back'=>'1 mm','left'=>'1 mm','right'=>'1 mm'})).to_s,
      'category'=>'Front','role'=>'Front'
    }
    fronts.each{|g|g.erase! if g.valid?}
    width=[x1-x0,1.0].max
    thick=[(y1-y0).abs,1.0].max
    plan['rows'].each_with_index do |row,i|
      lp=plan['layout'][row['code']]
      z0=lp['z'].to_f; z1=z0+lp['height'].to_f
      attrs=base.merge(
        'code'=>row['code'],'name'=>row['name'],'front_function'=>row['type'].upcase,
        'cut_length_mm'=>[width,lp['height'].to_f].max.round(3),
        'cut_width_mm'=>[width,lp['height'].to_f].min.round(3),
        'cut_thickness_mm'=>thick.round(3),
        'drawer_standard_editor'=>true,'drawer_standard_index'=>i+1
      )
      add_front_profile_group(definition.entities,[[x0,z0],[x1,z0],[x1,z1],[x0,z1]],y0,y1,material,attrs)
    end
    definition.set_attribute(DICT,'drawer_standard_layout_json',JSON.generate(plan))
    definition
  end

  # Returns a single authoritative plan used BOTH by the fronts and by side-panel
  # machining/GOLA extrusion. Therefore turning one intermediate GOLA OFF does not leave
  # an invisible old notch or aluminium profile behind.
  def drawer_gola_layout_bundle(payload, dims, overrides = {})
    cfg = drawer_gola_config_from_overrides(overrides)
    return nil unless bool_value(cfg['enabled'], false)
    return nil unless payload.is_a?(Hash)
    orientation = overrides['gola_orientation'].to_s.strip
    orientation = payload.dig('gola','orientation').to_s if orientation.empty?
    return nil unless orientation.to_s.downcase.start_with?('horizontal')

    fronts = payload['p'].to_a.select { |p| p['r'].to_s == 'Front' }
    return nil if fronts.empty?
    bh = [payload['h'].to_f, 1.0].max
    sz = dims[1].to_f / bh
    fronts = fronts.sort_by { |p| -(p.dig('t',2) || 0).to_f }
    configured = cfg['rows'].to_a.each_with_object({}) do |row, out|
      next unless row.is_a?(Hash)
      code = row['code'].to_s
      out[code] = row unless code.empty?
    end

    top_reveal = cfg['top_reveal_mm'].to_f
    top_reveal = 2.0 if top_reveal < 0.0 || top_reveal > 50.0
    bottom_reveal = cfg['bottom_reveal_mm'].to_f
    bottom_reveal = 2.0 if bottom_reveal < 0.0 || bottom_reveal > 50.0
    normal_gap = cfg['front_gap_mm'].to_f
    normal_gap = 3.0 if normal_gap <= 0.0
    upper_gap = cfg['upper_visible_gap_mm'].to_f
    upper_gap = 30.0 if upper_gap <= 0.0
    central_gap = cfg['central_visible_gap_mm'].to_f
    central_gap = 30.0 if central_gap <= 0.0

    rows = fronts.each_with_index.map do |front, i|
      code = front['c'].to_s
      row = configured[code].is_a?(Hash) ? configured[code] : {}
      raw_h = (front.dig('s',2) || 0).to_f * sz
      h = row['height_mm'].to_f
      h = raw_h if h <= 0.0
      type = row['type'].to_s.downcase
      type = 'drawer' unless %w[drawer door].include?(type)
      {
        'code'=>code, 'name'=>front['n'].to_s, 'type'=>type,
        'height_mm'=>h, 'auto_height'=>bool_value(row['auto_height'], false),
        'gola_above'=>(row.key?('gola_above') ? bool_value(row['gola_above'], true) : true),
        'source_height_mm'=>raw_h
      }
    end

    # Only one AUTO front may consume the remainder. Prefer the lowest AUTO row — this
    # is the common "2 drawers + tall bottom door" workflow requested by the user.
    auto_indexes = rows.each_index.select { |i| rows[i]['auto_height'] }
    if auto_indexes.length > 1
      keep = auto_indexes.max
      rows.each_with_index { |r,i| r['auto_height'] = (i == keep) }
      auto_indexes = [keep]
    end
    gaps = rows.each_with_index.map do |r,i|
      if r['gola_above']
        i.zero? ? upper_gap : central_gap
      else
        i.zero? ? top_reveal : normal_gap
      end
    end
    if !auto_indexes.empty?
      ai = auto_indexes.first
      fixed = rows.each_with_index.inject(0.0) { |sum,(r,i)| sum + (i == ai ? 0.0 : r['height_mm'].to_f) }
      available = dims[1].to_f - bottom_reveal - gaps.inject(0.0,:+) - fixed
      rows[ai]['height_mm'] = [available, 10.0].max
    end

    layout = {}
    notches = []
    cursor = dims[1].to_f
    rows.each_with_index do |r,i|
      gap = gaps[i].to_f
      gap_top = cursor
      gap_bottom = cursor - gap
      if r['gola_above']
        kind = i.zero? ? 'upper' : 'central'
        spec_key = resolved_gola_spec_key(kind, overrides, payload)
        ref = GOLA_TECH[spec_key] || GOLA_TECH[kind] || {}
        profile_h = (ref['section_height_mm'] || gap).to_f
        cut_h = (ref['machining_height_mm'] || profile_h).to_f
        cut_d = (ref['machining_depth_mm'] || ref['section_depth_mm'] || 24.5).to_f
        radius = (ref['machining_radius_mm'] || 0).to_f
        if kind == 'upper'
          profile_z0 = dims[1].to_f - profile_h
          z0 = dims[1].to_f - cut_h
          z1 = dims[1].to_f
        else
          centre = (gap_top + gap_bottom) / 2.0
          profile_z0 = centre - profile_h / 2.0
          z0 = centre - cut_h / 2.0
          z1 = centre + cut_h / 2.0
        end
        notches << {
          'kind'=>kind,'spec_key'=>spec_key,'z0'=>z0,'z1'=>z1,'profile_z0'=>profile_z0,
          'depth'=>cut_d,'radius'=>radius,'profile_height'=>profile_h,
          'profile_depth'=>(ref['section_depth_mm'] || cut_d).to_f,
          'manufacturer'=>ref['manufacturer'],'code'=>ref['code'],
          'front_code'=>r['code'],'visible_gap_mm'=>gap
        }
      end
      top = gap_bottom
      height = [r['height_mm'].to_f, 10.0].max
      bottom = top - height
      layout[r['code']] = {
        'z'=>bottom, 'height'=>height, 'front_type'=>r['type'],
        'gola_above'=>r['gola_above'], 'auto_height'=>r['auto_height'],
        'visible_gap_mm'=>gap
      }
      cursor = bottom
    end

    {
      'config'=>cfg, 'rows'=>rows, 'layout'=>layout, 'notches'=>notches,
      'remaining_bottom_mm'=>cursor, 'bottom_reveal_mm'=>bottom_reveal,
      'overflow'=>(cursor < bottom_reveal - 0.5),
      'upper_visible_gap_mm'=>upper_gap, 'central_visible_gap_mm'=>central_gap,
      'front_gap_mm'=>normal_gap
    }
  rescue => e
    puts("AJ Cabinet drawer GOLA layout warning: #{e.message}")
    nil
  end

  def gola_horizontal_notches(payload, dims, overrides = {})
    custom = drawer_gola_layout_bundle(payload, dims, overrides)
    return custom['notches'] if custom && custom['notches'].is_a?(Array)
    orientation = overrides['gola_orientation'].to_s.strip
    orientation = payload.dig('gola','orientation').to_s if orientation.empty?
    return [] unless orientation.to_s.downcase.start_with?('horizontal')
    bh = [payload['h'].to_f, 1.0].max
    sz = dims[1].to_f / bh
    side_top = dims[1].to_f
    payload['p'].select { |p| p['r'].to_s == 'GolaProfile' && p['c'].to_s.end_with?('-WEB') }.map do |p|
      kind = gola_profile_kind(p)
      next if kind == 'vertical'
      spec_key = resolved_gola_spec_key(kind, overrides, payload)
      ref = GOLA_TECH[spec_key] || GOLA_TECH[kind]
      profile_h = ref['section_height_mm'].to_f
      cut_h = (ref['machining_height_mm'] || profile_h).to_f
      cut_d = (ref['machining_depth_mm'] || ref['section_depth_mm']).to_f
      radius = (ref['machining_radius_mm'] || 0).to_f
      raw_z = (p.dig('t',2) || 0).to_f * sz
      source_h = (p.dig('s',2) || cut_h).to_f * sz
      # v1.8.3 PLACEMENT FIX:
      # The old JSON stored the original GOLA gap height (e.g. 70.2 mm central).
      # When we replace that family with the clean 60 mm C-profile we MUST keep
      # the profile centred on the old gap centre, otherwise it sits too low.
      # The undertop profile stays anchored directly under the cabinet top.
      if kind == 'upper'
        # Reference SKP keeps the upper extrusion at the source GOLA elevation
        # (typically ~2 mm below the cabinet top). Preserve that placement.
        profile_z0 = raw_z
        z0 = raw_z
        z1 = [raw_z + cut_h, side_top].min
      else
        centre_z = raw_z + source_h / 2.0
        z0 = centre_z - cut_h / 2.0
        z1 = centre_z + cut_h / 2.0
        profile_z0 = centre_z - profile_h / 2.0
      end
      {'kind'=>kind,'spec_key'=>spec_key,'z0'=>z0,'z1'=>z1,'profile_z0'=>profile_z0,
       'depth'=>cut_d,'radius'=>radius,'profile_height'=>profile_h,
       'profile_depth'=>(ref['section_depth_mm'] || cut_d).to_f,'manufacturer'=>ref['manufacturer'],'code'=>ref['code']}
    end.compact
  end


  # Correct front placement around the clean GOLA profiles.
  # The central C-profile is 73 mm high; the visible finger opening shown in
  # the supplied technical drawing is 30 mm. Fronts are positioned around the
  # real profile centre while keeping the requested visible finger opening. The upper profile is
  # placed under the top and the top front ends 30 mm below the cabinet top so
  # the grip recess remains usable and visually matches the reference images.
  def gola_horizontal_front_layout(payload, dims, overrides, horizontal_notches)
    custom = drawer_gola_layout_bundle(payload, dims, overrides)
    return custom['layout'] if custom && custom['layout'].is_a?(Hash)
    return {} if horizontal_notches.nil? || horizontal_notches.empty?
    bh = [payload['h'].to_f, 1.0].max
    sz = dims[1].to_f / bh
    central = horizontal_notches.select { |n| n['kind'].to_s == 'central' }
    central_centres = central.map { |n| (n['z0'].to_f + n['z1'].to_f) / 2.0 }.sort
    has_upper = horizontal_notches.any? { |n| n['kind'].to_s == 'upper' }

    visible_central_gap = overrides['gola_central_visible_gap_mm'].to_f
    visible_central_gap = 30.0 if visible_central_gap <= 0.0
    visible_upper_gap = overrides['gola_upper_visible_gap_mm'].to_f
    visible_upper_gap = 30.0 if visible_upper_gap <= 0.0
    central_profile_h = GOLA_TECH['central_clean']['section_height_mm'].to_f
    overlap = [(central_profile_h - visible_central_gap) / 2.0, 0.0].max

    result = {}
    payload['p'].select { |part| part['r'].to_s == 'Front' }.each do |front|
      z0 = (front.dig('t',2) || 0).to_f * sz
      h0 = (front.dig('s',2) || 0).to_f * sz
      z1 = z0 + h0
      centre = (z0 + z1) / 2.0

      below = central_centres.select { |c| c < centre }.max
      above = central_centres.select { |c| c > centre }.min

      new_z0 = below ? below + visible_central_gap / 2.0 : z0
      new_z1 = above ? above - visible_central_gap / 2.0 : z1
      # v1.8.4: the source JSON still contains the old ~57.6 mm undertop gap.
      # Using MIN preserved that obsolete short front. For the topmost front we
      # explicitly EXTEND it to the requested visible grip opening (30 mm default).
      new_z1 = dims[1].to_f - visible_upper_gap if has_upper && above.nil?

      # Keep a sane positive front. The overlap itself is implicit: the profile
      # continues 15 mm behind each front while only 30 mm remains visible.
      next if new_z1 - new_z0 < 10.0
      result[front['c'].to_s] = {
        'z' => new_z0,
        'height' => new_z1 - new_z0,
        'central_overlap_mm' => overlap,
        'visible_central_gap_mm' => visible_central_gap,
        'visible_upper_gap_mm' => visible_upper_gap
      }
    end
    result
  end

  def rounded_notch_path_segment(path, lo, hi, depth, radius, touches_top=false, touches_bottom=false)
    # IMPORTANT: a notch that reaches the top/bottom edge must NOT return to the
    # original front corner. Doing so creates a self-intersecting polygon and
    # SketchUp refuses to create the face. This was the reason drawer GOLA
    # cabinets silently fell back to a full, unmachined side panel.
    r = [[radius.to_f, depth.to_f/2.0, (hi-lo).to_f/2.0].min, 0.0].max
    unless touches_top
      path << [0.0, hi] unless path.last && (path.last[0]-0.0).abs < 0.001 && (path.last[1]-hi).abs < 0.001
      if r > 0.1
        path << [depth-r, hi]
        arc_points_2d(depth-r, hi-r, r, 90, 0, 5)[1..].each { |q| path << q }
      else
        path << [depth, hi]
      end
    end

    if touches_bottom
      path << [depth, lo] unless path.last && (path.last[0]-depth).abs < 0.001 && (path.last[1]-lo).abs < 0.001
    else
      if r > 0.1
        path << [depth, lo+r]
        arc_points_2d(depth-r, lo+r, r, 0, -90, 5)[1..].each { |q| path << q }
        path << [0.0, lo]
      else
        path << [depth, lo]
        path << [0.0, lo]
      end
    end
  end

  def add_notched_side_panel(parent_entities, origin, size, notches, material, attrs = {})
    x0,y0,z0 = origin.map(&:to_f)
    depth,thickness,height = size.map(&:to_f)
    z_top = z0 + height
    cuts = notches.map do |n|
      lo = [[n['z0'].to_f, z0].max, z_top].min
      hi = [[n['z1'].to_f, z0].max, z_top].min
      next if hi - lo < 0.5
      dep = [[n['depth'].to_f, depth-1.0].min, 0.5].max
      [lo,hi,dep,n['radius'].to_f,n]
    end.compact.sort_by { |a| -a[1] }

    # Merge only true overlaps. Separate central GOLA slots remain separate
    # openings in the side panel (2/3/4/5 drawer cabinets).
    merged = []
    cuts.each do |cut|
      if !merged.empty? && cut[1] > merged[-1][0] + 0.01
        prev = merged[-1]
        prev[0] = [prev[0], cut[0]].min
        prev[1] = [prev[1], cut[1]].max
        prev[2] = [prev[2], cut[2]].max
        prev[3] = [prev[3], cut[3]].max
      else
        merged << cut.dup
      end
    end
    cuts = merged

    top_cut = cuts.first && (cuts.first[1]-z_top).abs < 0.01 ? cuts.first : nil
    bottom_cut = cuts.last && (cuts.last[0]-z0).abs < 0.01 ? cuts.last : nil

    # If the undertop GOLA machining reaches the top edge, the actual front/top
    # corner is removed. Start the outline at the BACK of the notch, not at x=0.
    path = top_cut ? [[top_cut[2], z_top]] : [[0.0, z_top]]
    cursor = z_top
    cuts.each do |lo,hi,cut_depth,radius,meta|
      touches_top = (hi-z_top).abs < 0.01
      touches_bottom = (lo-z0).abs < 0.01
      path << [0.0,hi] if !touches_top && (cursor-hi).abs > 0.01
      rounded_notch_path_segment(path,lo,hi,cut_depth,radius,touches_top,touches_bottom)
      cursor = lo
    end
    path << [0.0,z0] if !bottom_cut && (cursor-z0).abs > 0.01
    path << [depth,z0]
    path << [depth,z_top]

    g = parent_entities.add_group
    pts = path.map { |x,z| Geom::Point3d.new((x0+x).mm, y0.mm, z.mm) }
    face = g.entities.add_face(pts)
    raise 'Konturi i anësores GOLA nuk u krijua' unless face
    face.reverse! if face.normal.y < 0
    face.pushpull(thickness.mm)
    g.entities.grep(Sketchup::Face).each { |f| f.material = material; f.back_material = material }
    attrs.each { |k,v| g.set_attribute(PART_DICT, k.to_s, v) unless v.nil? }
    notch_rows = cuts.map{|lo,hi,dep,rad,meta| {'z0'=>lo,'z1'=>hi,'depth_mm'=>dep,'radius_mm'=>rad,'profile_code'=>meta['code'],'manufacturer'=>meta['manufacturer'],'kind'=>meta['kind']} }
    g.set_attribute(PART_DICT, 'gola_notches_json', JSON.generate(notch_rows))
    g.set_attribute(PART_DICT, 'gola_notch_count', notch_rows.length)
    g.set_attribute(PART_DICT, 'gola_drawer_side_machining', notch_rows.count{|n| n['kind']=='central'} > 0)
    g.name = attrs['name'].to_s unless attrs['name'].to_s.empty?
    g
  rescue => e
    # Do not silently hide the machining error. Keep a diagnostic attribute on
    # the fallback panel so the production report can expose it during testing.
    fallback = add_poly_box(parent_entities, box_vertices_mm(x0,y0,z0,depth,thickness,height), material, attrs)
    fallback.set_attribute(PART_DICT, 'gola_notch_error', e.message.to_s) if fallback
    fallback
  end

  def wardrobe_reference_integrity_ok?(code)
    row = WARDROBE_REFERENCE_MODELS[code.to_s]
    expected = WARDROBE_REFERENCE_SHA256[code.to_s]
    return false unless row && expected && File.file?(row['file'].to_s)
    Digest::SHA256.file(row['file'].to_s).hexdigest.downcase == expected.downcase
  rescue
    false
  end

  def wardrobe_leaf_entities(entities, out = [])
    entities.to_a.each do |e|
      next unless e.valid?
      if e.is_a?(Sketchup::Group)
        children = e.entities.to_a.select { |c| c.is_a?(Sketchup::Group) || c.is_a?(Sketchup::ComponentInstance) }
        direct_faces = e.entities.grep(Sketchup::Face)
        if !direct_faces.empty? || children.empty?
          out << e
        else
          wardrobe_leaf_entities(e.entities, out)
        end
      elsif e.is_a?(Sketchup::ComponentInstance)
        children = e.definition.entities.to_a.select { |c| c.is_a?(Sketchup::Group) || c.is_a?(Sketchup::ComponentInstance) }
        direct_faces = e.definition.entities.grep(Sketchup::Face)
        if !direct_faces.empty? || children.empty?
          out << e
        else
          wardrobe_leaf_entities(e.definition.entities, out)
        end
      end
    end
    out
  end

  def infer_wardrobe_role(entity)
    name = (entity.respond_to?(:name) ? entity.name : '').to_s.downcase
    name += ' ' + entity.definition.name.to_s.downcase if entity.is_a?(Sketchup::ComponentInstance)
    mat_name = ''
    begin
      mat_name = group_material_signature(entity)['name'].to_s.downcase
    rescue
      mat_name = ''
    end
    return 'GlassPane' if name =~ /xham|glass/ || mat_name =~ /glass|xham/
    if mat_name =~ /al-?\s*black|alumin.*black|alumin.*zez|black.*alumin/
      begin
        bb = entity.bounds
        return bb.height.to_mm >= bb.width.to_mm ? 'GlassFrameStile' : 'GlassFrameRail'
      rescue
        return 'GlassFrameStile'
      end
    end
    return 'Front' if name =~ /der|front/
    return 'Drawer' if name =~ /fiok|sirtar|drawer/
    return 'Shelf' if name =~ /raft|shelf/
    return 'Back' if name =~ /shpin|back/
    return 'HardwareRail' if name =~ /varr|rail|hanger/
    bb = entity.bounds
    dims = [bb.width.to_mm, bb.depth.to_mm, bb.height.to_mm].sort
    return 'Hardware' if dims[1].to_f < 50.0
    # Heuristikë vetëm për raportim të masterëve SKP; gjeometria origjinale nuk ndryshohet.
    thin_axis = [bb.width.to_mm, bb.depth.to_mm, bb.height.to_mm].each_with_index.min[1]
    return 'Shelf' if thin_axis == 2
    return 'Front' if thin_axis == 1 && bb.height.to_mm > 300
    'Panel'
  rescue
    'Panel'
  end

  def tag_wardrobe_reference_parts!(definition, code)
    rows = []
    wardrobe_leaf_entities(definition.entities).each_with_index do |e, i|
      bb = e.bounds
      dims = [bb.width.to_mm, bb.depth.to_mm, bb.height.to_mm].map(&:abs).sort.reverse
      next if dims[0] < 20.0 || dims[1] < 15.0
      role = infer_wardrobe_role(e)
      nestable = !%w[Hardware HardwareRail].include?(role)
      part_code = "#{code}-P#{format('%03d', i+1)}"
      raw_name = e.respond_to?(:name) ? e.name.to_s.strip : ''
      raw_name = part_name_sq('', role, i+1) if raw_name.empty?
      material_name = ''
      color = '#D0D5DB'
      begin
        sig = group_material_signature(e)
        material_name = sig['name'].to_s
        color = sig['color'].to_s unless sig['color'].to_s.empty?
      rescue
      end
      attrs = {'code'=>part_code,'name'=>part_name_sq(raw_name, role),'role'=>role,'material'=>material_name,'decor'=>'','grain'=>'auto','edge_json'=>'{}','cut_length_mm'=>dims[0].round(2),'cut_width_mm'=>dims[1].round(2),'cut_thickness_mm'=>dims[2].round(2),'nestable'=>nestable}
      attrs.each { |k,v| e.set_attribute(PART_DICT,k,v) rescue nil }
      rows << {'code'=>part_code,'name'=>part_name_sq(raw_name, role),'role'=>role,'role_sq'=>part_role_sq(role),'length'=>dims[0].round(2),'width'=>dims[1].round(2),'thickness'=>dims[2].round(2),'quantity'=>1,'material'=>material_name,'decor'=>'','grain'=>'auto','edge'=>{},'category'=>nestable ? 'Panel' : 'Hardware','notes'=>'Nxjerrë nga master SKP i përdoruesit','ops'=>[],'nestable'=>nestable,'sketchup_material'=>material_name,'sketchup_color'=>color,'sketchup_texture'=>'','edge_m'=>0.0,'overridden'=>false}
    end
    definition.set_attribute(DICT,'wardrobe_parts_json',JSON.generate(rows))
    definition.set_attribute(DICT,'part_count',rows.length)
    rows
  end

  def build_wardrobe_reference_definition(payload, _dims, overrides = {})
    code = payload['reference_wardrobe_code'].to_s
    row = WARDROBE_REFERENCE_MODELS[code]
    raise "Masteri i dollapit #{code} nuk u gjet." unless row
    raise "Masteri i dollapit #{code} nuk kaloi kontrollin SHA-256." unless wardrobe_reference_integrity_ok?(code)
    model = Sketchup.active_model
    master = model.definitions.load(row['file'])
    raise "SketchUp nuk e ngarkoi masterin #{code}." unless master
    definition = model.definitions.add(unique_definition_name("#{code} — #{row['name']}"))
    temp = definition.entities.add_instance(master, Geom::Transformation.new)
    temp.explode
    bb = definition.bounds
    actual_dims = [bb.width.to_mm.abs, bb.depth.to_mm.abs, bb.height.to_mm.abs]
    # Mos e shkallëzo masterin automatikisht: ruaj trashësitë dhe gjeometrinë e modelit të përdoruesit.
    apply_root_attributes(definition, payload, actual_dims, 'catalog', overrides)
    definition.set_attribute(DICT,'reference_wardrobe_code',code)
    definition.set_attribute(DICT,'geometry_source','USER_WARDROBE_SKP_MASTER')
    definition.set_attribute(DICT,'reference_master_sha256',WARDROBE_REFERENCE_SHA256[code])
    ref_category = payload['category'].to_s.empty? ? 'Dollapa dhome gjumi — Master SKP' : payload['category'].to_s
    ref_type = payload['cabinet_type'].to_s.empty? ? 'Dollap dhome gjumi' : payload['cabinet_type'].to_s
    definition.set_attribute(DICT,'category',ref_category)
    definition.set_attribute(DICT,'cabinet_type',ref_type)
    tag_wardrobe_reference_parts!(definition, code)
    definition
  end

  BODY_PANEL_ROLES = %w[
    SideLeft SideRight Bottom Top Shelf Stretcher Divider
    ApplianceSupportTop ApplianceSupportBottom EndPanelLeft EndPanelRight
    CornerBlindPanel CornerPost CornerReturnPanel CornerSideA CornerSideB CornerBottomA CornerBottomB
    CornerShelfA CornerShelfB CornerStretcherA CornerStretcherB CornerTopA CornerTopB
  ].freeze unless const_defined?(:BODY_PANEL_ROLES)

  def body_panel_role_for_thickness?(role)
    BODY_PANEL_ROLES.include?(role.to_s)
  end


  # v5.6.3 — GOLA PANEL THICKNESS SAFE ENGINE
  # The GOLA library stores its historical source boxes as X=depth / Y=width / Z=height.
  # Thickness changes must therefore rebuild only structural wood panels and also move
  # dependent clearances/anchors (bottom-supported sides, top stretchers, shelves, etc.).
  # Fronts, backs/HDF, GOLA aluminium, glass, hardware, legs and plinth remain independent.
  def near_mm?(a, b, tolerance = 2.6)
    (a.to_f - b.to_f).abs <= tolerance.to_f
  end

  def gola_payload_body_thickness(payload)
    parts = Array(payload['p'])
    side = parts.find { |p| %w[SideLeft SideRight].include?(p['r'].to_s) }
    if side
      s = Array(side['s']).map(&:to_f)
      # Historical GOLA axis: side thickness is normally Y. Fall back to the
      # smallest positive box dimension for unusual corner constructions.
      t = s[1].to_f
      return t if t > 0.1 && t <= 60.0
      vals = s.select { |v| v > 0.1 && v <= 60.0 }
      return vals.min.to_f unless vals.empty?
    end
    INDUSTRIAL_DEFAULTS['body_thickness_mm'].to_f
  rescue
    18.0
  end

  def gola_structural_thickness_axis(role, source_size)
    r = role.to_s
    return 1 if %w[SideLeft SideRight Divider EndPanelLeft EndPanelRight].include?(r)
    return 2 if %w[Bottom Top Shelf Stretcher ApplianceSupportTop ApplianceSupportBottom].include?(r)
    vals = Array(source_size).map(&:to_f)
    positives = vals.each_index.select { |i| vals[i] > 0.1 }
    positives.min_by { |i| vals[i] } || 2
  end

  # Adjust one historical GOLA source box BEFORE it is converted to canonical axes.
  # This avoids scaling the whole cabinet/component and preserves notches and profiles.
  def adjust_gola_structural_box_for_thickness(part, scaled_size, scaled_pos, dims, base_dims, target_thickness, body_base_thickness)
    role = part['r'].to_s
    return [scaled_size, scaled_pos] unless body_panel_role_for_thickness?(role)
    target = target_thickness.to_f
    return [scaled_size, scaled_pos] if target <= 0.0

    os = Array(part['s']).map(&:to_f)
    ot = Array(part['t']).map(&:to_f)
    s2 = Array(scaled_size).map(&:to_f)
    t2 = Array(scaled_pos).map(&:to_f)
    bw, bh, bd = Array(base_dims).map(&:to_f)
    tw, th, td = Array(dims).map(&:to_f)
    sx = tw / [bw, 1.0].max
    sy = td / [bd, 1.0].max
    sz = th / [bh, 1.0].max
    base_t = body_base_thickness.to_f > 0 ? body_base_thickness.to_f : 18.0
    tol = [2.6, base_t * 0.18].max
    axis = gola_structural_thickness_axis(role, os)

    # Width references in the old GOLA data live on axis Y. Preserve tiny
    # intentional clearances (e.g. shelf 18.5 mm) relative to the side panels.
    if axis != 1 || %w[Bottom Top Shelf Stretcher ApplianceSupportTop ApplianceSupportBottom CornerBottomA CornerBottomB CornerShelfA CornerShelfB CornerStretcherA CornerStretcherB CornerTopA CornerTopB].include?(role)
      old_left = ot[1].to_f
      old_right = old_left + os[1].to_f
      if (old_left - base_t).abs <= tol
        left_extra = old_left - base_t
        t2[1] = target + left_extra * sx
      elsif near_mm?(old_left, 0.0, tol)
        t2[1] = 0.0
      end
      if (old_right - (bw - base_t)).abs <= tol
        right_extra = (bw - base_t) - old_right
        new_right = tw - target - right_extra * sx
        s2[1] = [new_right - t2[1], 1.0].max
      elsif near_mm?(old_right, bw, tol)
        s2[1] = [tw - t2[1], 1.0].max
      end
    end

    # Structural thickness itself.
    case axis
    when 0
      old_min = ot[0].to_f
      old_max = old_min + os[0].to_f
      if near_mm?(old_min, 0.0, tol)
        t2[0] = 0.0
      elsif near_mm?(old_max, bd, tol)
        t2[0] = td - target
      else
        center = (old_min + os[0].to_f / 2.0) * sy
        t2[0] = center - target / 2.0
      end
      s2[0] = target
    when 1
      old_min = ot[1].to_f
      old_max = old_min + os[1].to_f
      if role == 'EndPanelLeft' && near_mm?(old_max, 0.0, tol)
        t2[1] = -target
      elsif role == 'EndPanelRight' && near_mm?(old_min, bw, tol)
        t2[1] = tw
      elsif near_mm?(old_min, 0.0, tol)
        t2[1] = 0.0
      elsif near_mm?(old_max, bw, tol)
        t2[1] = tw - target
      else
        center = (old_min + os[1].to_f / 2.0) * sx
        t2[1] = center - target / 2.0
      end
      s2[1] = target
    when 2
      old_min = ot[2].to_f
      old_max = old_min + os[2].to_f
      if near_mm?(old_min, 0.0, tol)
        t2[2] = 0.0
      elsif near_mm?(old_max, bh, tol)
        t2[2] = th - target
      else
        center = (old_min + os[2].to_f / 2.0) * sz
        t2[2] = center - target / 2.0
      end
      s2[2] = target
    end

    # Vertical panels can depend on bottom/top thickness even though their own
    # physical thickness is on X/Y. Keep the outside cabinet height locked.
    unless axis == 2
      old_z0 = ot[2].to_f
      old_z1 = old_z0 + os[2].to_f
      new_z0 = t2[2].to_f
      new_z1 = new_z0 + s2[2].to_f
      if (old_z0 - base_t).abs <= tol
        extra = old_z0 - base_t
        new_z0 = target + extra * sz
      elsif near_mm?(old_z0, 0.0, tol)
        new_z0 = 0.0
      end
      if (old_z1 - (bh - base_t)).abs <= tol
        extra = (bh - base_t) - old_z1
        new_z1 = th - target - extra * sz
      elsif near_mm?(old_z1, bh, tol)
        new_z1 = th
      end
      t2[2] = new_z0
      s2[2] = [new_z1 - new_z0, 1.0].max
    end

    [s2, t2]
  rescue => e
    puts("AJ Cabinet GOLA structural thickness warning: #{e.message}")
    [scaled_size, scaled_pos]
  end

  # v5.6.44 — STANDARD THICKNESS PARITY FOR GOLA APPLIANCE CABINETS.
  # The source-anchor pass above has already placed every panel exactly where the
  # corresponding STANDARD cabinet places it. Never recompute an appliance support
  # Z from old GOLA source coordinates (that would multiply its centre by H/base_H).
  # Instead, convert the CURRENT anchored GOLA box to STANDARD axes, reuse the same
  # thickness engine as build_parametric_definition, then convert it back. This also
  # preserves the v5.6.43 full-depth microwave-only support rule because the current
  # box — not the old source box — is the input.
  def adjust_gola_source_anchored_box_for_thickness(part, scaled_size, scaled_pos, dims, target_thickness, body_base_thickness)
    role = part['r'].to_s
    return [scaled_size, scaled_pos] unless body_panel_role_for_thickness?(role)
    target = target_thickness.to_f
    return [scaled_size, scaled_pos] if target <= 0.0

    s2 = Array(scaled_size).map(&:to_f)
    t2 = Array(scaled_pos).map(&:to_f)
    # Historical GOLA: X=depth, Y=width, Z=height.
    x0 = t2[1].to_f; x1 = x0 + s2[1].to_f
    y0 = t2[0].to_f; y1 = y0 + s2[0].to_f
    z0 = t2[2].to_f; z1 = z0 + s2[2].to_f
    vertices = [
      [x0,y0,z0],[x1,y0,z0],[x1,y1,z0],[x0,y1,z0],
      [x0,y0,z1],[x1,y0,z1],[x1,y1,z1],[x0,y1,z1]
    ]
    base_t = body_base_thickness.to_f > 0 ? body_base_thickness.to_f : 18.0
    adjusted = adjust_body_panel_vertices(vertices, role, dims, base_t, target)
    xmin,xmax = vertex_axis_bounds_mm(adjusted,0)
    ymin,ymax = vertex_axis_bounds_mm(adjusted,1)
    zmin,zmax = vertex_axis_bounds_mm(adjusted,2)
    [
      [[ymax-ymin,0.1].max,[xmax-xmin,0.1].max,[zmax-zmin,0.1].max],
      [ymin,xmin,zmin]
    ]
  rescue => e
    puts("AJ Cabinet GOLA standard-source thickness parity warning: #{e.message}")
    [scaled_size, scaled_pos]
  end

  def entity_axis_bounds_mm(entity, axis)
    bb = entity.bounds
    case axis
    when 0 then [bb.min.x.to_mm, bb.max.x.to_mm]
    when 1 then [bb.min.y.to_mm, bb.max.y.to_mm]
    else [bb.min.z.to_mm, bb.max.z.to_mm]
    end
  end

  def resize_entity_parent_axis_bounds!(entity, axis, new_min_mm, new_max_mm)
    old_min, old_max = entity_axis_bounds_mm(entity, axis)
    old_span = old_max - old_min
    new_span = new_max_mm.to_f - new_min_mm.to_f
    return entity if old_span.abs < 0.001 || new_span <= 0.001
    factor = new_span / old_span
    bb = entity.bounds
    pivot = Geom::Point3d.new(bb.min.x, bb.min.y, bb.min.z)
    sx = axis == 0 ? factor : 1.0
    sy = axis == 1 ? factor : 1.0
    sz = axis == 2 ? factor : 1.0
    entity.transform!(Geom::Transformation.scaling(pivot, sx, sy, sz))
    cur_min, = entity_axis_bounds_mm(entity, axis)
    delta = new_min_mm.to_f - cur_min.to_f
    vec = axis == 0 ? [delta.mm,0,0] : (axis == 1 ? [0,delta.mm,0] : [0,0,delta.mm])
    entity.transform!(Geom::Transformation.translation(vec)) if delta.abs > 0.001
    entity
  end

  def sync_reference_panel_cut_attributes!(entity, target_thickness)
    sizes = [entity.bounds.width.to_mm.abs, entity.bounds.depth.to_mm.abs, entity.bounds.height.to_mm.abs].sort.reverse
    entity.set_attribute(PART_DICT, 'cut_length_mm', sizes[0].round(3))
    entity.set_attribute(PART_DICT, 'cut_width_mm', sizes[1].round(3))
    entity.set_attribute(PART_DICT, 'cut_thickness_mm', target_thickness.to_f.round(3))
    entity.set_attribute(PART_DICT, 'panel_thickness_applied_mm', target_thickness.to_f.round(3))
    entity
  rescue
    entity
  end

  # Exact user SKP masters are kept as the geometric source of truth. We do not
  # replace or globally scale them; only the role-tagged carcass panels are resized.
  def apply_reference_master_panel_thickness!(definition, dims, target_thickness, base_thickness = 18.0)
    target = target_thickness.to_f
    base_t = base_thickness.to_f
    return definition if target <= 0.0 || base_t <= 0.0 || (target - base_t).abs < 0.001
    w, h, _d = Array(dims).map(&:to_f)
    tol = [2.6, base_t * 0.18].max
    entities = reference_entities(definition)

    entities.each do |e|
      role = entity_role(e)
      next unless body_panel_role_for_thickness?(role)
      x0,x1 = entity_axis_bounds_mm(e,0)
      y0,y1 = entity_axis_bounds_mm(e,1)
      z0,z1 = entity_axis_bounds_mm(e,2)
      spans = [x1-x0,y1-y0,z1-z0]
      axis = if %w[SideLeft SideRight Divider EndPanelLeft EndPanelRight].include?(role)
               0
             elsif %w[Bottom Top Shelf Stretcher ApplianceSupportTop ApplianceSupportBottom].include?(role)
               2
             else
               spans.each_index.min_by { |i| spans[i].abs }
             end

      # Width clearances relative to the carcass sides.
      if axis != 0 || %w[Bottom Top Shelf Stretcher ApplianceSupportTop ApplianceSupportBottom CornerBottomA CornerBottomB CornerShelfA CornerShelfB CornerStretcherA CornerStretcherB CornerTopA CornerTopB].include?(role)
        nx0, nx1 = x0, x1
        nx0 = target + (x0-base_t) if (x0-base_t).abs <= tol
        nx0 = 0.0 if near_mm?(x0,0.0,tol)
        nx1 = w-target-((w-base_t)-x1) if (x1-(w-base_t)).abs <= tol
        nx1 = w if near_mm?(x1,w,tol)
        resize_entity_parent_axis_bounds!(e,0,nx0,nx1) if (nx0-x0).abs>0.001 || (nx1-x1).abs>0.001
        x0,x1 = entity_axis_bounds_mm(e,0)
      end

      # Physical panel thickness axis.
      bounds = [entity_axis_bounds_mm(e,0),entity_axis_bounds_mm(e,1),entity_axis_bounds_mm(e,2)]
      amin,amax = bounds[axis]
      nmin,nmax = amin,amax
      if axis == 0
        if role == 'EndPanelLeft' && near_mm?(amax,0.0,tol)
          nmin,nmax = -target,0.0
        elsif role == 'EndPanelRight' && near_mm?(amin,w,tol)
          nmin,nmax = w,w+target
        elsif near_mm?(amin,0.0,tol)
          nmin,nmax = 0.0,target
        elsif near_mm?(amax,w,tol)
          nmin,nmax = w-target,w
        else
          c=(amin+amax)/2.0; nmin,nmax=c-target/2.0,c+target/2.0
        end
      elsif axis == 2
        if near_mm?(amin,0.0,tol)
          nmin,nmax=0.0,target
        elsif near_mm?(amax,h,tol)
          nmin,nmax=h-target,h
        else
          c=(amin+amax)/2.0; nmin,nmax=c-target/2.0,c+target/2.0
        end
      else
        c=(amin+amax)/2.0; nmin,nmax=c-target/2.0,c+target/2.0
      end
      resize_entity_parent_axis_bounds!(e,axis,nmin,nmax)

      # Bottom/top-dependent Z envelope for vertical panels.
      unless axis == 2
        cz0,cz1 = entity_axis_bounds_mm(e,2)
        nz0,nz1 = cz0,cz1
        nz0 = target + (z0-base_t) if (z0-base_t).abs <= tol
        nz0 = 0.0 if near_mm?(z0,0.0,tol)
        nz1 = h-target-((h-base_t)-z1) if (z1-(h-base_t)).abs <= tol
        nz1 = h if near_mm?(z1,h,tol)
        resize_entity_parent_axis_bounds!(e,2,nz0,nz1) if (nz0-cz0).abs>0.001 || (nz1-cz1).abs>0.001
      end
      sync_reference_panel_cut_attributes!(e,target)
    end
    definition.set_attribute(DICT,'panel_thickness_geometry_engine','ROLE_ANCHORED_GOLA_V561')
    definition
  rescue => e
    puts("AJ Cabinet reference master thickness warning: #{e.message}")
    definition
  end

  def vertex_axis_bounds_mm(vertices, axis)
    vals = Array(vertices).map { |p| p[axis].to_f }
    [vals.min.to_f, vals.max.to_f]
  end

  def remap_vertex_axis_bounds(vertices, axis, new_min, new_max)
    old_min, old_max = vertex_axis_bounds_mm(vertices, axis)
    span = old_max - old_min
    return vertices if span.abs < 0.0001
    Array(vertices).map do |p|
      q = p.map(&:to_f)
      ratio = (q[axis] - old_min) / span
      q[axis] = new_min.to_f + (new_max.to_f - new_min.to_f) * ratio
      q
    end
  end

  # Global carcass panel thickness. External W/H/D stays locked while structural
  # panels are rebuilt to the selected physical thickness. Front, back, glass,
  # GOLA and hardware remain independent.
  def adjust_body_panel_vertices(vertices, role, dims, base_thickness, target_thickness)
    return vertices unless body_panel_role_for_thickness?(role)
    t0 = base_thickness.to_f
    t = target_thickness.to_f
    return vertices if t <= 0 || t0 <= 0 || (t - t0).abs < 0.001
    out = Array(vertices).map { |p| p.map(&:to_f) }
    w = dims[0].to_f
    h = dims[1].to_f
    delta = t - t0
    case role.to_s
    when 'SideLeft'
      xmin, = vertex_axis_bounds_mm(out, 0)
      out = remap_vertex_axis_bounds(out, 0, xmin, xmin + t)
    when 'SideRight'
      _xmin, xmax = vertex_axis_bounds_mm(out, 0)
      xmax = w if (xmax - w).abs < [t0 * 2.0, 8.0].max
      out = remap_vertex_axis_bounds(out, 0, xmax - t, xmax)
    when 'Bottom'
      xmin, xmax = vertex_axis_bounds_mm(out, 0)
      zmin, _zmax = vertex_axis_bounds_mm(out, 2)
      if (xmin - t0).abs < 3.0 && (xmax - (w - t0)).abs < 3.0
        out = remap_vertex_axis_bounds(out, 0, t, w - t)
      end
      out = remap_vertex_axis_bounds(out, 2, zmin, zmin + t)
    when 'Top'
      xmin, xmax = vertex_axis_bounds_mm(out, 0)
      _zmin, zmax = vertex_axis_bounds_mm(out, 2)
      if (xmin - t0).abs < 3.0 && (xmax - (w - t0)).abs < 3.0
        out = remap_vertex_axis_bounds(out, 0, t, w - t)
      end
      zmax = h if (zmax - h).abs < [t0 * 2.0, 8.0].max
      out = remap_vertex_axis_bounds(out, 2, zmax - t, zmax)
    when 'Shelf', 'Stretcher', 'ApplianceSupportTop', 'ApplianceSupportBottom'
      xmin, xmax = vertex_axis_bounds_mm(out, 0)
      # Preserve intentional shelf clearances while moving both carcass-side references.
      if xmin >= t0 - 2.5 && xmax <= w - t0 + 2.5
        out = remap_vertex_axis_bounds(out, 0, xmin + delta, xmax - delta)
      end
      sizes = 3.times.map { |axis| a,b=vertex_axis_bounds_mm(out,axis); b-a }
      axis = sizes.each_index.min_by { |i| sizes[i] }
      amin, amax = vertex_axis_bounds_mm(out, axis)
      c = (amin + amax) / 2.0
      out = remap_vertex_axis_bounds(out, axis, c - t/2.0, c + t/2.0)
    else
      # Dividers/corner panels: change only the physical thickness axis and keep centre fixed.
      sizes = 3.times.map { |axis| a,b=vertex_axis_bounds_mm(out,axis); b-a }
      axis = sizes.each_index.min_by { |i| sizes[i] }
      amin, amax = vertex_axis_bounds_mm(out, axis)
      c = (amin + amax) / 2.0
      out = remap_vertex_axis_bounds(out, axis, c - t/2.0, c + t/2.0)
    end
    out
  rescue => e
    puts("AJ Cabinet panel thickness geometry warning: #{e.message}")
    vertices
  end

  def cut_dims_from_vertices(vertices)
    sizes = 3.times.map do |axis|
      a,b = vertex_axis_bounds_mm(vertices, axis)
      (b-a).abs
    end
    sizes.sort.reverse.map { |v| v.round(3) }
  end

  # v5.6.30 — BACK PANEL MOUNT / GROOVE ENGINE
  # PA KANAL: shpina mbulon dimensionin e jashtëm W × H.
  # ME KANAL: shpina hyn në anësore + fund + tavan me thellësinë e zgjedhur.
  # Gjeometria e shpinës dhe Cut List/BOM sinkronizohen nga të njëjtat target-bounds.
  def top_level_part_by_role(definition, role)
    definition.entities.to_a.find do |e|
      e.respond_to?(:get_attribute) && e.get_attribute(PART_DICT,'role','').to_s == role.to_s
    end
  rescue
    nil
  end

  def back_mount_mode_value(overrides, definition = nil)
    raw = overrides['back_mount_mode'].to_s.strip.downcase
    raw = definition.get_attribute(DICT,'back_mount_mode','external').to_s.strip.downcase if raw.empty? && definition
    %w[groove kanal me_kanal inset].include?(raw) ? 'groove' : 'external'
  rescue
    'external'
  end

  def back_groove_depth_value(overrides, definition = nil)
    g = overrides['back_groove_depth_mm'].to_f
    g = definition.get_attribute(DICT,'back_groove_depth_mm',8.0).to_f if g <= 0 && definition
    g = 8.0 if g <= 0
    body_t = overrides['panel_thickness_mm'].to_f
    if body_t <= 0
      profile = normalize_role_material_profile(overrides['role_materials_json']) rescue {}
      body_t = profile.dig('body','thickness').to_f rescue 0.0
    end
    body_t = INDUSTRIAL_DEFAULTS['body_thickness_mm'].to_f if body_t <= 0
    max_depth = [body_t - 2.0, 1.0].max
    [[g, 1.0].max, max_depth].min.round(3)
  rescue
    8.0
  end

  # v5.6.65 — shpina ME KANAL futet fizikisht brenda nga skaji i pasëm.
  # back_groove_depth_mm = sa hyn HDF në anësore/fund/tavan.
  # back_inset_mm = sa largohet pllaka e shpinës nga skaji i pasëm i korpusit.
  def back_inset_value(overrides, definition = nil)
    v = overrides['back_inset_mm'].to_f
    v = definition.get_attribute(DICT,'back_inset_mm',8.0).to_f if v <= 0 && definition
    v = 8.0 if v <= 0
    [[v, 0.1].max, 80.0].min.round(3)
  rescue
    8.0
  end

  def back_panel_thickness_mm(definition, back_entity, overrides)
    profile = if !overrides['role_materials_json'].to_s.strip.empty?
                normalize_role_material_profile(overrides['role_materials_json'])
              else
                role_material_profile_for_definition(definition)
              end
    t = profile.dig('back','thickness').to_f rescue 0.0
    if t <= 0 && back_entity
      _y0,y1 = entity_axis_bounds_mm(back_entity,1)
      y0,_y1 = entity_axis_bounds_mm(back_entity,1)
      t = (y1-y0).abs
    end
    t = INDUSTRIAL_DEFAULTS['back_thickness_mm'].to_f if t <= 0
    t.round(3)
  rescue
    INDUSTRIAL_DEFAULTS['back_thickness_mm'].to_f
  end

  def add_back_groove_ops_to_overrides!(definition, overrides, mode, groove_depth, back_t, back_code)
    po = part_override_map_from_request(overrides)
    roles = %w[SideLeft SideRight Bottom Top]
    roles.each do |role|
      e = top_level_part_by_role(definition, role)
      next unless e
      code = e.get_attribute(PART_DICT,'code','').to_s
      next if code.empty?
      ov = (po[code].is_a?(Hash) ? po[code].dup : {})
      ops = Array(ov['ops']).reject { |x| x.is_a?(Hash) && x['type'].to_s == 'BACK_GROOVE' }
      if mode == 'groove'
        ops << {
          'type'=>'BACK_GROOVE',
          'name'=>'Kanal për shpinën',
          'depth_mm'=>groove_depth.to_f.round(3),
          'width_mm'=>back_t.to_f.round(3),
          'position'=>'Skaji i pasëm / rabat për HDF',
          'back_panel_code'=>back_code.to_s
        }
      end
      ov['ops'] = ops
      po[code] = ov
    end
    overrides['part_overrides'] = po
    overrides['part_overrides_json'] = JSON.generate(po)
    po
  rescue => e
    puts("AJ Cabinet back-groove ops warning: #{e.message}")
    part_override_map_from_request(overrides)
  end

  def position_back_panel_inset!(definition, back, inset_mm, mode)
    return {'axis'=>nil,'rear'=>'none','inset_mm'=>0.0} unless back && back.valid?
    # PA KANAL ruan gjeometrinë ekzistuese pa asnjë zhvendosje.
    return {'axis'=>nil,'rear'=>'external','inset_mm'=>0.0} unless mode.to_s == 'groove'
    # Shpina është panel vertikal; boshti me span më të vogël X/Y është trashësia/depth.
    bx0,bx1 = entity_axis_bounds_mm(back,0)
    by0,by1 = entity_axis_bounds_mm(back,1)
    axis = (bx1-bx0).abs <= (by1-by0).abs ? 0 : 1

    # Përdor anësoret reale si referencë të thellësisë së korpusit.
    sides = [top_level_part_by_role(definition,'SideLeft'), top_level_part_by_role(definition,'SideRight')].compact.select{|e| e.valid? rescue false}
    refs = sides.empty? ? [definition] : sides
    mins=[]; maxs=[]
    refs.each do |e|
      if e.respond_to?(:bounds)
        a,b = if e == definition
                bb=definition.bounds; axis==0 ? [bb.min.x.to_mm,bb.max.x.to_mm] : [bb.min.y.to_mm,bb.max.y.to_mm]
              else
                entity_axis_bounds_mm(e,axis)
              end
        mins << a; maxs << b
      end
    end
    body_min = mins.min
    body_max = maxs.max
    return {'axis'=>axis,'rear'=>'unknown','inset_mm'=>0.0} unless body_min && body_max && body_max>body_min

    pmin,pmax = entity_axis_bounds_mm(back,axis)
    pc=(pmin+pmax)/2.0
    body_c=(body_min+body_max)/2.0
    rear = pc >= body_c ? 'max' : 'min'
    inset = mode.to_s=='groove' ? [inset_mm.to_f,0.0].max : 0.0
    thickness=(pmax-pmin).abs
    # Qendra e HDF vendoset "inset" mm nga skaji i pasëm real.
    target_c = rear=='max' ? body_max-inset : body_min+inset
    nmin=target_c-thickness/2.0; nmax=target_c+thickness/2.0
    resize_entity_parent_axis_bounds!(back,axis,nmin,nmax) if (pc-target_c).abs>0.001
    back.set_attribute(PART_DICT,'back_inset_mm',inset.round(3))
    back.set_attribute(PART_DICT,'back_rear_axis',axis==0 ? 'X' : 'Y')
    back.set_attribute(PART_DICT,'back_rear_side',rear)
    {'axis'=>axis,'rear'=>rear,'inset_mm'=>inset.round(3)}
  rescue => e
    puts("AJ Cabinet back inset warning: #{e.message}")
    {'axis'=>nil,'rear'=>'error','inset_mm'=>0.0}
  end

  def configure_back_panel_mount!(definition, dims, overrides = {})
    back = top_level_part_by_role(definition, 'Back')
    # Reference masters can expose role-tagged parts through reference_entities.
    back ||= (reference_entities(definition).find { |e| entity_role(e) == 'Back' } rescue nil)
    return false unless back && back.valid?

    w, h, _d = Array(dims).map(&:to_f)
    mode = back_mount_mode_value(overrides, definition)
    groove = back_groove_depth_value(overrides, definition)
    back_inset = back_inset_value(overrides, definition)
    body_t = overrides['panel_thickness_mm'].to_f
    body_t = INDUSTRIAL_DEFAULTS['body_thickness_mm'].to_f if body_t <= 0

    left = top_level_part_by_role(definition,'SideLeft')
    right = top_level_part_by_role(definition,'SideRight')
    bottom = top_level_part_by_role(definition,'Bottom')
    top = top_level_part_by_role(definition,'Top')

    if mode == 'groove'
      left_inner = left ? entity_axis_bounds_mm(left,0)[1] : body_t
      right_inner = right ? entity_axis_bounds_mm(right,0)[0] : (w-body_t)
      bottom_inner = bottom ? entity_axis_bounds_mm(bottom,2)[1] : body_t
      top_inner = top ? entity_axis_bounds_mm(top,2)[0] : (h-body_t)
      x0 = [left_inner - groove, 0.0].max
      x1 = [right_inner + groove, w].min
      z0 = [bottom_inner - groove, 0.0].max
      z1 = [top_inner + groove, h].min
    else
      x0, x1, z0, z1 = 0.0, w, 0.0, h
    end

    raise 'Dimensioni i shpinës doli i pavlefshëm.' if x1 <= x0 || z1 <= z0
    resize_entity_parent_axis_bounds!(back,0,x0,x1)
    resize_entity_parent_axis_bounds!(back,2,z0,z1)
    inset_info = position_back_panel_inset!(definition, back, back_inset, mode)

    back_w = (x1-x0).round(3)
    back_h = (z1-z0).round(3)
    back_t = back_panel_thickness_mm(definition, back, overrides)
    back_code = back.get_attribute(PART_DICT,'code','').to_s
    back.set_attribute(PART_DICT,'cut_length_mm',back_h)
    back.set_attribute(PART_DICT,'cut_width_mm',back_w)
    back.set_attribute(PART_DICT,'cut_thickness_mm',back_t)
    back.set_attribute(PART_DICT,'back_mount_mode',mode)
    back.set_attribute(PART_DICT,'back_groove_depth_mm',mode == 'groove' ? groove : 0.0)
    back.set_attribute(PART_DICT,'back_inset_mm',mode == 'groove' ? back_inset : 0.0)

    po = add_back_groove_ops_to_overrides!(definition, overrides, mode, groove, back_t, back_code)
    unless back_code.empty?
      ov = (po[back_code].is_a?(Hash) ? po[back_code].dup : {})
      ov['length'] = back_h
      ov['width'] = back_w
      ov['back_mount_auto'] = true
      ov['notes'] = mode == 'groove' ? "Shpinë në kanal #{groove} mm; e futur #{back_inset} mm nga skaji i pasëm" : 'Shpinë pa kanal / e jashtme'
      ov['back_inset_mm'] = (mode == 'groove' ? back_inset : 0.0)
      po[back_code] = ov
      overrides['part_overrides'] = po
      overrides['part_overrides_json'] = JSON.generate(po)
    end

    overrides['back_mount_mode'] = mode
    overrides['back_groove_depth_mm'] = (mode == 'groove' ? groove : 0.0)
    overrides['back_inset_mm'] = (mode == 'groove' ? back_inset : 0.0)
    overrides['back_calculated_width_mm'] = back_w
    overrides['back_calculated_height_mm'] = back_h
    definition.set_attribute(DICT,'back_mount_mode',mode)
    definition.set_attribute(DICT,'back_groove_depth_mm',mode == 'groove' ? groove : 0.0)
    definition.set_attribute(DICT,'back_inset_mm',mode == 'groove' ? back_inset : 0.0)
    definition.set_attribute(DICT,'back_inset_axis',(inset_info['axis'].nil? ? '' : (inset_info['axis']==0 ? 'X' : 'Y')))
    definition.set_attribute(DICT,'back_calculated_width_mm',back_w)
    definition.set_attribute(DICT,'back_calculated_height_mm',back_h)
    definition.set_attribute(DICT,'back_mount_engine','V5.6.65_BACK_GROOVE_AND_REAR_INSET')
    true
  rescue => e
    puts("AJ Cabinet back mount warning: #{e.message}")
    false
  end

  def normalize_panel_thickness_request!(req, definition = nil)
    t = req['panel_thickness_mm'].to_f
    return req if t <= 0
    t = [[t, 6.0].max, 60.0].min
    req['panel_thickness_mm'] = t
    profile = if definition
                role_material_profile_for_definition(definition)
              else
                project_role_material_profile
              end
    profile = normalize_role_material_profile(profile)
    profile['body']['thickness'] = t
    req['role_materials_json'] = JSON.generate(profile)
    req
  rescue
    req
  end

  def build_parametric_definition(payload, dims, overrides = {})
    return build_wardrobe_reference_definition(payload, dims, overrides) if payload['reference_wardrobe_code']
    model = Sketchup.active_model
    spec = payload['spec'] || {}
    definition = model.definitions.add(unique_definition_name("#{payload['code']} — #{payload['name']}"))
    base_dims = payload['base_dims'].map(&:to_f)
    material_override = overrides['material'].to_s.strip
    decor_override = overrides['decor'].to_s.strip
    part_overrides = part_override_map_from_request(overrides)
    panel_thickness = overrides['panel_thickness_mm'].to_f

    payload['boxes'].each do |box|
      role = box['role'].to_s
      # v5.6.8 — STANDARD APPLIANCE CAVITY EMPTY
      # Furra/mikrovala mbahen vetëm si volume TEKNIKE të fshehura, që editori i kolonës
      # të vazhdojë të dijë ku janë zonat, por në model hapësira të duket krejt bosh.
      appliance_text = [box['code'], box['label'], box['name'], box['type'], box['appliance']].compact.join(' ').downcase
      hide_standard_appliance_placeholder = role == 'ApplianceVolume' &&
        (appliance_text.include?('furr') || appliance_text.include?('oven') || appliance_text.include?('mikro') || appliance_text.include?('micro'))
      vertices = points_from_template_box(box, dims, base_dims)
      hex = box['color'] || '#D0D5DB'
      alpha = role == 'GlassPane' ? 0.45 : nil
      part_spec = nil
      dims_part = nil
      if box['code']
        part_spec = payload['parts'].find { |pp| pp['code'] == box['code'] || box['code'].start_with?(pp['code'].to_s + '-') }
        dims_part = interpolated_part(part_spec, dims, base_dims) if part_spec
      end
      override = part_spec ? (part_overrides[part_spec['code'].to_s] || {}).dup : {}
      if part_spec && panel_thickness > 0 && body_panel_role_for_thickness?(role)
        base_t = dims_part[2].to_f > 0 ? dims_part[2].to_f : part_spec['thickness'].to_f
        vertices = adjust_body_panel_vertices(vertices, role, dims, base_t, panel_thickness)
        dims_part = cut_dims_from_vertices(vertices)
        override['thickness'] = panel_thickness
      end
      effective = part_spec ? apply_part_values({
        'length'=>dims_part[0], 'width'=>dims_part[1], 'thickness'=>dims_part[2],
        'material'=>part_spec['material'].to_s, 'decor'=>part_spec['decor'].to_s,
        'grain'=>part_spec['grain'].to_s, 'edge'=>part_spec['edge'] || {}, 'notes'=>part_spec['notes'].to_s
      }, override) : {}

      # Standard vizual + klasifikim industrial. Pa override të përdoruesit,
      # trupat janë iverpllak/melamin, frontet MDF dhe shpina HDF.
      white_panel = !%w[GlassPane GlassFrameStile GlassFrameRail GolaProfile GolaAssembly ApplianceVolume].include?(role) && !role.start_with?('Hardware')
      if white_panel && effective['visual_material'].to_s.strip.empty? && effective['visual_color'].to_s.strip.empty?
        hex = INDUSTRIAL_DEFAULTS['white_hex']
      end
      unless override.is_a?(Hash) && !override['material'].to_s.strip.empty?
        if role == 'Back'
          effective['material'] = INDUSTRIAL_DEFAULTS['back_material']
          effective['decor'] = 'Bardhë' if effective['decor'].to_s.empty?
        elsif %w[GlassFrameStile GlassFrameRail].include?(role)
          effective['material'] = 'Profil alumini'
          effective['decor'] = 'E zezë mat'
          hex = '#151515'
        elsif FRONT_ROLES.include?(role) && role != 'GlassPane'
          effective['material'] = INDUSTRIAL_DEFAULTS['front_material']
          effective['decor'] = 'Bardhë' if effective['decor'].to_s.empty?
        elsif white_panel
          effective['material'] = INDUSTRIAL_DEFAULTS['body_material']
          effective['decor'] = 'Bardhë' if effective['decor'].to_s.empty?
        end
      end

      mat_key = if !effective['material'].to_s.empty?
                  "#{effective['material']}_#{effective['decor']}_#{role}"
                elsif role == 'Front'
                  "Front_#{spec['front_material']}_#{spec['front_decor']}"
                elsif role == 'Back'
                  "Back_#{spec['back_material']}_#{spec['back_decor']}"
                else
                  "#{material_override.empty? ? spec['material'] : material_override}_#{decor_override.empty? ? spec['decor'] : decor_override}_#{role}"
                end
      visual_hex = effective['visual_color'].to_s
      hex = visual_hex if visual_hex.match?(/^#[0-9A-Fa-f]{6}$/)
      visual_name = effective['visual_material'].to_s.strip
      mat = existing_or_aj_material(model, visual_name, mat_key, hex, alpha)
      group = add_poly_box(definition.entities, vertices, mat, {
        'code'=>box['code'],'name'=>box['label'],'role'=>role,
        'material'=>effective['material'].to_s.empty? ? box['material'] : effective['material'],
        'decor'=>effective['decor'].to_s.empty? ? box['decor'] : effective['decor'],
        'cut_length_mm'=>effective['length'] || (dims_part && dims_part[0]),
        'cut_width_mm'=>effective['width'] || (dims_part && dims_part[1]),
        'cut_thickness_mm'=>effective['thickness'] || (dims_part && dims_part[2]),
        'edge_json'=>JSON.generate(effective['edge'] || {}), 'grain'=>effective['grain'].to_s
      })
      group.hidden = true if hide_standard_appliance_placeholder && group && group.valid?
      group.set_attribute(PART_DICT,'technical_placeholder',true) if hide_standard_appliance_placeholder && group && group.valid?
      if part_spec && override.is_a?(Hash) && %w[length width thickness].any? { |k| override[k].to_f > 0 }
        target = [effective['length'], effective['width'], effective['thickness']]
        scale_group_to_cut_dimensions(group, dims_part, target)
      end
    end

    apply_dynamic_shelves(definition, dims, overrides)
    apply_fridge_front_stack_adjustment(definition, dims, overrides, part_overrides, payload) if refrigerator_payload?(payload)
    apply_column_stack_adjustment(definition, dims, overrides, part_overrides, payload)
    apply_standard_drawer_stack!(definition, dims, overrides)
    apply_front_editor_geometry!(definition, part_overrides)
    append_drawer_box_panels(definition, dims, overrides)
    configure_back_panel_mount!(definition, dims, overrides)
    append_industrial_accessories(definition, payload, dims, overrides)
    append_hardware_systems(definition, payload, dims, overrides)
    handle_count = append_handle_system(definition, payload, dims, overrides)
    apply_root_attributes(definition, payload, dims, 'catalog', overrides)
    apply_aventos_system_metadata(definition, payload)
    if definition.get_attribute(DICT,'handle_enabled',false) && handle_count.to_i <= 0
      definition.set_attribute(DICT,'handle_geometry_error','Dorezat aktive por nuk u krijua gjeometri — kontrollo frontet.')
    else
      definition.delete_attribute(DICT,'handle_geometry_error') rescue nil
    end
    definition.set_attribute(DICT, 'base_dims_json', JSON.generate(base_dims))
    definition.set_attribute(DICT, 'part_overrides_json', overrides['part_overrides_json'].to_s.empty? ? JSON.generate(part_overrides) : overrides['part_overrides_json'].to_s)
    definition.set_attribute(DICT, 'part_count', payload['parts'].sum { |p| p['quantity'].to_i } + industrial_accessory_count(overrides, dims[0]))
    definition
  end

  def refrigerator_gola_payload?(payload)
    refrigerator_payload?(payload)
  end

  def appliance_vertical_gola_payload?(payload)
    refrigerator_gola_payload?(payload) || gola_oven_or_microwave_payload?(payload)
  rescue
    refrigerator_gola_payload?(payload)
  end

  def gola_mount_mode(payload, orientation)
    if orientation.to_s.downcase.start_with?('horizontal')
      'INSET_NOTCH'
    elsif refrigerator_gola_payload?(payload)
      'FRIDGE_EXTERNAL_SIDE'
    else
      'VERTICAL_SIDE'
    end
  end

  def gola_disabled_front_layout(payload, dims)
    orientation = payload.dig('gola','orientation').to_s.downcase
    fronts = payload['p'].to_a.select { |p| p['r'].to_s == 'Front' }
    return {} if fronts.empty?
    bw = [payload['w'].to_f, 1.0].max
    bh = [payload['h'].to_f, 1.0].max
    sx = dims[0].to_f / bw
    sz = dims[1].to_f / bh
    out = {}
    if orientation.start_with?('vertical')
      fronts.each do |p|
        out[p['c'].to_s] = {'y'=>2.0, 'width'=>[dims[0].to_f - 4.0, 1.0].max}
      end
      return out
    end

    rows = fronts.map do |p|
      z = (p.dig('t',2) || 0).to_f * sz
      h = (p.dig('s',2) || 1).to_f * sz
      {'p'=>p,'z'=>z,'h'=>h}
    end.sort_by { |x| x['z'] }
    levels = []
    rows.each do |r|
      level = levels.find { |lv| (lv['z'] - r['z']).abs <= 3.0 }
      if level
        level['items'] << r
        level['h'] = [level['h'], r['h']].max
      else
        levels << {'z'=>r['z'],'h'=>r['h'],'items'=>[r]}
      end
    end
    total_original = levels.sum { |lv| [lv['h'], 1.0].max }
    gap = 2.0
    target_min = 2.0
    target_max = [dims[1].to_f - 2.0, target_min + 1.0].max
    available = [target_max - target_min - gap * [levels.length - 1, 0].max, 1.0].max
    cursor = target_min
    levels.each_with_index do |lv, idx|
      nh = idx == levels.length - 1 ? [target_max - cursor, 1.0].max : available * lv['h'] / total_original
      lv['items'].each do |r|
        out[r['p']['c'].to_s] = {'z'=>cursor, 'height'=>nh}
      end
      cursor += nh + gap
    end
    out
  end

  # ---------------------------------------------------------------------------
  # USER REFERENCE MASTER GEOMETRY (v1.5.1)
  # The two SKP files supplied by the user are the geometric source of truth.
  # We do NOT approximate their GOLA cross-section with generated boxes when a
  # compatible reference-master family can be used.
  # ---------------------------------------------------------------------------
  def reference_master_integrity_ok?(kind)
    path = REFERENCE_MODELS[kind.to_s]
    expected = REFERENCE_MASTER_SHA256[kind.to_s]
    return false unless path && expected && File.file?(path)
    Digest::SHA256.file(path).hexdigest.downcase == expected.downcase
  rescue
    false
  end

  def reference_master_family(payload, dims, overrides = {})
    # v1.9.2: skedari më i fundit që dha përdoruesi është burimi real i së vërtetës
    # për modelin G25-BZ-300-1D-ANOD. Ai përdoret automatikisht për atë model.
    # Familjet e tjera vazhdojnë me motorin parametrik, por me të njëjtin bosht
    # X=gjerësi / Y=thellësi / Z=lartësi.
    return nil unless bool_value(overrides.key?('gola_enabled') ? overrides['gola_enabled'] : true, true)
    # v5.6.76: keep the v5.6.71 reference master only while no custom vertical-GOLA
    # manufacturing/front-width override is active. The custom editor must rebuild the
    # real geometry parametrically so width/offset/front dimensions are production-real.
    custom_vertical_gola = bool_value(overrides['gola_vertical_side_recess_enabled'], false) ||
      overrides['gola_vertical_lateral_inset_mm'].to_f.abs > 0.001 ||
      overrides['gola_vertical_profile_width_mm'].to_f > 0.001 ||
      bool_value(overrides['gola_vertical_front_auto_width'], false) ||
      overrides['gola_vertical_front_manual_width_mm'].to_f > 0.001
    return nil if custom_vertical_gola
    exact_user_master = payload['c'].to_s == 'G25-BZ-300-1D-ANOD' &&
      (dims[0].to_f-300.0).abs < 0.05 && (dims[1].to_f-720.0).abs < 0.05 && (dims[2].to_f-560.0).abs < 0.05
    return 'base_300' if exact_user_master
    return nil unless bool_value(overrides['use_reference_master'], false)
    orientation = overrides['gola_orientation'].to_s.strip
    orientation = payload.dig('gola','orientation').to_s if orientation.empty?
    fronts = payload['p'].to_a.count { |p| p['r'].to_s == 'Front' }

    # Base one-door family: exact master height/depth and one front. Width can
    # change because only the longitudinal Y-axis elements are stretched.
    if payload['c'].to_s.start_with?('G25-BZ-') && payload['type'].to_s == 'Korpus bazë' && orientation.downcase.start_with?('horizontal') && fronts == 1
      return 'base_300' if (dims[1].to_f - 720.0).abs < 0.05 && (dims[2].to_f - 560.0).abs < 0.05
    end

    # Refrigerator master is used ONLY for the same 177cm one-door/two-front
    # architecture. This prevents a combi/other fridge from being forced into
    # a wrong geometry family.
    src = payload['source_code'].to_s.upcase
    if refrigerator_gola_payload?(payload) && src.include?('FR-177-NJEDERE-2100') && fronts == 2
      return 'fridge_177' if (dims[0].to_f - 600.0).abs < 0.05 && (dims[1].to_f - 2100.0).abs < 0.05 && (dims[2].to_f - 560.0).abs < 0.05
    end
    nil
  end

  def reference_entities(definition)
    definition.entities.to_a.select do |e|
      (e.is_a?(Sketchup::Group) || e.is_a?(Sketchup::ComponentInstance)) && e.valid?
    end
  end

  def entity_role(entity)
    entity.get_attribute(PART_DICT, 'role', '').to_s
  rescue
    ''
  end

  def entity_code(entity)
    entity.get_attribute(PART_DICT, 'code', '').to_s
  rescue
    ''
  end

  def clone_reference_master(kind, payload)
    raise "Reference master #{kind} është i dëmtuar ose nuk është skedari origjinal." unless reference_master_integrity_ok?(kind)
    model = Sketchup.active_model
    master = model.definitions.load(REFERENCE_MODELS[kind.to_s])
    raise "SketchUp nuk e ngarkoi reference master #{kind}." unless master
    out = model.definitions.add(unique_definition_name("#{payload['c']} — REFERENCE MASTER"))
    temp = out.entities.add_instance(master, Geom::Transformation.new)
    exploded = temp.explode
    raise "Reference master #{kind} nuk u klonua." unless exploded
    out
  end

  def axis_span_mm(entity, axis)
    bb = entity.bounds
    case axis
    when :x then (bb.max.x - bb.min.x).to_mm
    when :y then (bb.max.y - bb.min.y).to_mm
    else (bb.max.z - bb.min.z).to_mm
    end
  end

  def axis_min_point(entity, axis)
    bb = entity.bounds
    # Scaling around the bounding-box minimum keeps the production reference
    # edge/reveal fixed while stretching only the requested longitudinal axis.
    Geom::Point3d.new(bb.min.x, bb.min.y, bb.min.z)
  end

  def stretch_entity_by_delta(entity, axis, delta_mm)
    old = axis_span_mm(entity, axis).to_f
    return if old <= 0.01 || delta_mm.to_f.abs < 0.001
    factor = (old + delta_mm.to_f) / old
    return if factor <= 0.01
    sx = axis == :x ? factor : 1.0
    sy = axis == :y ? factor : 1.0
    sz = axis == :z ? factor : 1.0
    entity.transform!(Geom::Transformation.scaling(axis_min_point(entity, axis), sx, sy, sz))
  end

  def translate_entity_mm(entity, x=0.0, y=0.0, z=0.0)
    entity.transform!(Geom::Transformation.translation([x.to_f.mm, y.to_f.mm, z.to_f.mm]))
  end

  def apply_material_recursive(entity, material)
    return unless entity && entity.valid? && material
    entity.material = material if entity.respond_to?(:material=)
    collection = if entity.is_a?(Sketchup::Group)
                   entity.entities
                 elsif entity.is_a?(Sketchup::ComponentInstance)
                   entity.make_unique if entity.respond_to?(:make_unique)
                   entity.definition.entities
                 end
    return unless collection
    collection.to_a.each do |child|
      if child.is_a?(Sketchup::Face)
        child.material = material
        child.back_material = material
      elsif child.is_a?(Sketchup::Group) || child.is_a?(Sketchup::ComponentInstance)
        apply_material_recursive(child, material)
      end
    end
  rescue
    nil
  end

  def gola_finish_name(code, fallback = '')
    hit = GOLA_FINISH_OPTIONS.find { |x| x['code'] == code.to_s.upcase }
    hit ? hit['name'] : fallback.to_s
  end

  def front_material_in_definition(definition)
    return nil unless definition
    entity = part_entities_recursive(definition.entities).find do |e|
      e.respond_to?(:get_attribute) && FRONT_ROLES.include?(e.get_attribute(PART_DICT, 'role', '').to_s)
    end
    return nil unless entity
    mat = entity.respond_to?(:material) ? entity.material : nil
    if !mat && entity.respond_to?(:entities)
      face = entity.entities.grep(Sketchup::Face).find { |f| f.material || f.back_material }
      mat = face && (face.material || face.back_material)
    end
    mat
  rescue
    nil
  end

  def finish_material_for(payload, overrides, definition = nil)
    visual_name = overrides['gola_visual_material'].to_s.strip
    unless visual_name.empty?
      existing = Sketchup.active_model.materials[visual_name] || Sketchup.active_model.materials.find { |m| m.display_name.to_s == visual_name }
      return existing if existing
    end
    finish_code = overrides['profile_finish_code'].to_s.strip.upcase
    finish_code = payload.dig('gola','finish_code').to_s.strip.upcase if finish_code.empty?
    finish = overrides['profile_finish'].to_s.strip
    finish = payload.dig('gola','finish').to_s if finish.empty?
    if finish_code == 'FRONT' || finish.downcase.include?('ngjyr') && finish.downcase.include?('der')
      fm = front_material_in_definition(definition)
      return fm if fm
      finish = 'Sipas ngjyrës së derës'
      finish_code = 'FRONT'
    end
    finish = gola_finish_name(finish_code, finish) if !finish_code.empty?
    color = GOLA_FINISH_COLORS[finish_code] || '#AEB3B6'
    material_for(Sketchup.active_model, "AJ_GOLA_PROFILE_#{finish.empty? ? finish_code : finish}", color)
  end

  def adapt_base_reference_width(definition, target_width_mm)
    base_width = REFERENCE_MASTER_DIMS['base_300'][0]
    delta = target_width_mm.to_f - base_width
    return if delta.abs < 0.001
    entities = reference_entities(definition)
    # Right carcass side and right-side feet MOVE; they are never scaled.
    entities.each do |e|
      role = entity_role(e)
      if role == 'SideRight'
        translate_entity_mm(e, 0, delta, 0)
      elsif role == 'HardwareFoot'
        center_y = e.bounds.center.y.to_mm
        translate_entity_mm(e, 0, delta, 0) if center_y > base_width / 2.0
      end
    end
    # Longitudinal parts stretch only in Y. This preserves 18mm thickness,
    # the exact side-panel notch, and the exact GOLA cross-section from SKP.
    stretch_roles = %w[Bottom Stretcher Back Shelf Front Plinth GolaAssembly]
    entities.each do |e|
      stretch_entity_by_delta(e, :y, delta) if stretch_roles.include?(entity_role(e))
    end
  end

  def mirror_fridge_gola_to_left(definition, cabinet_width_mm)
    entities = reference_entities(definition)
    gola = entities.find { |e| entity_role(e) == 'GolaAssembly' }
    return unless gola
    pivot = Geom::Point3d.new(0, (cabinet_width_mm.to_f / 2.0).mm, 0)
    gola.transform!(Geom::Transformation.scaling(pivot, 1.0, -1.0, 1.0))
    gola.set_attribute(PART_DICT, 'placement', 'Jashtë frigoriferit — majtas')
  end

  def canonicalize_reference_master_axes!(definition, dims)
    bb = definition.bounds
    xspan = bb.width.to_mm.abs
    yspan = bb.depth.to_mm.abs
    width = dims[0].to_f
    depth = dims[2].to_f
    # Masteri i vjetër është ruajtur me X=thellësi/Y=gjerësi. Vetëm kur kjo
    # përputhje është më e qartë se boshti standard bëjmë swap XY.
    legacy_score = (xspan-depth).abs + (yspan-width).abs
    canonical_score = (xspan-width).abs + (yspan-depth).abs
    if legacy_score + 5.0 < canonical_score
      reference_entities(definition).each { |e| canonicalize_legacy_group_xy!(e) }
      definition.set_attribute(DICT,'reference_axis_fix','SWAP_XY_TO_CANONICAL')
    end
    definition.set_attribute(DICT,'axis_standard','X=GJERESI;Y=THELLESI;Z=LARTESI')
    definition
  rescue
    definition
  end

  def build_reference_master_definition(kind, payload, dims, overrides = {})
    definition = clone_reference_master(kind, payload)
    if kind.to_s == 'base_300'
      adapt_base_reference_width(definition, dims[0].to_f)
    elsif kind.to_s == 'fridge_177'
      side = overrides['gola_side'].to_s.downcase
      side = 'right' if side.empty? || side == 'auto'
      mirror_fridge_gola_to_left(definition, dims[0].to_f) if side == 'left'
    end
    canonicalize_reference_master_axes!(definition, dims)
    target_panel_t = overrides['panel_thickness_mm'].to_f
    target_panel_t = INDUSTRIAL_DEFAULTS['body_thickness_mm'].to_f if target_panel_t <= 0.0
    apply_reference_master_panel_thickness!(definition, dims, target_panel_t, 18.0)

    exact_master_code = (kind.to_s == 'base_300' ? 'G25-BZ-300-1D-ANOD' : 'G25-FR-177-NJEDERE-2100-BLACK')
    explicit_finish = !overrides['profile_finish'].to_s.strip.empty? || !overrides['profile_finish_code'].to_s.strip.empty?
    # For the two exact user SKP references keep their original material assignment byte-for-byte
    # in spirit; only repaint when a different catalogue finish or an explicit user finish is requested.
    if payload['c'].to_s != exact_master_code || explicit_finish
      gola_mat = finish_material_for(payload, overrides, definition)
      reference_entities(definition).each do |e|
        apply_material_recursive(e, gola_mat) if entity_role(e) == 'GolaAssembly'
      end
    end

    front_extension = overrides['gola_front_extension_mm'].to_f
    front_extension = 15.0 if front_extension <= 0.0
    if front_extension > 0.0
      reference_entities(definition).each do |e|
        stretch_entity_by_delta(e, :z, front_extension) if entity_role(e) == 'Front'
      end
    end

    # v5.4.0: edhe masterët GOLA përdorin të njëjtin standard bazë të bardhë.
    white = material_for(Sketchup.active_model, 'FACTORY_WHITE', INDUSTRIAL_DEFAULTS['white_hex'])
    reference_entities(definition).each do |e|
      r = entity_role(e)
      next if %w[GolaAssembly GolaProfile GlassPane GlassFrameStile GlassFrameRail ApplianceVolume].include?(r) || r.start_with?('Hardware')
      apply_material_recursive(e, white)
    end
    apply_dynamic_shelves(definition, dims, overrides)
    ref_part_overrides = part_override_map_from_request(overrides)
    apply_fridge_front_stack_adjustment(definition, dims, overrides, ref_part_overrides, payload) if refrigerator_payload?(payload)
    apply_column_stack_adjustment(definition, dims, overrides, ref_part_overrides, payload)
    configure_back_panel_mount!(definition, dims, overrides)
    append_industrial_accessories(definition, payload, dims, overrides)
    append_hardware_systems(definition, payload, dims, overrides)
    apply_root_attributes(definition, payload, dims, 'gola', overrides)
    definition.set_attribute(DICT, 'geometry_source', 'USER_REFERENCE_SKP_MASTER')
    definition.set_attribute(DICT, 'reference_master_kind', kind.to_s)
    definition.set_attribute(DICT, 'reference_master_sha256', REFERENCE_MASTER_SHA256[kind.to_s])
    definition.set_attribute(DICT, 'gola_mount_mode', kind.to_s == 'fridge_177' ? 'FRIDGE_EXTERNAL_SIDE_REFERENCE' : 'INSET_NOTCH_REFERENCE')
    definition.set_attribute(DICT, 'gola_placement', if kind.to_s == 'fridge_177'
      (overrides['gola_side'].to_s.downcase == 'left' ? 'Jashtë frigoriferit — majtas' : 'Jashtë frigoriferit — djathtas')
    else
      'Brenda notch-it — gjeometri identike nga SKP referencë'
    end)
    definition.set_attribute(DICT, 'profile_finish', overrides['profile_finish'].to_s.strip.empty? ? payload.dig('gola','finish').to_s : overrides['profile_finish'].to_s)
    definition.set_attribute(DICT, 'profile_finish_code', overrides['profile_finish_code'].to_s.strip.empty? ? payload.dig('gola','finish_code').to_s : overrides['profile_finish_code'].to_s)
    definition.set_attribute(DICT, 'gola_profile_system', selected_gola_profile_system(overrides, payload))
    definition.set_attribute(DICT, 'gola_upper_gap_mm', GOLA_TECH['upper']['machining_height_mm'].to_f)
    definition.set_attribute(DICT, 'gola_central_gap_mm', GOLA_TECH['central']['machining_height_mm'].to_f)
    definition.set_attribute(DICT, 'gola_vertical_spacer_mm', GOLA_TECH['vertical']['spacer_mm'].to_f)
    definition.set_attribute(DICT, 'part_overrides_json', overrides['part_overrides_json'].to_s.empty? ? '{}' : overrides['part_overrides_json'].to_s)
    definition.set_attribute(DICT, 'part_count', reference_entities(definition).count { |e| !entity_role(e).empty? })
    definition
  end

  def build_gola_definition(payload, dims, overrides = {})
    # v5.6.74 GOLA SAFE ROLLBACK:
    # Default GOLA corpus geometry is intentionally frozen to v5.6.71.
    # The experimental drawer-GOLA stack is isolated and runs ONLY after the user
    # explicitly enables/applies that dedicated editor.
    if respond_to?(:drawer_gola_editor_active?) && drawer_gola_editor_active?(overrides)
      return build_gola_definition_drawer_editor_v573(payload, dims, overrides)
    end
    master_kind = reference_master_family(payload, dims, overrides)
    return build_reference_master_definition(master_kind, payload, dims, overrides) if master_kind
    model = Sketchup.active_model
    definition = model.definitions.add(unique_definition_name("#{payload['c']} — #{payload['n']}"))
    bw = payload['w'].to_f
    bh = payload['h'].to_f
    bd = payload['dp'].to_f
    sx = dims[0] / [bw,1].max
    sy = dims[2] / [bd,1].max
    sz = dims[1] / [bh,1].max
    part_overrides = part_override_map_from_request(overrides)
    panel_thickness = overrides['panel_thickness_mm'].to_f
    body_base_thickness = gola_payload_body_thickness(payload)
    gola_enabled = overrides.key?('gola_enabled') ? bool_value(overrides['gola_enabled'], true) : true
    gola_meta = payload['gola'] || {}
    gola_orientation = overrides['gola_orientation'].to_s.strip
    gola_orientation = gola_meta['orientation'].to_s if gola_orientation.empty?
    base_placement = gola_meta['placement'].to_s
    base_side = base_placement.downcase.include?('majtas') ? 'left' : 'right'
    desired_side = overrides['gola_side'].to_s.downcase
    desired_side = base_side if desired_side.empty? || desired_side == 'auto'
    horizontal_notches = gola_enabled ? gola_horizontal_notches(payload, dims, overrides) : []
    horizontal_front_layout = (gola_enabled && gola_orientation.to_s.downcase.start_with?('horizontal')) ? gola_horizontal_front_layout(payload, dims, overrides, horizontal_notches) : {}
    fridge_external_gola = gola_enabled && gola_orientation.to_s.downcase.start_with?('vertical') && refrigerator_gola_payload?(payload)
    no_gola_front_layout = gola_enabled ? {} : gola_disabled_front_layout(payload, dims)
    mount_mode = gola_mount_mode(payload, gola_orientation)
    # v5.6.75 — VERTICAL GOLA APPLIANCE RECESS (opt-in; v5.6.71 geometry remains default).
    # User reference: shorten ONLY the carcass side that carries the vertical GOLA from
    # the front edge, then move the GOLA profile inward by an independently editable
    # amount. Default manufacturing preset is 18 mm + 18 mm. Decorative/end panels are
    # intentionally untouched. Applies to FRIDGE / OVEN / MICROWAVE vertical GOLA only.
    vertical_side_recess_enabled = bool_value(overrides['gola_vertical_side_recess_enabled'], false)
    vertical_side_front_recess_mm = overrides['gola_side_front_recess_mm'].to_f
    vertical_side_front_recess_mm = 18.0 if vertical_side_front_recess_mm <= 0.0
    vertical_profile_inset_mm = overrides['gola_vertical_profile_inset_mm'].to_f
    vertical_profile_inset_mm = 18.0 if vertical_profile_inset_mm <= 0.0
    # v5.6.76 — extra vertical GOLA controls. 0 width = keep the selected profile's
    # native v5.6.71 section. Lateral inset moves the complete profile toward cabinet
    # interior from the selected left/right side. Front AUTO uses explicit left/right
    # reveals, so W=600 with 2+2 mm becomes exactly 596 mm.
    raw_vertical_profile_width_mm = [overrides['gola_vertical_profile_width_mm'].to_f, 0.0].max
    vertical_profile_width_mm = raw_vertical_profile_width_mm > 0.001 ? [[raw_vertical_profile_width_mm, 12.0].max, 150.0].min : 0.0
    vertical_lateral_inset_mm = [overrides['gola_vertical_lateral_inset_mm'].to_f, 0.0].max
    vertical_front_auto_width = bool_value(overrides['gola_vertical_front_auto_width'], false)
    vertical_front_left_reveal_mm = [overrides['gola_vertical_front_left_reveal_mm'].to_f, 0.0].max
    vertical_front_right_reveal_mm = [overrides['gola_vertical_front_right_reveal_mm'].to_f, 0.0].max
    vertical_front_left_reveal_mm = 2.0 if overrides['gola_vertical_front_left_reveal_mm'].nil?
    vertical_front_right_reveal_mm = 2.0 if overrides['gola_vertical_front_right_reveal_mm'].nil?
    vertical_front_manual_width_mm = [overrides['gola_vertical_front_manual_width_mm'].to_f, 0.0].max
    vertical_appliance_recess = gola_enabled && vertical_side_recess_enabled &&
      gola_orientation.to_s.downcase.start_with?('vertical') && appliance_vertical_gola_payload?(payload)
    # In refrigerator/tall-fridge units the vertical GOLA is OUTSIDE the carcass side,
    # not inside the refrigerator opening. We calculate the original profile zone once
    # and translate the complete extrusion to the exterior of the selected side.
    base_vertical_gola_min_y = if fridge_external_gola
      ys = payload['p'].select { |gp| gp['r'].to_s == 'GolaProfile' }.map { |gp| (gp.dig('t',1) || 0).to_f * sx }
      ys.empty? ? 0.0 : ys.min
    else
      0.0
    end
    web_z = {}
    payload['p'].each do |gp|
      next unless gp['r'].to_s == 'GolaProfile' && gp['c'].to_s.end_with?('-WEB')
      prefix = gp['c'].to_s.sub(/-WEB$/, '')
      web_z[prefix] = (gp.dig('t',2) || 0).to_f * sz
    end
    # v5.6.44: appliance cabinets use the STANDARD source geometry/anchors directly.
    # This is the same dimensional engine as the non-GOLA cabinet; only the GOLA front
    # width/profile treatment remains specific to the handleless variant.
    gola_source_geometry_plan = gola_oven_or_microwave_payload?(payload) ? gola_appliance_source_geometry_plan(payload, dims) : {}
    gola_column_plan = gola_source_geometry_plan
    gola_column_delta_h = dims[1].to_f - bh

    # GOLA is represented as one nested SketchUp component per cabinet, exactly as it
    # is handled in production: one aluminium profile assembly mounted into the carcass.
    # The internal solids only describe the extrusion lips/web for visualization; users
    # select/move the GOLA assembly as one component, not as separate cabinet panels.
    gola_assembly_group = nil
    if gola_enabled
      gola_assembly_group = definition.entities.add_group
      gola_assembly_group.name = 'GOLA — Profil komplet'
      gola_assembly_group.set_attribute(PART_DICT, 'role', 'GolaAssembly')
      gola_assembly_group.set_attribute(PART_DICT, 'code', "#{payload['c']}-GOLA-ASSEMBLY")
      gola_assembly_group.set_attribute(PART_DICT, 'name', 'GOLA — Profil komplet')
    end

    payload['p'].each_with_index do |part, idx|
      o = (part['o'] || [0,0,0]).map(&:to_f)
      s = (part['s'] || [1,1,1]).map(&:to_f)
      t = (part['t'] || [0,0,0]).map(&:to_f)
      angle = part['a'].to_f
      role = part['r'].to_s
      part_code = part['c'].to_s
      next if role == 'GolaProfile' && !gola_enabled
      # Real GOLA profiles: ignore the old synthetic WEB/LIP box geometry.
      # A single WEB record identifies one extrusion; the section itself is built
      # here from the selected technical profile and remains one nested component.
      if role == 'GolaProfile'
        next unless part_code.end_with?('-WEB')
        finish = overrides['profile_finish'].to_s.strip
        finish = gola_meta['finish'].to_s if finish.empty?
        rgb = part['m'] || [170,174,178]
        hex = '#%02X%02X%02X' % rgb.map(&:to_i)
        mat = finish_material_for(payload, overrides, definition)
        if gola_orientation.to_s.downcase.start_with?('horizontal')
          kind = gola_profile_kind(part)
          spec_key = resolved_gola_spec_key(kind, overrides, payload)
          spec = GOLA_TECH[spec_key] || GOLA_TECH[kind]
          zone = horizontal_notches.find { |n| n['kind']==kind && ((n['z0'].to_f - (part.dig('t',2)||0).to_f*sz).abs < 100.0 || kind=='upper') }
          y0 = (part.dig('t',1)||0).to_f * sx
          length = (part.dig('s',1)||dims[0]).to_f * sx
          zbase = zone ? zone['profile_z0'].to_f : (part.dig('t',2)||0).to_f*sz
          if kind == 'central'
            add_gola_central_profile(gola_assembly_group.entities,y0,length,zbase,mat,spec)
          else
            add_gola_upper_profile(gola_assembly_group.entities,y0,length,zbase,mat,spec)
          end
        else
          spec_key = resolved_gola_spec_key('vertical', overrides, payload)
          spec = GOLA_TECH[spec_key] || GOLA_TECH['vertical_side_18']
          base_profile_len = (part.dig('s',2)||dims[1]).to_f
          base_profile_z = (part.dig('t',2)||0).to_f
          if !gola_column_plan.empty?
            # Profili vertikal ndjek envelope-in e kolonës: ruan offset-in poshtë dhe
            # merr vetëm delta-H, pa shumëzuar gjithë pozicionin me raportin H.
            length = [base_profile_len + gola_column_delta_h, 1.0].max
            zbase = base_profile_z
          else
            length = base_profile_len * sz
            zbase = base_profile_z * sz
          end
          # Profile is mounted on the selected carcass side. Historical X is depth
          # (canonical Y after axis normalization). Depth inset follows the v5.6.75 option.
          # v5.6.76 adds an independent lateral inset and an optional custom section width.
          if vertical_profile_width_mm > 0.001
            spec = spec.dup
            spec['overall_width_mm'] = vertical_profile_width_mm
            # add_gola_vertical_profile uses overall_depth_mm as the lateral section envelope
            # before the legacy XY -> canonical conversion; override it only when explicitly set.
            spec['overall_depth_mm'] = vertical_profile_width_mm
            spec['section_envelope_mm'] = vertical_profile_width_mm
          end
          lateral_inset = [vertical_lateral_inset_mm, [dims[0].to_f - 1.0, 0.0].max].min
          ybase = desired_side == 'left' ? lateral_inset : (dims[0].to_f - lateral_inset)
          xbase = vertical_appliance_recess ? vertical_profile_inset_mm : 0.0
          add_gola_vertical_profile(gola_assembly_group.entities,xbase,ybase,zbase,length,mat,desired_side,spec)
        end
        next
      else
        s2 = [s[0]*sy, s[1]*sx, s[2]*sz]
        t2 = [t[0]*sy, t[1]*sx, t[2]*sz]
        if !gola_source_geometry_plan.empty?
          # v5.6.44 — exact parity: use the transformed STANDARD source box.
          # No proportional H scaling and no second guessed oven/microwave rule.
          s2, t2 = apply_gola_appliance_source_geometry!(part, s2, t2, gola_source_geometry_plan)
        elsif refrigerator_gola_payload?(payload)
          # Fallback për payload frigoriferi të vjetër që s'ka source metadata të plotë.
          s2, t2 = apply_fridge_gola_height_rule!(payload, part, s2, t2, dims)
        end

        # v5.6.43 — MICRO-ONLY FULL DEPTH SUPPORTS.
        # Modelet historike MW kishin ndarjet sipër/poshtë mikrovalës 300 mm thellësi.
        # Në GOLA ato duhet të jenë panele reale të korpusit: thellësi e plotë sa D.
        if gola_microwave_only_payload?(payload) && %w[ApplianceSupportBottom ApplianceSupportTop].include?(role)
          s2, t2 = apply_gola_microwave_full_depth_rule!(part, s2, t2, dims)
        end
      end

      # Keep all structural parts clear of a horizontal GOLA notch. This is important
      # for the front stretcher/top rail: the carcass is actually cut/set back so the
      # aluminium extrusion can sit inside the cabinet envelope without overlapping wood.
      if !horizontal_notches.empty? && role != 'GolaProfile' && !%w[SideLeft SideRight Front Back].include?(role) && angle.abs < 0.001
        part_z0 = t2[2].to_f
        part_z1 = part_z0 + s2[2].to_f
        required_setback = horizontal_notches.select { |n| part_z1 > n['z0'].to_f && part_z0 < n['z1'].to_f }.map { |n| n['depth'].to_f }.max.to_f
        if required_setback > 0.0 && t2[0].to_f < required_setback && (t2[0].to_f + s2[0].to_f) > required_setback
          delta = required_setback - t2[0].to_f
          t2[0] = required_setback
          s2[0] = [s2[0].to_f - delta, 1.0].max
        end
      end

      if !gola_enabled && role == 'Front'
        adj = no_gola_front_layout[part_code] || {}
        if adj['z']
          t2[2] = adj['z'].to_f
          s2[2] = adj['height'].to_f
        end
        if adj['y']
          t2[1] = adj['y'].to_f
          s2[1] = adj['width'].to_f
        end
      end

      if gola_enabled && role == 'Front' && gola_orientation.to_s.downcase.start_with?('horizontal')
        # Do not blindly make every front longer. Place each row around the
        # actual GOLA centre so the C-profile sits BEHIND the two fronts with
        # 15 mm overlap on each side and a 30 mm visible finger opening.
        layout = horizontal_front_layout[part_code]
        if layout
          t2[2] = layout['z'].to_f
          s2[2] = [layout['height'].to_f, 1.0].max
        end
      end

      if gola_orientation.to_s.downcase.start_with?('vertical')
        if fridge_external_gola
          if role == 'GolaProfile'
            # Move the WHOLE vertical GOLA extrusion outside the refrigerator carcass.
            # Right: profile starts at cabinet width. Left: mirrored outside at negative Y.
            t2[1] += dims[0].to_f - base_vertical_gola_min_y
            t2[1] = dims[0].to_f - (t2[1].to_f + s2[1].to_f) if desired_side == 'left'
          elsif role == 'Front'
            # The refrigerator front no longer sacrifices an internal 30 mm GOLA strip;
            # the grip profile is external to the carcass side, so the front uses full width
            # with the normal 2 mm reveals.
            t2[1] = 2.0
            s2[1] = [dims[0].to_f - 4.0, 1.0].max
          end
        elsif %w[left right].include?(desired_side) && desired_side != base_side && (role == 'GolaProfile' || role == 'Front')
          t2[1] = dims[0].to_f - (t2[1].to_f + s2[1].to_f)
        end
      end

      # v5.6.76 — FRONT WIDTH SAFE for vertical GOLA (Frigo/Furrë/Mikrovalë/kolonë).
      # AUTO is based on the REAL cabinet width, not the old front box. Example:
      # W=600, reveal L=2, reveal R=2 => front W=596 mm, even if the source front was 615.
      if gola_enabled && role == 'Front' && gola_orientation.to_s.downcase.start_with?('vertical') && vertical_front_auto_width
        cab_w = [dims[0].to_f, 1.0].max
        left_reveal = [vertical_front_left_reveal_mm, [cab_w - 1.0,0.0].max].min
        right_reveal = [vertical_front_right_reveal_mm, [cab_w - left_reveal - 1.0,0.0].max].min
        target_w = if vertical_front_manual_width_mm > 0.001
          [vertical_front_manual_width_mm, cab_w].min
        else
          [cab_w - left_reveal - right_reveal, 1.0].max
        end
        if vertical_front_manual_width_mm > 0.001
          # A manual width stays aligned to the non-GOLA side; the selected GOLA side
          # absorbs the remaining gap, which is the practical tall-unit workflow.
          if desired_side == 'left'
            t2[1] = [cab_w - right_reveal - target_w, 0.0].max
          else
            t2[1] = left_reveal
          end
        else
          t2[1] = left_reveal
        end
        s2[1] = target_w
      end
      # v5.6.3: rebuild EVERY structural GOLA panel from its role/anchors.
      # This runs before notched-side creation, so changing 18 -> 16/19/22 mm
      # also moves dependent bottoms/tops/stretchers/shelves without touching
      # GOLA aluminium, fronts, HDF backs, glass or hardware.
      if panel_thickness > 0 && body_panel_role_for_thickness?(role)
        if gola_source_geometry_plan.is_a?(Hash) && gola_source_geometry_plan.key?(part_code)
          # Appliance GOLA must behave IDENTICALLY to its STANDARD source. The old
          # GOLA thickness engine used old_min*H/base_H for supports and re-broke the
          # oven/microwave openings after the source-anchor pass.
          s2, t2 = adjust_gola_source_anchored_box_for_thickness(
            part, s2, t2, dims, panel_thickness, body_base_thickness
          )
        else
          s2, t2 = adjust_gola_structural_box_for_thickness(
            part, s2, t2, dims, [bw,bh,bd], panel_thickness, body_base_thickness
          )
        end
      end

      # v5.6.75 — shorten ONLY the structural side on the active vertical-GOLA side.
      # Historical X is cabinet depth. Moving X-min +recess and reducing depth by the
      # same amount preserves the back edge, so the side is shorter only at the front.
      # Side/end/filler decorative panels are not touched.
      if vertical_appliance_recess && ((desired_side == 'left' && role == 'SideLeft') || (desired_side == 'right' && role == 'SideRight'))
        max_recess = [s2[0].to_f - 1.0, 0.0].max
        recess = [[vertical_side_front_recess_mm, 0.0].max, max_recess].min
        if recess > 0.001
          t2[0] = t2[0].to_f + recess
          s2[0] = s2[0].to_f - recess
        end
      end

      local = [
        [o[0],o[1],o[2]], [o[0]+s2[0],o[1],o[2]], [o[0]+s2[0],o[1]+s2[1],o[2]], [o[0],o[1]+s2[1],o[2]],
        [o[0],o[1],o[2]+s2[2]],[o[0]+s2[0],o[1],o[2]+s2[2]],[o[0]+s2[0],o[1]+s2[1],o[2]+s2[2]],[o[0],o[1]+s2[1],o[2]+s2[2]]
      ]
      rad = angle * Math::PI / 180.0
      ca, sa = Math.cos(rad), Math.sin(rad)
      # GOLA JSON historik: X=thellësi, Y=gjerësi.
      # Gjeometria që futet në SketchUp normalizohet këtu: X=gjerësi, Y=thellësi.
      vertices = local.map do |x,y,z|
        xr = x*ca - y*sa + t2[0]
        yr = x*sa + y*ca + t2[1]
        [yr, xr, z + t2[2]]
      end
      rgb = part['m'] || [210,210,210]
      hex = '#%02X%02X%02X' % rgb.map(&:to_i)
      part_code = part['c'].to_s
      override = (part_overrides[part_code] || {}).dup
      base_sorted = s2.map(&:to_f).sort.reverse
      if panel_thickness > 0 && body_panel_role_for_thickness?(role)
        # Geometry was already rebuilt in historical GOLA coordinates above.
        # Read final cut sizes from the canonical vertices; never scale the cabinet.
        base_sorted = cut_dims_from_vertices(vertices)
        override['thickness'] = panel_thickness
      end
      effective = apply_part_values({
        'length'=>base_sorted[0], 'width'=>base_sorted[1], 'thickness'=>base_sorted[2],
        'material'=>'', 'decor'=>'', 'grain'=>'', 'edge'=>{}, 'notes'=>part['notes'].to_s
      }, override)

      # Edhe korpuset GOLA ndjekin të njëjtin standard industrial si korpuset normale:
      # trup = iverpllak/melamin, front = MDF, shpinë = HDF dhe vizualisht të bardha.
      # Profili GOLA, xhami dhe hardware ruajnë materialin/finišin teknik të tyre.
      gola_white_panel = !%w[GlassPane GlassFrameStile GlassFrameRail GolaProfile GolaAssembly ApplianceVolume].include?(role) && !role.start_with?('Hardware')
      if gola_white_panel && effective['visual_material'].to_s.strip.empty? && effective['visual_color'].to_s.strip.empty?
        hex = INDUSTRIAL_DEFAULTS['white_hex']
      end
      unless override.is_a?(Hash) && !override['material'].to_s.strip.empty?
        if role == 'Back'
          effective['material'] = INDUSTRIAL_DEFAULTS['back_material']
          effective['decor'] = 'Bardhë' if effective['decor'].to_s.empty?
        elsif %w[GlassFrameStile GlassFrameRail].include?(role)
          effective['material'] = 'Profil alumini'
          effective['decor'] = 'E zezë mat'
          hex = '#151515'
        elsif FRONT_ROLES.include?(role) && role != 'GlassPane'
          effective['material'] = INDUSTRIAL_DEFAULTS['front_material']
          effective['decor'] = 'Bardhë' if effective['decor'].to_s.empty?
        elsif gola_white_panel
          effective['material'] = INDUSTRIAL_DEFAULTS['body_material']
          effective['decor'] = 'Bardhë' if effective['decor'].to_s.empty?
        end
      end
      if role == 'GolaProfile'
        finish = overrides['profile_finish'].to_s.strip
        finish = payload.dig('gola', 'finish').to_s if finish.empty?
        mat = material_for(model, "GOLA_PROFILE_#{finish.empty? ? idx : finish}", hex)
      else
        visual_hex = effective['visual_color'].to_s
        hex = visual_hex if visual_hex.match?(/^#[0-9A-Fa-f]{6}$/)
        visual_name = effective['visual_material'].to_s.strip
        if !visual_name.empty?
          mat = existing_or_aj_material(model, visual_name, visual_name, hex, role == 'GlassPane' ? 0.45 : nil)
        elsif !effective['material'].to_s.empty?
          mat = material_for(model, "PART_#{effective['material']}_#{effective['decor']}", hex, role == 'GlassPane' ? 0.45 : nil)
        elsif !overrides['material'].to_s.strip.empty? && role != 'GlassPane'
          mat = material_for(model, "BODY_#{overrides['material']}_#{overrides['decor']}", '#D7D7D7')
        else
          mat = material_for(model, "GOLA_#{role}_#{idx}", hex, role == 'GlassPane' ? 0.45 : nil)
        end
      end
      if role == 'GolaProfile'
        # Raw extrusion geometry is fused inside one nested GOLA component; there are
        # no individually selectable WEB/LIP groups in the cabinet hierarchy.
        add_poly_box_raw(gola_assembly_group.entities, vertices, mat)
      else
        attrs = {
          'code'=>part_code,'name'=>part['n'],'role'=>role,'notes'=>effective['notes'],
          'cut_length_mm'=>effective['length'],'cut_width_mm'=>effective['width'],'cut_thickness_mm'=>effective['thickness'],
          'material'=>effective['material'],'decor'=>effective['decor'],'edge_json'=>JSON.generate(effective['edge'] || {}),'grain'=>effective['grain']
        }
        group = if !horizontal_notches.empty? && %w[SideLeft SideRight].include?(role) && angle.abs < 0.001
                  g = add_notched_side_panel(definition.entities, t2, s2, horizontal_notches, mat, attrs.merge('cnc_operation'=>'Prerje GOLA në anësore'))
                  canonicalize_legacy_group_xy!(g)
                else
                  add_poly_box(definition.entities, vertices, mat, attrs)
                end
        if override.is_a?(Hash) && %w[length width thickness].any? { |k| override[k].to_f > 0 }
          scale_group_to_cut_dimensions(group, base_sorted, [effective['length'],effective['width'],effective['thickness']])
        end
      end
    end
    if gola_assembly_group && gola_assembly_group.valid? && gola_assembly_group.entities.length > 0
      begin
        # Profili është ndërtuar në koordinatat historike të bibliotekës; ktheje
        # komplet assembly-n në boshtin standard X=gjerësi / Y=thellësi.
        canonicalize_legacy_group_xy!(gola_assembly_group)
        gola_component = gola_assembly_group.to_component
        gola_component.name = "GOLA #{gola_meta['profile_system'] || 'GOLA-E'} — #{gola_meta['orientation']}"
        # Krahaso drejtimin real me masterin .SKP të përdoruesit dhe korrigjo
        # automatikisht vetëm nëse profili është pasqyruar mbrapsht.
        align_generated_gola_to_reference!(definition, gola_component)
        gola_component.set_attribute(PART_DICT, 'role', 'GolaAssembly')
        gola_component.set_attribute(PART_DICT, 'code', "#{payload['c']}-GOLA-ASSEMBLY")
        gola_component.set_attribute(PART_DICT, 'profile_system', gola_meta['profile_system'] || 'GOLA-E')
        gola_component.set_attribute(PART_DICT, 'orientation', gola_meta['orientation'].to_s)
        gola_component.set_attribute(PART_DICT, 'placement', (gola_orientation.to_s.downcase.start_with?('vertical') ? (fridge_external_gola ? (desired_side == 'left' ? 'Jashtë frigoriferit — majtas' : 'Jashtë frigoriferit — djathtas') : (desired_side == 'left' ? 'Anësor majtas' : 'Anësor djathtas')) : 'Brenda notch-it të korpusit'))
        gola_component.set_attribute(PART_DICT, 'mount_mode', mount_mode)
        gola_component.definition.name = unique_definition_name("AJ GOLA — #{payload['c']}")
        gola_component.definition.set_attribute(PART_DICT, 'is_gola_component', true)
        gola_component.definition.set_attribute(PART_DICT, 'profile_family', selected_gola_profile_system(overrides, payload))
        gola_component.definition.set_attribute(PART_DICT, 'front_plane_y_mm', 0.0)
        gola_component.definition.set_attribute(PART_DICT, 'depth_direction', 'KAH_FRONTI_NEGATIVE_Y')
        gola_component.definition.set_attribute(PART_DICT, 'axis_standard', 'X=GJERESI;Y=THELLESI;Z=LARTESI')
        technical_profiles = if gola_orientation.to_s.downcase.start_with?('horizontal')
          horizontal_notches.map { |n| {'manufacturer'=>n['manufacturer'],'code'=>n['code'],'kind'=>n['kind'],'machining_height_mm'=>(n['z1'].to_f-n['z0'].to_f).round(3),'machining_depth_mm'=>n['depth'].to_f,'radius_mm'=>n['radius'].to_f} }
        else
          sk = resolved_gola_spec_key('vertical', overrides, payload)
          sp = GOLA_TECH[sk] || {}
          [{'manufacturer'=>sp['manufacturer'],'code'=>sp['code'],'kind'=>'vertical','projection_mm'=>sp['projection_mm'],'stock_lengths_mm'=>sp['stock_lengths_mm']}]
        end
        gola_component.definition.set_attribute(PART_DICT, 'technical_profiles_json', JSON.generate(technical_profiles))
        gola_component.definition.set_attribute(PART_DICT, 'finish', (overrides['profile_finish'].to_s.strip.empty? ? gola_meta['finish'].to_s : overrides['profile_finish'].to_s))
        finish_code = overrides['profile_finish_code'].to_s.strip.upcase
        finish_code = gola_meta['finish_code'].to_s.strip.upcase if finish_code.empty?
        if finish_code == 'FRONT'
          fm = front_material_in_definition(definition)
          apply_material_recursive(gola_component, fm) if fm
        end
        # The extrusion is built from connected thin-wall segments. Softening the
        # internal segment edges keeps the SketchUp component visually clean while
        # preserving the technical silhouette and all manufacturing metadata.
        gola_component.definition.entities.grep(Sketchup::Edge).each do |edge|
          next unless edge.faces.length == 2
          edge.soft = true
          edge.smooth = true
        rescue
          nil
        end
      rescue => e
        begin
          gola_assembly_group.name = 'GOLA — Profil komplet' if gola_assembly_group && gola_assembly_group.valid?
        rescue
          nil
        end
        puts("AJ Cabinet GOLA assembly warning: #{e.message}")
      end
    else
      gola_assembly_group.erase! if gola_assembly_group && gola_assembly_group.valid?
    end

    normalized = {
      'code'=>payload['c'],'name'=>payload['n'],'category'=>payload['cat'],'cabinet_type'=>payload['type'],
      'spec'=>{'material'=>overrides['material'].to_s,'decor'=>overrides['decor'].to_s}, 'parts'=>[],
      'gola'=>gola_meta
    }
    apply_dynamic_shelves(definition, dims, overrides)
    # v5.6.37: GOLA and standard cabinets share the same hidden technical appliance
    # zones, so Column/Hardware/production editors read the same semantic model.
    ensure_column_appliance_placeholders!(definition, dims, payload)
    apply_fridge_front_stack_adjustment(definition, dims, overrides, part_overrides, payload) if refrigerator_gola_payload?(payload)
    apply_column_stack_adjustment(definition, dims, overrides, part_overrides, payload)
    apply_front_editor_geometry!(definition, part_overrides)
    configure_back_panel_mount!(definition, dims, overrides)
    append_industrial_accessories(definition, normalized, dims, overrides)
    append_hardware_systems(definition, normalized, dims, overrides)
    apply_root_attributes(definition, normalized, dims, 'gola', overrides)
    if bool_value(overrides['component_editor_native_gola'], false)
      definition.set_attribute(DICT, 'component_editor_column_snapshot_engine', overrides['component_editor_column_snapshot_engine'].to_s)
      definition.set_attribute(DICT, 'component_editor_column_state_locked', bool_value(overrides['column_adjustment_active'], false))
    end
    definition.set_attribute(DICT, 'source_code', payload['source_code'].to_s)
    definition.set_attribute(DICT, 'gola_column_height_engine', 'STANDARD_SOURCE_GEOMETRY_PARITY_V5644') unless gola_source_geometry_plan.empty?
    definition.set_attribute(DICT, 'profile_finish', (overrides['profile_finish'].to_s.strip.empty? ? gola_meta['finish'].to_s : overrides['profile_finish'].to_s))
    definition.set_attribute(DICT, 'profile_finish_code', (overrides['profile_finish_code'].to_s.strip.empty? ? gola_meta['finish_code'].to_s : overrides['profile_finish_code'].to_s))
    definition.set_attribute(DICT, 'gola_orientation', (overrides['gola_orientation'].to_s.strip.empty? ? gola_meta['orientation'].to_s : overrides['gola_orientation'].to_s))
    resolved_placement = if !gola_enabled
      'Pa GOLA — korpusi/frontet u rikthyen pa notch'
    elsif gola_orientation.to_s.downcase.start_with?('vertical')
      fridge_external_gola ? (desired_side == 'left' ? 'Jashtë frigoriferit — majtas' : 'Jashtë frigoriferit — djathtas') : (desired_side == 'left' ? 'Anësor majtas' : 'Anësor djathtas')
    else
      'Brenda notch-it të korpusit'
    end
    definition.set_attribute(DICT, 'gola_placement', resolved_placement)
    definition.set_attribute(DICT, 'gola_mount_mode', gola_enabled ? mount_mode : 'DISABLED')
    definition.set_attribute(DICT, 'gola_side', desired_side)
    definition.set_attribute(DICT, 'gola_enabled', gola_enabled)
    definition.set_attribute(DICT, 'gola_profile_system', selected_gola_profile_system(overrides, payload))
    definition.set_attribute(DICT, 'gola_upper_gap_mm', 30.0)
    definition.set_attribute(DICT, 'gola_central_gap_mm', 30.0)
    definition.set_attribute(DICT, 'gola_central_front_overlap_mm', 15.0)
    definition.set_attribute(DICT, 'gola_profile_position_rule', 'Upper nën tavan; Central i centruar mes fronteve; 15/30/15')
    definition.set_attribute(DICT, 'gola_vertical_spacer_mm', (overrides['gola_vertical_spacer_mm'].to_f > 0 ? overrides['gola_vertical_spacer_mm'].to_f : (gola_meta['vertical_spacer_zone_mm'] || 30.0)))
    definition.set_attribute(DICT, 'gola_vertical_side_recess_enabled', vertical_side_recess_enabled)
    definition.set_attribute(DICT, 'gola_side_front_recess_mm', vertical_side_front_recess_mm.round(3))
    definition.set_attribute(DICT, 'gola_vertical_profile_inset_mm', vertical_profile_inset_mm.round(3))
    definition.set_attribute(DICT, 'gola_vertical_profile_width_mm', vertical_profile_width_mm.round(3))
    definition.set_attribute(DICT, 'gola_vertical_lateral_inset_mm', vertical_lateral_inset_mm.round(3))
    definition.set_attribute(DICT, 'gola_vertical_front_auto_width', vertical_front_auto_width)
    definition.set_attribute(DICT, 'gola_vertical_front_left_reveal_mm', vertical_front_left_reveal_mm.round(3))
    definition.set_attribute(DICT, 'gola_vertical_front_right_reveal_mm', vertical_front_right_reveal_mm.round(3))
    definition.set_attribute(DICT, 'gola_vertical_front_manual_width_mm', vertical_front_manual_width_mm.round(3))
    auto_target = if vertical_front_auto_width
      vertical_front_manual_width_mm > 0.001 ? vertical_front_manual_width_mm : [dims[0].to_f - vertical_front_left_reveal_mm - vertical_front_right_reveal_mm, 1.0].max
    else
      0.0
    end
    definition.set_attribute(DICT, 'gola_vertical_front_target_width_mm', auto_target.round(3))
    definition.set_attribute(DICT, 'gola_vertical_recess_applied', vertical_appliance_recess)
    definition.set_attribute(DICT, 'gola_vertical_recess_rule', vertical_appliance_recess ? 'SIDE_FRONT_SHORTEN + PROFILE_DEPTH_INSET' : 'V5.6.71_STANDARD')
    definition.set_attribute(DICT, 'gola_technical_json', JSON.generate(GOLA_TECH))
    definition.set_attribute(DICT, 'panel_thickness_geometry_engine', 'ROLE_ANCHORED_GOLA_V561')
    definition.set_attribute(DICT, 'part_overrides_json', overrides['part_overrides_json'].to_s.empty? ? JSON.generate(part_overrides) : overrides['part_overrides_json'].to_s)
    base_count = payload['p'].count { |p| p['r'].to_s != 'GolaProfile' }
    gola_count = gola_enabled ? payload['p'].count { |p| p['r'].to_s == 'GolaProfile' && p['c'].to_s.end_with?('-WEB') } : 0
    definition.set_attribute(DICT, 'part_count', base_count + gola_count + industrial_accessory_count(overrides, dims[0]))
    definition
  end


  def build_gola_definition_drawer_editor_v573(payload, dims, overrides = {})
    master_kind = reference_master_family(payload, dims, overrides)
    return build_reference_master_definition(master_kind, payload, dims, overrides) if master_kind
    model = Sketchup.active_model
    definition = model.definitions.add(unique_definition_name("#{payload['c']} — #{payload['n']}"))
    bw = payload['w'].to_f
    bh = payload['h'].to_f
    bd = payload['dp'].to_f
    sx = dims[0] / [bw,1].max
    sy = dims[2] / [bd,1].max
    sz = dims[1] / [bh,1].max
    part_overrides = part_override_map_from_request(overrides)
    panel_thickness = overrides['panel_thickness_mm'].to_f
    body_base_thickness = gola_payload_body_thickness(payload)
    gola_enabled = overrides.key?('gola_enabled') ? bool_value(overrides['gola_enabled'], true) : true
    gola_meta = payload['gola'] || {}
    gola_orientation = overrides['gola_orientation'].to_s.strip
    gola_orientation = gola_meta['orientation'].to_s if gola_orientation.empty?
    base_placement = gola_meta['placement'].to_s
    base_side = base_placement.downcase.include?('majtas') ? 'left' : 'right'
    desired_side = overrides['gola_side'].to_s.downcase
    desired_side = base_side if desired_side.empty? || desired_side == 'auto'
    drawer_gola_bundle = (gola_enabled && gola_orientation.to_s.downcase.start_with?('horizontal')) ? drawer_gola_layout_bundle(payload, dims, overrides) : nil
    drawer_gola_custom = drawer_gola_bundle && drawer_gola_bundle['layout'].is_a?(Hash)
    horizontal_notches = gola_enabled ? gola_horizontal_notches(payload, dims, overrides) : []
    horizontal_front_layout = (gola_enabled && gola_orientation.to_s.downcase.start_with?('horizontal')) ? gola_horizontal_front_layout(payload, dims, overrides, horizontal_notches) : {}
    appliance_external_gola = gola_enabled && gola_orientation.to_s.downcase.start_with?('vertical') && appliance_vertical_gola_payload?(payload)
    no_gola_front_layout = gola_enabled ? {} : gola_disabled_front_layout(payload, dims)
    mount_mode = gola_mount_mode(payload, gola_orientation)
    # In refrigerator/tall-fridge units the vertical GOLA is OUTSIDE the carcass side,
    # not inside the refrigerator opening. We calculate the original profile zone once
    # and translate the complete extrusion to the exterior of the selected side.
    base_vertical_gola_min_y = if appliance_external_gola
      ys = payload['p'].select { |gp| gp['r'].to_s == 'GolaProfile' }.map { |gp| (gp.dig('t',1) || 0).to_f * sx }
      ys.empty? ? 0.0 : ys.min
    else
      0.0
    end
    web_z = {}
    payload['p'].each do |gp|
      next unless gp['r'].to_s == 'GolaProfile' && gp['c'].to_s.end_with?('-WEB')
      prefix = gp['c'].to_s.sub(/-WEB$/, '')
      web_z[prefix] = (gp.dig('t',2) || 0).to_f * sz
    end
    # v5.6.44: appliance cabinets use the STANDARD source geometry/anchors directly.
    # This is the same dimensional engine as the non-GOLA cabinet; only the GOLA front
    # width/profile treatment remains specific to the handleless variant.
    gola_source_geometry_plan = gola_oven_or_microwave_payload?(payload) ? gola_appliance_source_geometry_plan(payload, dims) : {}
    gola_column_plan = gola_source_geometry_plan
    gola_column_delta_h = dims[1].to_f - bh

    # GOLA is represented as one nested SketchUp component per cabinet, exactly as it
    # is handled in production: one aluminium profile assembly mounted into the carcass.
    # The internal solids only describe the extrusion lips/web for visualization; users
    # select/move the GOLA assembly as one component, not as separate cabinet panels.
    gola_assembly_group = nil
    if gola_enabled
      gola_assembly_group = definition.entities.add_group
      gola_assembly_group.name = 'GOLA — Profil komplet'
      gola_assembly_group.set_attribute(PART_DICT, 'role', 'GolaAssembly')
      gola_assembly_group.set_attribute(PART_DICT, 'code', "#{payload['c']}-GOLA-ASSEMBLY")
      gola_assembly_group.set_attribute(PART_DICT, 'name', 'GOLA — Profil komplet')
    end

    payload['p'].each_with_index do |part, idx|
      o = (part['o'] || [0,0,0]).map(&:to_f)
      s = (part['s'] || [1,1,1]).map(&:to_f)
      t = (part['t'] || [0,0,0]).map(&:to_f)
      angle = part['a'].to_f
      role = part['r'].to_s
      part_code = part['c'].to_s
      next if role == 'GolaProfile' && !gola_enabled
      # Real GOLA profiles: ignore the old synthetic WEB/LIP box geometry.
      # A single WEB record identifies one extrusion; the section itself is built
      # here from the selected technical profile and remains one nested component.
      if role == 'GolaProfile'
        # Dedicated drawer-GOLA editor owns the full profile/notch plan. Skip every
        # template WEB here; the selected upper/central profiles are generated once
        # after the structural/front pass, so disabling a middle GOLA is absolute.
        next if drawer_gola_custom
        next unless part_code.end_with?('-WEB')
        finish = overrides['profile_finish'].to_s.strip
        finish = gola_meta['finish'].to_s if finish.empty?
        rgb = part['m'] || [170,174,178]
        hex = '#%02X%02X%02X' % rgb.map(&:to_i)
        mat = finish_material_for(payload, overrides, definition)
        if gola_orientation.to_s.downcase.start_with?('horizontal')
          kind = gola_profile_kind(part)
          spec_key = resolved_gola_spec_key(kind, overrides, payload)
          spec = GOLA_TECH[spec_key] || GOLA_TECH[kind]
          zone = horizontal_notches.find { |n| n['kind']==kind && ((n['z0'].to_f - (part.dig('t',2)||0).to_f*sz).abs < 100.0 || kind=='upper') }
          y0 = (part.dig('t',1)||0).to_f * sx
          length = (part.dig('s',1)||dims[0]).to_f * sx
          zbase = zone ? zone['profile_z0'].to_f : (part.dig('t',2)||0).to_f*sz
          if kind == 'central'
            add_gola_central_profile(gola_assembly_group.entities,y0,length,zbase,mat,spec)
          else
            add_gola_upper_profile(gola_assembly_group.entities,y0,length,zbase,mat,spec)
          end
        else
          spec_key = resolved_gola_spec_key('vertical', overrides, payload)
          spec = GOLA_TECH[spec_key] || GOLA_TECH['vertical_side_18']
          base_profile_len = (part.dig('s',2)||dims[1]).to_f
          base_profile_z = (part.dig('t',2)||0).to_f
          if !gola_column_plan.empty?
            # Profili vertikal ndjek envelope-in e kolonës: ruan offset-in poshtë dhe
            # merr vetëm delta-H, pa shumëzuar gjithë pozicionin me raportin H.
            length = [base_profile_len + gola_column_delta_h, 1.0].max
            zbase = base_profile_z
          else
            length = base_profile_len * sz
            zbase = base_profile_z * sz
          end
          # v5.6.72: direct profile geometry uses canonical X=width / Y=depth.
          # The older code placed cabinet width on Y, which could shift the GOLA beside
          # the cabinet in the depth axis. Align it to the selected side at the front.
          xbase = desired_side == 'left' ? 0.0 : dims[0].to_f
          ybase = 0.0
          add_gola_vertical_profile(gola_assembly_group.entities,xbase,ybase,zbase,length,mat,desired_side,spec)
          gola_assembly_group.set_attribute(PART_DICT,'gola_side',desired_side) rescue nil
          gola_assembly_group.set_attribute(PART_DICT,'gola_overall_width_mm',(spec['overall_width_mm']||48.3).to_f) rescue nil
          gola_assembly_group.set_attribute(PART_DICT,'gola_channel_mm',(spec['projection_mm']||30.0).to_f) rescue nil
          gola_assembly_group.set_attribute(PART_DICT,'gola_application',appliance_vertical_gola_payload?(payload) ? 'FRIDGE_OVEN_MICROWAVE_SIDE' : 'VERTICAL_SIDE') rescue nil
        end
        next
      else
        s2 = [s[0]*sy, s[1]*sx, s[2]*sz]
        t2 = [t[0]*sy, t[1]*sx, t[2]*sz]
        if !gola_source_geometry_plan.empty?
          # v5.6.44 — exact parity: use the transformed STANDARD source box.
          # No proportional H scaling and no second guessed oven/microwave rule.
          s2, t2 = apply_gola_appliance_source_geometry!(part, s2, t2, gola_source_geometry_plan)
        elsif refrigerator_gola_payload?(payload)
          # Fallback për payload frigoriferi të vjetër që s'ka source metadata të plotë.
          s2, t2 = apply_fridge_gola_height_rule!(payload, part, s2, t2, dims)
        end

        # v5.6.43 — MICRO-ONLY FULL DEPTH SUPPORTS.
        # Modelet historike MW kishin ndarjet sipër/poshtë mikrovalës 300 mm thellësi.
        # Në GOLA ato duhet të jenë panele reale të korpusit: thellësi e plotë sa D.
        if gola_microwave_only_payload?(payload) && %w[ApplianceSupportBottom ApplianceSupportTop].include?(role)
          s2, t2 = apply_gola_microwave_full_depth_rule!(part, s2, t2, dims)
        end
      end

      # Keep all structural parts clear of a horizontal GOLA notch. This is important
      # for the front stretcher/top rail: the carcass is actually cut/set back so the
      # aluminium extrusion can sit inside the cabinet envelope without overlapping wood.
      if !horizontal_notches.empty? && role != 'GolaProfile' && !%w[SideLeft SideRight Front Back].include?(role) && angle.abs < 0.001
        part_z0 = t2[2].to_f
        part_z1 = part_z0 + s2[2].to_f
        required_setback = horizontal_notches.select { |n| part_z1 > n['z0'].to_f && part_z0 < n['z1'].to_f }.map { |n| n['depth'].to_f }.max.to_f
        if required_setback > 0.0 && t2[0].to_f < required_setback && (t2[0].to_f + s2[0].to_f) > required_setback
          delta = required_setback - t2[0].to_f
          t2[0] = required_setback
          s2[0] = [s2[0].to_f - delta, 1.0].max
        end
      end

      if !gola_enabled && role == 'Front'
        adj = no_gola_front_layout[part_code] || {}
        if adj['z']
          t2[2] = adj['z'].to_f
          s2[2] = adj['height'].to_f
        end
        if adj['y']
          t2[1] = adj['y'].to_f
          s2[1] = adj['width'].to_f
        end
      end

      if gola_enabled && role == 'Front' && gola_orientation.to_s.downcase.start_with?('horizontal')
        # Do not blindly make every front longer. Place each row around the
        # actual GOLA centre so the C-profile sits BEHIND the two fronts with
        # 15 mm overlap on each side and a 30 mm visible finger opening.
        layout = horizontal_front_layout[part_code]
        if layout
          t2[2] = layout['z'].to_f
          s2[2] = [layout['height'].to_f, 1.0].max
        end
      end

      if gola_orientation.to_s.downcase.start_with?('vertical')
        if appliance_external_gola
          if role == 'GolaProfile'
            # Move the WHOLE vertical GOLA extrusion outside the refrigerator carcass.
            # Right: profile starts at cabinet width. Left: mirrored outside at negative Y.
            t2[1] += dims[0].to_f - base_vertical_gola_min_y
            t2[1] = dims[0].to_f - (t2[1].to_f + s2[1].to_f) if desired_side == 'left'
          elsif role == 'Front'
            # Side-GOLA opening is a real production reserve, not an overlay.  Keep the
            # opposite 2 mm reveal and reserve the technical 48.3 mm envelope on the
            # selected side so fridge/oven/microwave fronts do not collide with the grip.
            spec_key = resolved_gola_spec_key('vertical', overrides, payload)
            vsp = GOLA_TECH[spec_key] || GOLA_TECH['vertical_side_18']
            reserve = (vsp['overall_width_mm'] || 48.3).to_f
            if desired_side == 'left'
              t2[1] = reserve
              s2[1] = [dims[0].to_f - reserve - 2.0, 1.0].max
            else
              t2[1] = 2.0
              s2[1] = [dims[0].to_f - reserve - 2.0, 1.0].max
            end
          end
        elsif %w[left right].include?(desired_side) && desired_side != base_side && (role == 'GolaProfile' || role == 'Front')
          t2[1] = dims[0].to_f - (t2[1].to_f + s2[1].to_f)
        end
      end
      # v5.6.3: rebuild EVERY structural GOLA panel from its role/anchors.
      # This runs before notched-side creation, so changing 18 -> 16/19/22 mm
      # also moves dependent bottoms/tops/stretchers/shelves without touching
      # GOLA aluminium, fronts, HDF backs, glass or hardware.
      if panel_thickness > 0 && body_panel_role_for_thickness?(role)
        if gola_source_geometry_plan.is_a?(Hash) && gola_source_geometry_plan.key?(part_code)
          # Appliance GOLA must behave IDENTICALLY to its STANDARD source. The old
          # GOLA thickness engine used old_min*H/base_H for supports and re-broke the
          # oven/microwave openings after the source-anchor pass.
          s2, t2 = adjust_gola_source_anchored_box_for_thickness(
            part, s2, t2, dims, panel_thickness, body_base_thickness
          )
        else
          s2, t2 = adjust_gola_structural_box_for_thickness(
            part, s2, t2, dims, [bw,bh,bd], panel_thickness, body_base_thickness
          )
        end
      end

      local = [
        [o[0],o[1],o[2]], [o[0]+s2[0],o[1],o[2]], [o[0]+s2[0],o[1]+s2[1],o[2]], [o[0],o[1]+s2[1],o[2]],
        [o[0],o[1],o[2]+s2[2]],[o[0]+s2[0],o[1],o[2]+s2[2]],[o[0]+s2[0],o[1]+s2[1],o[2]+s2[2]],[o[0],o[1]+s2[1],o[2]+s2[2]]
      ]
      rad = angle * Math::PI / 180.0
      ca, sa = Math.cos(rad), Math.sin(rad)
      # GOLA JSON historik: X=thellësi, Y=gjerësi.
      # Gjeometria që futet në SketchUp normalizohet këtu: X=gjerësi, Y=thellësi.
      vertices = local.map do |x,y,z|
        xr = x*ca - y*sa + t2[0]
        yr = x*sa + y*ca + t2[1]
        [yr, xr, z + t2[2]]
      end
      rgb = part['m'] || [210,210,210]
      hex = '#%02X%02X%02X' % rgb.map(&:to_i)
      part_code = part['c'].to_s
      override = (part_overrides[part_code] || {}).dup
      base_sorted = s2.map(&:to_f).sort.reverse
      if panel_thickness > 0 && body_panel_role_for_thickness?(role)
        # Geometry was already rebuilt in historical GOLA coordinates above.
        # Read final cut sizes from the canonical vertices; never scale the cabinet.
        base_sorted = cut_dims_from_vertices(vertices)
        override['thickness'] = panel_thickness
      end
      effective = apply_part_values({
        'length'=>base_sorted[0], 'width'=>base_sorted[1], 'thickness'=>base_sorted[2],
        'material'=>'', 'decor'=>'', 'grain'=>'', 'edge'=>{}, 'notes'=>part['notes'].to_s
      }, override)

      # Edhe korpuset GOLA ndjekin të njëjtin standard industrial si korpuset normale:
      # trup = iverpllak/melamin, front = MDF, shpinë = HDF dhe vizualisht të bardha.
      # Profili GOLA, xhami dhe hardware ruajnë materialin/finišin teknik të tyre.
      gola_white_panel = !%w[GlassPane GlassFrameStile GlassFrameRail GolaProfile GolaAssembly ApplianceVolume].include?(role) && !role.start_with?('Hardware')
      if gola_white_panel && effective['visual_material'].to_s.strip.empty? && effective['visual_color'].to_s.strip.empty?
        hex = INDUSTRIAL_DEFAULTS['white_hex']
      end
      unless override.is_a?(Hash) && !override['material'].to_s.strip.empty?
        if role == 'Back'
          effective['material'] = INDUSTRIAL_DEFAULTS['back_material']
          effective['decor'] = 'Bardhë' if effective['decor'].to_s.empty?
        elsif %w[GlassFrameStile GlassFrameRail].include?(role)
          effective['material'] = 'Profil alumini'
          effective['decor'] = 'E zezë mat'
          hex = '#151515'
        elsif FRONT_ROLES.include?(role) && role != 'GlassPane'
          effective['material'] = INDUSTRIAL_DEFAULTS['front_material']
          effective['decor'] = 'Bardhë' if effective['decor'].to_s.empty?
        elsif gola_white_panel
          effective['material'] = INDUSTRIAL_DEFAULTS['body_material']
          effective['decor'] = 'Bardhë' if effective['decor'].to_s.empty?
        end
      end
      if role == 'GolaProfile'
        finish = overrides['profile_finish'].to_s.strip
        finish = payload.dig('gola', 'finish').to_s if finish.empty?
        mat = material_for(model, "GOLA_PROFILE_#{finish.empty? ? idx : finish}", hex)
      else
        visual_hex = effective['visual_color'].to_s
        hex = visual_hex if visual_hex.match?(/^#[0-9A-Fa-f]{6}$/)
        visual_name = effective['visual_material'].to_s.strip
        if !visual_name.empty?
          mat = existing_or_aj_material(model, visual_name, visual_name, hex, role == 'GlassPane' ? 0.45 : nil)
        elsif !effective['material'].to_s.empty?
          mat = material_for(model, "PART_#{effective['material']}_#{effective['decor']}", hex, role == 'GlassPane' ? 0.45 : nil)
        elsif !overrides['material'].to_s.strip.empty? && role != 'GlassPane'
          mat = material_for(model, "BODY_#{overrides['material']}_#{overrides['decor']}", '#D7D7D7')
        else
          mat = material_for(model, "GOLA_#{role}_#{idx}", hex, role == 'GlassPane' ? 0.45 : nil)
        end
      end
      if role == 'GolaProfile'
        # Raw extrusion geometry is fused inside one nested GOLA component; there are
        # no individually selectable WEB/LIP groups in the cabinet hierarchy.
        add_poly_box_raw(gola_assembly_group.entities, vertices, mat)
      else
        attrs = {
          'code'=>part_code,'name'=>part['n'],'role'=>role,'notes'=>effective['notes'],
          'cut_length_mm'=>effective['length'],'cut_width_mm'=>effective['width'],'cut_thickness_mm'=>effective['thickness'],
          'material'=>effective['material'],'decor'=>effective['decor'],'edge_json'=>JSON.generate(effective['edge'] || {}),'grain'=>effective['grain']
        }
        group = if !horizontal_notches.empty? && %w[SideLeft SideRight].include?(role) && angle.abs < 0.001
                  g = add_notched_side_panel(definition.entities, t2, s2, horizontal_notches, mat, attrs.merge('cnc_operation'=>'Prerje GOLA në anësore'))
                  canonicalize_legacy_group_xy!(g)
                else
                  add_poly_box(definition.entities, vertices, mat, attrs)
                end
        if role == 'Front' && drawer_gola_custom && horizontal_front_layout[part_code].is_a?(Hash)
          fcfg = horizontal_front_layout[part_code]
          group.set_attribute(PART_DICT, 'front_function', fcfg['front_type'].to_s.upcase) rescue nil
          group.set_attribute(PART_DICT, 'drawer_gola_above', bool_value(fcfg['gola_above'], false)) rescue nil
          group.set_attribute(PART_DICT, 'drawer_gola_auto_height', bool_value(fcfg['auto_height'], false)) rescue nil
        end
        if override.is_a?(Hash) && %w[length width thickness].any? { |k| override[k].to_f > 0 }
          scale_group_to_cut_dimensions(group, base_sorted, [effective['length'],effective['width'],effective['thickness']])
        end
      end
    end

    # v5.6.74 — rebuild ONLY the profiles selected in the dedicated editor. The same
    # horizontal_notches array already machined the two carcass sides, keeping geometry,
    # Cut List and the visible aluminium stack synchronized.
    if drawer_gola_custom && gola_assembly_group && gola_assembly_group.valid?
      finish_mat = finish_material_for(payload, overrides, definition)
      y0 = 2.0
      length = [dims[0].to_f - 4.0, 1.0].max
      horizontal_notches.each do |zone|
        kind = zone['kind'].to_s
        spec = GOLA_TECH[zone['spec_key'].to_s] || GOLA_TECH[kind] || (kind == 'upper' ? GOLA_TECH['upper_clean'] : GOLA_TECH['central_clean'])
        if kind == 'upper'
          add_gola_upper_profile(gola_assembly_group.entities, y0, length, zone['profile_z0'].to_f, finish_mat, spec)
        else
          add_gola_central_profile(gola_assembly_group.entities, y0, length, zone['profile_z0'].to_f, finish_mat, spec)
        end
      end
    end

    if gola_assembly_group && gola_assembly_group.valid? && gola_assembly_group.entities.length > 0
      begin
        # Profili është ndërtuar në koordinatat historike të bibliotekës; ktheje
        # komplet assembly-n në boshtin standard X=gjerësi / Y=thellësi.
        canonicalize_legacy_group_xy!(gola_assembly_group)
        gola_component = gola_assembly_group.to_component
        gola_component.name = "GOLA #{gola_meta['profile_system'] || 'GOLA-E'} — #{gola_meta['orientation']}"
        # Krahaso drejtimin real me masterin .SKP të përdoruesit dhe korrigjo
        # automatikisht vetëm nëse profili është pasqyruar mbrapsht.
        align_generated_gola_to_reference!(definition, gola_component)
        gola_component.set_attribute(PART_DICT, 'role', 'GolaAssembly')
        gola_component.set_attribute(PART_DICT, 'code', "#{payload['c']}-GOLA-ASSEMBLY")
        gola_component.set_attribute(PART_DICT, 'profile_system', gola_meta['profile_system'] || 'GOLA-E')
        gola_component.set_attribute(PART_DICT, 'orientation', gola_meta['orientation'].to_s)
        gola_component.set_attribute(PART_DICT, 'placement', (gola_orientation.to_s.downcase.start_with?('vertical') ? (appliance_external_gola ? (desired_side == 'left' ? 'Jashtë frigoriferit — majtas' : 'Jashtë frigoriferit — djathtas') : (desired_side == 'left' ? 'Anësor majtas' : 'Anësor djathtas')) : 'Brenda notch-it të korpusit'))
        gola_component.set_attribute(PART_DICT, 'mount_mode', mount_mode)
        gola_component.definition.name = unique_definition_name("AJ GOLA — #{payload['c']}")
        gola_component.definition.set_attribute(PART_DICT, 'is_gola_component', true)
        gola_component.definition.set_attribute(PART_DICT, 'profile_family', selected_gola_profile_system(overrides, payload))
        gola_component.definition.set_attribute(PART_DICT, 'front_plane_y_mm', 0.0)
        gola_component.definition.set_attribute(PART_DICT, 'depth_direction', 'KAH_FRONTI_NEGATIVE_Y')
        gola_component.definition.set_attribute(PART_DICT, 'axis_standard', 'X=GJERESI;Y=THELLESI;Z=LARTESI')
        technical_profiles = if gola_orientation.to_s.downcase.start_with?('horizontal')
          horizontal_notches.map { |n| {'manufacturer'=>n['manufacturer'],'code'=>n['code'],'kind'=>n['kind'],'machining_height_mm'=>(n['z1'].to_f-n['z0'].to_f).round(3),'machining_depth_mm'=>n['depth'].to_f,'radius_mm'=>n['radius'].to_f} }
        else
          sk = resolved_gola_spec_key('vertical', overrides, payload)
          sp = GOLA_TECH[sk] || {}
          [{'manufacturer'=>sp['manufacturer'],'code'=>sp['code'],'kind'=>'vertical','projection_mm'=>sp['projection_mm'],'stock_lengths_mm'=>sp['stock_lengths_mm']}]
        end
        gola_component.definition.set_attribute(PART_DICT, 'technical_profiles_json', JSON.generate(technical_profiles))
        gola_component.definition.set_attribute(PART_DICT, 'finish', (overrides['profile_finish'].to_s.strip.empty? ? gola_meta['finish'].to_s : overrides['profile_finish'].to_s))
        finish_code = overrides['profile_finish_code'].to_s.strip.upcase
        finish_code = gola_meta['finish_code'].to_s.strip.upcase if finish_code.empty?
        if finish_code == 'FRONT'
          fm = front_material_in_definition(definition)
          apply_material_recursive(gola_component, fm) if fm
        end
        # The extrusion is built from connected thin-wall segments. Softening the
        # internal segment edges keeps the SketchUp component visually clean while
        # preserving the technical silhouette and all manufacturing metadata.
        gola_component.definition.entities.grep(Sketchup::Edge).each do |edge|
          next unless edge.faces.length == 2
          edge.soft = true
          edge.smooth = true
        rescue
          nil
        end
      rescue => e
        # v5.6.74 — after Group#to_component the original Group reference is invalid.
        # Never touch that deleted Group in rescue; doing so caused the exact
        # "reference to deleted Group" error when Library Studio inserted GOLA units.
        begin
          gola_assembly_group.name = 'GOLA — Profil komplet' if gola_assembly_group && gola_assembly_group.valid?
        rescue
          nil
        end
        puts("AJ Cabinet GOLA assembly warning: #{e.message}")
      end
    else
      gola_assembly_group.erase! if gola_assembly_group && gola_assembly_group.valid?
    end

    normalized = {
      'code'=>payload['c'],'name'=>payload['n'],'category'=>payload['cat'],'cabinet_type'=>payload['type'],
      'spec'=>{'material'=>overrides['material'].to_s,'decor'=>overrides['decor'].to_s}, 'parts'=>[],
      'gola'=>gola_meta
    }
    apply_dynamic_shelves(definition, dims, overrides)
    # v5.6.37: GOLA and standard cabinets share the same hidden technical appliance
    # zones, so Column/Hardware/production editors read the same semantic model.
    ensure_column_appliance_placeholders!(definition, dims, payload)
    apply_fridge_front_stack_adjustment(definition, dims, overrides, part_overrides, payload) if refrigerator_gola_payload?(payload)
    apply_column_stack_adjustment(definition, dims, overrides, part_overrides, payload)
    apply_front_editor_geometry!(definition, part_overrides)
    append_drawer_box_panels(definition, dims, overrides)
    configure_back_panel_mount!(definition, dims, overrides)
    append_industrial_accessories(definition, normalized, dims, overrides)
    append_hardware_systems(definition, normalized, dims, overrides)
    apply_root_attributes(definition, normalized, dims, 'gola', overrides)
    if bool_value(overrides['component_editor_native_gola'], false)
      definition.set_attribute(DICT, 'component_editor_column_snapshot_engine', overrides['component_editor_column_snapshot_engine'].to_s)
      definition.set_attribute(DICT, 'component_editor_column_state_locked', bool_value(overrides['column_adjustment_active'], false))
    end
    definition.set_attribute(DICT, 'source_code', payload['source_code'].to_s)
    definition.set_attribute(DICT, 'gola_column_height_engine', 'STANDARD_SOURCE_GEOMETRY_PARITY_V5644') unless gola_source_geometry_plan.empty?
    definition.set_attribute(DICT, 'profile_finish', (overrides['profile_finish'].to_s.strip.empty? ? gola_meta['finish'].to_s : overrides['profile_finish'].to_s))
    definition.set_attribute(DICT, 'profile_finish_code', (overrides['profile_finish_code'].to_s.strip.empty? ? gola_meta['finish_code'].to_s : overrides['profile_finish_code'].to_s))
    definition.set_attribute(DICT, 'gola_orientation', (overrides['gola_orientation'].to_s.strip.empty? ? gola_meta['orientation'].to_s : overrides['gola_orientation'].to_s))
    resolved_placement = if !gola_enabled
      'Pa GOLA — korpusi/frontet u rikthyen pa notch'
    elsif gola_orientation.to_s.downcase.start_with?('vertical')
      appliance_external_gola ? (desired_side == 'left' ? 'Jashtë frigoriferit — majtas' : 'Jashtë frigoriferit — djathtas') : (desired_side == 'left' ? 'Anësor majtas' : 'Anësor djathtas')
    else
      'Brenda notch-it të korpusit'
    end
    definition.set_attribute(DICT, 'gola_placement', resolved_placement)
    definition.set_attribute(DICT, 'gola_mount_mode', gola_enabled ? mount_mode : 'DISABLED')
    definition.set_attribute(DICT, 'gola_side', desired_side)
    definition.set_attribute(DICT, 'gola_enabled', gola_enabled)
    definition.set_attribute(DICT, 'gola_profile_system', selected_gola_profile_system(overrides, payload))
    if drawer_gola_custom
      definition.set_attribute(DICT, 'drawer_gola_editor_json', JSON.generate(drawer_gola_bundle['config'].merge('rows'=>drawer_gola_bundle['rows'])))
      definition.set_attribute(DICT, 'gola_upper_gap_mm', drawer_gola_bundle['upper_visible_gap_mm'].to_f)
      definition.set_attribute(DICT, 'gola_central_gap_mm', drawer_gola_bundle['central_visible_gap_mm'].to_f)
      definition.set_attribute(DICT, 'gola_central_front_overlap_mm', [(GOLA_TECH['central_clean']['section_height_mm'].to_f - drawer_gola_bundle['central_visible_gap_mm'].to_f)/2.0,0.0].max)
      definition.set_attribute(DICT, 'gola_profile_position_rule', 'GOLA Drawer Editor: profile vetëm ku GOLA sipër=ON; front gap i zakonshëm ku OFF')
    else
      definition.set_attribute(DICT, 'gola_upper_gap_mm', 30.0)
      definition.set_attribute(DICT, 'gola_central_gap_mm', 30.0)
      definition.set_attribute(DICT, 'gola_central_front_overlap_mm', 15.0)
      definition.set_attribute(DICT, 'gola_profile_position_rule', 'Upper nën tavan; Central i centruar mes fronteve; 15/30/15')
    end
    definition.set_attribute(DICT, 'gola_vertical_spacer_mm', (overrides['gola_vertical_spacer_mm'].to_f > 0 ? overrides['gola_vertical_spacer_mm'].to_f : (gola_meta['vertical_spacer_zone_mm'] || 30.0)))
    definition.set_attribute(DICT, 'gola_technical_json', JSON.generate(GOLA_TECH))
    definition.set_attribute(DICT, 'panel_thickness_geometry_engine', 'ROLE_ANCHORED_GOLA_V561')
    definition.set_attribute(DICT, 'part_overrides_json', overrides['part_overrides_json'].to_s.empty? ? JSON.generate(part_overrides) : overrides['part_overrides_json'].to_s)
    base_count = payload['p'].count { |p| p['r'].to_s != 'GolaProfile' }
    gola_count = if !gola_enabled
      0
    elsif drawer_gola_custom
      horizontal_notches.length
    else
      payload['p'].count { |p| p['r'].to_s == 'GolaProfile' && p['c'].to_s.end_with?('-WEB') }
    end
    definition.set_attribute(DICT, 'part_count', base_count + gola_count + industrial_accessory_count(overrides, dims[0]))
    definition
  end

  def apply_root_attributes(definition, payload, dims, source, overrides)
    spec = payload['spec'] || {}
    system_value = overrides['system'].to_s.strip
    series_value = overrides['series'].to_s.strip
    system_value = spec['system'].to_s.strip if system_value.empty?
    series_value = spec['series'].to_s.strip if series_value.empty?
    handle_cfg = handle_config_from_request(overrides, spec, source)
    attrs = {
      'aj_component'=>true,'plugin_version'=>EXTENSION_VERSION,'source'=>source,'code'=>payload['code'] || payload['c'],
      'name'=>payload['name'] || payload['n'],'category'=>payload['category'] || payload['cat'],'cabinet_type'=>payload['cabinet_type'] || payload['type'],
      'width_mm'=>dims[0].round(3),'height_mm'=>dims[1].round(3),'depth_mm'=>dims[2].round(3),
      'panel_thickness_mm'=>(overrides['panel_thickness_mm'].to_f > 0 ? overrides['panel_thickness_mm'].to_f : INDUSTRIAL_DEFAULTS['body_thickness_mm']),
      'back_mount_mode'=>back_mount_mode_value(overrides, definition),
      'back_groove_depth_mm'=>(back_mount_mode_value(overrides, definition) == 'groove' ? back_groove_depth_value(overrides, definition) : 0.0),
      'back_inset_mm'=>(back_mount_mode_value(overrides, definition) == 'groove' ? back_inset_value(overrides, definition) : 0.0),
      'back_calculated_width_mm'=>overrides['back_calculated_width_mm'].to_f,
      'back_calculated_height_mm'=>overrides['back_calculated_height_mm'].to_f,
      'material'=>overrides['material'].to_s.empty? ? INDUSTRIAL_DEFAULTS['body_material'] : overrides['material'].to_s,
      'decor'=>overrides['decor'].to_s.empty? ? 'Bardhë' : overrides['decor'].to_s,
      'system'=>system_value,
      'series'=>series_value,
      'handle_enabled'=>handle_cfg['enabled'],
      'handle_model_code'=>handle_cfg['model_code'],
      'handle_finish_code'=>handle_cfg['finish_code'],
      'handle_position'=>handle_cfg['position'],
      'handle_side'=>handle_cfg['side'],
      'handle_offset_mm'=>handle_cfg['offset_mm'],
      'handle_top_offset_mm'=>handle_cfg['top_offset_mm'],
      'handle_side_offset_mm'=>handle_cfg['side_offset_mm'],
      'handle_custom_length_mm'=>handle_cfg['custom_length_mm'],
      'handle_rotation_deg'=>handle_cfg['rotation_deg'].to_i,
      'profile_finish'=>overrides['profile_finish'].to_s,
      'profile_finish_code'=>overrides['profile_finish_code'].to_s,
      'gola_orientation'=>overrides['gola_orientation'].to_s,
      'gola_placement'=>overrides['gola_placement'].to_s,
      'gola_profile_system'=>overrides['gola_profile_system'].to_s,
      'gola_upper_gap_mm'=>overrides['gola_upper_gap_mm'].to_f,
      'gola_central_gap_mm'=>overrides['gola_central_gap_mm'].to_f,
      'gola_vertical_spacer_mm'=>overrides['gola_vertical_spacer_mm'].to_f,
      'gola_side'=>overrides['gola_side'].to_s,
      'gola_enabled'=>source == 'gola' ? bool_value(overrides.key?('gola_enabled') ? overrides['gola_enabled'] : true, true) : false,
      'gola_front_extension_mm'=>(source == 'gola' ? (overrides['gola_front_extension_mm'].to_f > 0 ? overrides['gola_front_extension_mm'].to_f : 15.0) : overrides['gola_front_extension_mm'].to_f),
      'gola_vertical_side_recess_enabled'=>bool_value(overrides['gola_vertical_side_recess_enabled'], false),
      'gola_side_front_recess_mm'=>(overrides['gola_side_front_recess_mm'].to_f > 0 ? overrides['gola_side_front_recess_mm'].to_f : 18.0),
      'gola_vertical_profile_inset_mm'=>(overrides['gola_vertical_profile_inset_mm'].to_f > 0 ? overrides['gola_vertical_profile_inset_mm'].to_f : 18.0),
      'gola_vertical_profile_width_mm'=>[overrides['gola_vertical_profile_width_mm'].to_f,0.0].max,
      'gola_vertical_lateral_inset_mm'=>[overrides['gola_vertical_lateral_inset_mm'].to_f,0.0].max,
      'gola_vertical_front_auto_width'=>bool_value(overrides['gola_vertical_front_auto_width'], false),
      'gola_vertical_front_left_reveal_mm'=>(overrides['gola_vertical_front_left_reveal_mm'].nil? ? 2.0 : [overrides['gola_vertical_front_left_reveal_mm'].to_f,0.0].max),
      'gola_vertical_front_right_reveal_mm'=>(overrides['gola_vertical_front_right_reveal_mm'].nil? ? 2.0 : [overrides['gola_vertical_front_right_reveal_mm'].to_f,0.0].max),
      'gola_vertical_front_manual_width_mm'=>[overrides['gola_vertical_front_manual_width_mm'].to_f,0.0].max,
      'gola_visual_material'=>overrides['gola_visual_material'].to_s,
      'plinth_visual_material'=>overrides['plinth_visual_material'].to_s,
      'leg_visual_material'=>overrides['leg_visual_material'].to_s,
      'filler_visual_material'=>overrides['filler_visual_material'].to_s,
      'hardware_config_json'=>JSON.generate(resolved_hardware_config(overrides, payload)),
      'leg_height_mm'=>overrides['leg_height_mm'].to_f,
      'leg_count'=>overrides['leg_count'].to_i,
      'plinth_enabled'=>bool_value(overrides['plinth_enabled'], false),
      'plinth_height_mm'=>overrides['plinth_height_mm'].to_f,
      'plinth_setback_mm'=>overrides['plinth_setback_mm'].to_f,
      'plinth_thickness_mm'=>(overrides['plinth_thickness_mm'].to_f > 0 ? overrides['plinth_thickness_mm'].to_f : 18.0),
      'plinth_material'=>(overrides['plinth_material'].to_s.empty? ? INDUSTRIAL_DEFAULTS['plinth_material'] : overrides['plinth_material'].to_s),
      'filler_side'=>overrides['filler_side'].to_s,
      'filler_thickness_mm'=>overrides['filler_thickness_mm'].to_f,
      'filler_depth_mm'=>overrides['filler_depth_mm'].to_f,
      'filler_to_floor'=>!!overrides['filler_to_floor'],
      'filler_material'=>overrides['filler_material'].to_s,
      'filler_decor'=>overrides['filler_decor'].to_s,
      'shelf_count'=>(overrides.key?('shelf_count') ? overrides['shelf_count'].to_i : definition.entities.to_a.count{|e| e.respond_to?(:get_attribute) && e.get_attribute(PART_DICT,'role','').to_s=='Shelf'}),
      'shelf_override_active'=>bool_value(overrides['shelf_override_active'], overrides.key?('shelf_count')),
      'shelf_spec_json'=>overrides['shelf_spec_json'].to_s,
      'column_bottom_section_mm'=>overrides['column_bottom_section_mm'].to_f,
      'column_lower_front_height_mm'=>overrides['column_lower_front_height_mm'].to_f,
      'column_fridge_bottom_front_height_mm'=>overrides['column_fridge_bottom_front_height_mm'].to_f,
      'column_fridge_middle_front_height_mm'=>overrides['column_fridge_middle_front_height_mm'].to_f,
      'column_oven_height_mm'=>overrides['column_oven_height_mm'].to_f,
      'column_microwave_height_mm'=>overrides['column_microwave_height_mm'].to_f,
      'column_top_front_raise_mm'=>[overrides['column_top_front_raise_mm'].to_f,0.0].max,
      'column_lock_total_height'=>bool_value(overrides['column_lock_total_height'], true),
      'column_compensation_mode'=>overrides['column_compensation_mode'].to_s,
      'column_adjustment_active'=>bool_value(overrides['column_adjustment_active'], false),
      'column_adjustment_json'=>overrides['column_adjustment_json'].to_s,
      'role_materials_json'=>overrides['role_materials_json'].to_s.empty? ? JSON.generate({
        'body'=>{'material'=>INDUSTRIAL_DEFAULTS['body_material'],'decor'=>'Bardhë','thickness'=>(overrides['panel_thickness_mm'].to_f > 0 ? overrides['panel_thickness_mm'].to_f : INDUSTRIAL_DEFAULTS['body_thickness_mm'])},
        'front'=>{'material'=>INDUSTRIAL_DEFAULTS['front_material'],'decor'=>'Bardhë','thickness'=>INDUSTRIAL_DEFAULTS['front_thickness_mm']},
        'back'=>{'material'=>INDUSTRIAL_DEFAULTS['back_material'],'decor'=>'Bardhë','thickness'=>INDUSTRIAL_DEFAULTS['back_thickness_mm']},
        'plinth'=>{'material'=>(overrides['plinth_material'].to_s.empty? ? INDUSTRIAL_DEFAULTS['plinth_material'] : overrides['plinth_material'].to_s),'decor'=>'Bardhë','thickness'=>(overrides['plinth_thickness_mm'].to_f>0 ? overrides['plinth_thickness_mm'].to_f : 18.0)},
        'legs'=>{'material'=>'Këmbë teknike','decor'=>'Bardhë','thickness'=>ACCESSORY_PRESETS['leg_diameter_mm']}
      }) : overrides['role_materials_json'].to_s,
      'template_ref'=>payload['code'] || payload['c'],
      'axis_standard'=>'X=GJERESI;Y=THELLESI;Z=LARTESI'
    }
    attrs.each { |k,v| definition.set_attribute(DICT, k, v) }
    begin
      virtual_source = source.to_s == 'gola' ? 'gola' : 'catalog'
      virtual_code = (payload['code'] || payload['c']).to_s
      unless virtual_code.empty?
        definition.set_attribute('ArmendiLibrary', 'source_path', "ajcabinet://#{virtual_source}/#{virtual_code}")
        definition.set_attribute('ArmendiLibrary', 'display_name', (payload['name'] || payload['n']).to_s)
        definition.set_attribute('ArmendiLibrary', 'category', (payload['category'] || payload['cat']).to_s)
        definition.set_attribute('ArmendiLibrary', 'code', virtual_code)
        definition.set_attribute('ArmendiLibrary', 'manufacturer', 'Armend Jetishi Edition')
        definition.set_attribute('ArmendiLibrary', 'smart_collection', 'AJ Cabinet')
        definition.set_attribute('ArmendiLibrary', 'tag_version', 3)
      end
    rescue
      nil
    end
    definition.description = payload['description'].to_s unless payload['description'].to_s.empty?
  end

  class PlacementTool
    def initialize(definition, callback = nil)
      @definition = definition
      @ip = Sketchup::InputPoint.new
      @callback = callback
    end
    def activate
      Sketchup.status_text = 'AJ Cabinet: kliko në workspace për ta vendosur komponentin.'
    end
    def onMouseMove(_flags, x, y, view)
      @ip.pick(view, x, y)
      view.invalidate
    end
    def draw(view)
      @ip.draw(view) if @ip.valid?
    end
    def onLButtonDown(_flags, _x, _y, view)
      return unless @ip.valid?
      model = view.model
      model.start_operation('Vendos AJ Cabinet', true)
      min_z = @definition.bounds.min.z
      point = Geom::Point3d.new(@ip.position.x, @ip.position.y, @ip.position.z - min_z)
      inst = model.active_entities.add_instance(@definition, Geom::Transformation.new(point))
      model.selection.clear
      model.selection.add(inst)
      model.commit_operation
      if @callback
        @callback.arity == 0 ? @callback.call : @callback.call(inst)
      end
      model.select_tool(nil)
      Sketchup.status_text = ''
    end
    def onCancel(_reason, view)
      view.model.select_tool(nil)
      Sketchup.status_text = ''
    end
  end

  def select_cabinet(pid)
    inst = find_instance(pid)
    return unless inst
    model = Sketchup.active_model
    model.selection.clear
    model.selection.add(inst)
    model.active_view.zoom(inst)
  end

  def delete_cabinet(pid)
    inst = find_instance(pid)
    return unless inst
    model = Sketchup.active_model
    model.start_operation('Fshi korpusin AJ Cabinet', true)
    inst.erase!
    reapply_role_texture_materials(new_inst)
    model.commit_operation
    refresh_ui
  end

  def duplicate_cabinet(pid)
    inst = find_instance(pid)
    return unless inst
    model = Sketchup.active_model
    model.start_operation('Dubliko korpusin AJ Cabinet', true)
    offset = Geom::Transformation.translation([100.mm,0,0])
    new_inst = model.active_entities.add_instance(inst.definition, inst.transformation * offset)
    model.selection.clear; model.selection.add(new_inst)
    model.commit_operation
    refresh_ui
  end

  PERSISTED_META_KEYS = %w[material decor system series panel_thickness_mm back_mount_mode back_groove_depth_mm back_inset_mm back_calculated_width_mm back_calculated_height_mm handle_enabled handle_model_code handle_finish_code handle_position handle_side handle_offset_mm handle_top_offset_mm handle_side_offset_mm handle_custom_length_mm handle_rotation_deg profile_finish profile_finish_code gola_orientation gola_placement gola_profile_system gola_upper_gap_mm gola_central_gap_mm gola_vertical_spacer_mm gola_side gola_mount_mode gola_enabled gola_vertical_side_recess_enabled gola_side_front_recess_mm gola_vertical_profile_inset_mm gola_vertical_profile_width_mm gola_vertical_lateral_inset_mm gola_vertical_front_auto_width gola_vertical_front_left_reveal_mm gola_vertical_front_right_reveal_mm gola_vertical_front_manual_width_mm leg_height_mm leg_count plinth_enabled plinth_height_mm plinth_setback_mm plinth_thickness_mm plinth_material filler_side filler_thickness_mm filler_depth_mm filler_to_floor filler_material filler_decor gola_front_extension_mm gola_visual_material plinth_visual_material leg_visual_material filler_visual_material shelf_count shelf_override_active shelf_spec_json column_bottom_section_mm column_lower_front_height_mm column_fridge_bottom_front_height_mm column_fridge_middle_front_height_mm column_oven_height_mm column_microwave_height_mm column_top_front_raise_mm column_lock_total_height column_compensation_mode column_adjustment_active column_adjustment_json door_gap_enabled door_single_gap_mm door_double_gap_mm door_split_side_enabled door_split_side_mm door_split_center_mm door_split_right_mm door_top_gap_mm door_bottom_gap_mm role_texture_materials_json part_overrides_json role_materials_json production_material_mode production_material_machine hardware_config_json drawer_gola_editor_json drawer_standard_editor_json].freeze

  def preserved_definition_overrides(definition)
    PERSISTED_META_KEYS.each_with_object({}) do |key, out|
      value = definition.get_attribute(DICT, key, nil)
      out[key] = value unless value.nil? || value.to_s.empty?
    end
  end

  def merge_preserved_overrides(definition, req)
    preserved = preserved_definition_overrides(definition)
    merged = preserved.merge(req || {})
    # Blank UI fields must not silently erase already-saved system/series metadata.
    PERSISTED_META_KEYS.each do |key|
      if merged[key].to_s.strip.empty? && preserved.key?(key)
        merged[key] = preserved[key]
      end
    end
    merged
  end

  def component_finder_source?(definition)
    definition && definition.get_attribute(DICT, 'source', '').to_s == 'component_finder'
  rescue
    false
  end

  def component_finder_instance_dims_mm(inst)
    bb = inst.definition.bounds
    tr = inst.transformation
    # Component Finder convention: local X=depth, Y=width, Z=height.
    width = (bb.height.to_f * tr.yaxis.length.to_f).to_mm.abs
    depth = (bb.width.to_f * tr.xaxis.length.to_f).to_mm.abs
    height = (bb.depth.to_f * tr.zaxis.length.to_f).to_mm.abs
    [width.round(3), height.round(3), depth.round(3)]
  rescue
    [
      inst.definition.get_attribute(DICT,'width_mm',0).to_f,
      inst.definition.get_attribute(DICT,'height_mm',0).to_f,
      inst.definition.get_attribute(DICT,'depth_mm',0).to_f
    ]
  end

  def component_finder_role_for_entity(entity)
    manual = entity.get_attribute('RK_PART', 'smart_role', '').to_s.downcase rescue ''
    name = if entity.respond_to?(:name) && !entity.name.to_s.empty?
             entity.name.to_s
           elsif entity.is_a?(Sketchup::ComponentInstance)
             entity.definition.name.to_s
           else
             ''
           end
    n = name.downcase
    return 'HardwareFoot' if manual == 'leg' || n =~ /(këmb|kemb|leg|foot|feet|fuss|pied)/
    return 'Hardware' if manual == 'hardware' || n =~ /(mentesh|hinge|dorez|dorëz|handle|mekaniz|slider|runner|rail|lift|blum|hettich|dtc|hafele|vida|screw|fitting)/
    return 'ApplianceVolume' if manual == 'appliance' || n =~ /(frigor|fridge|refriger|furr|oven|mikro|microwave|lavastovil|dishwasher|lavatrice|washing)/
    return 'Plinth' if manual == 'plinth' || n =~ /(sokll|cokll|plinth|kick|toe)/
    return 'Front' if manual == 'door' || n =~ /(der[eë]|door|front|fasad)/
    return 'Drawer' if manual == 'drawer' || n =~ /(sirtar|drawer)/
    return 'Shelf' if manual == 'shelf' || n =~ /(raft|shelf)/
    return 'Back' if manual == 'back' || n =~ /(shpin|back|hdf)/
    if manual == 'side' || n =~ /(ansor|side|faqe)/
      return 'SideLeft' if n =~ /(majtas|left)/
      return 'SideRight' if n =~ /(djathtas|right)/
      return 'Panel'
    end
    return 'Bottom' if n =~ /(fund|bottom|base panel)/
    return 'Top' if n =~ /(tavan|top panel|kapak)/
    return 'Stretcher' if n =~ /(travers|stretcher)/
    return 'Panel' if manual == 'panel' || n =~ /(panel|pllak|board|mdf|iver|ndar[eë]s|divider)/
    'Panel'
  rescue
    'Panel'
  end

  def component_finder_leaf_parts(entities, out = [])
    entities.to_a.each do |entity|
      next unless entity.is_a?(Sketchup::Group) || entity.is_a?(Sketchup::ComponentInstance)
      child_entities = entity.is_a?(Sketchup::Group) ? entity.entities : entity.definition.entities
      nested = child_entities.to_a.select { |e| e.is_a?(Sketchup::Group) || e.is_a?(Sketchup::ComponentInstance) }
      if nested.empty?
        out << entity
      else
        component_finder_leaf_parts(child_entities, out)
      end
    end
    out
  rescue
    out
  end

  def component_finder_entity_sizes_mm(entity)
    bb = entity.is_a?(Sketchup::ComponentInstance) ? entity.definition.bounds : entity.entities.bounds
    tr = entity.transformation
    [
      (bb.width.to_f * tr.xaxis.length.to_f).to_mm.abs,
      (bb.height.to_f * tr.yaxis.length.to_f).to_mm.abs,
      (bb.depth.to_f * tr.zaxis.length.to_f).to_mm.abs
    ]
  rescue
    [0.0, 0.0, 0.0]
  end

  def ensure_component_finder_parts!(inst)
    return [] unless inst && inst.valid? && component_finder_source?(inst.definition)
    parts = component_finder_leaf_parts(inst.definition.entities)
    parts.each_with_index do |entity, index|
      code = entity.get_attribute(PART_DICT, 'code', '').to_s
      code = format('CFP-%04d', index + 1) if code.empty?
      role = entity.get_attribute(PART_DICT, 'role', '').to_s
      role = component_finder_role_for_entity(entity) if role.empty?
      name = if entity.respond_to?(:name) && !entity.name.to_s.empty?
               entity.name.to_s
             elsif entity.is_a?(Sketchup::ComponentInstance)
               entity.definition.name.to_s
             else
               ''
             end
      name = part_name_sq('', role, index + 1) if name.empty?
      sizes = component_finder_entity_sizes_mm(entity).sort.reverse
      entity.set_attribute(PART_DICT, 'code', code)
      entity.set_attribute(PART_DICT, 'role', role)
      entity.set_attribute(PART_DICT, 'name', name)
      existing_source = entity.get_attribute(PART_DICT, 'source', '').to_s
      existing_source = entity.definition.get_attribute(PART_DICT, 'source', '').to_s if existing_source.empty? && entity.is_a?(Sketchup::ComponentInstance)
      entity.set_attribute(PART_DICT, 'source', existing_source.empty? ? 'component_finder' : existing_source)
      entity.set_attribute(PART_DICT, 'cf_original_length_mm', sizes[0].to_f) if entity.get_attribute(PART_DICT, 'cf_original_length_mm', nil).nil?
      entity.set_attribute(PART_DICT, 'cf_original_width_mm', sizes[1].to_f) if entity.get_attribute(PART_DICT, 'cf_original_width_mm', nil).nil?
      entity.set_attribute(PART_DICT, 'cf_original_thickness_mm', sizes[2].to_f) if entity.get_attribute(PART_DICT, 'cf_original_thickness_mm', nil).nil?
      if entity.get_attribute(PART_DICT, 'cf_original_material', nil).nil?
        original_sig = group_material_signature(entity)
        entity.set_attribute(PART_DICT, 'cf_original_material', original_sig['name'].to_s)
      end
    end
    inst.definition.set_attribute(DICT, 'part_count', parts.length)
    parts
  rescue
    []
  end

  def component_finder_parts_for(inst)
    profile = role_material_profile_for_definition(inst.definition)
    overrides = part_overrides_for(inst.definition)
    ensure_component_finder_parts!(inst).map do |entity|
      sizes = component_finder_entity_sizes_mm(entity).sort.reverse
      role = entity.get_attribute(PART_DICT, 'role', 'Panel').to_s
      code = entity.get_attribute(PART_DICT, 'code', '').to_s
      name = part_name_sq(entity.get_attribute(PART_DICT,'name','').to_s, role)
      edge = parse_json_attribute(entity, 'edge_json', {}) rescue {}
      sig = group_material_signature(entity)
      kind = material_role_for({'role'=>role,'name'=>name})
      rv = profile[kind] || {}
      base = {
        'code'=>code,
        'name'=>name,
        'role'=>role,
        'role_sq'=>part_role_sq(role),
        'length'=>sizes[0].to_f.round(3),
        'width'=>sizes[1].to_f.round(3),
        'thickness'=>(rv['thickness'].to_f > 0 ? rv['thickness'].to_f.round(3) : sizes[2].to_f.round(3)),
        'quantity'=>1,
        'material'=>(rv['material'].to_s.empty? ? sig['name'].to_s : rv['material'].to_s),
        'decor'=>rv['decor'].to_s,
        'grain'=>'auto',
        'edge'=>normalize_edge(edge),
        'category'=>(role.start_with?('Hardware') || role == 'ApplianceVolume' ? 'Hardware' : 'Panel'),
        'notes'=>entity.get_attribute(PART_DICT,'notes','').to_s,
        'ops'=>[],
        'nestable'=>!(role.start_with?('Hardware') || %w[ApplianceVolume Plinth].include?(role)),
        'sketchup_material'=>sig['name'].to_s,
        'sketchup_color'=>sig['color'].to_s,
        'sketchup_texture'=>sig['texture'].to_s,
        'edge_m'=>0.0,
        'overridden'=>overrides.key?(code)
      }
      eff = apply_part_values(base, overrides[code] || {})
      apply_front_row_override!(eff, overrides[code] || {}) if role == 'Front'
      eff
    end
  rescue
    []
  end

  def resize_component_finder_cabinet!(inst, dims, req = {})
    raise 'Komponenta nga Component Finder nuk u gjet.' unless inst && inst.valid?
    if defined?(::ArmendiEditionDizajni3D::VendorLoader)
      ::ArmendiEditionDizajni3D::VendorLoader.load_redakto
    end
    unless defined?(::ArmendJetishi::RedaktoKomponenten)
      raise 'Motori SMART RESIZE nuk u ngarkua.'
    end
    panel_mm = req['panel_thickness_mm'].to_f
    panel_mm = 18.0 if panel_mm <= 0
    soklla_mm = req['plinth_height_mm'].to_f
    soklla_mm = inst.definition.get_attribute(DICT, 'plinth_height_mm', 100).to_f if soklla_mm <= 0
    result = ::ArmendJetishi::RedaktoKomponenten.apply_dims(
      inst,
      dims[2].to_f / 10.0,
      dims[0].to_f / 10.0,
      dims[1].to_f / 10.0,
      panel_mm / 10.0,
      soklla_mm / 10.0,
      false,
      {
        'force_standard_panel_thickness'=>true,
        'preserve_hardware_size'=>true,
        'feet_cm'=>(inst.definition.get_attribute(DICT, 'leg_height_mm', 100).to_f / 10.0),
        'smart_anchor'=>'min'
      }
    )
    raise(result[:note].to_s.empty? ? 'SMART RESIZE dështoi.' : result[:note].to_s) unless result.is_a?(Hash) && result[:ok]
    inst.definition.set_attribute(DICT, 'width_mm', dims[0].to_f)
    inst.definition.set_attribute(DICT, 'height_mm', dims[1].to_f)
    inst.definition.set_attribute(DICT, 'depth_mm', dims[2].to_f)
    inst.definition.set_attribute(DICT, 'smart_resize_engine', 'ARMENDI COMPONENT EDITOR PRO 3D')
    ensure_component_finder_parts!(inst)
    refresh_ui
    UI.start_timer(0.1, false) { sync_selection_to_ui }
    inst
  end

  def scale_component_finder_part!(entity, length_mm, width_mm, thickness_mm)
    current = component_finder_entity_sizes_mm(entity)
    return false if current.any? { |v| v <= 0 }
    targets_sorted = [length_mm.to_f, width_mm.to_f, thickness_mm.to_f]
    return false if targets_sorted.any? { |v| v <= 0 }
    axis_order = [0,1,2].sort_by { |i| -current[i].to_f }
    scales = [1.0,1.0,1.0]
    axis_order.each_with_index do |axis, rank|
      scales[axis] = targets_sorted[rank] / current[axis].to_f
    end
    entity.make_unique if entity.is_a?(Sketchup::ComponentInstance) && entity.respond_to?(:make_unique)
    sc = Geom::Transformation.scaling(Geom::Point3d.new(0,0,0), scales[0], scales[1], scales[2])
    entity.transformation = entity.transformation * sc
    true
  rescue
    false
  end

  def apply_component_finder_part_overrides!(inst, overrides, operation_name, refresh_after = true)
    model = Sketchup.active_model
    model.start_operation(operation_name, true)
    inst.make_unique if inst.respond_to?(:make_unique)
    ensure_component_finder_parts!(inst)
    overrides.each do |code, ov|
      entity = part_group_by_code(inst.definition, code)
      next unless entity && entity.valid?
      current = component_finder_entity_sizes_mm(entity).sort.reverse
      l = ov['length'].to_f > 0 ? ov['length'].to_f : current[0]
      w = ov['width'].to_f > 0 ? ov['width'].to_f : current[1]
      t = ov['thickness'].to_f > 0 ? ov['thickness'].to_f : current[2]
      scale_component_finder_part!(entity, l, w, t) if [l,w,t] != current
      if !ov['material'].to_s.empty?
        mat = Sketchup.active_model.materials[ov['material'].to_s] || Sketchup.active_model.materials.add(ov['material'].to_s)
        apply_material_recursive(entity, mat)
      end
      entity.set_attribute(PART_DICT, 'edge_json', JSON.generate(normalize_edge(ov['edge'] || {}))) if ov.key?('edge')
      entity.set_attribute(PART_DICT, 'notes', ov['notes'].to_s) if ov.key?('notes')
    end
    inst.definition.set_attribute(DICT, 'part_overrides_json', JSON.generate(overrides))
    model.commit_operation
    if refresh_after
      refresh_ui
      UI.start_timer(0.1, false) { sync_selection_to_ui }
    end
    inst
  rescue
    model.abort_operation rescue nil
    raise
  end


  # ---------------------------------------------------------------------------
  # v5.4.0 — RAFTE DINAMIKE + EDITOR I KOLONËS
  # ---------------------------------------------------------------------------
  def cabinet_shelf_count(inst)
    return 0 unless inst && inst.valid?
    saved = inst.definition.get_attribute(DICT,'shelf_count',nil)
    return saved.to_i unless saved.nil?
    part_entities_recursive(inst.definition.entities).count do |e|
      e.respond_to?(:get_attribute) && e.get_attribute(PART_DICT,'role','').to_s == 'Shelf'
    end
  rescue
    0
  end

  # v5.6.24 — dynamic shelves follow the carcass finish and the REAL inner width.
  # The original template clearance is preserved (typically 1 mm total), so a
  # resized shelf is never wider than the opening between SideLeft/SideRight.
  def entity_materials_recursive(entity, out = [], visited = {})
    return out unless entity && entity.valid?
    out << entity.material if entity.respond_to?(:material) && entity.material
    ents = entity.is_a?(Sketchup::Group) ? entity.entities : (entity.is_a?(Sketchup::ComponentInstance) ? entity.definition.entities : nil)
    return out unless ents
    key=ents.object_id
    return out if visited[key]
    visited[key]=true
    ents.to_a.each do |child|
      if child.is_a?(Sketchup::Face)
        out << child.material if child.material
        out << child.back_material if child.back_material
      elsif child.is_a?(Sketchup::Group) || child.is_a?(Sketchup::ComponentInstance)
        entity_materials_recursive(child,out,visited)
      end
    end
    out
  rescue
    out
  end

  def dominant_material_for_entity(entity)
    mats=entity_materials_recursive(entity,[]).compact
    mats.empty? ? nil : mats.group_by{|m|m}.max_by{|_m,a|a.length}&.first
  rescue
    nil
  end

  def dynamic_shelf_geometry(definition, template)
    bb=template.bounds
    xmin,xmax=bb.min.x.to_mm,bb.max.x.to_mm
    ymin,ymax=bb.min.y.to_mm,bb.max.y.to_mm
    sides=part_entities_recursive(definition.entities).select do |e|
      e.respond_to?(:get_attribute) && %w[SideLeft SideRight].include?(e.get_attribute(PART_DICT,'role','').to_s)
    end
    if sides.length >= 2
      pair=sides.sort_by{|e| e.bounds.center.x.to_f}
      left,right=pair.first,pair.last
      inner_min=left.bounds.max.x.to_mm
      inner_max=right.bounds.min.x.to_mm
      inner_width=inner_max-inner_min
      template_width=xmax-xmin
      # Keep the designed fitting clearance (0..6 mm); common AJ templates use 1 mm.
      clearance=inner_width-template_width
      # AJ library standard: 1 mm total fitting clearance between both sides.
      clearance=1.0 unless clearance.finite? && clearance >= -0.2 && clearance <= 6.0
      clearance=[[clearance,0.0].max,6.0].min
      if inner_width > 1.0
        xmin=inner_min+clearance/2.0
        xmax=inner_max-clearance/2.0
      end
    end
    {'xmin'=>xmin,'xmax'=>xmax,'ymin'=>ymin,'ymax'=>ymax,'length'=>xmax-xmin,'width'=>ymax-ymin}
  rescue
    {'xmin'=>bb.min.x.to_mm,'xmax'=>bb.max.x.to_mm,'ymin'=>bb.min.y.to_mm,'ymax'=>bb.max.y.to_mm,'length'=>bb.width.to_mm,'width'=>bb.height.to_mm}
  end

  def apply_dynamic_shelves(definition, dims, overrides)
    return definition unless overrides.key?('shelf_count')
    count = [[overrides['shelf_count'].to_i, 0].max, 20].min
    shelves = part_entities_recursive(definition.entities).select do |e|
      e.respond_to?(:get_attribute) && e.get_attribute(PART_DICT,'role','').to_s == 'Shelf'
    end
    template = shelves.first
    # If this cabinet has no regular shelf template, do not invent shelves through
    # appliance zones. The UI still stores 0 and leaves specialist columns untouched.
    if template.nil?
      overrides['shelf_count'] = 0
      overrides['shelf_override_active'] = true
      overrides['shelf_spec_json'] = '{}'
      definition.set_attribute(DICT,'shelf_count',0)
      definition.set_attribute(DICT,'shelf_override_active',true)
      definition.set_attribute(DICT,'shelf_spec_json','{}')
      return definition
    end
    bb = template.bounds
    geom = dynamic_shelf_geometry(definition, template)
    xmin,xmax = geom['xmin'].to_f, geom['xmax'].to_f
    ymin,ymax = geom['ymin'].to_f, geom['ymax'].to_f
    thickness = [bb.max.z.to_mm - bb.min.z.to_mm, 0.1].max

    # Shelves belong to BODY. Prefer the real visible material from an actual
    # carcass panel, including textures, instead of the historical shelf-white.
    body_candidates=part_entities_recursive(definition.entities).select do |e|
      e.respond_to?(:get_attribute) && %w[SideLeft SideRight Bottom Top].include?(e.get_attribute(PART_DICT,'role','').to_s)
    end
    body_ref=body_candidates.find{|e| dominant_material_for_entity(e)} || body_candidates.first
    material=dominant_material_for_entity(body_ref) || dominant_material_for_entity(template)
    material ||= material_for(Sketchup.active_model,'DYNAMIC_SHELF_BODY',INDUSTRIAL_DEFAULTS['white_hex'])
    role_profile = if !overrides['role_materials_json'].to_s.strip.empty?
                     normalize_role_material_profile(overrides['role_materials_json'])
                   else
                     role_material_profile_for_definition(definition)
                   end
    body_profile=role_profile['body'] || {}
    mat_name=body_profile['material'].to_s
    mat_name=overrides['material'].to_s if mat_name.empty?
    mat_name=template.get_attribute(PART_DICT,'material',INDUSTRIAL_DEFAULTS['body_material']).to_s if mat_name.empty?
    decor=body_profile['decor'].to_s
    decor=overrides['decor'].to_s if decor.empty?
    decor=template.get_attribute(PART_DICT,'decor','Bardhë').to_s if decor.empty?
    edge = template.get_attribute(PART_DICT,'edge_json','{}').to_s
    part_map=part_override_map_from_request(overrides)
    shelves.each{|e| e.erase! if e.valid?}

    bottoms = part_entities_recursive(definition.entities).select{|e| e.respond_to?(:get_attribute) && e.get_attribute(PART_DICT,'role','').to_s=='Bottom'}
    tops = part_entities_recursive(definition.entities).select{|e| e.respond_to?(:get_attribute) && e.get_attribute(PART_DICT,'role','').to_s=='Top'}
    z0 = bottoms.map{|e| e.bounds.max.z.to_mm}.max || 18.0
    z1 = tops.map{|e| e.bounds.min.z.to_mm}.min || (dims[1].to_f-18.0)
    usable = [z1-z0, 1.0].max
    if count > 0
      step = usable/(count+1).to_f
      count.times do |i|
        cz = z0 + step*(i+1)
        z = cz - thickness/2.0
        code=format('AJ-SHELF-%02d',i+1)
        ov=part_map[code].is_a?(Hash) ? part_map[code] : {}
        shelf_edge=ov.key?('edge') ? normalize_edge(ov['edge']) : (JSON.parse(edge) rescue {})
        shelf_mat_name=ov['material'].to_s.empty? ? mat_name : ov['material'].to_s
        shelf_decor=ov['decor'].to_s.empty? ? decor : ov['decor'].to_s
        shelf_visual=material
        unless ov['visual_material'].to_s.empty?
          shelf_visual=existing_or_aj_material(Sketchup.active_model,ov['visual_material'].to_s,"SHELF_#{code}",material_hex(material))
        end
        g=add_poly_box(definition.entities, box_vertices_mm(xmin,ymin,z,xmax-xmin,ymax-ymin,thickness), shelf_visual, {
          'code'=>code,'name'=>"Rafti #{i+1}",'role'=>'Shelf','category'=>'Panel',
          'material'=>shelf_mat_name,'decor'=>shelf_decor,'cut_length_mm'=>xmax-xmin,'cut_width_mm'=>ymax-ymin,'cut_thickness_mm'=>thickness,
          'edge_json'=>JSON.generate(normalize_edge(shelf_edge)),'grain'=>'Sipas gjatësisë'
        })
        apply_material_recursive(g,shelf_visual) if g && g.valid? && shelf_visual
      end
    end
    parsed_edge = begin JSON.parse(edge) rescue {} end
    spec={'length'=>(xmax-xmin),'width'=>(ymax-ymin),'thickness'=>thickness,'material'=>mat_name,'decor'=>decor,'edge_json'=>JSON.generate(normalize_edge(parsed_edge)),'side_clearance_mm'=>1.0,'depth_clearance_mm'=>10.0}
    overrides['shelf_count']=count
    overrides['shelf_override_active']=true
    overrides['shelf_spec_json']=JSON.generate(spec)
    definition.set_attribute(DICT,'shelf_count',count)
    definition.set_attribute(DICT,'shelf_override_active',true)
    definition.set_attribute(DICT,'shelf_spec_json',JSON.generate(spec))
    definition
  rescue => e
    puts("AJ Cabinet shelf editor warning: #{e.message}")
    definition
  end

  # v5.6.5 — COLUMN FAMILY SAFE
  # Frigoriferi nuk përdor të njëjtën logjikë si furra/mikrovala. Te frigoriferi
  # frontet që mbulojnë pajisjen ruhen me lartësi fikse dhe vetëm fronti i sipërm
  # kompenson ndryshimin e lartësisë totale të korpusit.
  def refrigerator_payload?(payload)
    text = [payload['code'], payload['c'], payload['name'], payload['n'], payload['category'], payload['cat'], payload['cabinet_type'], payload['type'], payload['source_code']].compact.join(' ').downcase
    text.include?('frigor') || text.include?('fridge') || text.include?('refrigerator') || text.include?('inkaso 177') || payload['code'].to_s.upcase.start_with?('FR-') || payload['c'].to_s.upcase.include?('-FR-')
  rescue
    false
  end

  def refrigerator_definition?(definition)
    return false unless definition
    text = [definition.name,
      definition.get_attribute(DICT,'code',''), definition.get_attribute(DICT,'name',''),
      definition.get_attribute(DICT,'category',''), definition.get_attribute(DICT,'cabinet_type',''),
      definition.get_attribute(DICT,'source_code',''), definition.get_attribute(DICT,'template_ref','')
    ].join(' ').downcase
    text.include?('frigor') || text.include?('fridge') || text.include?('refrigerator') || text.include?('inkaso 177') || text =~ /(^|\s)fr-/ || text.include?('-fr-')
  rescue
    false
  end

  def appliance_kind_from_entity(entity)
    text = [entity.get_attribute(PART_DICT,'name',''), entity.get_attribute(PART_DICT,'code',''), (entity.respond_to?(:name) ? entity.name.to_s : '')].join(' ').downcase
    return 'OVEN' if text.include?('furr') || text.include?('oven')
    return 'MICROWAVE' if text.include?('mikro') || text.include?('micro')
    return 'FRIDGE' if text.include?('frigor') || text.include?('fridge') || text.include?('refriger')
    'APPLIANCE'
  rescue
    'APPLIANCE'
  end

  def column_family_for(definition, apps = [])
    return 'FRIDGE' if refrigerator_definition?(definition)
    kinds = Array(apps).map { |e| appliance_kind_from_entity(e) }
    return 'OVEN_MICROWAVE' if kinds.include?('OVEN') && kinds.include?('MICROWAVE')
    return 'OVEN' if kinds.include?('OVEN')
    return 'MICROWAVE' if kinds.include?('MICROWAVE')
    text = if definition
             [definition.name, definition.get_attribute(DICT,'code',''), definition.get_attribute(DICT,'name',''),
              definition.get_attribute(DICT,'category',''), definition.get_attribute(DICT,'cabinet_type',''),
              definition.get_attribute(DICT,'source_code',''), definition.get_attribute(DICT,'template_ref','')].join(' ').downcase
           else
             ''
           end
    has_oven = text.include?('furr') || text.include?('oven')
    has_micro = text.include?('mikro') || text.include?('micro')
    return 'OVEN_MICROWAVE' if has_oven && has_micro
    return 'OVEN' if has_oven
    return 'MICROWAVE' if has_micro
    'GENERIC'
  end

  def front_row_for_column(entity)
    return nil unless entity && entity.valid?
    {
      'code'=>entity.get_attribute(PART_DICT,'code','').to_s,
      'name'=>entity.get_attribute(PART_DICT,'name',(entity.respond_to?(:name) ? entity.name.to_s : 'Front')).to_s,
      'bottom_mm'=>entity.bounds.min.z.to_mm.round(1),
      'top_mm'=>entity.bounds.max.z.to_mm.round(1),
      'height_mm'=>(entity.bounds.max.z-entity.bounds.min.z).to_mm.round(1)
    }
  rescue
    nil
  end

  def update_front_cut_height!(entity, new_height_mm, part_overrides, persist_override = true)
    return unless entity && entity.valid?
    code = entity.get_attribute(PART_DICT,'code','').to_s
    entity.set_attribute(PART_DICT,'cut_length_mm',new_height_mm.to_f.round(3))
    if persist_override && !code.empty?
      ov=(part_overrides[code]||{}).dup
      ov['length']=new_height_mm.to_f.round(3)
      part_overrides[code]=ov
    end
  end

  # Rregulli i frigoriferit: dera poshtë + dera e mesit janë dimensione të ruajtura;
  # fronti lart është AUTO dhe merr vetëm hapësirën që mbetet deri në majë.
  def apply_fridge_front_stack_adjustment(definition, dims, overrides, part_overrides = {}, payload = nil)
    is_fridge = payload ? refrigerator_payload?(payload) : refrigerator_definition?(definition)
    return definition unless is_fridge
    fronts = part_entities_recursive(definition.entities).select { |e| e.respond_to?(:get_attribute) && e.get_attribute(PART_DICT,'role','').to_s=='Front' }.sort_by { |e| e.bounds.min.z }
    return definition if fronts.length < 2

    bottom = fronts.first
    middle = fronts.length >= 3 ? fronts[1] : nil
    top = fronts.last
    total_h = dims[1].to_f
    bottom_z0 = bottom.bounds.min.z.to_mm
    bottom_old_h = (bottom.bounds.max.z-bottom.bounds.min.z).to_mm
    middle_old_h = middle ? (middle.bounds.max.z-middle.bounds.min.z).to_mm : 0.0
    top_old_h = (top.bounds.max.z-top.bounds.min.z).to_mm
    manual_bottom = overrides['column_fridge_bottom_front_height_mm'].to_f > 0
    manual_middle = middle && overrides['column_fridge_middle_front_height_mm'].to_f > 0
    gap_bottom_middle = middle ? (middle.bounds.min.z.to_mm-bottom.bounds.max.z.to_mm) : (top.bounds.min.z.to_mm-bottom.bounds.max.z.to_mm)
    gap_middle_top = middle ? (top.bounds.min.z.to_mm-middle.bounds.max.z.to_mm) : gap_bottom_middle
    top_gap = [total_h-top.bounds.max.z.to_mm, 0.0].max

    target_bottom = overrides['column_fridge_bottom_front_height_mm'].to_f
    target_bottom = bottom_old_h if target_bottom <= 0
    target_middle = middle ? overrides['column_fridge_middle_front_height_mm'].to_f : 0.0
    target_middle = middle_old_h if middle && target_middle <= 0

    new_bottom_z1 = bottom_z0 + target_bottom
    if middle
      new_middle_z0 = new_bottom_z1 + gap_bottom_middle
      new_middle_z1 = new_middle_z0 + target_middle
      new_top_z0 = new_middle_z1 + gap_middle_top
    else
      new_top_z0 = new_bottom_z1 + gap_bottom_middle
    end
    new_top_z1 = total_h - top_gap
    new_top_h = new_top_z1-new_top_z0
    min_top_h = 80.0
    # Mos deformo korpusin nëse dimensionet e kërkuara nuk futen në lartësinë totale.
    return definition if new_top_h < min_top_h

    resize_entity_parent_axis_bounds!(bottom,2,bottom_z0,new_bottom_z1)
    update_front_cut_height!(bottom,target_bottom,part_overrides,manual_bottom)
    if middle
      resize_entity_parent_axis_bounds!(middle,2,new_middle_z0,new_middle_z1)
      update_front_cut_height!(middle,target_middle,part_overrides,manual_middle)
    end
    resize_entity_parent_axis_bounds!(top,2,new_top_z0,new_top_z1)
    # Dera lart është AUTO: mos e ngrij kurrë si part override, sepse duhet të marrë delta-H në çdo resize.
    top_code = top.get_attribute(PART_DICT,'code','').to_s
    if !top_code.empty? && part_overrides[top_code].is_a?(Hash)
      top_ov = part_overrides[top_code].dup
      top_ov.delete('length')
      part_overrides[top_code] = top_ov
    end
    update_front_cut_height!(top,new_top_h,part_overrides,false)

    meta = {
      'mode'=>'FRIDGE_FRONT_AUTO_TOP','total_height_mm'=>total_h.round(3),
      'bottom_front_mm'=>target_bottom.round(3),'middle_front_mm'=>(middle ? target_middle.round(3) : 0.0),
      'top_front_mm'=>new_top_h.round(3),'top_auto'=>true,
      'bottom_code'=>bottom.get_attribute(PART_DICT,'code','').to_s,
      'middle_code'=>(middle ? middle.get_attribute(PART_DICT,'code','').to_s : ''),
      'top_code'=>top.get_attribute(PART_DICT,'code','').to_s
    }
    if manual_bottom || manual_middle
      overrides['column_fridge_bottom_front_height_mm']=target_bottom.round(3) if manual_bottom
      overrides['column_fridge_middle_front_height_mm']=target_middle.round(3) if middle && manual_middle
      overrides['column_compensation_mode']='FRIDGE_TOP_FRONT_AUTO'
      overrides['column_adjustment_active']=true
      overrides['column_adjustment_json']=JSON.generate(meta)
      definition.set_attribute(DICT,'column_fridge_bottom_front_height_mm',target_bottom.round(3)) if manual_bottom
      definition.set_attribute(DICT,'column_fridge_middle_front_height_mm',target_middle.round(3)) if middle && manual_middle
      definition.set_attribute(DICT,'column_compensation_mode','FRIDGE_TOP_FRONT_AUTO')
      definition.set_attribute(DICT,'column_adjustment_active',true)
      definition.set_attribute(DICT,'column_adjustment_json',JSON.generate(meta))
    end
    definition.set_attribute(DICT,'part_overrides_json',JSON.generate(part_overrides))
    definition
  rescue => e
    puts("AJ Cabinet fridge front rule warning: #{e.message}")
    definition
  end

  # v5.6.44 — GOLA APPLIANCE GEOMETRY PARITY WITH STANDARD SOURCE
  # Standard appliance cabinets are the dimensional source of truth. Their template
  # vertices carry dv.w / dv.h / dv.d anchors, therefore a total W/H/D edit never
  # proportionally scales the oven/microwave stack. GOLA appliance families were
  # historically stored as independent box payloads and could drift when a second
  # resize/column-state engine was applied. For every visible GOLA part we now map the
  # corresponding STANDARD source box and reuse its transformed bounds directly.
  #
  # Historical GOLA payload axes: X=depth, Y=width, Z=height.
  # Standard template axes:       X=width, Y=depth, Z=height.
  def gola_appliance_source_geometry_plan(payload, dims)
    return {} unless payload.is_a?(Hash)
    src = builtin_catalog_template_by_code(payload['source_code'].to_s)
    return {} unless src.is_a?(Hash)
    boxes = Array(src['boxes'])
    return {} unless boxes.any? { |b| b['role'].to_s == 'ApplianceVolume' }
    base_dims = Array(src['base_dims']).map(&:to_f)
    return {} unless base_dims.length >= 3 && base_dims.all? { |v| v > 0 }

    extents = lambda do |verts|
      rows = Array(verts)
      next nil if rows.empty?
      xs = rows.map { |v| Array(v)[0].to_f }
      ys = rows.map { |v| Array(v)[1].to_f }
      zs = rows.map { |v| Array(v)[2].to_f }
      {'x0'=>xs.min,'x1'=>xs.max,'y0'=>ys.min,'y1'=>ys.max,'z0'=>zs.min,'z1'=>zs.max}
    end
    suffix = lambda do |code|
      text = code.to_s
      text.sub(/\AP\d+-/i, '')
    end

    source_by_role = Hash.new { |h,k| h[k] = [] }
    boxes.each do |box|
      role = box['role'].to_s
      next if role.empty? || role == 'ApplianceVolume'
      base = extents.call(box['v'])
      next unless base
      target = extents.call(points_from_template_box(box, dims, base_dims))
      next unless target
      source_by_role[role] << {
        'box'=>box, 'key'=>suffix.call(box['code']), 'base'=>base, 'target'=>target
      }
    end
    source_by_role.each_value { |rows| rows.sort_by! { |r| [r['base']['z0'], r['base']['z1'], r['base']['x0'], r['base']['y0']] } }

    gola_by_role = Hash.new { |h,k| h[k] = [] }
    Array(payload['p']).each do |part|
      role = part['r'].to_s
      next if role.empty? || role == 'GolaProfile'
      t = Array(part['t']).map(&:to_f); ss = Array(part['s']).map(&:to_f)
      next if t.length < 3 || ss.length < 3
      # Convert historical GOLA base box into canonical STANDARD axes for matching.
      base = {
        'x0'=>t[1], 'x1'=>t[1]+ss[1],
        'y0'=>t[0], 'y1'=>t[0]+ss[0],
        'z0'=>t[2], 'z1'=>t[2]+ss[2]
      }
      gola_by_role[role] << {'part'=>part,'key'=>suffix.call(part['c']),'base'=>base}
    end
    gola_by_role.each_value { |rows| rows.sort_by! { |r| [r['base']['z0'], r['base']['z1'], r['base']['x0'], r['base']['y0']] } }

    plan = {}
    gola_by_role.each do |role, grows|
      srows = source_by_role[role]
      next if srows.nil? || srows.empty?
      used = {}
      grows.each_with_index do |grow, idx|
        # First choice: stable code suffix (P217-APPL-01-TOP -> P001-APPL-01-TOP).
        src_idx = srows.each_index.find { |i| !used[i] && !grow['key'].to_s.empty? && srows[i]['key'].to_s == grow['key'].to_s }
        # Fallback: closest base geometry inside the same role. This protects aliases
        # whose generated P-prefix changed but geometry/role stayed identical.
        unless src_idx
          candidates = srows.each_index.reject { |i| used[i] }
          candidates = srows.each_index.to_a if candidates.empty?
          src_idx = candidates.min_by do |i|
            a=grow['base']; b=srows[i]['base']
            (a['z0']-b['z0']).abs + (a['z1']-b['z1']).abs +
              (a['x0']-b['x0']).abs + (a['x1']-b['x1']).abs +
              (a['y0']-b['y0']).abs + (a['y1']-b['y1']).abs
          end
        end
        next if src_idx.nil?
        used[src_idx]=true
        target=srows[src_idx]['target']
        code=grow['part']['c'].to_s
        next if code.empty?
        plan[code] = {
          'role'=>role,
          'source_code'=>srows[src_idx]['box']['code'].to_s,
          'x0'=>target['x0'],'x1'=>target['x1'],
          'y0'=>target['y0'],'y1'=>target['y1'],
          'z0'=>target['z0'],'z1'=>target['z1']
        }
      end
    end
    plan
  rescue => e
    puts("AJ Cabinet GOLA standard-source geometry plan warning: #{e.message}")
    {}
  end

  def apply_gola_appliance_source_geometry!(part, s2, t2, plan)
    return [s2,t2] unless part.is_a?(Hash) && plan.is_a?(Hash)
    rec = plan[part['c'].to_s]
    return [s2,t2] unless rec.is_a?(Hash)
    role = part['r'].to_s

    # All structural/appliance-support geometry follows the exact standard template.
    # Front WIDTH remains GOLA-specific because the vertical 30 mm grip strip is real;
    # its depth and vertical anchors still follow the standard source exactly.
    if role == 'Front'
      t2[0] = rec['y0'].to_f
      s2[0] = [rec['y1'].to_f-rec['y0'].to_f, 0.1].max
      t2[2] = rec['z0'].to_f
      s2[2] = [rec['z1'].to_f-rec['z0'].to_f, 0.1].max
    else
      t2[0] = rec['y0'].to_f
      s2[0] = [rec['y1'].to_f-rec['y0'].to_f, 0.1].max
      t2[1] = rec['x0'].to_f
      s2[1] = [rec['x1'].to_f-rec['x0'].to_f, 0.1].max
      t2[2] = rec['z0'].to_f
      s2[2] = [rec['z1'].to_f-rec['z0'].to_f, 0.1].max
    end
    [s2,t2]
  rescue => e
    puts("AJ Cabinet GOLA source geometry apply warning: #{e.message}")
    [s2,t2]
  end

  # v5.6.44 — GOLA APPLIANCE FAMILY CLASSIFIER (STANDARD GEOMETRY SOURCE)
  # Source of truth is the STANDARD cabinet geometry, not free-text spec notes.
  # Some microwave templates mention an oven in a technical note/preset family even
  # though the actual cabinet contains only a Microwave ApplianceVolume.  Using those
  # notes misclassified 6 MICRO-only GOLA families and skipped the full-depth support
  # rule.  We now classify only the real hidden ApplianceVolume boxes — exactly the
  # same objects used by the standard cabinet builder/editor.
  def gola_appliance_kinds(payload)
    return [] unless payload.is_a?(Hash)
    src = builtin_catalog_template_by_code(payload['source_code'].to_s)
    return [] unless src.is_a?(Hash)
    Array(src['boxes']).filter_map do |box|
      next unless box['role'].to_s == 'ApplianceVolume'
      txt = [box['code'], box['label'], box['name'], box['type'], box['appliance']].compact.join(' ').downcase
      if txt.include?('mikro') || txt.include?('micro')
        'MICROWAVE'
      elsif txt.include?('furr') || txt.include?('oven')
        'OVEN'
      else
        'OTHER'
      end
    end
  rescue
    []
  end

  def gola_oven_or_microwave_payload?(payload)
    kinds = gola_appliance_kinds(payload)
    kinds.include?('OVEN') || kinds.include?('MICROWAVE')
  rescue
    false
  end

  def gola_oven_microwave_column_payload?(payload)
    kinds = gola_appliance_kinds(payload)
    kinds.count('OVEN') == 1 && kinds.count('MICROWAVE') == 1
  rescue
    false
  end

  def gola_microwave_only_payload?(payload)
    kinds = gola_appliance_kinds(payload)
    kinds.count('MICROWAVE') == 1 && kinds.count('OVEN') == 0 && kinds.reject { |k| k == 'MICROWAVE' }.empty?
  rescue
    false
  end

  # v5.6.43 — HARD ABSOLUTE HEIGHT ENGINE FOR GOLA OVEN + MICROWAVE COLUMNS
  # Ky rregull është qëllimisht i thjeshtë dhe deterministik:
  # - Side/Back = ndjekin vetëm H total.
  # - Top = lëviz vetëm me delta-H.
  # - Bottom, supportet e furrës/mikrovalës dhe dera poshtë = 100% fikse.
  # - Vetëm fronti më i sipërm zgjatet/shkurtohet me delta-H, pa ndryshuar Z-poshtë.
  # Kështu hapësirat e furrës/mikrovalës nuk mund të bëhen kurrë proporcionale.
  def apply_gola_oven_microwave_height_rule!(payload, part, s2, t2, dims)
    return [s2,t2] unless gola_oven_microwave_column_payload?(payload)
    base_h = payload['h'].to_f
    target_h = dims[1].to_f
    delta_h = target_h - base_h
    role = part['r'].to_s
    s = (part['s'] || [1,1,1]).map(&:to_f)
    t = (part['t'] || [0,0,0]).map(&:to_f)

    fronts = Array(payload['p']).select { |x| x['r'].to_s == 'Front' }
    top_front = fronts.max_by { |x| (x.dig('t',2)||0).to_f + (x.dig('s',2)||0).to_f }
    top_code = top_front ? top_front['c'].to_s : ''

    case role
    when 'SideLeft', 'SideRight', 'Back'
      # Vetëm panelet që realisht përshkojnë lartësinë bazë marrin H total.
      t2[2] = t[2]
      if t[2].abs < 3.0 && (s[2]-base_h).abs < 6.0
        s2[2] = [target_h, 1.0].max
      else
        s2[2] = s[2]
      end
    when 'Top'
      t2[2] = t[2] + delta_h
      s2[2] = s[2]
    when 'Front'
      t2[2] = t[2]
      if !top_code.empty? && part['c'].to_s == top_code
        s2[2] = [s[2] + delta_h, 80.0].max
      else
        s2[2] = s[2]
      end
    when 'Bottom', 'ApplianceSupportBottom', 'ApplianceSupportTop', 'ApplianceVolume'
      t2[2] = t[2]
      s2[2] = s[2]
    else
      # Çdo pjesë tjetër e brendshme ruhet absolute. Nuk lejohet scale vertikal.
      t2[2] = t[2]
      s2[2] = s[2]
    end
    [s2,t2]
  rescue => e
    puts("AJ Cabinet GOLA oven+microwave hard height rule warning: #{e.message}")
    [s2,t2]
  end

  # v5.6.43 — MICRO-ONLY SUPPORT DEPTH = CABINET DEPTH
  # Boshtet historike GOLA: s[0] është thellësia para normalizimit X/Y.
  def apply_gola_microwave_full_depth_rule!(part, s2, t2, dims)
    role = part.is_a?(Hash) ? part['r'].to_s : ''
    return [s2,t2] unless %w[ApplianceSupportBottom ApplianceSupportTop].include?(role)
    full_depth = dims[2].to_f
    return [s2,t2] if full_depth <= 0.0
    t2[0] = 0.0
    s2[0] = full_depth
    [s2,t2]
  rescue => e
    puts("AJ Cabinet GOLA microwave full-depth support warning: #{e.message}")
    [s2,t2]
  end

  # v5.6.39 — GOLA COLUMN INDUSTRIAL HEIGHT LOCK
  # Korpuset GOLA të kolonave me furrë/mikrovalë nuk duhet të shkallëzojnë vertikalisht
  # stack-un teknik kur ndryshon H. Burimi standard (source_code) përmban dv.h të saktë:
  # - 0/0 = pjesë fikse (dera poshtë, supportet, hapësirat e pajisjeve)
  # - 1/1 = pjesë e ankoruar lart (Tavani)
  # - 0/1 = pjesë që merr vetëm delta-H (anësoret, shpina, dera lart AUTO).
  # Kjo metodë e transferon të njëjtën sjellje industriale te varianti GOLA.
  def gola_column_vertical_plan(payload)
    return {} unless payload.is_a?(Hash)
    src = builtin_catalog_template_by_code(payload['source_code'].to_s)
    return {} unless src.is_a?(Hash)
    boxes = Array(src['boxes'])
    return {} unless boxes.any? { |b| b['role'].to_s == 'ApplianceVolume' }

    source_by_role = Hash.new { |h,k| h[k] = [] }
    boxes.each do |box|
      role = box['role'].to_s
      next if role.empty? || role == 'ApplianceVolume'
      verts = Array(box['v'])
      next if verts.empty?
      z0 = verts.map { |v| v[2].to_f }.min
      z1 = verts.map { |v| v[2].to_f }.max
      dvh = Array(box.dig('dv','h'))
      coeff_for = lambda do |target_z|
        vals = []
        verts.each_with_index do |v,i|
          next unless (v[2].to_f-target_z).abs < 0.01
          vals << (dvh[i].is_a?(Array) ? dvh[i][2].to_f : 0.0)
        end
        vals.empty? ? 0.0 : vals.sum / vals.length.to_f
      end
      source_by_role[role] << {
        'z0'=>z0, 'z1'=>z1,
        'bottom_coeff'=>coeff_for.call(z0),
        'top_coeff'=>coeff_for.call(z1)
      }
    end
    source_by_role.each_value { |rows| rows.sort_by! { |r| [r['z0'], r['z1']] } }

    gola_by_role = Hash.new { |h,k| h[k] = [] }
    Array(payload['p']).each do |part|
      role = part['r'].to_s
      next if role.empty? || role == 'GolaProfile'
      z0 = (part.dig('t',2) || 0).to_f
      z1 = z0 + (part.dig('s',2) || 0).to_f
      gola_by_role[role] << [part, z0, z1]
    end
    gola_by_role.each_value { |rows| rows.sort_by! { |(_p,z0,z1)| [z0,z1] } }

    plan = {}
    gola_by_role.each do |role, grows|
      srows = source_by_role[role]
      next if srows.nil? || srows.empty?
      grows.each_with_index do |(part,_z0,_z1), idx|
        src_row = srows[[idx, srows.length-1].min]
        next unless src_row
        code = part['c'].to_s
        next if code.empty?
        plan[code] = src_row.merge('role'=>role)
      end
    end
    plan
  rescue => e
    puts("AJ Cabinet GOLA column vertical plan warning: #{e.message}")
    {}
  end

  def apply_gola_column_height_rule!(payload, part, s2, t2, dims, plan = nil)
    return [s2,t2] unless payload.is_a?(Hash) && part.is_a?(Hash)
    plan ||= gola_column_vertical_plan(payload)
    rec = plan[part['c'].to_s]
    return [s2,t2] unless rec.is_a?(Hash)
    base_h = payload['h'].to_f
    delta_h = dims[1].to_f - base_h
    return [s2,t2] if delta_h.abs < 0.001

    base_z0 = (part.dig('t',2) || 0).to_f
    base_z1 = base_z0 + (part.dig('s',2) || 0).to_f
    bc = rec['bottom_coeff'].to_f
    tc = rec['top_coeff'].to_f
    new_z0 = base_z0 + bc * delta_h
    new_z1 = base_z1 + tc * delta_h
    t2[2] = new_z0
    s2[2] = [new_z1-new_z0, 1.0].max
    [s2,t2]
  rescue => e
    puts("AJ Cabinet GOLA column height rule warning: #{e.message}")
    [s2,t2]
  end

  def gola_appliance_column_payload?(payload)
    src = builtin_catalog_template_by_code(payload.is_a?(Hash) ? payload['source_code'].to_s : '')
    src.is_a?(Hash) && Array(src['boxes']).any? { |b| b['role'].to_s == 'ApplianceVolume' }
  rescue
    false
  end

  # GOLA frigorifer: mos përdor sz për të gjitha pjesët vertikalisht. Pajisja dhe
  # dy frontet e saj janë fikse; vetëm fronti i sipërm dhe envelope-i i korpusit
  # marrin diferencën e lartësisë.
  def apply_fridge_gola_height_rule!(payload, part, s2, t2, dims)
    return [s2,t2] unless refrigerator_payload?(payload)
    base_h = payload['h'].to_f
    delta_h = dims[1].to_f-base_h
    return [s2,t2] if delta_h.abs < 0.001
    role = part['r'].to_s
    s = (part['s'] || [1,1,1]).map(&:to_f)
    t = (part['t'] || [0,0,0]).map(&:to_f)
    fronts = Array(payload['p']).select { |x| x['r'].to_s=='Front' }
    top_front = fronts.max_by { |x| (x.dig('t',2)||0).to_f + (x.dig('s',2)||0).to_f }
    top_code = top_front && top_front['c'].to_s

    case role
    when 'Front'
      t2[2]=t[2]
      if part['c'].to_s == top_code
        s2[2]=[s[2]+delta_h,80.0].max
      else
        s2[2]=s[2]
      end
    when 'ApplianceVolume','ApplianceSupportBottom','ApplianceSupportTop','Bottom'
      t2[2]=t[2]
      s2[2]=s[2]
    when 'Top'
      t2[2]=t[2]+delta_h
      s2[2]=s[2]
    when 'SideLeft','SideRight','Back'
      t2[2]=t[2]
      if (s[2]-base_h).abs < 3.0 || (t[2].abs < 3.0 && (t[2]+s[2]-base_h).abs < 3.0)
        s2[2]=[s[2]+delta_h,1.0].max
      end
    end
    [s2,t2]
  rescue => e
    puts("AJ Cabinet GOLA fridge height rule warning: #{e.message}")
    [s2,t2]
  end

  def column_info_for(inst)
    blank = {
      'is_column'=>false, 'column_type'=>'GENERIC', 'appliance_count'=>0, 'bottom_section_mm'=>0,
      'lower_front_height_mm'=>0, 'lower_front_code'=>'', 'lower_gap_mm'=>0,
      'top_front_height_mm'=>0, 'top_front_code'=>'', 'middle_front_height_mm'=>0, 'middle_front_code'=>'',
      'stack_bottom_mm'=>0, 'stack_top_mm'=>0, 'stack_height_mm'=>0, 'available_top_mm'=>0,
      'top_front_gap_mm'=>0, 'top_front_raise_mm'=>0,
      'lock_total_height'=>true, 'compensation_mode'=>'TOP_FRONT_AUTO', 'appliances'=>[], 'fridge_fronts'=>{}
    }
    return blank unless inst && inst.valid?
    d=inst.definition
    # v5.6.37: heal older GOLA definitions on first editor open so the editor sees
    # the same hidden oven/microwave technical zones as the standard source cabinet.
    ensure_column_appliance_placeholders!(d, [
      d.get_attribute(DICT,'width_mm',0).to_f,
      d.get_attribute(DICT,'height_mm',0).to_f,
      d.get_attribute(DICT,'depth_mm',0).to_f
    ])
    ents=part_entities_recursive(d.entities)
    apps=ents.select{|e| e.respond_to?(:get_attribute) && e.get_attribute(PART_DICT,'role','').to_s=='ApplianceVolume'}.sort_by{|e|e.bounds.min.z}
    supports=ents.select{|e| e.respond_to?(:get_attribute) && %w[ApplianceSupportBottom ApplianceSupportTop].include?(e.get_attribute(PART_DICT,'role','').to_s)}
    fronts=ents.select{|e| e.respond_to?(:get_attribute) && e.get_attribute(PART_DICT,'role','').to_s=='Front'}.sort_by{|e|e.bounds.min.z}
    family=column_family_for(d,apps)
    h=d.get_attribute(DICT,'height_mm',inst.bounds.height.to_mm).to_f

    app_rows=apps.each_with_index.map do |e,i|
      {
        'index'=>i+1,
        'code'=>e.get_attribute(PART_DICT,'code',"APPLIANCE-#{i+1}").to_s,
        'name'=>e.get_attribute(PART_DICT,'name',e.respond_to?(:name) ? e.name.to_s : "Pajisja #{i+1}").to_s,
        'kind'=>appliance_kind_from_entity(e),
        'bottom_mm'=>e.bounds.min.z.to_mm.round(1),
        'top_mm'=>e.bounds.max.z.to_mm.round(1),
        'height_mm'=>(e.bounds.max.z-e.bounds.min.z).to_mm.round(1)
      }
    end

    # Frigoriferi është front-stack, jo appliance-stack i lëvizshëm. Këtu dyert e
    # pajisjes maten nga poshtë-lart dhe vetëm dera e fundit është AUTO.
    if family=='FRIDGE' && fronts.length>=2
      bottom=fronts.first
      middle=fronts.length>=3 ? fronts[1] : nil
      top=fronts.last
      br=front_row_for_column(bottom); mr=front_row_for_column(middle); tr=front_row_for_column(top)
      stack_bottom = !apps.empty? ? apps.map{|e|e.bounds.min.z.to_mm}.min : 0.0
      stack_top = if !apps.empty?
        apps.map{|e|e.bounds.max.z.to_mm}.max
      elsif !supports.empty?
        supports.map{|e|e.bounds.max.z.to_mm}.max
      else
        middle ? middle.bounds.max.z.to_mm : bottom.bounds.max.z.to_mm
      end
      return blank.merge({
        'is_column'=>true,'column_type'=>'FRIDGE','appliance_count'=>apps.length,
        'lower_front_height_mm'=>br ? br['height_mm'] : 0,
        'lower_front_code'=>br ? br['code'] : '',
        'middle_front_height_mm'=>mr ? mr['height_mm'] : 0,
        'middle_front_code'=>mr ? mr['code'] : '',
        'top_front_height_mm'=>tr ? tr['height_mm'] : 0,
        'top_front_code'=>tr ? tr['code'] : '',
        'bottom_section_mm'=>middle ? middle.bounds.max.z.to_mm.round(1) : bottom.bounds.max.z.to_mm.round(1),
        'stack_bottom_mm'=>stack_bottom.round(1),'stack_top_mm'=>stack_top.round(1),
        'stack_height_mm'=>(stack_top-stack_bottom).round(1),'available_top_mm'=>[h-stack_top,0].max.round(1),
        'lock_total_height'=>true,'compensation_mode'=>'FRIDGE_TOP_FRONT_AUTO',
        'appliances'=>app_rows,
        'fridge_fronts'=>{'bottom'=>br,'middle'=>mr,'top'=>tr}.compact
      })
    end

    return blank.merge({'column_type'=>family,'appliances'=>app_rows}) if apps.empty? && supports.empty?

    stack_bottom = if !apps.empty?
      apps.map{|e|e.bounds.min.z.to_mm}.min
    else
      bottoms=supports.select{|e|e.get_attribute(PART_DICT,'role','').to_s=='ApplianceSupportBottom'}
      bottoms.empty? ? 0.0 : bottoms.map{|e|e.bounds.max.z.to_mm}.min
    end
    stack_top = if !apps.empty?
      apps.map{|e|e.bounds.max.z.to_mm}.max
    else
      supports.map{|e|e.bounds.max.z.to_mm}.max
    end

    lower_candidates=fronts.select{|e| e.bounds.max.z.to_mm <= stack_bottom+15.0}
    lower_front=lower_candidates.max_by{|e|e.bounds.max.z.to_mm}
    upper_candidates=fronts.select{|e| e.bounds.min.z.to_mm >= stack_top-20.0 || e.bounds.max.z.to_mm > h-80.0}
    top_front=upper_candidates.max_by{|e|e.bounds.max.z.to_mm}

    lower_h=lower_front ? (lower_front.bounds.max.z-lower_front.bounds.min.z).to_mm : 0.0
    lower_gap=lower_front ? (stack_bottom-lower_front.bounds.max.z.to_mm) : 0.0
    top_h=top_front ? (top_front.bounds.max.z-top_front.bounds.min.z).to_mm : 0.0
    stored_lower=d.get_attribute(DICT,'column_lower_front_height_mm',0).to_f
    stored_bottom=d.get_attribute(DICT,'column_bottom_section_mm',0).to_f
    lower_h = stored_lower if stored_lower>0
    bottom_section = stored_bottom>0 ? stored_bottom : stack_bottom

    {
      'is_column'=>true,'column_type'=>family,'appliance_count'=>apps.length,
      'bottom_section_mm'=>bottom_section.round(1),
      'lower_front_height_mm'=>lower_h.round(1),
      'lower_front_code'=>(lower_front ? lower_front.get_attribute(PART_DICT,'code','').to_s : ''),
      'lower_gap_mm'=>lower_gap.round(1),
      'top_front_height_mm'=>top_h.round(1),
      'top_front_code'=>(top_front ? top_front.get_attribute(PART_DICT,'code','').to_s : ''),
      'middle_front_height_mm'=>0,'middle_front_code'=>'',
      'stack_bottom_mm'=>stack_bottom.round(1),
      'stack_top_mm'=>stack_top.round(1),
      'stack_height_mm'=>(stack_top-stack_bottom).round(1),
      'available_top_mm'=>[h-stack_top,0].max.round(1),
      'top_front_gap_mm'=>(top_front ? [top_front.bounds.min.z.to_mm-stack_top,0.0].max.round(1) : 0.0),
      'top_front_raise_mm'=>[d.get_attribute(DICT,'column_top_front_raise_mm',0).to_f,0.0].max.round(1),
      'lock_total_height'=>bool_value(d.get_attribute(DICT,'column_lock_total_height',true),true),
      'compensation_mode'=>d.get_attribute(DICT,'column_compensation_mode','TOP_FRONT_AUTO').to_s,
      'appliances'=>app_rows,'fridge_fronts'=>{}
    }
  rescue => e
    puts("AJ Cabinet column info warning: #{e.message}")
    blank
  end

  # v5.6.39 — COLUMN ABSOLUTE TOP-FRONT REFERENCE
  # The canonical catalogue is the dimensional source of truth for the relationship
  # between the appliance stack and the automatic upper front.  This is deliberately
  # absolute (not proportional): when total H changes, oven/microwave zones remain at
  # their edited heights/levels and ONLY the upper front absorbs the remaining delta-H.
  # This prevents the v5.6.38 failure where a 2100 -> 2400 mm resize kept a 350 mm
  # upper front and accidentally created ~300 mm of empty space above the microwave.
  def column_top_front_reference(definition, payload = nil)
    src = canonical_editor_source_payload(definition, payload)
    # During a fresh standard build root attributes are not written yet; in that case
    # the payload itself already IS the canonical source.
    src = payload if !src.is_a?(Hash) && payload.is_a?(Hash) && Array(payload['boxes']).any?
    return {} unless src.is_a?(Hash)
    boxes = Array(src['boxes'])
    apps = boxes.select { |b| b['role'].to_s == 'ApplianceVolume' }
    fronts = boxes.select { |b| b['role'].to_s == 'Front' }
    return {} if apps.empty? || fronts.empty?

    bounds_z = lambda do |box|
      verts = Array(box['v'])
      next [0.0, 0.0] if verts.empty?
      zs = verts.map { |v| Array(v)[2].to_f }
      [zs.min.to_f, zs.max.to_f]
    end

    stack_top = apps.map { |b| bounds_z.call(b)[1] }.max.to_f
    src_h = begin
      bd = Array(src['base_dims']).map(&:to_f)
      if bd.length >= 2 && bd[1] > 0
        bd[1]
      else
        spec = src['spec'].is_a?(Hash) ? src['spec'] : {}
        (spec['height_mm'] || src['h'] || 0).to_f
      end
    end
    src_h = fronts.map { |b| bounds_z.call(b)[1] }.max.to_f if src_h <= 0

    candidates = fronts.select do |b|
      z0, z1 = bounds_z.call(b)
      z0 >= stack_top - 20.0 || z1 > src_h - 80.0
    end
    # Only a real upper AUTO front is eligible. Base oven units can have appliance
    # volumes but no front above the stack; falling back to an arbitrary front would
    # create a false 600+ mm reveal reference.
    return {} if candidates.empty?
    top = candidates.max_by { |b| bounds_z.call(b)[1] }
    return {} unless top
    top_z0, top_z1 = bounds_z.call(top)
    {
      'source_code'=>src['code'].to_s,
      'stack_top_mm'=>stack_top.round(3),
      # Example OM-560: 1631 - 1633 = -2 mm (factory overlay relationship).
      'top_front_stack_offset_mm'=>(top_z0 - stack_top).round(3),
      # Example OM-560: 2100 - 2098 = 2 mm reveal at cabinet top.
      'top_reveal_mm'=>[src_h - top_z1, 0.0].max.round(3),
      'top_front_code'=>top['code'].to_s
    }
  rescue => e
    puts("AJ Cabinet column canonical top reference warning: #{e.message}")
    {}
  end

  def scale_entity_from_top_z!(entity, new_height_mm)
    old=(entity.bounds.max.z-entity.bounds.min.z).to_mm
    return if old<=0.01 || new_height_mm<=1.0
    top=entity.bounds.max.z
    pivot=Geom::Point3d.new(entity.bounds.min.x,entity.bounds.min.y,top)
    entity.transform!(Geom::Transformation.scaling(pivot,1.0,1.0,new_height_mm.to_f/old.to_f))
  end

  def scale_entity_from_bottom_z!(entity, new_height_mm)
    old=(entity.bounds.max.z-entity.bounds.min.z).to_mm
    return if old<=0.01 || new_height_mm<=1.0
    bottom=entity.bounds.min.z
    pivot=Geom::Point3d.new(entity.bounds.min.x,entity.bounds.min.y,bottom)
    entity.transform!(Geom::Transformation.scaling(pivot,1.0,1.0,new_height_mm.to_f/old.to_f))
  end

  def apply_column_stack_adjustment(definition, dims, overrides, part_overrides={}, payload=nil)
    active=bool_value(overrides['column_adjustment_active'],
      overrides['column_bottom_section_mm'].to_f>0 || overrides['column_lower_front_height_mm'].to_f>0 ||
      overrides['column_oven_height_mm'].to_f>0 || overrides['column_microwave_height_mm'].to_f>0 ||
      overrides['column_top_front_raise_mm'].to_f>0)
    return definition unless active
    # Frigoriferi ka motor të veçantë: dyert e pajisjes fikse + dera lart AUTO.
    return definition if refrigerator_definition?(definition)

    ents=part_entities_recursive(definition.entities)
    apps=ents.select{|e| e.respond_to?(:get_attribute) && e.get_attribute(PART_DICT,'role','').to_s=='ApplianceVolume'}.sort_by{|e|e.bounds.min.z}
    supports_bottom=ents.select{|e| e.respond_to?(:get_attribute) && e.get_attribute(PART_DICT,'role','').to_s=='ApplianceSupportBottom'}
    supports_all=ents.select{|e| e.respond_to?(:get_attribute) && %w[ApplianceSupportBottom ApplianceSupportTop].include?(e.get_attribute(PART_DICT,'role','').to_s)}
    return definition if apps.empty? && supports_bottom.empty?
    base_plane=!apps.empty? ? apps.map{|e|e.bounds.min.z.to_mm}.min : supports_bottom.map{|e|e.bounds.max.z.to_mm}.min
    h=dims[1].to_f
    fronts=ents.select{|e| e.respond_to?(:get_attribute) && e.get_attribute(PART_DICT,'role','').to_s=='Front'}

    lower_candidates=fronts.select{|e| e.bounds.max.z.to_mm <= base_plane+15.0}
    lower_front=lower_candidates.max_by{|e|e.bounds.max.z.to_mm}
    current_lower_h=lower_front ? (lower_front.bounds.max.z-lower_front.bounds.min.z).to_mm : 0.0
    current_gap=lower_front ? (base_plane-lower_front.bounds.max.z.to_mm) : 0.0

    desired_lower=overrides['column_lower_front_height_mm'].to_f
    desired_plane=overrides['column_bottom_section_mm'].to_f
    delta=0.0
    if desired_lower>0 && lower_front
      desired_plane=lower_front.bounds.min.z.to_mm + desired_lower + current_gap
      delta=desired_plane-base_plane.to_f
    elsif desired_plane>0
      delta=desired_plane-base_plane.to_f
    else
      desired_plane=base_plane.to_f
    end

    stack_top = !apps.empty? ? apps.map{|e|e.bounds.max.z.to_mm}.max : supports_all.map{|e|e.bounds.max.z.to_mm}.max
    top_candidates=fronts.select{|e| e.bounds.min.z.to_mm >= stack_top-20.0 || e.bounds.max.z.to_mm > h-80.0}
    top_front=top_candidates.max_by{|e|e.bounds.max.z.to_mm}
    top_fronts=top_front ? [top_front] : []
    min_top_height=100.0

    app_targets={}
    app_delta_sum=0.0
    apps.each do |e|
      old=(e.bounds.max.z-e.bounds.min.z).to_mm
      kind=appliance_kind_from_entity(e)
      target = case kind
               when 'OVEN' then overrides['column_oven_height_mm'].to_f
               when 'MICROWAVE' then overrides['column_microwave_height_mm'].to_f
               else 0.0
               end
      target=old if target<=0
      app_targets[persistent_id(e).to_s]={'entity'=>e,'kind'=>kind,'old'=>old,'target'=>target}
      app_delta_sum += target-old
    end
    top_front_raise=[overrides['column_top_front_raise_mm'].to_f,0.0].max
    total_compensation=delta+app_delta_sum+top_front_raise

    # v5.6.39: validate against an ABSOLUTE canonical target whenever possible.
    # The target lower edge of the top front follows the appliance stack, while the
    # top edge follows cabinet H. Therefore changing H can never become a random gap.
    top_ref=column_top_front_reference(definition, payload)
    predicted_top_h=nil
    if top_front && !top_ref.empty?
      predicted_stack_top=stack_top.to_f + delta.to_f + app_delta_sum.to_f
      predicted_z0=predicted_stack_top + top_ref['top_front_stack_offset_mm'].to_f + top_front_raise
      predicted_z1=h - top_ref['top_reveal_mm'].to_f
      predicted_top_h=predicted_z1-predicted_z0
      return definition if predicted_top_h < min_top_height
    elsif top_front
      top_old=(top_front.bounds.max.z-top_front.bounds.min.z).to_mm
      predicted_top_h=top_old-total_compensation
      return definition if predicted_top_h < min_top_height
    end

    lower_front_codes=[]
    if lower_front && desired_lower>0 && delta.abs>=0.01
      new_lower=[current_lower_h+delta,50.0].max
      scale_entity_from_bottom_z!(lower_front,new_lower)
      code=lower_front.get_attribute(PART_DICT,'code','').to_s
      update_front_cut_height!(lower_front,new_lower,part_overrides,false)
      lower_front_codes << {'code'=>code,'old_length'=>current_lower_h.round(3),'new_length'=>new_lower.round(3)} unless code.empty?
    end

    # Krejt stack-u teknik zhvendoset 1:1 me ndryshimin e derës poshtë.
    stack_roles=%w[ApplianceVolume ApplianceSupportBottom ApplianceSupportTop]
    stack_members=[]
    ents.each do |e|
      next unless e && e.valid? && e.respond_to?(:get_attribute)
      role=e.get_attribute(PART_DICT,'role','').to_s
      next if role.empty? || %w[SideLeft SideRight Back Top Bottom].include?(role) || top_fronts.include?(e) || e==lower_front
      next if role.start_with?('Hardware') || %w[GolaAssembly GolaProfile Handle Leg Plinth].include?(role)
      in_stack = stack_roles.include?(role) ||
        (role != 'Front' && e.bounds.max.z.to_mm >= base_plane-1.0 && e.bounds.min.z.to_mm <= stack_top+1.0)
      stack_members << e if in_stack
    end
    stack_members.uniq.each { |e| translate_entity_mm(e,0,0,delta) } if delta.abs>=0.01

    # Furra/mikrovala janë zona të redaktueshme. Kur ndryshon lartësia e njërës,
    # gjithçka SIPËR saj zhvendoset me të njëjtën diferencë.
    app_changes=[]
    apps.sort_by{|e|e.bounds.min.z}.each do |e|
      rec=app_targets[persistent_id(e).to_s]
      next unless rec
      old=rec['old'].to_f; target=rec['target'].to_f; diff=target-old
      next if diff.abs<0.01
      old_top=e.bounds.max.z.to_mm
      z0=e.bounds.min.z.to_mm
      resize_entity_parent_axis_bounds!(e,2,z0,z0+target)
      stack_members.uniq.each do |m|
        next if m==e || !m.valid?
        translate_entity_mm(m,0,0,diff) if m.bounds.min.z.to_mm >= old_top-1.0
      end
      app_changes << {'code'=>e.get_attribute(PART_DICT,'code','').to_s,'kind'=>rec['kind'],'old_height'=>old.round(3),'new_height'=>target.round(3),'delta'=>diff.round(3)}
    end

    top_front_codes=[]
    if top_front
      old=(top_front.bounds.max.z-top_front.bounds.min.z).to_mm
      newh=old
      if !top_ref.empty?
        # Re-read the REAL final stack after lower-front and appliance edits.
        final_stack_top = if !apps.empty?
                            apps.map{|e|e.bounds.max.z.to_mm}.max
                          elsif !supports_all.empty?
                            supports_all.map{|e|e.bounds.max.z.to_mm}.max
                          else
                            stack_top.to_f + delta.to_f + app_delta_sum.to_f
                          end
        new_z0 = final_stack_top.to_f + top_ref['top_front_stack_offset_mm'].to_f + top_front_raise
        new_z1 = h - top_ref['top_reveal_mm'].to_f
        newh = new_z1-new_z0
        if newh>=min_top_height
          resize_entity_parent_axis_bounds!(top_front,2,new_z0,new_z1)
        end
      elsif total_compensation.abs>=0.01
        newh=old-total_compensation
        scale_entity_from_top_z!(top_front,newh) if newh>=min_top_height
      end
      if newh>=min_top_height
        code=top_front.get_attribute(PART_DICT,'code','').to_s
        update_front_cut_height!(top_front,newh,part_overrides,false)
        top_front_codes << {'code'=>code,'old_length'=>old.round(3),'new_length'=>newh.round(3)} unless code.empty?
      end
    end

    new_lower_h = lower_front ? (lower_front.bounds.max.z-lower_front.bounds.min.z).to_mm : 0.0
    oven_rec=app_targets.values.find{|x|x['kind']=='OVEN'}
    micro_rec=app_targets.values.find{|x|x['kind']=='MICROWAVE'}
    final_stack_top_meta = if !apps.empty?
                             apps.map{|e|e.bounds.max.z.to_mm}.max
                           elsif !supports_all.empty?
                             supports_all.map{|e|e.bounds.max.z.to_mm}.max
                           else
                             0.0
                           end
    final_top_h_meta = top_front ? (top_front.bounds.max.z-top_front.bounds.min.z).to_mm : 0.0
    meta={
      'mode'=>'APPLIANCE_STACK_ABSOLUTE_AUTO_TOP_V5639','base_plane_mm'=>base_plane.round(3),'target_bottom_mm'=>desired_plane.round(3),'lower_delta_mm'=>delta.round(3),
      'appliance_delta_mm'=>app_delta_sum.round(3),'top_front_raise_mm'=>top_front_raise.round(3),'total_compensation_mm'=>total_compensation.round(3),
      'lower_fronts'=>lower_front_codes,'top_fronts'=>top_front_codes,'appliance_changes'=>app_changes,
      'stack_members_moved'=>stack_members.map{|e| e.get_attribute(PART_DICT,'code','').to_s}.reject(&:empty?),
      'stack_member_count'=>stack_members.length,'lock_total_height'=>true,'compensation_mode'=>'TOP_FRONT_AUTO',
      'final_stack_top_mm'=>final_stack_top_meta.to_f.round(3),'final_top_front_height_mm'=>final_top_h_meta.to_f.round(3),
      'canonical_top_reference'=>top_ref
    }
    overrides['column_bottom_section_mm']=desired_plane.round(3)
    overrides['column_lower_front_height_mm']=new_lower_h.round(3) if new_lower_h>0
    overrides['column_oven_height_mm']=oven_rec['target'].to_f.round(3) if oven_rec
    overrides['column_microwave_height_mm']=micro_rec['target'].to_f.round(3) if micro_rec
    overrides['column_top_front_raise_mm']=top_front_raise.round(3)
    overrides['column_lock_total_height']=true
    overrides['column_compensation_mode']='TOP_FRONT_AUTO'
    overrides['column_adjustment_active']=true
    overrides['column_adjustment_json']=JSON.generate(meta)
    definition.set_attribute(DICT,'column_bottom_section_mm',desired_plane.round(3))
    definition.set_attribute(DICT,'column_lower_front_height_mm',new_lower_h.round(3)) if new_lower_h>0
    definition.set_attribute(DICT,'column_oven_height_mm',oven_rec['target'].to_f.round(3)) if oven_rec
    definition.set_attribute(DICT,'column_microwave_height_mm',micro_rec['target'].to_f.round(3)) if micro_rec
    definition.set_attribute(DICT,'column_top_front_raise_mm',top_front_raise.round(3))
    definition.set_attribute(DICT,'column_lock_total_height',true)
    definition.set_attribute(DICT,'column_compensation_mode','TOP_FRONT_AUTO')
    definition.set_attribute(DICT,'column_adjustment_active',true)
    definition.set_attribute(DICT,'column_adjustment_json',JSON.generate(meta))
    definition.set_attribute(DICT,'column_appliance_lock_engine','V5.6.39_ABSOLUTE_TOP_FRONT_LOCK')
    definition.set_attribute(DICT,'column_appliance_space_fixed',true)
    definition.set_attribute(DICT,'part_overrides_json',JSON.generate(part_overrides))
    definition
  rescue => e
    puts("AJ Cabinet column editor warning: #{e.message}")
    definition
  end

  # v5.6.5 — Column AUTO dimensions are state, not manual panel overrides.
  # Older builds stored the calculated lower/top front length in part_overrides_json.
  # On the next rebuild (for example when GOLA is turned off) that value could be
  # applied once as panel geometry and then a second time by the column AUTO engine.
  # Remove only those legacy AUTO lengths. A true manual panel edit is marked with
  # geometry_override=true and is therefore preserved.
  def scrub_legacy_column_auto_front_overrides!(req)
    return req unless bool_value(req['column_adjustment_active'], false)
    meta_raw = req['column_adjustment_json']
    meta = meta_raw.is_a?(Hash) ? meta_raw : (JSON.parse(meta_raw.to_s) rescue {})
    codes = []
    %w[lower_fronts top_fronts].each do |key|
      Array(meta[key]).each do |row|
        code = row.is_a?(Hash) ? row['code'].to_s : ''
        codes << code unless code.empty?
      end
    end
    return req if codes.empty?
    po = part_override_map_from_request(req)
    changed = false
    codes.uniq.each do |code|
      ov = po[code]
      next unless ov.is_a?(Hash)
      # Manual dimensions from the panel editor are explicit and must win.
      next if bool_value(ov['geometry_override'], false)
      if ov.key?('length')
        ov = ov.dup
        ov.delete('length')
        po[code] = ov
        changed = true
      end
    end
    if changed
      req['part_overrides'] = po
      req['part_overrides_json'] = JSON.generate(po)
    end
    req
  rescue => e
    puts("AJ Cabinet column override scrub warning: #{e.message}")
    req
  end

  # v5.6.42 — COMPONENT EDITOR GOLA COLUMN SNAPSHOT LOCK
  # "Edito Komponentat" changes the outside W/H/D of the whole cabinet. For a GOLA
  # oven/microwave column the CURRENT appliance stack is manufacturing state and must
  # not be inferred again from the base template. Capture that state before rebuild,
  # then feed it into the exact same Column Editor engine. This keeps the lower front,
  # oven, microwave and their supports absolute; the upper AUTO front absorbs delta-H.
  def inject_component_editor_gola_column_snapshot!(req, inst)
    return req unless req.is_a?(Hash) && inst && inst.valid?
    return req unless bool_value(req['component_editor_native_gola'], false) || bool_value(req['component_editor_lock_column_state'], false)
    definition = inst.definition
    return req unless definition && definition.get_attribute(DICT,'source','').to_s == 'gola'

    # If the user already edited the column, those persisted values are the source of
    # truth and merge_preserved_overrides will restore them. Do not replace them with a
    # measurement from potentially already-damaged visible geometry.
    return req if bool_value(definition.get_attribute(DICT,'column_adjustment_active',false), false)

    info = column_info_for(inst)
    return req unless info.is_a?(Hash) && bool_value(info['is_column'], false)

    out = req.dup
    family = info['column_type'].to_s.upcase
    if family == 'FRIDGE'
      fr = info['fridge_fronts'].is_a?(Hash) ? info['fridge_fronts'] : {}
      bottom_h = fr.dig('bottom','height_mm').to_f
      middle_h = fr.dig('middle','height_mm').to_f
      out['column_fridge_bottom_front_height_mm'] = bottom_h.round(3) if bottom_h > 0
      out['column_fridge_middle_front_height_mm'] = middle_h.round(3) if middle_h > 0
      out['column_compensation_mode'] = 'FRIDGE_TOP_FRONT_AUTO'
    else
      bottom_section = info['bottom_section_mm'].to_f
      lower_h = info['lower_front_height_mm'].to_f
      out['column_bottom_section_mm'] = bottom_section.round(3) if bottom_section > 0
      out['column_lower_front_height_mm'] = lower_h.round(3) if lower_h > 0

      Array(info['appliances']).each do |app|
        next unless app.is_a?(Hash)
        h = app['height_mm'].to_f
        next unless h > 0
        case app['kind'].to_s.upcase
        when 'OVEN'
          out['column_oven_height_mm'] = h.round(3)
        when 'MICROWAVE'
          out['column_microwave_height_mm'] = h.round(3)
        end
      end
      out['column_top_front_raise_mm'] = [info['top_front_raise_mm'].to_f, 0.0].max.round(3)
      out['column_compensation_mode'] = 'TOP_FRONT_AUTO'
    end

    out['column_lock_total_height'] = true
    out['column_adjustment_active'] = true
    out['component_editor_column_snapshot_engine'] = 'V5.6.42_CURRENT_GEOMETRY_TO_COLUMN_ENGINE'
    out
  rescue => e
    puts("AJ Cabinet component editor GOLA snapshot warning: #{e.message}")
    req
  end

  # v5.6.44 — remove only the legacy AUTO snapshot created by Edito Komponentat.
  # A normal W/H/D resize must behave exactly like the standard cabinet and must NOT
  # silently turn on Column Editor state. Explicit Column Editor edits are preserved:
  # after such an edit the legacy component-editor marker is no longer carried forward.
  def scrub_legacy_gola_component_snapshot!(req, definition)
    return req unless req.is_a?(Hash) && definition
    marker = definition.get_attribute(DICT,'component_editor_column_snapshot_engine','').to_s
    return req if marker.empty?
    return req unless marker.include?('CURRENT_GEOMETRY_TO_COLUMN_ENGINE') || marker.include?('V5.6.42')
    out = req.dup
    %w[
      column_bottom_section_mm column_lower_front_height_mm
      column_fridge_bottom_front_height_mm column_fridge_middle_front_height_mm
      column_oven_height_mm column_microwave_height_mm column_top_front_raise_mm
      column_lock_total_height column_compensation_mode column_adjustment_active
      column_adjustment_json
    ].each { |k| out.delete(k) }
    out['column_adjustment_active']=false
    out['column_adjustment_json']=''
    out['column_compensation_mode']=''
    out['component_editor_column_snapshot_engine']=''
    out['component_editor_legacy_snapshot_scrubbed']=true
    out
  rescue => e
    puts("AJ Cabinet legacy GOLA component snapshot scrub warning: #{e.message}")
    req
  end

  # Explicit equal reveals across a two-door cabinet: 4 + 494 + 4 + 494 + 4 = 1000.
  # Crucially, never derive the cabinet centre from an existing (possibly wrong) door gap.
  def apply_user_door_gap!(definition, req)
    enabled = req['door_gap_enabled'] == true || req['door_gap_enabled'].to_s == 'true'
    definition.set_attribute(DICT, 'door_gap_enabled', enabled)
    single = [[req.fetch('door_single_gap_mm', 4.0).to_f, 0.0].max, 30.0].min
    double = [[req.fetch('door_double_gap_mm', 4.0).to_f, 0.0].max, 30.0].min
    definition.set_attribute(DICT, 'door_single_gap_mm', single)
    definition.set_attribute(DICT, 'door_double_gap_mm', double)
    split_enabled = req['door_split_side_enabled'] == true || req['door_split_side_enabled'].to_s == 'true'
    side_gap = [[req.fetch('door_split_side_mm', double).to_f, 0.0].max, 30.0].min
    configured_centre = [[req.fetch('door_split_center_mm', 4.0).to_f, 0.0].max, 30.0].min
    configured_right = [[req.fetch('door_split_right_mm', side_gap).to_f, 0.0].max, 30.0].min
    centre_gap = split_enabled ? configured_centre : double
    outer_gap = split_enabled ? side_gap : double
    right_gap = split_enabled ? configured_right : double
    definition.set_attribute(DICT, 'door_split_side_enabled', split_enabled)
    definition.set_attribute(DICT, 'door_split_side_mm', side_gap)
    definition.set_attribute(DICT, 'door_split_center_mm', configured_centre)
    definition.set_attribute(DICT, 'door_split_right_mm', configured_right)
    top_gap = [[req.fetch('door_top_gap_mm', 3.0).to_f, 0.0].max, 30.0].min
    bottom_gap = [[req.fetch('door_bottom_gap_mm', 3.0).to_f, 0.0].max, 30.0].min
    definition.set_attribute(DICT, 'door_top_gap_mm', top_gap)
    definition.set_attribute(DICT, 'door_bottom_gap_mm', bottom_gap)
    return unless enabled

    # Only direct part groups have bounds in the cabinet definition's coordinates.
    # Descendant groups have parent-local bounds; mixing their bounds gives false gaps.
    parts = definition.entities.to_a.select do |e|
      next false unless e.is_a?(Sketchup::Group) || e.is_a?(Sketchup::ComponentInstance)
      role = e.get_attribute(PART_DICT, 'role', '').to_s.downcase
      name = e.name.to_s.downcase
      role == 'front' || role == 'door' || (role.empty? && name.match?(/\A(?:dera|derë)\b/))
    end
    if parts.empty?
      puts 'AJ DoorGap: no direct fronts detected; skipped rather than corrupt nested coordinates.'
      return
    end
    # Overlapping vertical extents denote left/right doors in the same row.
    rows = []
    parts.sort_by { |g| [g.bounds.min.z, g.bounds.min.x] }.each do |front|
      match = rows.find do |row|
        a = row.first.bounds; b = front.bounds
        overlap = [a.max.z, b.max.z].min - [a.min.z, b.min.z].max
        overlap > [a.depth, b.depth].min * 0.5
      end
      match ? match << front : rows << [front]
    end
    cabinet_width = req['width'].to_f
    return if cabinet_width <= 0
    width = cabinet_width.mm
    # Cabinet geometry is generated at x=0..width or x=-width/2..width/2.
    # Prefer the actual body bounds (not front bounds) to find the outer left edge.
    body = definition.entities.to_a.select do |e|
      next false unless e.is_a?(Sketchup::Group) || e.is_a?(Sketchup::ComponentInstance)
      role = e.get_attribute(PART_DICT,'role','').to_s.downcase
      %w[sideleft sideright bottom top].include?(role)
    end
    base_x = if body.empty?
      # Parametric cabinets normally use zero as the left edge.
      0.mm
    else
      extrema = body.map { |e| e.bounds.min.x }
      extrema.min
    end
    # Vertical reveal is independent from the horizontal reveal.
    # Only full-height doors are resized: never stretch separate drawers/stacked fronts.
    cabinet_height = req['height'].to_f
    vertical_applied = 0
    if cabinet_height > top_gap + bottom_gap + 60.0
      body_z = if body.empty?
        0.mm
      else
        body.map { |e| e.bounds.min.z }.min
      end
      desired_bottom = body_z + bottom_gap.mm
      desired_top = body_z + cabinet_height.mm - top_gap.mm
      desired_height = desired_top - desired_bottom
      parts.each do |front|
        old_bounds = front.bounds
        # Full-height means a front originally spanning the cabinet's full vertical region.
        next if old_bounds.depth < cabinet_height.mm * 0.70
        next if (old_bounds.min.z - body_z).abs > cabinet_height.mm * 0.20
        next if (body_z + cabinet_height.mm - old_bounds.max.z).abs > cabinet_height.mm * 0.20
        next if old_bounds.depth <= 0 || desired_height <= 0
        front.transform!(Geom::Transformation.scaling(
          Geom::Point3d.new(old_bounds.center.x, old_bounds.center.y, old_bounds.min.z),
          1, 1, desired_height / old_bounds.depth
        ))
        front.transform!(Geom::Transformation.translation([0, 0, desired_bottom - front.bounds.min.z]))
        measured_bottom = (front.bounds.min.z - body_z).to_mm
        measured_top = (body_z + cabinet_height.mm - front.bounds.max.z).to_mm
        if (measured_bottom - bottom_gap).abs > 0.1 || (measured_top - top_gap).abs > 0.1
          raise "Gap vertikal: lart #{measured_top.round(3)} mm, poshte #{measured_bottom.round(3)} mm."
        end
        vertical_applied += 1
        front.set_attribute(PART_DICT, 'door_top_gap_mm', top_gap)
        front.set_attribute(PART_DICT, 'door_bottom_gap_mm', bottom_gap)
      end
    end
    if cabinet_height > top_gap + bottom_gap + 60.0 && vertical_applied == 0
      puts('AJ DoorGap: Nuk u gjet dere me lartesi te plote; gap-i vertikal nuk u aplikua.')
    end
    rows.each do |row|
      row.sort_by! { |g| g.bounds.center.x }
      if row.size == 2
        next if width <= (outer_gap + centre_gap + right_gap + 60.0).mm
        target_w = (width - (outer_gap + centre_gap + right_gap).mm) / 2.0
        targets = [[base_x + outer_gap.mm, target_w],
                   [base_x + outer_gap.mm + target_w + centre_gap.mm, target_w]]
        row.zip(targets).each do |g, (target_left, target_width)|
          bounds = g.bounds
          old_width = bounds.width
          next if old_width <= 0 || target_width <= 30.mm
          # Transform with a pivot in actual parent coordinate space.
          factor = target_width / old_width
          g.transform!(Geom::Transformation.scaling(Geom::Point3d.new(bounds.min.x, bounds.center.y, bounds.center.z), factor, 1, 1))
          g.transform!(Geom::Transformation.translation([target_left - g.bounds.min.x, 0, 0]))
          g.set_attribute(PART_DICT, 'door_width_gap_mm', outer_gap)
          g.set_attribute(PART_DICT, 'door_centre_gap_mm', centre_gap)
        end
        left, right = row
        actual_left = (left.bounds.min.x - base_x).to_mm
        actual_gap = (right.bounds.min.x - left.bounds.max.x).to_mm
        actual_right = (base_x + width - right.bounds.max.x).to_mm
        puts("AJ DoorGap CHECK: cabinet=#{cabinet_width.round(2)}mm requested=#{double}mm left=#{actual_left.round(3)}mm centre=#{actual_gap.round(3)}mm right=#{actual_right.round(3)}mm")
        { 'majtas' => [actual_left, outer_gap], 'mes' => [actual_gap, centre_gap], 'djathtas' => [actual_right, right_gap] }.each do |side, values|
          measured, expected = values
          if (measured - expected).abs > 0.1
            raise "Gap #{side}: u kërkua #{expected} mm, u mat #{measured.round(3)} mm."
          end
        end
      elsif row.size == 1
        g = row.first
        old_w = g.bounds.width
        target_width = width - 2.0 * single.mm
        next if old_w <= 0 || target_width <= 30.mm
        g.transform!(Geom::Transformation.scaling(Geom::Point3d.new(g.bounds.min.x, g.bounds.center.y, g.bounds.center.z), target_width / old_w, 1, 1))
        g.transform!(Geom::Transformation.translation([base_x + single.mm - g.bounds.min.x, 0, 0]))
        measured_l = (g.bounds.min.x - base_x).to_mm
        measured_r = (base_x + width - g.bounds.max.x).to_mm
        raise "Gap nje dere: kerkohen #{single} mm, dalin #{measured_l.round(3)} / #{measured_r.round(3)} mm" if (measured_l - single).abs > 0.1 || (measured_r - single).abs > 0.1
        g.set_attribute(PART_DICT, 'door_width_gap_mm', single)
      end
    end
  end

  def update_cabinet(req)
    inst = find_instance(req['pid'])
    raise 'Korpusi nuk u gjet.' unless inst
    d = inst.definition
    code = d.get_attribute(DICT, 'code', '')
    source = d.get_attribute(DICT, 'source', 'catalog')
    # v5.6.44: total-dimension edits on GOLA use the same standard-source anchors as
    # catalogue cabinets. Do NOT auto-enable the Column Editor snapshot here.
    req = merge_preserved_overrides(d, req || {})
    req = scrub_legacy_gola_component_snapshot!(req, d) if source == 'gola'
    scrub_legacy_column_auto_front_overrides!(req)
    normalize_panel_thickness_request!(req, d)
    dims = [req['width'].to_f, req['height'].to_f, req['depth'].to_f]
    raise 'Dimensionet duhet të jenë pozitive.' if dims.any? { |v| v <= 0 }
    if source == 'component_finder'
      return resize_component_finder_cabinet!(inst, dims, req)
    end
    payload = load_template(code, source)
    model = Sketchup.active_model
    model.start_operation('Redakto korpusin AJ Cabinet', true)
    tr = inst.transformation
    old_bottom_z = inst.bounds.min.z
    old_name = d.name
    new_def = source == 'gola' ? build_gola_definition(payload, dims, req) : build_parametric_definition(payload, dims, req)
    apply_user_door_gap!(new_def,req)
    new_def.name = unique_definition_name(old_name)
    new_inst = model.active_entities.add_instance(new_def, tr)
    dz_floor = old_bottom_z - new_inst.bounds.min.z
    new_inst.transform!(Geom::Transformation.translation([0,0,dz_floor])) if dz_floor.abs > 0.001
    model.selection.clear; model.selection.add(new_inst)
    inst.erase!
    reapply_role_texture_materials(new_inst)
    model.commit_operation
    refresh_ui
  rescue
    model.abort_operation rescue nil
    raise
  end


  def cabinet_parts_payload(pid)
    inst = find_instance(pid)
    raise 'Zgjidh një korpus.' unless inst
    rows = dynamic_parts_for(inst)
    {
      'pid'=>persistent_id(inst),
      'cabinet'=>inst.definition.get_attribute(DICT,'name',inst.definition.name),
      'source'=>inst.definition.get_attribute(DICT,'source','catalog'),
      'rows'=>rows,
      'hardware'=>hardware_config_for(inst.definition),
      'gola'=>{
        'orientation'=>inst.definition.get_attribute(DICT,'gola_orientation',''),
        'placement'=>inst.definition.get_attribute(DICT,'gola_placement',''),
        'profile_system'=>inst.definition.get_attribute(DICT,'gola_profile_system',''),
        'finish'=>inst.definition.get_attribute(DICT,'profile_finish',''),
        'upper_opening_mm'=>inst.definition.get_attribute(DICT,'gola_upper_gap_mm',0).to_f,
        'central_opening_mm'=>inst.definition.get_attribute(DICT,'gola_central_gap_mm',0).to_f,
        'vertical_spacer_mm'=>inst.definition.get_attribute(DICT,'gola_vertical_spacer_mm',0).to_f,
        'mount_mode'=>inst.definition.get_attribute(DICT,'gola_mount_mode','').to_s,
        'side'=>inst.definition.get_attribute(DICT,'gola_side','').to_s,
        'enabled'=>inst.definition.get_attribute(DICT,'gola_enabled',inst.definition.get_attribute(DICT,'source','catalog')=='gola') ? true : false
      }
    }
  end

  def reapply_role_texture_materials(inst)
    return unless inst && inst.respond_to?(:definition)
    role_map = parse_json_attribute(inst.definition, 'role_texture_materials_json', {})
    return if role_map.empty?
    records = user_materials.each_with_object({}) { |r,h| h[r['id'].to_s] = r }
    manager = component_finder_material_manager
    role_map.each do |role, cfg|
      record = records[cfg['id'].to_s]
      mat = if record
              sketchup_material_from_user_record(record)
            elsif !cfg['path'].to_s.empty? && File.file?(cfg['path'].to_s)
              sketchup_material_from_external_path(cfg['path'].to_s)
            end
      next unless mat
      targets = part_entities_recursive(inst.definition.entities).select do |e|
        e.respond_to?(:get_attribute) && role_matches_group?(role, e.get_attribute(PART_DICT,'role','').to_s)
      end
      next if targets.empty?
      orientation = cfg['orientation'].to_s == 'vertical' ? 'vertical' : 'horizontal'
      mapping_mode = cfg['mode'].to_s == 'real' ? 'real' : 'stretch'
      texture_scale = cfg['scale'].to_f
      texture_scale = 1.0 if texture_scale <= 0
      if manager && manager.respond_to?(:position_material_on_entities) && mat.texture
        manager.position_material_on_entities(targets, mat, orientation: orientation, scale: texture_scale, mode: mapping_mode, scope: 'definition')
      else
        targets.each { |e| apply_material_recursive(e, mat) }
      end
    end
  rescue => e
    puts("AJ Cabinet: reapply material mapping warning: #{e.message}")
  end

  def rebuild_with_part_overrides(inst, part_overrides, operation_name = 'AJ Cabinet - Redakto pjesën', refresh_after = true)
    d = inst.definition
    code = d.get_attribute(DICT, 'code', '')
    source = d.get_attribute(DICT, 'source', 'catalog')
    if source == 'component_finder'
      return apply_component_finder_part_overrides!(inst, part_overrides, operation_name, refresh_after)
    end
    payload = load_template(code, source)
    dims = [d.get_attribute(DICT,'width_mm',0).to_f,d.get_attribute(DICT,'height_mm',0).to_f,d.get_attribute(DICT,'depth_mm',0).to_f]
    req = preserved_definition_overrides(d)
    req['part_overrides'] = part_overrides
    model = Sketchup.active_model
    model.start_operation(operation_name, true)
    tr = inst.transformation
    new_def = source == 'gola' ? build_gola_definition(payload, dims, req) : build_parametric_definition(payload, dims, req)
    new_inst = model.active_entities.add_instance(new_def, tr)
    model.selection.clear
    model.selection.add(new_inst)
    inst.erase!
    model.commit_operation
    if refresh_after
      refresh_ui
      UI.start_timer(0.1, false) { sync_selection_to_ui }
    end
    new_inst
  rescue
    model.abort_operation rescue nil
    raise
  end

  def update_part(req)
    inst = find_instance(req['pid'])
    raise 'Korpusi nuk u gjet.' unless inst
    code = req['code'].to_s
    raise 'Pjesa nuk u zgjodh.' if code.empty?
    current = dynamic_parts_for(inst).find { |p| p['code'].to_s == code }
    raise 'Pjesa nuk u gjet.' unless current
    overrides = part_overrides_for(inst.definition)
    ov = (overrides[code] || {}).dup
    dimension_changed = false
    %w[length width thickness].each do |k|
      v = req[k]
      if !v.nil? && v.to_f > 0
        ov[k] = v.to_f
        dimension_changed = true
      end
    end
    # Distinguish a deliberate panel edit from dimensions generated automatically
    # by the column compensation engine. This flag prevents AUTO cleanup from
    # deleting a dimension the user explicitly applied to a panel.
    ov['geometry_override'] = true if dimension_changed
    %w[material decor grain notes].each do |k|
      ov[k] = req[k].to_s if req.key?(k)
    end
    ov['edge'] = normalize_edge(req['edge']) if req.key?('edge')
    ov['ops'] = req['ops'].is_a?(Array) ? req['ops'] : ov['ops'] if req.key?('ops')
    overrides[code] = ov
    rebuild_with_part_overrides(inst, overrides, 'AJ Cabinet - Ndrysho dimensionet e pjesës')
  end

  def auto_edge_fronts(req)
    inst = find_instance(req['pid'])
    raise 'Korpusi nuk u gjet.' unless inst
    overrides = part_overrides_for(inst.definition)
    dynamic_parts_for(inst).each do |part|
      next unless part['role'].to_s == 'Front'
      code = part['code'].to_s
      next if code.empty?
      ov = (overrides[code] || {}).dup
      ov['edge'] = {
        'top'=>'ABS','bottom'=>'ABS','left'=>'ABS','right'=>'ABS',
        'material'=>(req['material'].to_s.empty? ? 'ABS' : req['material'].to_s),
        'thickness_mm'=>(req['thickness_mm'].to_f > 0 ? req['thickness_mm'].to_f : 1.0)
      }
      overrides[code] = ov
    end
    rebuild_with_part_overrides(inst, overrides, 'AJ Cabinet - Auto Edge frontet')
  end

  def automatic_edge_for_role(role, material, thickness)
    r = role.to_s
    base = {'top'=>'None','bottom'=>'None','left'=>'None','right'=>'None','material'=>material,'thickness_mm'=>thickness}
    case r
    when 'GlassFrameStile', 'GlassFrameRail', 'GlassPane'
      base
    when 'Front', 'EndPanelLeft', 'EndPanelRight', 'FillerPanel', 'CornerBlindPanel', 'CornerPost'
      base.merge('top'=>'ABS','bottom'=>'ABS','left'=>'ABS','right'=>'ABS')
    when 'SideLeft', 'SideRight', 'Divider'
      base.merge('right'=>'ABS')
    when 'Bottom', 'Top', 'Shelf', 'ApplianceSupportBottom', 'ApplianceSupportTop'
      base.merge('bottom'=>'ABS')
    else
      base
    end
  end

  def auto_edge_project(req = {})
    material = req['material'].to_s.strip
    material = 'ABS' if material.empty?
    thickness = req['thickness_mm'].to_f
    thickness = 1.0 if thickness <= 0
    model = Sketchup.active_model
    model.start_operation('AJ Cabinet - Kantim automatik i projektit', true)
    changed = 0
    seen_defs = {}
    cabinet_instances.each do |inst|
      next unless inst && inst.valid?
      definition = inst.definition
      next if seen_defs[definition.object_id]
      seen_defs[definition.object_id] = true
      overrides = part_overrides_for(definition)
      touched = false
      dynamic_parts_for(inst).each do |part|
        role = part['role'].to_s
        next if %w[Back GlassPane GolaProfile GolaAssembly Plinth].include?(role) || role.start_with?('Hardware') || role.start_with?('Drawer')
        edge = automatic_edge_for_role(role, material, thickness)
        next unless %w[top bottom left right].any? { |side| edge[side] != 'None' }
        code = part['code'].to_s
        next if code.empty?
        ov = (overrides[code] || {}).dup
        ov['edge'] = edge
        overrides[code] = ov
        touched = true
      end
      if touched
        definition.set_attribute(DICT, 'part_overrides_json', JSON.generate(overrides))
        changed += 1
      end
    end
    model.commit_operation
    refresh_ui
    UI.messagebox("Kantimi automatik u aplikua në #{changed} tipe korpusesh.\nFrontet: 4 anë.\nAnësoret/ndarëset: skaji frontal.\nRaftet/fundi/tavani: skaji frontal.\nShpina dhe pjesët teknike: pa kant.")
  rescue
    model.abort_operation rescue nil
    raise
  end

  def reset_part_override(req)
    inst = find_instance(req['pid'])
    raise 'Korpusi nuk u gjet.' unless inst
    code = req['code'].to_s
    overrides = part_overrides_for(inst.definition)
    if component_finder_source?(inst.definition)
      model = Sketchup.active_model
      model.start_operation('AJ Cabinet - Rikthe pjesën nga Component Finder', true)
      inst.make_unique if inst.respond_to?(:make_unique)
      ensure_component_finder_parts!(inst)
      entity = part_group_by_code(inst.definition, code)
      raise 'Pjesa nuk u gjet.' unless entity
      l = entity.get_attribute(PART_DICT, 'cf_original_length_mm', 0).to_f
      w = entity.get_attribute(PART_DICT, 'cf_original_width_mm', 0).to_f
      t = entity.get_attribute(PART_DICT, 'cf_original_thickness_mm', 0).to_f
      scale_component_finder_part!(entity, l, w, t) if [l,w,t].all? { |v| v > 0 }
      original_material = entity.get_attribute(PART_DICT, 'cf_original_material', '').to_s
      if !original_material.empty?
        mat = model.materials[original_material] || model.materials.find { |m| m.display_name.to_s == original_material }
        apply_material_recursive(entity, mat) if mat
      end
      entity.delete_attribute(PART_DICT, 'edge_json') rescue nil
      entity.delete_attribute(PART_DICT, 'notes') rescue nil
      overrides.delete(code)
      inst.definition.set_attribute(DICT, 'part_overrides_json', JSON.generate(overrides))
      model.commit_operation
      refresh_ui
      UI.start_timer(0.1, false) { sync_selection_to_ui }
      return inst
    end
    overrides.delete(code)
    rebuild_with_part_overrides(inst, overrides, 'AJ Cabinet - Rikthe formulën e pjesës')
  rescue
    model.abort_operation rescue nil
    raise
  end

  def set_part_edge(req)
    inst = find_instance(req['pid'])
    raise 'Korpusi nuk u gjet.' unless inst
    code = req['code'].to_s
    overrides = part_overrides_for(inst.definition)
    ov = (overrides[code] || {}).dup
    ov['edge'] = normalize_edge(req['edge'] || {})
    overrides[code] = ov
    rebuild_with_part_overrides(inst, overrides, 'AJ Cabinet - Cakto kantimin')
  end

  def set_parts_edge_batch(req)
    items = Array(req['items']).select { |x| x.is_a?(Hash) && x['pid'].to_i > 0 && !x['code'].to_s.empty? }
    raise 'Nuk janë zgjedhur pjesë për kantim.' if items.empty?
    requested = req['edge'].is_a?(Hash) ? req['edge'] : {}
    grouped = items.group_by { |x| x['pid'].to_i }
    changed_parts = 0
    changed_cabinets = 0

    grouped.each do |pid, rows|
      inst = find_instance(pid)
      next unless inst
      current_rows = dynamic_parts_for(inst).each_with_object({}) { |p,h| h[p['code'].to_s] = p }
      overrides = part_overrides_for(inst.definition)
      touched = false
      rows.each do |row|
        code = row['code'].to_s
        current = current_rows[code] || {}
        ov = (overrides[code] || {}).dup
        edge = if ov.key?('edge')
                 normalize_edge(ov['edge'])
               else
                 normalize_edge(current['edge'] || {})
               end
        %w[top bottom left right].each do |side|
          value = requested[side]
          next if value.nil? || value.to_s.upcase == 'KEEP'
          edge[side] = value.to_s.upcase == 'NONE' ? 'None' : value.to_s
        end
        material = requested['material'].to_s.strip
        edge['material'] = material unless material.empty?
        thickness = requested['thickness_mm'].to_f
        edge['thickness_mm'] = thickness if thickness > 0
        color = requested['color'].to_s.strip
        edge['color'] = color unless color.empty?
        ov['edge'] = normalize_edge(edge)
        overrides[code] = ov
        touched = true
        changed_parts += 1
      end
      if touched
        rebuild_with_part_overrides(inst, overrides, 'AJ Cabinet - Editor Kantimi Multi', false)
        changed_cabinets += 1
      end
    end
    refresh_ui if changed_cabinets > 0
    UI.start_timer(0.1, false) { sync_selection_to_ui } if changed_cabinets > 0
    execute_js('window.AJ.status', "Kantimi u aplikua në #{changed_parts} pjesë / #{changed_cabinets} korpuse.")
    {'parts'=>changed_parts,'cabinets'=>changed_cabinets}
  end

  # v5.6.0 — Editor Kantimi modular: changes are staged in HTML and committed
  # once for the selected cabinet. This avoids rebuilding after every panel.
  def apply_part_edges_map(req)
    inst = find_instance(req['pid'])
    raise 'Korpusi nuk u gjet.' unless inst && inst.valid?
    items = Array(req['items']).select { |x| x.is_a?(Hash) && !x['code'].to_s.empty? && x['edge'].is_a?(Hash) }
    raise 'Nuk ka ndryshime të ruajtura për kantim.' if items.empty?

    current_rows = dynamic_parts_for(inst).each_with_object({}) { |p,h| h[p['code'].to_s] = p }
    overrides = part_overrides_for(inst.definition)
    changed = 0
    items.each do |row|
      code = row['code'].to_s
      next unless current_rows.key?(code)
      ov = (overrides[code] || {}).dup
      ov['edge'] = normalize_edge(row['edge'])
      overrides[code] = ov
      changed += 1
    end
    raise 'Asnjë pjesë valide nuk u gjet.' if changed <= 0

    rebuilt = rebuild_with_part_overrides(inst, overrides, 'AJ Cabinet - Ruaj kantimin e korpusit', false)
    refresh_ui
    UI.start_timer(0.1, false) { sync_selection_to_ui }
    {'parts'=>changed, 'cabinet_pid'=>(rebuilt && rebuilt.valid? ? persistent_id(rebuilt) : persistent_id(inst))}
  end

  def apply_part_material(req)
    inst = find_instance(req['pid'])
    raise 'Korpusi nuk u gjet.' unless inst
    code = req['code'].to_s
    overrides = part_overrides_for(inst.definition)
    ov = (overrides[code] || {}).dup
    ov['material'] = req['material'].to_s
    ov['decor'] = req['decor'].to_s
    overrides[code] = ov
    rebuild_with_part_overrides(inst, overrides, 'AJ Cabinet - Materiali i pjesës')
  end

  def add_axis_cylinder_part(parent_entities, center_mm, axis, radius_mm, length_mm, material, attrs = {})
    g = parent_entities.add_group
    center = Geom::Point3d.new(center_mm[0].to_f.mm, center_mm[1].to_f.mm, center_mm[2].to_f.mm)
    normal = case axis.to_s.downcase
             when 'x' then X_AXIS
             when 'y' then Y_AXIS
             else Z_AXIS
             end
    edges = g.entities.add_circle(center, normal, radius_mm.to_f.mm, 24)
    face = g.entities.add_face(edges)
    face.pushpull(length_mm.to_f.mm) if face
    g.material = material
    g.entities.grep(Sketchup::Face).each { |f| f.material = material; f.back_material = material }
    attrs.each { |k,v| g.set_attribute(PART_DICT, k.to_s, v) unless v.nil? }
    g.name = attrs['name'].to_s unless attrs['name'].to_s.empty?
    g
  rescue
    nil
  end

  def hardware_assignment_count_for_height(height_mm)
    h = height_mm.to_f
    return 2 if h <= 900
    return 3 if h <= 1500
    return 4 if h <= 2200
    5
  end

  # v5.6.3 — HINGE AXIS SAFE
  # Frontet e katalogut standard kanë gjerësinë në X dhe trashësinë në Y,
  # ndërsa disa mastera/GOLA mund të jenë të rrotulluar. Mos supozo boshtin:
  # gjej automatikisht boshtin horizontal më të gjatë të frontit.
  def hinge_front_axes(front)
    bb = front.bounds
    x_span = (bb.max.x - bb.min.x).to_mm.abs
    y_span = (bb.max.y - bb.min.y).to_mm.abs
    width_axis = x_span >= y_span ? :x : :y
    thickness_axis = width_axis == :x ? :y : :x
    {'width_axis'=>width_axis, 'thickness_axis'=>thickness_axis, 'x_span'=>x_span, 'y_span'=>y_span}
  rescue
    {'width_axis'=>:x, 'thickness_axis'=>:y, 'x_span'=>0.0, 'y_span'=>0.0}
  end

  def hinge_cup_geometry(front, side, center_offset_mm, along_mm, cup_depth_mm)
    bb = front.bounds
    axes = hinge_front_axes(front)
    side = side.to_s.downcase
    side = 'left' unless %w[left right top bottom].include?(side)
    offset = [center_offset_mm.to_f, 1.0].max
    depth = [cup_depth_mm.to_f, 1.0].max
    if axes['width_axis'] == :x
      panel_t = (bb.max.y - bb.min.y).to_mm.abs
      length = [[depth, panel_t - 2.0].min, 1.0].max
      y = bb.min.y.to_mm + 1.0
      if %w[top bottom].include?(side)
        x = along_mm.to_f
        z = side == 'top' ? bb.max.z.to_mm - offset : bb.min.z.to_mm + offset
      else
        x = side == 'left' ? bb.min.x.to_mm + offset : bb.max.x.to_mm - offset
        z = along_mm.to_f
      end
      [[x, y, z], 'y', length]
    else
      panel_t = (bb.max.x - bb.min.x).to_mm.abs
      length = [[depth, panel_t - 2.0].min, 1.0].max
      x = bb.min.x.to_mm + 1.0
      if %w[top bottom].include?(side)
        y = along_mm.to_f
        z = side == 'top' ? bb.max.z.to_mm - offset : bb.min.z.to_mm + offset
      else
        y = side == 'left' ? bb.min.y.to_mm + offset : bb.max.y.to_mm - offset
        z = along_mm.to_f
      end
      [[x, y, z], 'x', length]
    end
  end

  def add_hinge_mounting_plate(definition, front, side, along_mm, material, attrs = {})
    axes = hinge_front_axes(front)
    side = side.to_s.downcase
    side = 'left' unless %w[left right top bottom].include?(side)
    fb = front.bounds
    plate_t = 4.0
    plate_depth = 40.0
    plate_h = 24.0

    if %w[top bottom].include?(side)
      carcass = part_groups_by_role(definition, side == 'top' ? 'Top' : 'Bottom').first
      return nil unless carcass && carcass.valid?
      sb = carcass.bounds
      inner_z = side == 'top' ? sb.min.z.to_mm : sb.max.z.to_mm
      z0 = side == 'top' ? inner_z - plate_t : inner_z
      if axes['width_axis'] == :x
        x0 = along_mm.to_f - 15.0
        front_center = fb.center.y.to_mm
        dmin,dmax = sb.min.y.to_mm,sb.max.y.to_mm
        near_min = (front_center-dmin).abs <= (front_center-dmax).abs
        y0 = near_min ? dmin + 20.0 : dmax - 20.0 - plate_depth
        add_poly_box(definition.entities, box_vertices_mm(x0,y0,z0,30.0,plate_depth,plate_t), material, attrs)
      else
        y0 = along_mm.to_f - 15.0
        front_center = fb.center.x.to_mm
        dmin,dmax = sb.min.x.to_mm,sb.max.x.to_mm
        near_min = (front_center-dmin).abs <= (front_center-dmax).abs
        x0 = near_min ? dmin + 20.0 : dmax - 20.0 - plate_depth
        add_poly_box(definition.entities, box_vertices_mm(x0,y0,z0,plate_depth,30.0,plate_t), material, attrs)
      end
    else
      side_role = side == 'left' ? 'SideLeft' : 'SideRight'
      carcass_side = part_groups_by_role(definition, side_role).first
      return nil unless carcass_side && carcass_side.valid?
      sb = carcass_side.bounds
      if axes['width_axis'] == :x
        inner_x = side == 'left' ? sb.max.x.to_mm : sb.min.x.to_mm
        x0 = side == 'left' ? inner_x : inner_x - plate_t
        front_center = fb.center.y.to_mm
        dmin, dmax = sb.min.y.to_mm, sb.max.y.to_mm
        near_min = (front_center - dmin).abs <= (front_center - dmax).abs
        y0 = near_min ? dmin + 20.0 : dmax - 20.0 - plate_depth
        add_poly_box(definition.entities, box_vertices_mm(x0, y0, along_mm.to_f-12.0, plate_t, plate_depth, plate_h), material, attrs)
      else
        inner_y = side == 'left' ? sb.max.y.to_mm : sb.min.y.to_mm
        y0 = side == 'left' ? inner_y : inner_y - plate_t
        front_center = fb.center.x.to_mm
        dmin, dmax = sb.min.x.to_mm, sb.max.x.to_mm
        near_min = (front_center - dmin).abs <= (front_center - dmax).abs
        x0 = near_min ? dmin + 20.0 : dmax - 20.0 - plate_depth
        add_poly_box(definition.entities, box_vertices_mm(x0, y0, along_mm.to_f-12.0, plate_depth, plate_t, plate_h), material, attrs)
      end
    end
  rescue
    nil
  end

  def part_entities_recursive(entities, out = [])
    entities.to_a.each do |e|
      next unless e.valid? rescue next
      if e.is_a?(Sketchup::Group) || e.is_a?(Sketchup::ComponentInstance)
        out << e
        child_entities = e.is_a?(Sketchup::Group) ? e.entities : e.definition.entities
        part_entities_recursive(child_entities, out)
      end
    end
    out
  rescue
    out
  end

  def part_group_by_code(definition, code)
    part_entities_recursive(definition.entities).find { |e| e.get_attribute(PART_DICT,'code','').to_s == code.to_s }
  end

  def part_groups_by_role(definition, role)
    part_entities_recursive(definition.entities).select { |e| e.get_attribute(PART_DICT,'role','').to_s == role.to_s }
  end

  def apply_aventos_system_metadata(definition, payload)
    spec = payload['spec'] || {}
    av = spec['aventos'].is_a?(Hash) ? spec['aventos'] : (payload['aventos'].is_a?(Hash) ? payload['aventos'] : {})
    family = av['family'].to_s.upcase
    return definition if family.empty?

    definition.set_attribute(DICT, 'aventos_family', family)
    definition.set_attribute(DICT, 'aventos_model', av['model'].to_s)
    definition.set_attribute(DICT, 'aventos_front_mode', av['front_mode'].to_s)
    definition.set_attribute(DICT, 'aventos_linked_fronts', av['linked_fronts'].to_i)
    definition.set_attribute(DICT, 'aventos_open_together', !!av['open_together'])
    definition.set_attribute(DICT, 'aventos_pair_gap_mm', av['pair_gap_mm'].to_f)

    if family == 'HF'
      fronts = part_groups_by_role(definition, 'Front').sort_by { |g| g.bounds.center.z.to_f }
      fronts.first(2).each_with_index do |front, index|
        front.set_attribute(PART_DICT, 'opening_system', 'AVENTOS HF top')
        front.set_attribute(PART_DICT, 'opening_mode', 'BI_FOLD_LINKED')
        front.set_attribute(PART_DICT, 'opening_group', 'AVENTOS_HF_PAIR_1')
        front.set_attribute(PART_DICT, 'paired_front', true)
        front.set_attribute(PART_DICT, 'pair_index', index + 1)
        front.set_attribute(PART_DICT, 'pair_count', 2)
        front.set_attribute(PART_DICT, 'open_together', true)
        front.set_attribute(PART_DICT, 'pair_role', index.zero? ? 'LOWER_FRONT' : 'UPPER_FRONT')
      end
    end
    definition
  rescue
    definition
  end

  # v5.6.74 — production drawer box generator used by the dedicated GOLA editor.
  # Metal box families (TANDEMBOX / LEGRABOX / MERIVOBOX) generate ONLY the wooden
  # bottom panel. Their metal sides are hardware and must never pollute Cut List/Nesting.
  # Wooden runner systems may generate bottom + left/right side + back.
  def drawer_box_metal_system?(preset_code, preset = nil)
    code = preset_code.to_s.upcase
    construction = preset.is_a?(Hash) ? preset['construction'].to_s.downcase : ''
    return true if code =~ /(TANDEMBOX|LEGRABOX|MERIVOBOX)/
    construction.include?('sistem metalik')
  end

  def append_drawer_box_panels(definition, dims, overrides)
    cfg = if drawer_gola_editor_active?(overrides)
      drawer_gola_config_from_overrides(overrides)
    elsif drawer_standard_editor_active?(overrides)
      drawer_standard_config_from_overrides(overrides)
    else
      {}
    end
    return unless bool_value(cfg['enabled'], false)
    rows = cfg['rows'].to_a.select { |r| r.is_a?(Hash) && r['type'].to_s.downcase == 'drawer' }
    return if rows.empty?

    box_cfg = cfg['drawer_box'].is_a?(Hash) ? cfg['drawer_box'] : {}
    hw_cfg = hardware_config_from_request(overrides)
    preset_code = box_cfg['preset_code'].to_s.strip
    preset_code = hw_cfg.dig('drawer','preset_code').to_s.strip if preset_code.empty?
    preset = aux_preset('drawers', preset_code) || {}
    metal_system = drawer_box_metal_system?(preset_code, preset)
    box_mode = box_cfg['box_mode'].to_s
    metal_system = true if box_mode == 'metal_bottom_only'
    metal_system = false if box_mode == 'wood_box'

    w, _h, d = dims.map(&:to_f)
    panel_t = overrides['panel_thickness_mm'].to_f
    panel_t = INDUSTRIAL_DEFAULTS['body_thickness_mm'].to_f if panel_t <= 0
    panel_t = 18.0 if panel_t <= 0
    side_t = box_cfg['side_thickness_mm'].to_f
    side_t = preset['panel_thickness_mm'].to_f if side_t <= 0
    side_t = 16.0 if side_t <= 0
    bottom_t = box_cfg['bottom_thickness_mm'].to_f
    bottom_t = 16.0 if bottom_t <= 0
    side_h = box_cfg['drawer_side_height_mm'].to_f
    side_h = preset['side_height_mm'].to_f if side_h <= 0
    side_h = 120.0 if side_h <= 0
    width_ded = box_cfg['width_deduction_mm'].to_f
    width_ded = preset['side_clearance_total_mm'].to_f if width_ded <= 0
    width_ded = 42.0 if width_ded <= 0
    depth_ded = box_cfg['depth_deduction_mm'].to_f
    depth_ded = preset['depth_deduction_mm'].to_f if depth_ded <= 0
    depth_ded = 20.0 if depth_ded <= 0
    nominal_depth = box_cfg['nominal_depth_mm'].to_f
    nominal_depth = preset['nominal_length_mm'].to_f if nominal_depth <= 0
    nominal_depth = [d - 55.0, 250.0].max if nominal_depth <= 0
    nominal_depth = [nominal_depth, d - 35.0].min

    inner_w = [w - 2.0 * panel_t, 80.0].max
    bottom_w = [inner_w - width_ded, 60.0].max
    bottom_d = [nominal_depth - depth_ded, 100.0].max
    bottom_d = [bottom_d, d - 45.0].min
    material_name = box_cfg['material'].to_s.strip
    material_name = INDUSTRIAL_DEFAULTS['body_material'].to_s if material_name.empty?
    mat = material_for(Sketchup.active_model, "DRAWER_BOX_#{material_name}", INDUSTRIAL_DEFAULTS['white_hex'])
    x0 = (w - bottom_w) / 2.0
    y0 = [box_cfg['front_inset_mm'].to_f, 35.0].max
    y0 = 35.0 if y0 <= 0

    rows.each_with_index do |row, idx|
      code = row['code'].to_s
      front = part_group_by_code(definition, code)
      next unless front && front.valid?
      bb = front.bounds
      z0 = bb.min.z.to_mm + [box_cfg['bottom_offset_from_front_mm'].to_f, 22.0].max
      # Keep the generated production panel inside the carcass envelope.
      z0 = [z0, panel_t + 5.0].max
      z0 = [z0, bb.max.z.to_mm - bottom_t - 8.0].min
      attrs = {
        'code'=>"DRAWER-BOTTOM-#{idx+1}-#{code}", 'name'=>"Fundi i sirtarit #{idx+1}",
        'role'=>'DrawerBottom', 'category'=>'DrawerBox', 'target_front'=>code,
        'drawer_system'=>preset_code, 'drawer_box_mode'=>(metal_system ? 'METAL_BOTTOM_ONLY' : 'WOOD_BOX'),
        'cut_length_mm'=>[bottom_w,bottom_d].max.round(3),
        'cut_width_mm'=>[bottom_w,bottom_d].min.round(3),
        'cut_thickness_mm'=>bottom_t.round(3), 'material'=>material_name, 'decor'=>'',
        'edge_json'=>JSON.generate({'top'=>'None','bottom'=>'None','left'=>'None','right'=>'None'}),
        'grain'=>'', 'nestable'=>true,
        'notes'=>(metal_system ? 'Sistem metalik: vetëm fundi druri llogaritet; anësoret janë pjesë e mekanizmit.' : 'Kuti druri: fund + anësore + shpinë.')
      }
      add_poly_box(definition.entities, box_vertices_mm(x0,y0,z0,bottom_w,bottom_d,bottom_t), mat, attrs)

      next if metal_system
      side_depth = bottom_d
      side_z = z0 + bottom_t
      left_x = x0
      right_x = x0 + bottom_w - side_t
      [left_x, right_x].each_with_index do |sx, si|
        add_poly_box(definition.entities, box_vertices_mm(sx,y0,side_z,side_t,side_depth,side_h), mat, {
          'code'=>"DRAWER-SIDE-#{idx+1}-#{si+1}-#{code}", 'name'=>"Anësor sirtari #{idx+1} #{si.zero? ? 'majtas' : 'djathtas'}",
          'role'=>(si.zero? ? 'DrawerSideLeft' : 'DrawerSideRight'), 'category'=>'DrawerBox','target_front'=>code,
          'drawer_system'=>preset_code,'cut_length_mm'=>side_depth.round(3),'cut_width_mm'=>side_h.round(3),'cut_thickness_mm'=>side_t.round(3),
          'material'=>material_name,'decor'=>'','edge_json'=>JSON.generate({}),'grain'=>'','nestable'=>true
        })
      end
      back_w = [bottom_w - 2.0*side_t, 40.0].max
      add_poly_box(definition.entities, box_vertices_mm(x0+side_t,y0+bottom_d-side_t,side_z,back_w,side_t,side_h), mat, {
        'code'=>"DRAWER-BACK-#{idx+1}-#{code}", 'name'=>"Shpina e sirtarit #{idx+1}", 'role'=>'DrawerBack','category'=>'DrawerBox','target_front'=>code,
        'drawer_system'=>preset_code,'cut_length_mm'=>back_w.round(3),'cut_width_mm'=>side_h.round(3),'cut_thickness_mm'=>side_t.round(3),
        'material'=>material_name,'decor'=>'','edge_json'=>JSON.generate({}),'grain'=>'','nestable'=>true
      })
    end
  rescue => e
    puts("AJ Cabinet drawer box warning: #{e.message}")
  end

  def append_hardware_systems(definition, payload, dims, overrides)
    cfg = resolved_hardware_config(overrides, payload)
    return if cfg['hinges'].empty? && cfg['drawer'].empty? && cfg['mechanisms'].empty?
    model = Sketchup.active_model
    metal = material_for(model, 'HARDWARE_METAL', '#7D858C')
    dark = material_for(model, 'HARDWARE_DARK', '#30363D')
    w, h, d = dims.map(&:to_f)

    cfg['hinges'].each do |part_code, assignment|
      front = part_group_by_code(definition, part_code)
      next unless front && front.valid?
      preset = aux_preset('hinges', assignment['preset_code']) || {}
      bb = front.bounds
      axes = hinge_front_axes(front)
      door_h = bb.height.to_mm
      door_w = axes['width_axis'] == :x ? (bb.max.x-bb.min.x).to_mm.abs : (bb.max.y-bb.min.y).to_mm.abs
      side = assignment['side'].to_s.downcase
      side = 'left' unless %w[left right top bottom].include?(side)
      count = assignment['count'].to_i
      count = hardware_assignment_count_for_height(%w[top bottom].include?(side) ? door_w : door_h) if count <= 0
      # v5.6.8: Edito Mekanizmat kontrollon edhe animacionin e hapjes, jo vetëm hardware-in.
      front.set_attribute(PART_DICT,'opening_side',side) rescue nil
      cup_r = [preset['cup_diameter_mm'].to_f / 2.0, 17.5].max
      cup_depth = preset['cup_depth_mm'].to_f
      cup_depth = 12.5 if cup_depth <= 0
      cup_edge = preset['cup_edge_distance_mm'].to_f
      cup_edge = 4.5 if cup_edge <= 0
      cup_center_offset = cup_r + cup_edge
      top = preset['top_offset_mm'].to_f
      bottom = preset['bottom_offset_mm'].to_f
      top = 100.0 if top <= 0
      bottom = 100.0 if bottom <= 0
      zmin = bb.min.z.to_mm
      zmax = bb.max.z.to_mm
      if %w[top bottom].include?(side)
        amin,amax = axes['width_axis'] == :x ? [bb.min.x.to_mm,bb.max.x.to_mm] : [bb.min.y.to_mm,bb.max.y.to_mm]
        positions = if count <= 2
                      [amin + bottom, amax - top]
                    else
                      first=amin+bottom; last=amax-top; step=(last-first)/[count-1,1].max
                      count.times.map{|ii| first+step*ii}
                    end
      else
        positions = if count <= 2
                      [zmin + bottom, zmax - top]
                    else
                      first = zmin + bottom
                      last = zmax - top
                      step = (last - first) / [count - 1, 1].max
                      count.times.map { |ii| first + step * ii }
                    end
      end
      positions.each_with_index do |along, i|
        cup_center, cup_axis, cup_len = hinge_cup_geometry(front, side, cup_center_offset, along, cup_depth)
        add_axis_cylinder_part(definition.entities, cup_center, cup_axis, cup_r, cup_len, metal, {
          'code'=>"HW-HINGE-#{part_code}-#{i+1}", 'name'=>"#{preset['manufacturer']} #{preset['model']} — menteshë #{i+1}",
          'role'=>'HardwareHinge', 'category'=>'Hardware', 'hardware_preset'=>assignment['preset_code'], 'target_part'=>part_code,
          'hinge_side'=>side, 'nestable'=>false
        })
        # v5.6.3: pllaka e montimit ndjek anësoren reale majtas/djathtas.
        # Mos përdor gjerësinë W si koordinatë të thellësisë — ai ishte shkaku
        # që dera e djathtë e dërgonte hardware-in prapa korpusit.
        add_hinge_mounting_plate(definition, front, side, along, dark, {
          'code'=>"HW-PLATE-#{part_code}-#{i+1}", 'name'=>'Pllakë montimi menteshe', 'role'=>'HardwareMountingPlate', 'category'=>'Hardware',
          'hardware_preset'=>assignment['preset_code'], 'target_part'=>part_code, 'hinge_side'=>side, 'nestable'=>false
        })
      end
    end

    drawer_cfg = cfg['drawer'] || {}
    unless drawer_cfg['preset_code'].to_s.empty?
      preset = aux_preset('drawers', drawer_cfg['preset_code']) || {}
      drawer_editor_cfg = if drawer_gola_editor_active?(overrides)
        drawer_gola_config_from_overrides(overrides)
      elsif drawer_standard_editor_active?(overrides)
        drawer_standard_config_from_overrides(overrides)
      else
        {}
      end
      drawer_codes = drawer_editor_cfg['rows'].to_a.select { |r| r.is_a?(Hash) && r['type'].to_s.downcase == 'drawer' }.map { |r| r['code'].to_s }.reject(&:empty?)
      targets = if !drawer_codes.empty?
        drawer_codes.map { |code| part_group_by_code(definition, code) }.compact
      else
        part_groups_by_role(definition, 'Front').select do |g|
          n = g.get_attribute(PART_DICT,'name','').to_s.downcase
          c = g.get_attribute(PART_DICT,'code','').to_s
          n.include?('sirtar') || n.include?('drawer') || c.upcase.include?('DRAW') || c.upcase.include?('FRONT-S')
        end
      end
      if drawer_cfg['target_code'].to_s != ''
        specific = part_group_by_code(definition, drawer_cfg['target_code'])
        targets = [specific].compact
      end
      targets.each_with_index do |front, i|
        bb = front.bounds
        z = bb.center.z.to_mm - 10.0
        rail_len = preset['nominal_length_mm'].to_f
        rail_len = [d - 70.0, 250.0].max if rail_len <= 0
        rail_len = [rail_len, d - 35.0].min
        body_t = overrides['panel_thickness_mm'].to_f
        body_t = 18.0 if body_t <= 0
        rail_xs = [body_t + 8.0, [w - body_t - 20.0, body_t + 8.0].max]
        rail_xs.each_with_index do |x, side_i|
          # Canonical AJ axes: X=width, Y=depth. The old placeholder extruded the
          # runner along X and even placed the right runner outside cabinet depth.
          add_poly_box(definition.entities, box_vertices_mm(x,35.0,z,12.0,rail_len,20.0), metal, {
            'code'=>"HW-DRAWER-#{i+1}-#{side_i+1}", 'name'=>"#{preset['manufacturer']} #{preset['model']} — shinë",
            'role'=>'HardwareDrawerRunner','category'=>'Hardware','hardware_preset'=>drawer_cfg['preset_code'], 'target_part'=>front.get_attribute(PART_DICT,'code','').to_s,
            'nestable'=>false
          })
        end
      end
    end

    cfg['mechanisms'].to_a.each_with_index do |item, i|
      preset = aux_preset('mechanisms', item['preset_code']) || {}
      next if preset.empty?
      if item['preset_code'].to_s == 'BLUM-AVENTOS-HF'
        # AVENTOS HF top = dy fronte bi-fold të lidhura. Këto janë envelope vizuale,
        # jo gjeometri OEM/CNC; artikulli i saktë zgjidhet me konfiguratorin e Blum.
        mech_h = [[h * 0.22, 90.0].max, 190.0].min
        mech_d = [[d * 0.28, 75.0].max, 125.0].min
        mech_w = 42.0
        z0 = [[h * 0.56, 160.0].max, h - mech_h - 35.0].min
        [28.0, [w - 28.0 - mech_w, 28.0].max].each_with_index do |x0, side_i|
          side_name = side_i.zero? ? 'majtas' : 'djathtas'
          add_poly_box(definition.entities, box_vertices_mm(x0, [d-mech_d-28.0,25.0].max, z0, mech_w,mech_d,mech_h), dark, {
            'code'=>"HW-AVHF-MECH-#{side_i+1}", 'name'=>"Blum AVENTOS HF top — mekanizëm #{side_name}",
            'role'=>'HardwareMechanism','category'=>'Hardware','hardware_preset'=>'BLUM-AVENTOS-HF',
            'opening_mode'=>'BI_FOLD_LINKED','open_together'=>true,'nestable'=>false
          })
        end
        seam_z = h / 2.0
        hinge_xs = w < 700.0 ? [w*0.28, w*0.72] : [w*0.18, w*0.50, w*0.82]
        hinge_xs.each_with_index do |cx, hi|
          add_poly_box(definition.entities, box_vertices_mm(cx-15.0, -28.0, seam_z-8.0, 30.0,12.0,16.0), metal, {
            'code'=>"HW-AVHF-FOLD-#{hi+1}", 'name'=>'AVENTOS HF — lidhje e dy fronteve',
            'role'=>'HardwareFrontLink','category'=>'Hardware','hardware_preset'=>'BLUM-AVENTOS-HF',
            'opening_group'=>'AVENTOS_HF_PAIR_1','open_together'=>true,'nestable'=>false
          })
        end
      else
        # A neutral industrial placeholder shows the mechanism envelope without pretending
        # to be manufacturer-native geometry. The exact preset is preserved in BOM metadata.
        bw = [[w - 80.0, 120.0].max, 360.0].min
        bh = [[h * 0.18, 70.0].max, 220.0].min
        bd = [[d * 0.25, 80.0].max, 180.0].min
        add_poly_box(definition.entities, box_vertices_mm(60.0, [w/2.0-bw/2.0,20.0].max, [h/2.0-bh/2.0,20.0].max, bd,bw,bh), dark, {
          'code'=>"HW-MECH-#{i+1}", 'name'=>"#{preset['manufacturer']} #{preset['model']}", 'role'=>'HardwareMechanism',
          'category'=>'Hardware','hardware_preset'=>item['preset_code']
        })
      end
    end
  end

  def hardware_ops_for_part(inst, part)
    cfg = hardware_config_for(inst.definition)
    assignment = cfg.dig('hinges', part['code'].to_s)
    return [] unless assignment.is_a?(Hash)
    preset = aux_preset('hinges', assignment['preset_code']) || {}
    count = assignment['count'].to_i
    count = hardware_assignment_count_for_height(part['length'].to_f) if count <= 0
    op = {
      'type'=>'HINGE_SYSTEM', 'preset_code'=>assignment['preset_code'], 'manufacturer'=>preset['manufacturer'], 'model'=>preset['model'],
      'side'=>assignment['side'].to_s, 'count'=>count, 'cup_diameter_mm'=>preset['cup_diameter_mm'].to_f,
      'cup_depth_mm'=>preset['cup_depth_mm'].to_f, 'cup_edge_distance_mm'=>preset['cup_edge_distance_mm'].to_f,
      'top_offset_mm'=>preset['top_offset_mm'].to_f, 'bottom_offset_mm'=>preset['bottom_offset_mm'].to_f,
      'screw_spacing_mm'=>preset['screw_spacing_mm'].to_f, 'screw_row_offset_mm'=>preset['screw_row_offset_mm'].to_f,
      'verified_source'=>preset['verified_source'].to_i == 1, 'note'=>preset['note'].to_s
    }
    [op]
  end

  def hardware_rows_for(inst)
    cfg = hardware_config_for(inst.definition)
    rows = []
    cfg['hinges'].each do |part_code, assignment|
      preset = aux_preset('hinges', assignment['preset_code']) || {}
      group = part_group_by_code(inst.definition, part_code)
      door_h = group ? group.bounds.height.to_mm : 720.0
      count = assignment['count'].to_i
      count = hardware_assignment_count_for_height(door_h) if count <= 0
      rows << {
        'code'=>assignment['preset_code'], 'name'=>"#{preset['manufacturer']} #{preset['model']}", 'role'=>'HardwareHinge',
        'length'=>0.0,'width'=>0.0,'thickness'=>0.0,'quantity'=>count,'material'=>'Hardware','decor'=>'', 'grain'=>'','edge'=>{},
        'category'=>'Hardware','notes'=>"Dera: #{part_code} • Ana: #{assignment['side']} • #{preset['note']}", 'ops'=>[], 'nestable'=>false,
        'sketchup_material'=>'AJ_HARDWARE_METAL','sketchup_color'=>'#7D858C','edge_m'=>0.0,'overridden'=>false
      }
    end
    drawer_cfg = cfg['drawer'] || {}
    unless drawer_cfg['preset_code'].to_s.empty?
      preset = aux_preset('drawers', drawer_cfg['preset_code']) || {}
      qty = drawer_cfg['quantity'].to_i
      qty = 1 if qty <= 0
      rows << {'code'=>drawer_cfg['preset_code'],'name'=>"#{preset['manufacturer']} #{preset['model']}",'role'=>'HardwareDrawerSystem','length'=>preset['nominal_length_mm'].to_f,'width'=>0.0,'thickness'=>0.0,'quantity'=>qty,'material'=>'Hardware','decor'=>'','grain'=>'','edge'=>{},'category'=>'Hardware','notes'=>preset['note'].to_s,'ops'=>[],'nestable'=>false,'sketchup_material'=>'AJ_HARDWARE_METAL','sketchup_color'=>'#7D858C','edge_m'=>0.0,'overridden'=>false}
    end
    cfg['mechanisms'].to_a.each do |item|
      preset = aux_preset('mechanisms', item['preset_code']) || {}
      next if preset.empty?
      rows << {'code'=>item['preset_code'],'name'=>"#{preset['manufacturer']} #{preset['model']}",'role'=>'HardwareMechanism','length'=>0.0,'width'=>0.0,'thickness'=>0.0,'quantity'=>(item['quantity'].to_i>0 ? item['quantity'].to_i : 1),'material'=>'Hardware','decor'=>'','grain'=>'','edge'=>{},'category'=>'Hardware','notes'=>preset['note'].to_s,'ops'=>[],'nestable'=>false,'sketchup_material'=>'AJ_HARDWARE_DARK','sketchup_color'=>'#30363D','edge_m'=>0.0,'overridden'=>false}
    end
    rows
  end

  def apply_hardware_system(req)
    inst = find_instance(req['pid']) || selected_cabinet_instance
    raise 'Zgjidh një korpus AJ Cabinet.' unless inst
    mode = req['mode'].to_s
    preset_code = req['preset_code'].to_s
    raise 'Zgjidh sistemin/preset-in.' if preset_code.empty?
    d = inst.definition
    cfg = hardware_config_for(d)
    case mode
    when 'hinges'
      part_code = req['part_code'].to_s
      raise 'Për mentesha zgjidh një derë/front në SketchUp ose në listën e pjesëve.' if part_code.empty?
      target = dynamic_parts_for(inst).find { |p| p['code'].to_s == part_code }
      raise 'Targeti i menteshës nuk u gjet.' unless target
      unless target['role'].to_s == 'Front' || target['name'].to_s.downcase.include?('der') || target['name'].to_s.downcase.include?('front')
        raise 'Menteshat mund të aplikohen vetëm te dera/fronti i zgjedhur.'
      end
      cfg['hinges'][part_code] = {'preset_code'=>preset_code,'count'=>req['count'].to_i,'side'=>(%w[left right top bottom].include?(req['side'].to_s) ? req['side'].to_s : 'left')}
    when 'drawers'
      cfg['drawer'] = {'preset_code'=>preset_code,'target_code'=>req['part_code'].to_s,'quantity'=>(req['quantity'].to_i>0 ? req['quantity'].to_i : 1)}
    when 'mechanisms'
      preset = aux_preset('mechanisms', preset_code) || {}
      cw = d.get_attribute(DICT,'width_mm',0).to_f
      ch = d.get_attribute(DICT,'height_mm',0).to_f
      cd = d.get_attribute(DICT,'depth_mm',0).to_f
      minw,maxw = preset['min_width_mm'].to_f,preset['max_width_mm'].to_f
      minh,maxh = preset['min_height_mm'].to_f,preset['max_height_mm'].to_f
      mind = preset['min_depth_mm'].to_f
      raise "Korpusi #{cw.round} mm është më i ngushtë se minimumi #{minw.round} mm për këtë mekanizëm." if minw>0 && cw<minw
      raise "Korpusi #{cw.round} mm është më i gjerë se maksimumi #{maxw.round} mm për këtë mekanizëm." if maxw>0 && cw>maxw
      raise "Lartësia #{ch.round} mm është nën minimumin #{minh.round} mm." if minh>0 && ch<minh
      raise "Lartësia #{ch.round} mm është mbi maksimumin #{maxh.round} mm." if maxh>0 && ch>maxh
      raise "Thellësia #{cd.round} mm është nën minimumin #{mind.round} mm." if mind>0 && cd<mind
      cfg['mechanisms'].reject! { |x| x['preset_code'].to_s == preset_code }
      cfg['mechanisms'] << {'preset_code'=>preset_code,'quantity'=>(req['quantity'].to_i>0 ? req['quantity'].to_i : 1)}
    else
      raise 'Lloji i hardware nuk njihet.'
    end
    rebuild_with_definition_overrides(inst, {'hardware_config_json'=>JSON.generate(cfg)}, 'AJ Cabinet - Apliko hardware')
  end

  def clear_hardware_system(req)
    inst = find_instance(req['pid']) || selected_cabinet_instance
    raise 'Zgjidh një korpus AJ Cabinet.' unless inst
    cfg = hardware_config_for(inst.definition)
    mode = req['mode'].to_s
    case mode
    when 'hinges'
      code = req['part_code'].to_s
      code.empty? ? cfg['hinges'].clear : cfg['hinges'].delete(code)
    when 'drawers' then cfg['drawer'] = {}
    when 'mechanisms' then cfg['mechanisms'] = []
    else cfg = {'hinges'=>{},'drawer'=>{},'mechanisms'=>[]}
    end
    rebuild_with_definition_overrides(inst, {'hardware_config_json'=>JSON.generate(cfg)}, 'AJ Cabinet - Hiq hardware')
  end

  def rebuild_with_definition_overrides(inst, extra_overrides, operation_name = 'AJ Cabinet - Rindërto')
    d = inst.definition
    code = d.get_attribute(DICT,'code','')
    source = d.get_attribute(DICT,'source','catalog')
    payload = load_template(code, source)
    dims = [d.get_attribute(DICT,'width_mm',0).to_f,d.get_attribute(DICT,'height_mm',0).to_f,d.get_attribute(DICT,'depth_mm',0).to_f]
    req = preserved_definition_overrides(d).merge(extra_overrides || {})
    model = Sketchup.active_model
    model.start_operation(operation_name, true)
    tr = inst.transformation
    floor_z = inst.bounds.min.z
    new_def = source == 'gola' ? build_gola_definition(payload,dims,req) : build_parametric_definition(payload,dims,req)
    apply_user_door_gap!(new_def,req)
    new_inst = model.active_entities.add_instance(new_def,tr)
    dz = floor_z - new_inst.bounds.min.z
    new_inst.transform!(Geom::Transformation.translation([0,0,dz])) if dz.abs > 0.001
    model.selection.clear; model.selection.add(new_inst)
    inst.erase!
    reapply_role_texture_materials(new_inst)
    model.commit_operation
    refresh_ui
    UI.start_timer(0.1,false){ sync_selection_to_ui }
    new_inst
  rescue
    model.abort_operation rescue nil
    raise
  end

  def select_part_in_model(pid, code)
    inst = find_instance(pid)
    raise 'Korpusi nuk u gjet.' unless inst
    group = part_group_by_code(inst.definition, code)
    raise 'Pjesa nuk u gjet në gjeometrinë SketchUp.' unless group
    model = Sketchup.active_model
    path = Sketchup::InstancePath.new([inst])
    model.active_path = path
    model.selection.clear
    model.selection.add(group)
    model.active_view.zoom(group)
    sync_selection_to_ui(model.selection)
  rescue => e
    UI.messagebox("Nuk u selektua pjesa: #{e.message}")
  end

  def insert_reference_cabinet(kind)
    path = REFERENCE_MODELS[kind.to_s]
    raise 'Modeli referencë nuk u gjet.' unless path && File.file?(path)
    model = Sketchup.active_model
    definition = model.definitions.load(path)
    raise 'SketchUp nuk e ngarkoi modelin referencë.' unless definition
    model.select_tool(PlacementTool.new(definition, nil))
    execute_js('window.AJ.status', "Referenca #{kind} u ngarkua — kliko në workspace.")
  end

  def arrange_linear
    model = Sketchup.active_model
    items = model_cabinet_instances
    return if items.empty?
    model.start_operation('AJ Cabinet - Rreshto linear', true)
    x = 0.0
    gap = 20.mm
    items.each do |inst|
      width_mm = inst.definition.get_attribute(DICT, 'width_mm', inst.bounds.width.to_mm).to_f
      inst.transformation = Geom::Transformation.translation([x,0,0])
      x += width_mm.mm + gap
    end
    model.commit_operation
    model.active_view.zoom_extents
    refresh_ui
  end

  def view_command(command)
    case command.to_s
    when 'iso' then Sketchup.send_action('viewIso:')
    when 'front' then Sketchup.send_action('viewFront:')
    when 'back' then Sketchup.send_action('viewBack:')
    when 'left' then Sketchup.send_action('viewLeft:')
    when 'right' then Sketchup.send_action('viewRight:')
    when 'top' then Sketchup.send_action('viewTop:')
    when 'zoom' then Sketchup.active_model.active_view.zoom_extents
    end
  end

  def apply_material(req)
    inst = find_instance(req['pid']) || model_cabinet_instances.first
    raise 'Zgjidh një korpus.' unless inst
    name = req['name'].to_s
    decor = req['decor'].to_s
    color_hex = req['color'].to_s
    scope = req['scope'].to_s
    scope = 'all' if scope.empty?
    color_hex = '#D7D7D7' unless color_hex.match?(/^#[0-9A-Fa-f]{6}$/)
    model = Sketchup.active_model
    mat = material_for(model, "#{name}_#{decor}", color_hex)
    model.start_operation('AJ Cabinet - Apliko material', true)
    inst.make_unique if inst.respond_to?(:make_unique)
    changed_roles = []
    part_entities_recursive(inst.definition.entities).each do |g|
      role = g.get_attribute(PART_DICT, 'role', '').to_s
      next if role.empty?
      next if %w[GlassPane HingeCup HingePlate GolaProfile GolaAssembly ApplianceVolume].include?(role) || role.start_with?('Hardware')
      allowed = case scope
                when 'front' then FRONT_ROLES.include?(role)
                when 'back' then role == 'Back'
                when 'body' then !FRONT_ROLES.include?(role) && role != 'Back' && !role.start_with?('Hardware') && role != 'GolaAssembly'
                else true
                end
      next unless allowed
      g.material = mat
      g.entities.grep(Sketchup::Face).each { |f| f.material = mat; f.back_material = mat }
      changed_roles << role
    end
    # Persist scoped material choices as per-part overrides so later parametric rebuilds keep them.
    overrides = part_overrides_for(inst.definition)
    dynamic_parts_for(inst).each do |part|
      role = part['role'].to_s
      allowed = case scope
                when 'front' then FRONT_ROLES.include?(role)
                when 'back' then role == 'Back'
                when 'body' then !FRONT_ROLES.include?(role) && role != 'Back' && !role.start_with?('Hardware') && role != 'GolaAssembly' && role != 'GolaProfile'
                else role != 'GolaProfile'
                end
      next unless allowed
      ov = (overrides[part['code'].to_s] || {}).dup
      ov['material'] = name
      ov['decor'] = decor
      overrides[part['code'].to_s] = ov
    end
    inst.definition.set_attribute(DICT, 'part_overrides_json', JSON.generate(overrides))
    if %w[all body].include?(scope)
      inst.definition.set_attribute(DICT, 'material', name)
      inst.definition.set_attribute(DICT, 'decor', decor)
    end
    if %w[front all].include?(scope) && inst.definition.get_attribute(DICT,'profile_finish_code','').to_s.upcase == 'FRONT'
      part_entities_recursive(inst.definition.entities).each do |e|
        next unless e.respond_to?(:get_attribute)
        apply_material_recursive(e, mat) if %w[GolaAssembly GolaProfile].include?(e.get_attribute(PART_DICT,'role','').to_s)
      end
    end
    model.commit_operation
    refresh_ui
    execute_js('window.AJ.status', "Materiali u aplikua: #{scope}.")
  rescue
    model.abort_operation rescue nil
    raise
  end


  FRONT_ROLES = %w[Front GlassPane GlassFrameStile GlassFrameRail].freeze


  def material_role_for(part)
    role = part['role'].to_s
    name = part['name'].to_s.downcase
    return 'profile' if role == 'GolaProfile' || role == 'GolaAssembly' || %w[GlassFrameStile GlassFrameRail].include?(role)
    return 'glass' if role == 'GlassPane'
    return 'hardware' if role.start_with?('Hardware')
    return 'back' if role == 'Back' || name.include?('shpin') || name.include?('back')
    return 'plinth' if role == 'Plinth' || name.include?('cokll') || name.include?('sokll') || name.include?('plinth')
    return 'filler' if role == 'FillerPanel' || name.include?('filler') || name.include?('panel anësor') || name.include?('panel anesor')
    return 'front' if FRONT_ROLES.include?(role) || name.include?('front') || name.include?('derë') || name.include?('dere')
    return 'worktop' if role =~ /Worktop|TopSurface/i || name.include?('banak') || name.include?('worktop')
    # ApplianceSupportTop/Bottom janë panele të brendshme mbajtëse, jo pajisje.
    return 'body' if %w[ApplianceSupportTop ApplianceSupportBottom].include?(role)
    'body'
  end

  def role_material_request(profile)
    p = normalize_role_material_profile(profile)
    {
      'body_material'=>p.dig('body','material'), 'body_decor'=>p.dig('body','decor'), 'body_thickness_mm'=>p.dig('body','thickness'),
      'front_material'=>p.dig('front','material'), 'front_decor'=>p.dig('front','decor'), 'front_thickness_mm'=>p.dig('front','thickness'),
      'back_material'=>p.dig('back','material'), 'back_decor'=>p.dig('back','decor'), 'back_thickness_mm'=>p.dig('back','thickness'),
      'plinth_material'=>p.dig('plinth','material'), 'plinth_decor'=>p.dig('plinth','decor'), 'plinth_thickness_mm'=>p.dig('plinth','thickness'),
      'filler_material'=>p.dig('filler','material'), 'filler_decor'=>p.dig('filler','decor'), 'filler_thickness_mm'=>p.dig('filler','thickness'),
      'worktop_material'=>p.dig('worktop','material'), 'worktop_decor'=>p.dig('worktop','decor'), 'worktop_thickness_mm'=>p.dig('worktop','thickness')
    }
  end

  def apply_role_materials(req)
    inst = find_instance(req['pid']) || selected_cabinet_instance
    raise 'Zgjidh një korpus AJ Cabinet.' unless inst
    overrides = part_overrides_for(inst.definition)
    visual_map = part_visual_map(inst)
    role_values = {
      'body' => {'material'=>req['body_material'].to_s,'decor'=>req['body_decor'].to_s,'thickness'=>req['body_thickness_mm'].to_f},
      'front' => {'material'=>req['front_material'].to_s,'decor'=>req['front_decor'].to_s,'thickness'=>req['front_thickness_mm'].to_f},
      'back' => {'material'=>req['back_material'].to_s,'decor'=>req['back_decor'].to_s,'thickness'=>req['back_thickness_mm'].to_f},
      'plinth' => {'material'=>req['plinth_material'].to_s,'decor'=>req['plinth_decor'].to_s,'thickness'=>req['plinth_thickness_mm'].to_f},
      'filler' => {'material'=>(req['filler_material'].to_s.empty? ? req['body_material'].to_s : req['filler_material'].to_s),'decor'=>(req['filler_decor'].to_s.empty? ? req['body_decor'].to_s : req['filler_decor'].to_s),'thickness'=>(req['filler_thickness_mm'].to_f > 0 ? req['filler_thickness_mm'].to_f : req['body_thickness_mm'].to_f)},
      'worktop' => {'material'=>req['worktop_material'].to_s,'decor'=>req['worktop_decor'].to_s,'thickness'=>req['worktop_thickness_mm'].to_f}
    }
    if bool_value(req['save_project'], false)
      save_project_role_material_profile(role_values)
      save_project_production_material_settings(req['production_material_mode'], req['production_machine_id'])
    end
    dynamic_parts_for(inst).each do |part|
      kind = material_role_for(part)
      next if %w[profile hardware].include?(kind) || (part['nestable'] == false && kind != 'plinth')
      rv = role_values[kind] || {}
      material = rv['material'].to_s
      decor = rv['decor'].to_s
      next if material.empty? && rv['thickness'].to_f <= 0
      code = part['code'].to_s
      ov = (overrides[code] || {}).dup
      ov['material'] = material unless material.empty?
      ov['decor'] = decor unless decor.empty?
      ov['thickness'] = rv['thickness'].to_f if rv['thickness'].to_f > 0
      # Preserve the exact appearance painted in SketchUp. Classification and visual
      # material are independent so nesting can group by substrate, colour and thickness.
      sig = visual_for_part(visual_map, code)
      ov['visual_material'] = sig['name'].to_s unless sig['name'].to_s.empty?
      ov['visual_color'] = sig['color'].to_s unless sig['color'].to_s.empty?
      overrides[code] = ov
    end
    inst.definition.set_attribute(DICT, 'role_materials_json', JSON.generate(role_values))
    mode = req['production_material_mode'].to_s == 'real' ? 'real' : 'basic'
    machine_id = req['production_machine_id'].to_s.strip
    machine_id = 'holzher_cut85' if machine_id.empty?
    inst.definition.set_attribute(DICT, 'production_material_mode', mode)
    inst.definition.set_attribute(DICT, 'production_material_machine', machine_id)
    unless role_values['plinth']['material'].to_s.empty?
      inst.definition.set_attribute(DICT, 'plinth_material', role_values['plinth']['material'].to_s)
    end
    if role_values['plinth']['thickness'].to_f > 0
      inst.definition.set_attribute(DICT, 'plinth_thickness_mm', role_values['plinth']['thickness'].to_f)
    end
    unless role_values['filler']['material'].to_s.empty?
      inst.definition.set_attribute(DICT, 'filler_material', role_values['filler']['material'].to_s)
      inst.definition.set_attribute(DICT, 'filler_decor', role_values['filler']['decor'].to_s)
    end
    inst.definition.set_attribute(DICT, 'filler_thickness_mm', role_values['filler']['thickness'].to_f) if role_values['filler']['thickness'].to_f > 0
    new_inst = rebuild_with_part_overrides(inst, overrides, 'AJ Cabinet - Materiale sipas rolit')
    if new_inst
      new_inst.definition.set_attribute(DICT, 'role_materials_json', JSON.generate(role_values))
      new_inst.definition.set_attribute(DICT, 'production_material_mode', mode)
      new_inst.definition.set_attribute(DICT, 'production_material_machine', machine_id)
    end
    execute_js('window.AJ.status', 'Materialet/trashësitë e korpusit, frontit, shpinës, cokllës dhe banakut u aplikuan; ngjyrat SketchUp u ruajtën.')
    new_inst || inst
  end

  def apply_role_materials_to_project(req)
    profile = normalize_role_material_profile({
      'body'=>{'material'=>req['body_material'],'decor'=>req['body_decor'],'thickness'=>req['body_thickness_mm']},
      'front'=>{'material'=>req['front_material'],'decor'=>req['front_decor'],'thickness'=>req['front_thickness_mm']},
      'back'=>{'material'=>req['back_material'],'decor'=>req['back_decor'],'thickness'=>req['back_thickness_mm']},
      'plinth'=>{'material'=>req['plinth_material'],'decor'=>req['plinth_decor'],'thickness'=>req['plinth_thickness_mm']},
      'filler'=>{'material'=>req['filler_material'],'decor'=>req['filler_decor'],'thickness'=>req['filler_thickness_mm']},
      'worktop'=>{'material'=>req['worktop_material'],'decor'=>req['worktop_decor'],'thickness'=>req['worktop_thickness_mm']}
    })
    if bool_value(req['save_project'], true)
      save_project_role_material_profile(profile)
      settings = save_project_production_material_settings(req['production_material_mode'], req['production_machine_id'])
      auto_link_project_production_materials(profile, settings['machine_id']) if settings['mode'] == 'real'
    end
    request = role_material_request(profile).merge(
      'save_project'=>false,
      'production_material_mode'=>(req['production_material_mode'].to_s == 'real' ? 'real' : 'basic'),
      'production_machine_id'=>(req['production_machine_id'].to_s.strip.empty? ? 'holzher_cut85' : req['production_machine_id'].to_s.strip)
    )
    pids = model_cabinet_instances.map { |i| persistent_id(i) }
    changed = 0
    pids.each do |pid|
      begin
        apply_role_materials(request.merge('pid'=>pid))
        changed += 1
      rescue
        next
      end
    end
    execute_js('window.AJ.status', "Materialet fizike u aplikuan në #{changed} korpuse të projektit.")
    changed
  end

  def sync_sketchup_materials(req)
    inst = find_instance(req['pid']) || selected_cabinet_instance
    raise 'Zgjidh një korpus AJ Cabinet.' unless inst
    overrides = part_overrides_for(inst.definition)
    visual_map = part_visual_map(inst)
    dynamic_parts_for(inst).each do |part|
      next if part['role'].to_s == 'GolaProfile' || part['role'].to_s == 'GolaAssembly' || part['role'].to_s.start_with?('Hardware') || part['nestable'] == false
      code = part['code'].to_s
      sig = visual_for_part(visual_map, code)
      next if sig['name'].to_s.empty? && sig['color'].to_s.empty?
      ov = (overrides[code] || {}).dup
      ov['visual_material'] = sig['name'].to_s
      ov['visual_color'] = sig['color'].to_s
      overrides[code] = ov
    end
    inst.definition.set_attribute(DICT, 'part_overrides_json', JSON.generate(overrides))
    if inst.definition.get_attribute(DICT,'profile_finish_code','').to_s.upcase == 'FRONT'
      fm = front_material_in_definition(inst.definition)
      if fm
        inst.definition.entities.to_a.each do |e|
          next unless e.respond_to?(:get_attribute)
          apply_material_recursive(e, fm) if %w[GolaAssembly GolaProfile].include?(e.get_attribute(PART_DICT,'role','').to_s)
        end
      end
    end
    if inst.definition.get_attribute(DICT,'handle_finish_code','').to_s.upcase == 'FRONT'
      fm = front_material_in_definition(inst.definition)
      if fm
        inst.definition.entities.to_a.each do |e|
          next unless e.respond_to?(:get_attribute)
          apply_material_recursive(e, fm) if e.get_attribute(PART_DICT,'role','').to_s == 'HardwareHandle'
        end
      end
    end
    refresh_ui
    execute_js('window.AJ.status', 'Ngjyrat/materialet aktuale nga SketchUp u sinkronizuan për Listën e prerjeve, optimizimin dhe rindërtimin.')
  end

  def html_escape(value)
    CGI.escapeHTML(value.to_s)
  end

  def label_edge_value(edge, side)
    value = normalize_edge(edge)[side].to_s
    value.empty? || value.downcase == 'none' ? '—' : value
  end

  CODE128_PATTERNS = [
    '212222','222122','222221','121223','121322','131222','122213','122312','132212','221213','221312','231212',
    '112232','122132','122231','113222','123122','123221','223211','221132','221231','213212','223112','312131',
    '311222','321122','321221','312212','322112','322211','212123','212321','232121','111323','131123','131321',
    '112313','132113','132311','211313','231113','231311','112133','112331','132131','113123','113321','133121',
    '313121','211331','231131','213113','213311','213131','311123','311321','331121','312113','312311','332111',
    '314111','221411','431111','111224','111422','121124','121421','141122','141221','112214','112412','122114',
    '122411','142112','142211','241211','221114','413111','241112','134111','111242','121142','121241','114212',
    '124112','124211','411212','421112','421211','212141','214121','412121','111143','111341','131141','114113',
    '114311','411113','411311','113141','114131','311141','411131','211412','211214','211232','2331112'
  ].freeze unless const_defined?(:CODE128_PATTERNS)

  def barcode_safe_token(value, max_len = 18)
    t = value.to_s.upcase.gsub(/[^A-Z0-9]+/, '-')
    t = t.gsub(/^-+|-+$/, '')
    t = 'X' if t.empty?
    t[0, max_len]
  end

  def panel_barcode_id(row, copy = nil, project = nil)
    # Barkodi mbahet i shkurtër që Code 128 të ketë module të gjera dhe të
    # lexohet mirë edhe në etiketa të vogla. Hash-i lidhet me projekt+pozicion+kod,
    # ndërsa -Cxx e bën çdo kopje fizike unike.
    prj = project || project_data
    seed = [prj['id'], row['position'], row['cabinet'], row['code']].map(&:to_s).join('|')
    base = "AJC-#{Digest::SHA1.hexdigest(seed)[0,12].upcase}"
    copy.nil? ? base : "#{base}-C#{format('%02d', [copy.to_i, 1].max)}"
  end

  def code128b_values(text)
    clean = text.to_s.encode('US-ASCII', invalid: :replace, undef: :replace, replace: '?')
    clean = clean.bytes.map { |b| (32..126).include?(b) ? b : 63 }.pack('C*')
    values = [104] # Start Code B
    clean.bytes.each { |b| values << (b - 32) }
    checksum = 104
    values[1..].to_a.each_with_index { |v, i| checksum += v * (i + 1) }
    values << (checksum % 103)
    values << 106
    values
  end

  def code128_svg(text, height = 34, module_px = 1.35)
    values = code128b_values(text)
    patterns = values.map { |v| CODE128_PATTERNS[v] }.compact
    quiet = 10.0
    modules = patterns.sum { |pat| pat.each_char.sum { |c| c.to_i } }
    width = (modules + quiet * 2.0) * module_px.to_f
    x = quiet * module_px.to_f
    rects = []
    patterns.each do |pat|
      bar = true
      pat.each_char do |c|
        w = c.to_i * module_px.to_f
        rects << %(<rect x="#{x.round(2)}" y="0" width="#{w.round(2)}" height="#{height}" fill="#000"/>) if bar
        x += w
        bar = !bar
      end
    end
    %(<svg class="barcode-svg" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 #{width.round(2)} #{height}" preserveAspectRatio="none" role="img" aria-label="Code 128 #{html_escape(text)}"><rect width="100%" height="100%" fill="#fff"/>#{rects.join}</svg>)
  rescue
    ''
  end

  def export_panel_labels
    data = cut_list_data
    rows = data['rows'].select { |r| r['nestable'] != false && r['role'].to_s != 'GolaProfile' }
    path = save_panel('Ruaj etiketat e paneleve me barkod', 'AJ_Cabinet_Panel_Labels_Barcode.html', '.html', nil)
    return unless path
    project = project_data
    labels = []
    rows.each do |r|
      qty = [r['quantity'].to_i, 1].max
      qty.times do |copy_index|
        copy = copy_index + 1
        e = normalize_edge(r['edge'])
        barcode_id = panel_barcode_id(r, copy, project)
        labels << <<~HTML
          <article class="label">
            <div class="head"><b>#{html_escape(project['name'])}</b><span>#{html_escape("P#{r['position']}-#{r['code']}-#{copy}/#{qty}")}</span></div>
            <div class="part">#{html_escape(r['name'])}</div>
            <div class="dims">#{r['length']} × #{r['width']} × #{r['thickness']} mm</div>
            <div class="barcode-wrap">#{code128_svg(barcode_id)}<div class="barcode-text">#{html_escape(barcode_id)}</div></div>
            <div class="meta"><b>Material:</b> #{html_escape(r['material'])} / #{html_escape(r['decor'])}</div>
            <div class="meta"><b>SketchUp:</b> #{html_escape(r['sketchup_material'])} <span class="chip" style="background:#{html_escape(r['sketchup_color'])}"></span></div>
            <div class="meta"><b>Kant:</b> #{html_escape(normalize_edge(r['edge'])['material'])} #{normalize_edge(r['edge'])['thickness_mm']} mm</div>
            <div class="meta"><b>Operacione:</b> #{html_escape(r['ops'].to_a.map { |op| [op['type'], op['preset_code']].compact.join(' ') }.reject(&:empty?).join(' • '))}</div>
            <div class="edgebox">
              <div class="etop">T: #{html_escape(label_edge_value(e,'top'))}</div>
              <div class="eleft">L: #{html_escape(label_edge_value(e,'left'))}</div>
              <div class="panelmap">#{r['length']} × #{r['width']}<br><small>Fibra: #{html_escape(r['grain'])}</small></div>
              <div class="eright">R: #{html_escape(label_edge_value(e,'right'))}</div>
              <div class="ebottom">B: #{html_escape(label_edge_value(e,'bottom'))}</div>
            </div>
            <div class="foot">Korpusi: #{html_escape(r['cabinet'])} • Poz. #{r['position']} • #{html_escape(r['code'])} • Kopja #{copy}/#{qty}</div>
          </article>
        HTML
      end
    end
    html = <<~HTML
      <!doctype html><html><head><meta charset="utf-8"><title>AJ Cabinet — Etiketa me Barkod</title>
      <style>
      @page{size:A4;margin:7mm}*{box-sizing:border-box}body{font-family:Arial,sans-serif;margin:0;color:#17243a}.grid{display:grid;grid-template-columns:repeat(2,1fr);gap:4mm}.label{border:1px solid #273d57;border-radius:3mm;padding:3.4mm;min-height:92mm;break-inside:avoid}.head{display:flex;justify-content:space-between;border-bottom:2px solid #173b63;padding-bottom:1.6mm;font-size:9pt}.part{font-size:13pt;font-weight:700;margin:2mm 0 1mm}.dims{font-size:16pt;font-weight:800;color:#173b63;margin-bottom:1.5mm}.barcode-wrap{border:1px solid #d6dee8;background:#fff;padding:1.2mm 1.5mm;margin:1.5mm 0 2mm;text-align:center}.barcode-svg{display:block;width:100%;height:14mm}.barcode-text{font:700 7.2pt Consolas,monospace;letter-spacing:.15mm;margin-top:.7mm;word-break:break-all}.meta{font-size:8.5pt;margin:.8mm 0}.chip{display:inline-block;width:7mm;height:4mm;border:1px solid #777;vertical-align:middle}.edgebox{display:grid;grid-template-columns:20mm 1fr 20mm;grid-template-rows:7mm 24mm 7mm;align-items:center;text-align:center;margin:2mm 0}.etop{grid-column:2}.eleft{grid-column:1;grid-row:2}.panelmap{grid-column:2;grid-row:2;border:2px solid #173b63;height:100%;display:flex;flex-direction:column;justify-content:center;font-weight:700}.eright{grid-column:3;grid-row:2}.ebottom{grid-column:2;grid-row:3}.etop,.eleft,.eright,.ebottom{font-size:7.5pt;font-weight:700;color:#b45309}.foot{border-top:1px solid #ccd5df;padding-top:1.5mm;font-size:7.5pt;color:#56677a}
      @media print{.grid{gap:3mm}.barcode-wrap{border-color:#aaa}}
      </style></head><body><div class="grid">#{labels.join("\n")}</div></body></html>
    HTML
    File.binwrite(path, html)
    UI.openURL("file:///#{path.tr('\\','/')}" )
    UI.messagebox("Etiketat me Code 128 u krijuan:\n#{path}\n\nÇdo kopje ka ID unik. Përdor Print → PDF ose printer etiketa; BARCODE_MAP.csv gjenerohet edhe në paketën e makinës.")
  end

  def set_front_visibility(pid, visible)
    inst = find_instance(pid)
    raise 'Zgjidh një korpus.' unless inst
    model = Sketchup.active_model
    model.start_operation(visible ? 'AJ Cabinet - Shfaq frontet' : 'AJ Cabinet - Hap brendësinë', true)
    inst.make_unique if inst.respond_to?(:make_unique)
    inst.definition.entities.grep(Sketchup::Group).each do |g|
      role = g.get_attribute(PART_DICT, 'role', '').to_s
      g.hidden = !visible if FRONT_ROLES.include?(role)
    end
    inst.definition.set_attribute(DICT, 'fronts_visible', !!visible)
    model.commit_operation
    model.active_view.invalidate
    refresh_ui
  rescue
    model.abort_operation rescue nil
    raise
  end

  def rotate_cabinet(pid, degrees)
    inst = find_instance(pid)
    raise 'Zgjidh një korpus.' unless inst
    deg = degrees.to_f
    model = Sketchup.active_model
    model.start_operation("AJ Cabinet - Rrotullo #{deg}°", true)
    pivot = inst.transformation.origin
    inst.transform!(Geom::Transformation.rotation(pivot, Z_AXIS, deg.degrees))
    model.commit_operation
    model.selection.clear
    model.selection.add(inst)
    refresh_ui
  rescue
    model.abort_operation rescue nil
    raise
  end

  def move_cabinet(pid, dx, dy, dz, mode = 'global')
    inst = find_instance(pid)
    raise 'Zgjidh një korpus.' unless inst

    dx_mm = dx.to_f
    dy_mm = dy.to_f
    dz_mm = dz.to_f
    model = Sketchup.active_model
    model.start_operation('AJ Cabinet - Lëviz korpusin', true)

    if mode.to_s.downcase == 'local'
      tr = inst.transformation
      vx = tr.xaxis.clone
      vy = tr.yaxis.clone
      vz = tr.zaxis.clone
      vx.normalize! unless vx.length == 0
      vy.normalize! unless vy.length == 0
      vz.normalize! unless vz.length == 0
      vec = Geom::Vector3d.new(
        vx.x * dx_mm.mm + vy.x * dy_mm.mm + vz.x * dz_mm.mm,
        vx.y * dx_mm.mm + vy.y * dy_mm.mm + vz.y * dz_mm.mm,
        vx.z * dx_mm.mm + vy.z * dy_mm.mm + vz.z * dz_mm.mm
      )
    else
      vec = Geom::Vector3d.new(dx_mm.mm, dy_mm.mm, dz_mm.mm)
    end

    inst.transform!(Geom::Transformation.translation(vec))
    model.commit_operation
    model.selection.clear
    model.selection.add(inst)
    refresh_ui
  rescue
    model.abort_operation rescue nil
    raise
  end

  def mirror_cabinet(pid, axis)
    inst = find_instance(pid)
    raise 'Zgjidh një korpus.' unless inst
    model = Sketchup.active_model
    model.start_operation('AJ Cabinet - Pasqyro korpusin', true)
    pivot = inst.transformation.origin
    tr = axis.to_s.downcase == 'y' ?
      Geom::Transformation.scaling(pivot, 1.0, -1.0, 1.0) :
      Geom::Transformation.scaling(pivot, -1.0, 1.0, 1.0)
    inst.transform!(tr)
    model.commit_operation
    model.selection.clear
    model.selection.add(inst)
    refresh_ui
  rescue
    model.abort_operation rescue nil
    raise
  end

  def place_on_floor(pid)
    inst = find_instance(pid)
    raise 'Zgjidh një korpus.' unless inst
    model = Sketchup.active_model
    model.start_operation('AJ Cabinet - Vendos në dysheme', true)
    dz = -inst.bounds.min.z
    inst.transform!(Geom::Transformation.translation([0, 0, dz]))
    model.commit_operation
    model.selection.clear
    model.selection.add(inst)
    refresh_ui
  rescue
    model.abort_operation rescue nil
    raise
  end

  # ---------------------------------------------------------------------------
  # BIBLIOTEKA E MATERIALEVE TË PËRDORUESIT — JPG / JPEG / PNG
  # ---------------------------------------------------------------------------
  def ensure_user_material_dirs
    FileUtils.mkdir_p(USER_MATERIAL_DIR)
    FileUtils.mkdir_p(USER_DATA_DIR)
  end

  def html_file_uri(path)
    p = File.expand_path(path.to_s).tr('\\', '/')
    p = p.sub(%r{\A([A-Za-z]):}) { "/#{$1}:" }
    escaped = p.split('/').map { |seg| seg.gsub('%', '%25').gsub(' ', '%20').gsub('#', '%23').gsub('?', '%3F') }.join('/')
    "file://#{escaped}"
  rescue
    ''
  end

  def local_path_from_file_uri(uri)
    text = uri.to_s.strip
    return '' unless text.start_with?('file://')
    raw = text.sub(/\Afile:\/\//i, '')
    raw = raw.sub(/\A\/(?=[A-Za-z]:\/)/, '')
    URI::DEFAULT_PARSER.unescape(raw).tr('/', File::SEPARATOR)
  rescue
    ''
  end

  def material_preview_source_path(path, thumbnail = '')
    # Prefer the Finder thumbnail if it points to a real image. This is
    # especially important for .SKM rows where the source itself is not an
    # image that HtmlDialog can render directly.
    tpath = local_path_from_file_uri(thumbnail)
    if !tpath.empty? && File.file?(tpath) && %w[.png .jpg .jpeg .gif .webp].include?(File.extname(tpath).downcase)
      return tpath
    end
    pth = File.expand_path(path.to_s) rescue path.to_s
    return pth if File.file?(pth) && %w[.png .jpg .jpeg .gif .webp].include?(File.extname(pth).downcase)
    ''
  rescue
    ''
  end

  def default_materials
    DEFAULT_MATERIALS.map do |r|
      row = r.dup
      path = File.join(DEFAULT_MATERIAL_DIR, row.delete('file').to_s)
      row['path'] = path
      row['url'] = html_file_uri(path)
      row['thumbnail'] = row['url']
      row['preview_path'] = path
      row
    end
  end

  # ---------------------------------------------------------------------------
  # MATERIAL LIBRARY ROOTS — linked folders, kept persistently without copying.
  # ---------------------------------------------------------------------------
  MATERIAL_IMAGE_EXTS = %w[.jpg .jpeg .png .webp].freeze unless const_defined?(:MATERIAL_IMAGE_EXTS)

  def load_material_library_folders
    ensure_user_material_dirs
    raw = if File.file?(USER_MATERIAL_FOLDER_INDEX)
            JSON.parse(File.binread(USER_MATERIAL_FOLDER_INDEX).force_encoding('UTF-8')) rescue {}
          else
            {}
          end
    arr = raw.is_a?(Hash) ? Array(raw['folders']) : Array(raw)
    seen = {}
    arr.map do |entry|
      path = entry.is_a?(Hash) ? entry['path'].to_s : entry.to_s
      next if path.strip.empty?
      expanded = File.expand_path(path) rescue path
      next unless File.directory?(expanded)
      key = expanded.tr('\\','/').downcase
      next if seen[key]
      seen[key] = true
      {'path'=>expanded, 'name'=>File.basename(expanded.to_s).to_s}
    end.compact
  rescue
    []
  end

  def save_material_library_folders(rows)
    ensure_user_material_dirs
    clean = Array(rows).map do |r|
      path = r.is_a?(Hash) ? r['path'].to_s : r.to_s
      next if path.strip.empty?
      expanded = File.expand_path(path) rescue path
      next unless File.directory?(expanded)
      {'path'=>expanded, 'name'=>File.basename(expanded.to_s).to_s}
    end.compact
    uniq = {}
    clean.select! do |r|
      key = r['path'].tr('\\','/').downcase
      next false if uniq[key]
      uniq[key] = true
    end
    File.binwrite(USER_MATERIAL_FOLDER_INDEX, JSON.pretty_generate({'folders'=>clean, 'updated_at'=>Time.now.to_s}))
    @linked_material_rows_cache = nil
    clean
  end

  def sync_material_folder_to_component_finder(path)
    return false if path.to_s.strip.empty? || !File.directory?(path.to_s)
    manager = ensure_component_finder_materials_loaded
    return false unless defined?(::ArmendComponentFinder)
    settings = ::ArmendComponentFinder.instance_variable_get(:@settings)
    return false unless settings && settings.respond_to?(:to_h) && settings.respond_to?(:update) && settings.respond_to?(:save)
    roots = Array(settings.to_h['material_libraries']).map(&:to_s).reject(&:empty?)
    expanded = File.expand_path(path.to_s)
    key = expanded.tr('\\','/').downcase
    unless roots.any? { |r| (File.expand_path(r) rescue r).tr('\\','/').downcase == key }
      roots << expanded
      settings.update({'material_libraries'=>roots})
      settings.save
    end
    manager.scan_libraries if manager && manager.respond_to?(:scan_libraries)
    true
  rescue
    false
  end

  def link_material_library_folder
    source = nil
    if UI.respond_to?(:select_directory)
      source = UI.select_directory(title: 'Zgjidh folderin me ngjyra / materiale JPG, PNG ose WEBP')
    end
    # Fallback for SketchUp builds where select_directory is unavailable or fails:
    # select one image and AJ uses its containing folder as the library root.
    if (!source || !File.directory?(source)) && UI.respond_to?(:openpanel)
      picked = UI.openpanel('Zgjidh një foto nga folderi i materialeve', nil, 'Materiale|*.jpg;*.jpeg;*.png;*.webp||')
      source = File.dirname(picked) if picked && File.file?(picked)
    end
    return nil unless source && File.directory?(source)
    rows = load_material_library_folders
    key = File.expand_path(source).tr('\\','/').downcase
    unless rows.any? { |r| r['path'].to_s.tr('\\','/').downcase == key }
      rows << {'path'=>File.expand_path(source), 'name'=>File.basename(source.to_s)}
      save_material_library_folders(rows)
    end
    sync_material_folder_to_component_finder(source)
    @linked_material_rows_cache = nil
    count = scan_material_root_rows(source, 'linked_folder', 'LINKED').length
    @last_material_link_message = "#{File.basename(source)} — #{count} materiale"
    source
  rescue => e
    UI.messagebox("Folderi nuk u lidh.\n\n#{e.message}")
    nil
  end

  def unlink_material_library_folder(path)
    key = (File.expand_path(path.to_s) rescue path.to_s).tr('\\','/').downcase
    rows = load_material_library_folders.reject { |r| r['path'].to_s.tr('\\','/').downcase == key }
    save_material_library_folders(rows)
    @linked_material_rows_cache = nil
    true
  rescue
    false
  end

  def linked_material_rows(force = false)
    return @linked_material_rows_cache if !force && @linked_material_rows_cache.is_a?(Array)
    out = []
    load_material_library_folders.each do |root_row|
      root = root_row['path'].to_s
      next unless File.directory?(root)
      root_name = root_row['name'].to_s.strip
      root_name = File.basename(root) if root_name.empty?
      Dir.glob(File.join(root, '**', '*')).each do |path|
        next unless File.file?(path)
        ext = File.extname(path).downcase
        next unless MATERIAL_IMAGE_EXTS.include?(ext)
        rel = path.sub(/\A#{Regexp.escape(root)}[\\\/]?/, '')
        rel_dir = File.dirname(rel).to_s
        rel_dir = '' if rel_dir == '.'
        folder = rel_dir.empty? ? root_name : "#{root_name} / #{rel_dir.tr('\\','/')}"
        base = File.basename(path, '.*')
        pretty = base.tr('_-', '  ').gsub(/\s+/, ' ').strip
        out << {
          'id'=>"FOLDER-#{Digest::SHA1.hexdigest(File.expand_path(path).tr('\\','/').downcase)}",
          'name'=>(pretty.empty? ? base : pretty),
          'folder'=>folder,
          'manufacturer'=>root_name,
          'collection'=>rel_dir,
          'code'=>base,
          'path'=>File.expand_path(path),
          'preview_path'=>File.expand_path(path),
          'url'=>html_file_uri(path),
          'thumbnail'=>html_file_uri(path),
          'source'=>'linked_folder',
          'source_root'=>File.expand_path(root)
        }
      end
    end
    @linked_material_rows_cache = out
  rescue
    @linked_material_rows_cache = []
  end

  # Recovery scan of AJ's managed material directory. This makes imported
  # folders visible even if an older index file was damaged or incomplete.
  def managed_material_scan_rows
    return @managed_material_scan_rows_cache if @managed_material_scan_rows_cache.is_a?(Array)
    ensure_user_material_dirs
    out = []
    Dir.glob(File.join(USER_MATERIAL_DIR, '**', '*')).each do |path|
      next unless File.file?(path)
      ext = File.extname(path).downcase
      next unless MATERIAL_IMAGE_EXTS.include?(ext)
      rel = path.sub(/\A#{Regexp.escape(USER_MATERIAL_DIR)}[\\\/]?/, '')
      rel_dir = File.dirname(rel).to_s
      rel_dir = 'Biblioteka ime' if rel_dir == '.' || rel_dir.empty?
      base = File.basename(path, '.*')
      pretty = base.tr('_-', '  ').gsub(/\s+/, ' ').strip
      out << {
        'id'=>"LOCALSCAN-#{Digest::SHA1.hexdigest(File.expand_path(path).tr('\\','/').downcase)}",
        'name'=>(pretty.empty? ? base : pretty),
        'folder'=>rel_dir.tr('\\','/'),
        'manufacturer'=>rel_dir.split(/[\\\/]/).first.to_s,
        'collection'=>rel_dir,
        'code'=>base,
        'path'=>File.expand_path(path),
        'preview_path'=>File.expand_path(path),
        'url'=>html_file_uri(path),
        'thumbnail'=>html_file_uri(path),
        'source'=>'aj_managed_scan'
      }
    end
    @managed_material_scan_rows_cache = out
  rescue
    @managed_material_scan_rows_cache = []
  end

  def refresh_material_library_caches!
    @linked_material_rows_cache = nil
    @managed_material_scan_rows_cache = nil
    @material_preview_path_by_id = nil
    @material_preview_data_cache = {}
    ensure_component_finder_materials_loaded
    true
  rescue
    true
  end

  # Material Finder PRO is the primary visual library in the unified plugin.
  # We keep AJ's own imported material folders too, but when Component Finder is
  # loaded its material rows are merged into the same editor/browser database.
  def ensure_component_finder_materials_loaded
    unless defined?(::ArmendComponentFinder)
      if defined?(::ArmendiEditionDizajni3D::VendorLoader)
        ::ArmendiEditionDizajni3D::VendorLoader.load_component_finder
      end
    end
    return nil unless defined?(::ArmendComponentFinder) && ::ArmendComponentFinder.respond_to?(:material_manager)
    manager = ::ArmendComponentFinder.material_manager
    if manager && manager.respond_to?(:scan_libraries) && manager.respond_to?(:materials) && manager.materials.to_a.empty?
      manager.scan_libraries
    end
    manager
  rescue
    nil
  end

  def component_finder_material_rows(load_if_needed = false)
    manager = load_if_needed ? ensure_component_finder_materials_loaded : (defined?(::ArmendComponentFinder) && ::ArmendComponentFinder.respond_to?(:material_manager) ? ::ArmendComponentFinder.material_manager : nil)
    return [] unless manager && manager.respond_to?(:materials)
    manager.materials.to_a.map do |mat|
      h = mat.respond_to?(:to_h) ? mat.to_h : {}
      path = (h[:path] || h['path']).to_s
      next if path.empty? || !File.file?(path)
      name = (h[:name] || h['name']).to_s
      code = (h[:code] || h['code']).to_s
      manufacturer = (h[:manufacturer] || h['manufacturer']).to_s
      collection = (h[:collection] || h['collection']).to_s
      folder = (h[:folder] || h['folder']).to_s
      category = (h[:category] || h['category']).to_s
      folder = collection if folder.empty? && !collection.empty?
      folder = manufacturer if folder.empty? && !manufacturer.empty?
      folder = category if folder.empty? && !category.empty? && category != 'General'
      folder = 'Material Finder' if folder.empty?
      thumb = (h[:thumbnail] || h['thumbnail']).to_s
      thumb = html_file_uri(path) if thumb.empty?
      preview_path = material_preview_source_path(path, thumb)
      {
        'id' => "CFMAT-#{Digest::SHA1.hexdigest(path.downcase)}",
        'name' => name.empty? ? File.basename(path, '.*') : name,
        'folder' => folder,
        'manufacturer' => manufacturer.empty? ? folder : manufacturer,
        'collection' => collection,
        'code' => code.empty? ? File.basename(path, '.*') : code,
        'path' => path,
        'preview_path' => preview_path,
        'url' => thumb,
        'thumbnail' => thumb,
        'source' => 'component_finder'
      }
    end.compact
  rescue
    []
  end

  def user_materials(load_finder = false)
    ensure_user_material_dirs
    rows = if File.file?(USER_MATERIAL_INDEX)
      JSON.parse(File.binread(USER_MATERIAL_INDEX).force_encoding('UTF-8')) rescue []
    else
      []
    end
    rows = [] unless rows.is_a?(Array)
    rows.select! { |r| r['default'] == true || File.file?(r['path'].to_s) }
    rows.each do |r|
      r['folder'] = r['folder'].to_s.strip.empty? ? (r['manufacturer'].to_s.strip.empty? ? 'Biblioteka ime' : r['manufacturer'].to_s) : r['folder'].to_s
      if File.file?(r['path'].to_s)
        r['url'] = html_file_uri(r['path'].to_s)
        r['thumbnail'] = r['url']
        r['preview_path'] = r['path'].to_s
      end
    end
    combined = default_materials + rows.reject { |r| r['id'].to_s.start_with?('DEFAULT-') } + managed_material_scan_rows + linked_material_rows + component_finder_material_rows(load_finder)
    seen = {}
    combined = combined.select do |r|
      key = File.expand_path(r['path'].to_s).downcase rescue r['id'].to_s
      next false if seen[key]
      seen[key] = true
    end
    @material_preview_path_by_id = combined.each_with_object({}) do |r,h|
      pp = r['preview_path'].to_s
      pp = material_preview_source_path(r['path'].to_s, r['thumbnail'].to_s) if pp.empty?
      h[r['id'].to_s] = pp if !pp.empty? && File.file?(pp)
    end
    combined
  end

  def material_preview_data_uri(id)
    path = (@material_preview_path_by_id || {})[id.to_s]
    unless path && File.file?(path)
      user_materials(true)
      path = (@material_preview_path_by_id || {})[id.to_s]
    end
    return '' unless path && File.file?(path)
    ext = File.extname(path).downcase
    mime = case ext
           when '.png' then 'image/png'
           when '.jpg', '.jpeg' then 'image/jpeg'
           when '.gif' then 'image/gif'
           when '.webp' then 'image/webp'
           else return ''
           end
    stat = File.stat(path)
    signature = "#{File.expand_path(path)}|#{stat.size}|#{stat.mtime.to_i}"
    @material_preview_data_cache ||= {}
    cached = @material_preview_data_cache[id.to_s]
    return cached['data'] if cached.is_a?(Hash) && cached['signature'] == signature

    # 24 MB guard: enough for high-resolution supplier textures while still
    # protecting HtmlDialog from accidentally receiving huge non-image files.
    return '' if stat.size.to_i <= 0 || stat.size.to_i > 24 * 1024 * 1024
    bytes = File.binread(path)
    data = "data:#{mime};base64,#{Base64.strict_encode64(bytes)}"
    @material_preview_data_cache[id.to_s] = {'signature'=>signature, 'data'=>data}
    @material_preview_data_cache.shift while @material_preview_data_cache.length > 96
    data
  rescue
    ''
  end

  def save_user_materials(rows)
    ensure_user_material_dirs
    clean = rows.reject { |r| r['default'] == true || r['id'].to_s.start_with?('DEFAULT-') || r['id'].to_s.start_with?('CFMAT-') || r['id'].to_s.start_with?('FOLDER-') || r['id'].to_s.start_with?('LOCALSCAN-') || %w[component_finder linked_folder aj_managed_scan].include?(r['source'].to_s) }
                .map { |r| r.reject { |k,_| %w[url thumbnail preview_path data_url].include?(k) } }
    File.binwrite(USER_MATERIAL_INDEX, JSON.pretty_generate(clean))
  end

  def unique_material_id
    "MAT-#{Time.now.strftime('%Y%m%d%H%M%S')}-#{SecureRandom.hex(3).upcase}"
  end

  def import_user_material
    ensure_user_material_dirs
    path = UI.openpanel('Ngarko material nga foto JPG / PNG', '', 'Imazhe|*.jpg;*.jpeg;*.png||')
    return unless path && File.file?(path)
    ext = File.extname(path).downcase
    raise 'Lejohen vetëm JPG, JPEG ose PNG.' unless %w[.jpg .jpeg .png].include?(ext)
    default_name = File.basename(path, '.*').tr('_-', '  ').strip
    info = UI.inputbox(['Emri i materialit', 'Folderi / koleksioni', 'Kodi / dekori'], [default_name, 'Biblioteka ime', default_name], 'AJ Cabinet — Material i ri')
    return unless info
    id = unique_material_id
    folder = info[1].to_s.strip
    folder = 'Biblioteka ime' if folder.empty?
    folder_dir = File.join(USER_MATERIAL_DIR, folder.gsub(/[\\\/:*?"<>|]/, '_'))
    FileUtils.mkdir_p(folder_dir)
    dest = File.join(folder_dir, id + ext)
    FileUtils.cp(path, dest)
    rows = user_materials
    rows << {'id'=>id,'name'=>info[0].to_s,'folder'=>folder,'manufacturer'=>folder,'code'=>info[2].to_s,'path'=>dest,'created_at'=>Time.now.to_s}
    save_user_materials(rows)
    @managed_material_scan_rows_cache = nil
    @material_preview_path_by_id = nil
    UI.messagebox("Materiali u ruajt te folderi: #{folder}\n#{info[0]}")
  end

  def import_user_material_folder
    ensure_user_material_dirs
    source = UI.select_directory(title: 'Zgjidh folderin me materialet JPG / PNG')
    return unless source && File.directory?(source)
    folder_name = File.basename(source.to_s).strip
    folder_name = 'Biblioteka ime' if folder_name.empty?
    files = Dir.glob(File.join(source, '**', '*')).select do |p|
      File.file?(p) && %w[.jpg .jpeg .png].include?(File.extname(p).downcase)
    end
    raise 'Në folder nuk u gjet asnjë JPG/JPEG/PNG.' if files.empty?
    dest_dir = File.join(USER_MATERIAL_DIR, folder_name.gsub(/[\\\/:*?"<>|]/, '_'))
    FileUtils.mkdir_p(dest_dir)
    rows = user_materials
    existing_sig = rows.map { |r| [r['folder'].to_s, r['name'].to_s.downcase, r['code'].to_s.downcase] }
    added = 0
    files.each do |path|
      name = File.basename(path, '.*').tr('_-', '  ').strip
      code = File.basename(path, '.*')
      sig = [folder_name, name.downcase, code.downcase]
      next if existing_sig.include?(sig)
      id = unique_material_id
      ext = File.extname(path).downcase
      dest = File.join(dest_dir, id + ext)
      FileUtils.cp(path, dest)
      rows << {'id'=>id,'name'=>name,'folder'=>folder_name,'manufacturer'=>folder_name,'code'=>code,'path'=>dest,'created_at'=>Time.now.to_s}
      existing_sig << sig
      added += 1
    end
    save_user_materials(rows)
    @managed_material_scan_rows_cache = nil
    @material_preview_path_by_id = nil
    UI.messagebox("Folderi '#{folder_name}' u ngarkua.\nMateriale të reja: #{added}\nGjithsej foto të lexuara: #{files.length}")
  end

  # v5.6.97 — Dekori i aplikuar ruhet në projekt dhe zbatohet në të gjitha korpuset.
  def apply_user_material_to_project(req)
    role = req['role'].to_s
    record = material_editor_library_rows.find { |r| r['id'].to_s == req['material_id'].to_s }
    record ||= user_materials(true).find { |r| r['id'].to_s == req['material_id'].to_s }
    raise 'Materiali i bibliotekës nuk u gjet.' unless record
    orientation = req['orientation'].to_s == 'vertical' ? 'vertical' : 'horizontal'
    mapping_mode = req['mode'].to_s == 'real' ? 'real' : 'stretch'
    texture_scale = req['scale'].to_f
    texture_scale = 1.0 if texture_scale <= 0.0
    save_project_role_texture(role, record, orientation, mapping_mode, texture_scale)
    pids = model_cabinet_instances.map { |i| persistent_id(i) }
    changed = 0
    pids.each do |pid|
      begin
        apply_user_material(req.merge('pid'=>pid, 'save_project'=>false, 'apply_all'=>false))
        changed += 1
      rescue
        next
      end
    end
    execute_js('window.AJ.projectDecorChanged', {'role'=>role,'material_id'=>record['id'],'message'=>"Dekori #{record['name']} u ruajt dhe u aplikua në #{changed} korpuse."}) rescue nil
    changed
  end

  def delete_user_material(id)
    return if id.to_s.start_with?('DEFAULT-') || id.to_s.start_with?('CFMAT-') || id.to_s.start_with?('FOLDER-') || id.to_s.start_with?('LOCALSCAN-')
    rows = user_materials
    hit = rows.find { |r| r['id'].to_s == id.to_s }
    return unless hit
    File.delete(hit['path']) if File.file?(hit['path'])
    rows.reject! { |r| r['id'].to_s == id.to_s }
    save_user_materials(rows)
  rescue
    nil
  end


  def delete_user_material_folder(folder)
    folder = folder.to_s.strip
    raise 'Zgjidh një folder të materialeve.' if folder.empty? || folder == '__ALL__'
    raise 'Folderi i ngjyrave bazë nuk mund të fshihet.' if folder == 'Ngjyrat bazë'
    rows = user_materials
    victims = rows.select { |r| r['default'] != true && !r['id'].to_s.start_with?('DEFAULT-') && !r['id'].to_s.start_with?('CFMAT-') && !r['id'].to_s.start_with?('FOLDER-') && !r['id'].to_s.start_with?('LOCALSCAN-') && !%w[component_finder linked_folder aj_managed_scan].include?(r['source'].to_s) && r['folder'].to_s == folder }
    raise "Nuk u gjet asnjë material në folderin '#{folder}'." if victims.empty?
    answer = UI.messagebox("Të fshihen #{victims.length} materiale nga folderi '#{folder}'?", MB_YESNO)
    return unless answer == IDYES
    victims.each { |r| File.delete(r['path']) if File.file?(r['path'].to_s) }
    rows.reject! { |r| victims.any? { |v| v['id'].to_s == r['id'].to_s } }
    save_user_materials(rows)
    dir = File.join(USER_MATERIAL_DIR, folder.gsub(/[\\:*?"<>|\/]/, '_'))
    FileUtils.rm_rf(dir) if File.directory?(dir) && File.expand_path(dir).start_with?(File.expand_path(USER_MATERIAL_DIR))
    UI.messagebox("Folderi '#{folder}' u fshi nga biblioteka AJ Cabinet.")
  end

  def delete_all_user_material_folders
    rows = user_materials
    victims = rows.reject { |r| r['default'] == true || r['id'].to_s.start_with?('DEFAULT-') || r['id'].to_s.start_with?('CFMAT-') || r['id'].to_s.start_with?('FOLDER-') || r['id'].to_s.start_with?('LOCALSCAN-') || %w[component_finder linked_folder aj_managed_scan].include?(r['source'].to_s) }
    return UI.messagebox('Nuk ka folderë të përdoruesit për fshirje.') if victims.empty?
    answer = UI.messagebox("Të fshihen TË GJITHË folderët e përdoruesit dhe #{victims.length} materiale?
10 ngjyrat bazë do të ruhen.", MB_YESNO)
    return unless answer == IDYES
    victims.each { |r| File.delete(r['path']) if File.file?(r['path'].to_s) }
    Dir.glob(File.join(USER_MATERIAL_DIR, '*')).each do |path|
      FileUtils.rm_rf(path) if File.expand_path(path).start_with?(File.expand_path(USER_MATERIAL_DIR))
    end
    save_user_materials([])
    UI.messagebox('Të gjithë folderët e përdoruesit u fshinë. Ngjyrat bazë u ruajtën.')
  end

  def sketchup_material_from_user_record(record)
    model = Sketchup.active_model
    folder = record['folder'].to_s.strip
    folder = record['manufacturer'].to_s if folder.empty?
    name = "AJ • #{folder} • #{record['code']} • #{record['name']}"
    mat = model.materials[name] || model.materials.add(name)
    if File.file?(record['path'].to_s)
      mat.texture = record['path'].to_s
    elsif !record['hex'].to_s.empty?
      hx = record['hex'].to_s.delete_prefix('#')
      if hx.match?(/\A[0-9a-fA-F]{6}\z/)
        mat.color = Sketchup::Color.new(hx[0,2].to_i(16), hx[2,2].to_i(16), hx[4,2].to_i(16))
      end
    end
    mat
  end

  def role_matches_group?(role, group_role)
    r = group_role.to_s
    case role.to_s
    when 'front' then r == 'Front'
    when 'back' then r == 'Back'
    when 'plinth' then r == 'Plinth'
    when 'filler' then r == 'FillerPanel'
    when 'gola' then %w[GolaAssembly GolaProfile].include?(r)
    when 'legs' then r == 'HardwareFoot'
    when 'body' then r != 'Front' && !%w[Back Plinth FillerPanel GolaAssembly GolaProfile GlassPane GlassFrameStile GlassFrameRail ApplianceVolume].include?(r) && !r.start_with?('Hardware')
    else false
    end
  end

  def component_finder_material_manager
    if defined?(::ArmendiEditionDizajni3D::VendorLoader)
      ::ArmendiEditionDizajni3D::VendorLoader.load_component_finder unless defined?(::ArmendComponentFinder)
    end
    if defined?(::ArmendComponentFinder)
      return ::ArmendComponentFinder.material_manager if ::ArmendComponentFinder.respond_to?(:material_manager)
      return ::ArmendComponentFinder.instance_variable_get(:@material_manager)
    end
    nil
  rescue
    nil
  end

  def apply_user_material(req)
    inst = find_instance(req['pid']) || selected_cabinet_instance
    raise 'Zgjidh një korpus AJ Cabinet.' unless inst
    record = material_editor_library_rows.find { |r| r['id'].to_s == req['material_id'].to_s }
    record ||= user_materials(true).find { |r| r['id'].to_s == req['material_id'].to_s }
    raise 'Materiali i bibliotekës nuk u gjet.' unless record
    role = req['role'].to_s
    raise 'Zgjidh rolin ku aplikohet materiali.' if role.empty?
    model = Sketchup.active_model
    mat = sketchup_material_from_user_record(record)
    model.start_operation('AJ Cabinet - Material nga foto', true)
    inst.make_unique if inst.respond_to?(:make_unique)
    targets = part_entities_recursive(inst.definition.entities).select do |e|
      e.respond_to?(:get_attribute) && role_matches_group?(role, e.get_attribute(PART_DICT, 'role', '').to_s)
    end
    orientation = req['orientation'].to_s == 'vertical' ? 'vertical' : 'horizontal'
    mapping_mode = req['mode'].to_s == 'real' ? 'real' : 'stretch'
    texture_scale = req['scale'].to_f
    texture_scale = 1.0 if texture_scale <= 0.0
    manager = component_finder_material_manager
    if manager && manager.respond_to?(:position_material_on_entities) && mat.texture
      manager.position_material_on_entities(targets, mat, orientation: orientation, scale: texture_scale, mode: mapping_mode, scope: 'definition')
    else
      targets.each { |e| apply_material_recursive(e, mat) }
    end

    overrides = part_overrides_for(inst.definition)
    dynamic_parts_for(inst).each do |part|
      next unless role_matches_group?(role, part['role'])
      ov = (overrides[part['code'].to_s] || {}).dup
      ov['visual_material'] = mat.display_name.to_s
      ov['visual_color'] = material_hex(mat)
      overrides[part['code'].to_s] = ov
    end
    inst.definition.set_attribute(DICT, 'part_overrides_json', JSON.generate(overrides))
    role_map = parse_json_attribute(inst.definition, 'role_texture_materials_json', {})
    role_map[role] = {'id'=>record['id'],'visual_material'=>mat.display_name.to_s,'name'=>record['name'],'orientation'=>orientation,'mode'=>mapping_mode,'scale'=>texture_scale}
    inst.definition.set_attribute(DICT, 'role_texture_materials_json', JSON.generate(role_map))
    save_project_role_texture(role, record, orientation, mapping_mode, texture_scale) if bool_value(req['save_project'], false)
    inst.definition.set_attribute(DICT, 'plinth_visual_material', mat.display_name.to_s) if role == 'plinth'
    inst.definition.set_attribute(DICT, 'filler_visual_material', mat.display_name.to_s) if role == 'filler'
    inst.definition.set_attribute(DICT, 'gola_visual_material', mat.display_name.to_s) if role == 'gola'
    if role == 'front' && inst.definition.get_attribute(DICT,'profile_finish_code','').to_s.upcase == 'FRONT'
      part_entities_recursive(inst.definition.entities).each do |e|
        next unless e.respond_to?(:get_attribute)
        apply_material_recursive(e, mat) if %w[GolaAssembly GolaProfile].include?(e.get_attribute(PART_DICT,'role','').to_s)
      end
    end
    if role == 'front' && inst.definition.get_attribute(DICT,'handle_finish_code','').to_s.upcase == 'FRONT'
      part_entities_recursive(inst.definition.entities).each do |e|
        next unless e.respond_to?(:get_attribute)
        apply_material_recursive(e, mat) if e.get_attribute(PART_DICT,'role','').to_s == 'HardwareHandle'
      end
    end
    model.commit_operation
    refresh_ui
    execute_js('window.AJ.status', "Materiali u aplikua #{orientation == 'vertical' ? 'vertikalisht' : 'horizontalisht'} • #{mapping_mode == 'real' ? 'Real Scale' : 'Stretch'} • #{(texture_scale*100).round}%.")
    refresh_quick_editor(inst)
    refresh_material_editor(inst) if @material_editor_dialog && @material_editor_dialog.visible?
  rescue
    model.abort_operation rescue nil
    raise
  end

  def set_gola_finish(req)
    inst = find_instance(req['pid']) || selected_cabinet_instance
    raise 'Zgjidh një korpus GOLA.' unless inst
    code = req['code'].to_s.upcase
    code = 'ANOD' unless GOLA_FINISH_OPTIONS.any? { |x| x['code'] == code }
    name = gola_finish_name(code, code)
    inst.definition.set_attribute(DICT, 'profile_finish_code', code)
    inst.definition.set_attribute(DICT, 'profile_finish', name)
    inst.definition.set_attribute(DICT, 'gola_visual_material', '')
    model = Sketchup.active_model
    model.start_operation('AJ Cabinet - Ngjyra GOLA', true)
    mat = if code == 'FRONT'
      front_material_in_definition(inst.definition) || material_for(model, 'AJ_GOLA_PROFILE_FRONT', '#D7D7D7')
    else
      material_for(model, "AJ_GOLA_PROFILE_#{name}", GOLA_FINISH_COLORS[code] || '#AEB3B6')
    end
    inst.definition.entities.to_a.each do |e|
      next unless e.respond_to?(:get_attribute)
      apply_material_recursive(e, mat) if %w[GolaAssembly GolaProfile].include?(e.get_attribute(PART_DICT,'role','').to_s)
    end
    model.commit_operation
    refresh_ui
    refresh_quick_editor(inst)
  rescue
    model.abort_operation rescue nil
    raise
  end

  def wardrobe_definition?(definition)
    return false unless definition
    text = [definition.name,
      definition.get_attribute(DICT,'code',''), definition.get_attribute(DICT,'name',''),
      definition.get_attribute(DICT,'category',''), definition.get_attribute(DICT,'cabinet_type',''),
      definition.get_attribute(DICT,'source','')
    ].join(' ').downcase
    return true if definition.get_attribute('AJ_WARDROBE_DESIGNER_PRO','wardrobe_editor_enabled',false) rescue false
    text.include?('garder') || text.include?('dollap') || text.include?('wardrobe') || text.include?('closet') || text.include?('armoire') || text.include?('schrank')
  rescue
    false
  end

  def quick_payload(inst)
    d = inst.definition
    live_dims = component_finder_source?(d) ? component_finder_instance_dims_mm(inst) : nil
    {
      'pid'=>persistent_id(inst),
      'name'=>d.get_attribute(DICT,'name',d.name).to_s,
      'code'=>d.get_attribute(DICT,'code','').to_s,
      'source'=>d.get_attribute(DICT,'source','catalog').to_s,
      'category'=>d.get_attribute(DICT,'category','').to_s,
      'cabinet_type'=>d.get_attribute(DICT,'cabinet_type','').to_s,
      'is_wardrobe'=>wardrobe_definition?(d),
      'is_corner'=>([d.get_attribute(DICT,'code',''),d.get_attribute(DICT,'name',''),d.get_attribute(DICT,'category',''),d.get_attribute(DICT,'cabinet_type',''),d.name].join(' ').downcase =~ /(corner|k[eë]nd)/ ? true : false),
      'width'=>(live_dims ? live_dims[0] : d.get_attribute(DICT,'width_mm',0).to_f),
      'height'=>(live_dims ? live_dims[1] : d.get_attribute(DICT,'height_mm',0).to_f),
      'depth'=>(live_dims ? live_dims[2] : d.get_attribute(DICT,'depth_mm',0).to_f),
      'panel_thickness_mm'=>d.get_attribute(DICT,'panel_thickness_mm',(parse_json_attribute(d,'role_materials_json',{}).dig('body','thickness') rescue INDUSTRIAL_DEFAULTS['body_thickness_mm'])).to_f,
      'back_mount_mode'=>d.get_attribute(DICT,'back_mount_mode','external').to_s,
      'back_groove_depth_mm'=>d.get_attribute(DICT,'back_groove_depth_mm',0).to_f,
      'back_inset_mm'=>d.get_attribute(DICT,'back_inset_mm',8).to_f,
      'back_calculated_width_mm'=>d.get_attribute(DICT,'back_calculated_width_mm',0).to_f,
      'back_calculated_height_mm'=>d.get_attribute(DICT,'back_calculated_height_mm',0).to_f,
      'shelf_count'=>cabinet_shelf_count(inst),
      'door_gap_enabled'=>d.get_attribute(DICT,'door_gap_enabled',false) ? true : false,
      'door_single_gap_mm'=>d.get_attribute(DICT,'door_single_gap_mm',4.0).to_f,
      'door_double_gap_mm'=>d.get_attribute(DICT,'door_double_gap_mm',4.0).to_f,
      'door_split_side_enabled'=>d.get_attribute(DICT,'door_split_side_enabled',false) ? true : false,
      'door_split_side_mm'=>d.get_attribute(DICT,'door_split_side_mm',4.0).to_f,
      'door_split_center_mm'=>d.get_attribute(DICT,'door_split_center_mm',4.0).to_f,
      'door_split_right_mm'=>d.get_attribute(DICT,'door_split_right_mm',d.get_attribute(DICT,'door_split_side_mm',2.0)).to_f,
      'door_top_gap_mm'=>d.get_attribute(DICT,'door_top_gap_mm',3.0).to_f,
      'door_bottom_gap_mm'=>d.get_attribute(DICT,'door_bottom_gap_mm',3.0).to_f,
      'column_bottom_section_mm'=>d.get_attribute(DICT,'column_bottom_section_mm',0).to_f,
      'column_lower_front_height_mm'=>d.get_attribute(DICT,'column_lower_front_height_mm',0).to_f,
      'column_lock_total_height'=>d.get_attribute(DICT,'column_lock_total_height',true) ? true : false,
      'column_compensation_mode'=>d.get_attribute(DICT,'column_compensation_mode','TOP_FRONT_AUTO').to_s,
      'column_info'=>column_info_for(inst),
      'gola_enabled'=>d.get_attribute(DICT,'gola_enabled',false) ? true : false,
      'gola_orientation'=>d.get_attribute(DICT,'gola_orientation','').to_s,
      'gola_side'=>d.get_attribute(DICT,'gola_side','auto').to_s,
      'gola_mount_mode'=>d.get_attribute(DICT,'gola_mount_mode','').to_s,
      'gola_vertical_side_recess_enabled'=>d.get_attribute(DICT,'gola_vertical_side_recess_enabled',false) ? true : false,
      'gola_side_front_recess_mm'=>d.get_attribute(DICT,'gola_side_front_recess_mm',18).to_f,
      'gola_vertical_profile_inset_mm'=>d.get_attribute(DICT,'gola_vertical_profile_inset_mm',18).to_f,
      'gola_vertical_profile_width_mm'=>d.get_attribute(DICT,'gola_vertical_profile_width_mm',0).to_f,
      'gola_vertical_lateral_inset_mm'=>d.get_attribute(DICT,'gola_vertical_lateral_inset_mm',0).to_f,
      'gola_vertical_front_auto_width'=>begin
        av=d.get_attribute(DICT,'gola_vertical_front_auto_width',nil)
        av.nil? && d.get_attribute(DICT,'source','').to_s=='gola' && d.get_attribute(DICT,'gola_orientation','').to_s.downcase.start_with?('vertical') ? true : bool_value(av,false)
      end,
      'gola_vertical_front_left_reveal_mm'=>d.get_attribute(DICT,'gola_vertical_front_left_reveal_mm',2).to_f,
      'gola_vertical_front_right_reveal_mm'=>d.get_attribute(DICT,'gola_vertical_front_right_reveal_mm',2).to_f,
      'gola_vertical_front_manual_width_mm'=>d.get_attribute(DICT,'gola_vertical_front_manual_width_mm',0).to_f,
      'gola_vertical_front_target_width_mm'=>d.get_attribute(DICT,'gola_vertical_front_target_width_mm',0).to_f,
      'is_gola_drawer_editable'=>(d.get_attribute(DICT,'source','').to_s == 'gola' && d.get_attribute(DICT,'gola_orientation','').to_s.downcase.start_with?('horizontal')),
      'gola_profile_system'=>d.get_attribute(DICT,'gola_profile_system','AJ_STANDARD_CLEAN').to_s,
      'gola_profile_systems'=>GOLA_PROFILE_SYSTEMS.map { |k,v| {'code'=>k,'name'=>v['label'],'upper_key'=>v['upper'],'central_key'=>v['central'],'upper'=>GOLA_TECH[v['upper']],'central'=>GOLA_TECH[v['central']]} },
      'profile_finish_code'=>d.get_attribute(DICT,'profile_finish_code','ANOD').to_s,
      'profile_finish'=>d.get_attribute(DICT,'profile_finish','').to_s,
      'gola_front_extension_mm'=>d.get_attribute(DICT,'gola_front_extension_mm',15).to_f,
      'plinth_thickness_mm'=>d.get_attribute(DICT,'plinth_thickness_mm',18).to_f,
      'plinth_material'=>d.get_attribute(DICT,'plinth_material',INDUSTRIAL_DEFAULTS['plinth_material']).to_s,
      'plinth_enabled'=>d.get_attribute(DICT,'plinth_enabled',false) ? true : false,
      'plinth_height_mm'=>d.get_attribute(DICT,'plinth_height_mm',100).to_f,
      'plinth_setback_mm'=>d.get_attribute(DICT,'plinth_setback_mm',60).to_f,
      'leg_height_mm'=>d.get_attribute(DICT,'leg_height_mm',100).to_f,
      'leg_count'=>d.get_attribute(DICT,'leg_count',4).to_i,
      'filler_side'=>d.get_attribute(DICT,'filler_side','none').to_s,
      'filler_thickness_mm'=>d.get_attribute(DICT,'filler_thickness_mm',18).to_f,
      'filler_depth_mm'=>d.get_attribute(DICT,'filler_depth_mm',0).to_f,
      'filler_to_floor'=>d.get_attribute(DICT,'filler_to_floor',false) ? true : false,
      'filler_material'=>d.get_attribute(DICT,'filler_material','Iverpllak melamin').to_s,
      'materials'=>user_materials,
      'gola_finishes'=>GOLA_FINISH_OPTIONS,
      'handle_models'=>handle_models,
      'handle_finishes'=>HANDLE_FINISH_OPTIONS,
      'handle_enabled'=>d.get_attribute(DICT,'handle_enabled',false) ? true : false,
      'handle_model_code'=>d.get_attribute(DICT,'handle_model_code','H03').to_s,
      'handle_finish_code'=>d.get_attribute(DICT,'handle_finish_code','INOX').to_s,
      'handle_position'=>d.get_attribute(DICT,'handle_position','auto').to_s,
      'handle_side'=>d.get_attribute(DICT,'handle_side','auto').to_s,
      'handle_offset_mm'=>d.get_attribute(DICT,'handle_offset_mm',45).to_f,
      'handle_top_offset_mm'=>d.get_attribute(DICT,'handle_top_offset_mm',d.get_attribute(DICT,'handle_offset_mm',45)).to_f,
      'handle_side_offset_mm'=>d.get_attribute(DICT,'handle_side_offset_mm',d.get_attribute(DICT,'handle_offset_mm',45)).to_f,
      'handle_custom_length_mm'=>d.get_attribute(DICT,'handle_custom_length_mm',0).to_f,
      'handle_rotation_deg'=>d.get_attribute(DICT,'handle_rotation_deg',0).to_i,
      'role_presets'=>MATERIAL_ROLE_PRESETS,
      # Në REAL mode UI duhet të lexojë direkt materialet aktive të projektit, jo kopjen e vjetër të definition-it.
      'role_materials'=>(project_production_material_settings['mode'].to_s == 'real' ? project_role_material_profile : parse_json_attribute(d,'role_materials_json',{})),
      'production_material_mode'=>project_production_material_settings['mode'].to_s,
      'production_material_machine'=>project_production_material_settings['machine_id'].to_s,
      'role_textures'=>parse_json_attribute(d,'role_texture_materials_json',{})
    }
  end

  def refresh_quick_editor(inst = nil)
    return unless @quick_dialog && @quick_dialog.visible?
    inst ||= find_instance(@quick_pid)
    return unless inst
    @quick_pid = persistent_id(inst)
    @quick_dialog.execute_script("window.AJQuick.boot(#{JSON.generate(quick_payload(inst))})")
  rescue
    nil
  end

  def show_quick_editor(inst)
    return unless inst && inst.valid?
    @quick_pid = persistent_id(inst)
    if @quick_dialog && @quick_dialog.visible?
      @quick_dialog.bring_to_front
      refresh_quick_editor(inst)
      return
    end
    @quick_dialog = UI::HtmlDialog.new(
      dialog_title: 'AJ Cabinet — Korpusi i zgjedhur',
      preferences_key: 'AJCabinetQuickEditor_v560',
      scrollable: true,
      resizable: true,
      width: 620,
      height: 760,
      min_width: 520,
      min_height: 620,
      style: UI::HtmlDialog::STYLE_DIALOG
    )
    @quick_dialog.set_file(QUICK_UI_FILE)
    @quick_dialog.add_action_callback('bootQuick') { |_c,_| refresh_quick_editor(find_instance(@quick_pid)) }
    @quick_dialog.add_action_callback('importQuickMaterial') { |_c,_| import_user_material; refresh_quick_editor(find_instance(@quick_pid)); execute_js('window.AJ.receiveUserMaterials', user_materials) }
    @quick_dialog.add_action_callback('importQuickMaterialFolder') { |_c,_| import_user_material_folder; refresh_quick_editor(find_instance(@quick_pid)); execute_js('window.AJ.receiveUserMaterials', user_materials) }
    @quick_dialog.add_action_callback('deleteQuickMaterialFolder') { |_c,raw| delete_user_material_folder(JSON.parse(raw)['folder']); refresh_quick_editor(find_instance(@quick_pid)) }
    @quick_dialog.add_action_callback('deleteAllQuickMaterialFolders') { |_c,_| delete_all_user_material_folders; refresh_quick_editor(find_instance(@quick_pid)) }
    @quick_dialog.add_action_callback('applyQuickMaterial') { |_c,raw| apply_user_material(JSON.parse(raw)); refresh_quick_editor(find_instance(@quick_pid)) }
    @quick_dialog.add_action_callback('setQuickGolaFinish') { |_c,raw| set_gola_finish(JSON.parse(raw)); refresh_quick_editor(find_instance(@quick_pid)) }
    @quick_dialog.add_action_callback('applyQuickRoleClasses') { |_c,raw| apply_role_materials(JSON.parse(raw)); refresh_quick_editor(selected_cabinet_instance || find_instance(@quick_pid)) }
    @quick_dialog.add_action_callback('updateQuickCabinet') do |_c,raw|
      req = JSON.parse(raw); req['pid'] = @quick_pid; update_cabinet(req); inst2 = selected_cabinet_instance; @quick_pid = persistent_id(inst2) if inst2; refresh_quick_editor(inst2)
    end
    @quick_dialog.add_action_callback('addQuickWorktop') { |_c,raw| req=JSON.parse(raw); req['pid']=@quick_pid; add_worktop_accessory(req); refresh_quick_editor(selected_cabinet_instance || find_instance(@quick_pid)) }
    @quick_dialog.add_action_callback('addQuickBacksplash') { |_c,raw| req=JSON.parse(raw); req['pid']=@quick_pid; add_backsplash_accessory(req); refresh_quick_editor(selected_cabinet_instance || find_instance(@quick_pid)) }
    @quick_dialog.add_action_callback('addQuickSink') { |_c,raw| req=JSON.parse(raw); req['pid']=@quick_pid; add_sink_accessory(req); refresh_quick_editor(selected_cabinet_instance || find_instance(@quick_pid)) }
    @quick_dialog.add_action_callback('openFullEditor') do |_c,_|
      show_dialog('builder'); UI.start_timer(0.2,false){ sync_selection_to_ui }
    end
    @quick_dialog.add_action_callback('openQuickModule') do |_c, kind|
      inst2 = selected_cabinet_instance || find_instance(@quick_pid)
      if inst2 && kind.to_s == 'wardrobe' && defined?(::ArmendiCabinetStudioPro::WardrobeDesignerPro)
        ::ArmendiCabinetStudioPro::WardrobeDesignerPro.show(inst2)
      elsif inst2 && kind.to_s == 'doors' && defined?(::ArmendiCabinetStudioPro::DoorEditorPro)
        ::ArmendiCabinetStudioPro::DoorEditorPro.show(inst2)
      elsif inst2 && kind.to_s == 'corner' && defined?(::ArmendiCabinetStudioPro::CornerCabinetEditorPro)
        ::ArmendiCabinetStudioPro::CornerCabinetEditorPro.show(inst2)
      elsif inst2 && kind.to_s == 'custom_parts' && defined?(::ArmendiCabinetStudioPro::CustomCabinetPartEditorPro)
        ::ArmendiCabinetStudioPro::CustomCabinetPartEditorPro.show(inst2)
      elsif inst2 && kind.to_s == 'structure' && defined?(::ArmendiCabinetStudioPro) && ::ArmendiCabinetStudioPro.respond_to?(:open_structure_editor)
        model = Sketchup.active_model
        model.selection.clear
        model.selection.add(inst2)
        ::ArmendiCabinetStudioPro.open_structure_editor
      elsif inst2 && kind.to_s == 'gola_drawers'
        show_gola_drawer_editor(inst2)
      elsif inst2
        show_module_editor(inst2, kind.to_s)
      end
    end
    @quick_dialog.add_action_callback('toggleQuickCabinet') do |_c, _|
      inst2 = selected_cabinet_instance || find_instance(@quick_pid)
      toggle_cabinet_open(inst2) if inst2
    end
    @quick_dialog.show
    UI.start_timer(0.15,false){ refresh_quick_editor(inst) }
  end

  # ---------------------------------------------------------------------------
  # MATERIAL EDITOR PRO — dritare e dedikuar për ngjyra / dekore
  # ---------------------------------------------------------------------------
  MATERIAL_ROLES = %w[body front back plinth filler gola legs].freeze unless const_defined?(:MATERIAL_ROLES)

  # v5.1.2 — Material Editor shares the exact Global Material Library rows and preserves the real array shape.
  # This intentionally does not trust only the cached Component Finder index:
  # linked folders and Finder material roots are scanned from disk every time
  # the editor is refreshed, so a folder selected by the user becomes visible
  # immediately in the editor.
  def component_finder_material_library_roots
    ensure_component_finder_materials_loaded
    return [] unless defined?(::ArmendComponentFinder)
    settings = ::ArmendComponentFinder.instance_variable_get(:@settings)
    return [] unless settings
    roots = if settings.respond_to?(:material_libraries)
              Array(settings.material_libraries)
            elsif settings.respond_to?(:to_h)
              Array(settings.to_h['material_libraries'])
            else
              []
            end
    roots.map { |x| File.expand_path(x.to_s) rescue x.to_s }
         .select { |x| !x.to_s.empty? && File.directory?(x.to_s) }
         .uniq
  rescue
    []
  end

  def scan_material_root_rows(root, source = 'linked_folder', prefix = 'DIRECT')
    root = File.expand_path(root.to_s) rescue root.to_s
    return [] unless File.directory?(root)
    root_name = File.basename(root.to_s).to_s
    root_name = 'Materiale' if root_name.empty?
    rows = []
    Dir.glob(File.join(root, '**', '*'), File::FNM_CASEFOLD).sort.each do |path|
      next unless File.file?(path)
      ext = File.extname(path).downcase
      next unless MATERIAL_IMAGE_EXTS.include?(ext)
      full = File.expand_path(path)
      rel = full.sub(/\A#{Regexp.escape(root)}[\\\/]?/, '')
      rel_dir = File.dirname(rel).to_s
      rel_dir = '' if rel_dir == '.'
      folder = rel_dir.empty? ? root_name : "#{root_name} / #{rel_dir.tr('\\','/')}"
      base = File.basename(full, '.*')
      pretty = base.tr('_-', '  ').gsub(/\s+/, ' ').strip
      rows << {
        'id'=>"#{prefix}-#{Digest::SHA1.hexdigest(full.tr('\\','/').downcase)}",
        'name'=>(pretty.empty? ? base : pretty),
        'folder'=>folder,
        'manufacturer'=>root_name,
        'collection'=>rel_dir.tr('\\','/'),
        'code'=>base,
        'path'=>full,
        'preview_path'=>full,
        'url'=>html_file_uri(full),
        'thumbnail'=>html_file_uri(full),
        'source'=>source,
        'source_root'=>root
      }
    end
    rows
  rescue
    []
  end

  def material_editor_library_rows
    ensure_user_material_dirs
    base_rows = []
    # Always include the packaged defaults, even if a legacy runtime cache is stale.
    base_rows.concat(default_materials)

    # Legacy/indexed imports + managed AJ folder.
    begin
      indexed = if File.file?(USER_MATERIAL_INDEX)
                  JSON.parse(File.binread(USER_MATERIAL_INDEX).force_encoding('UTF-8')) rescue []
                else
                  []
                end
      Array(indexed).each do |r|
        next unless r.is_a?(Hash)
        path = r['path'].to_s
        next unless File.file?(path)
        rr = r.dup
        rr['folder'] = rr['folder'].to_s.strip.empty? ? (rr['manufacturer'].to_s.strip.empty? ? 'Biblioteka ime' : rr['manufacturer'].to_s) : rr['folder'].to_s
        rr['url'] = html_file_uri(path)
        rr['thumbnail'] = rr['url']
        rr['preview_path'] = path
        rr['source'] = 'aj_cabinet' if rr['source'].to_s.empty?
        base_rows << rr
      end
    rescue
    end
    base_rows.concat(managed_material_scan_rows)

    # Direct scan of every AJ linked folder AND every Material Finder material root.
    roots = load_material_library_folders.map { |r| r['path'].to_s }
    roots.concat(component_finder_material_library_roots)
    roots.map! { |r| File.expand_path(r.to_s) rescue r.to_s }
    roots.select! { |r| File.directory?(r.to_s) }
    roots.uniq! { |r| r.tr('\\','/').downcase }
    roots.each_with_index do |root, i|
      src = load_material_library_folders.any? { |r| (File.expand_path(r['path'].to_s) rescue r['path'].to_s).tr('\\','/').downcase == root.tr('\\','/').downcase } ? 'linked_folder' : 'component_finder'
      base_rows.concat(scan_material_root_rows(root, src, "ROOT#{i}"))
    end

    # Keep Finder metadata where available, but it is supplementary, not required.
    base_rows.concat(component_finder_material_rows(true))

    # De-duplicate by real file path, keeping packaged defaults and direct scans first.
    seen = {}
    clean = base_rows.select do |r|
      next false unless r.is_a?(Hash)
      path = r['path'].to_s
      key = if !path.empty?
              (File.expand_path(path) rescue path).tr('\\','/').downcase
            else
              "id:#{r['id']}"
            end
      next false if seen[key]
      seen[key] = true
    end

    @material_preview_path_by_id = clean.each_with_object({}) do |r,h|
      pp = r['preview_path'].to_s
      pp = material_preview_source_path(r['path'].to_s, r['thumbnail'].to_s) if pp.empty?
      h[r['id'].to_s] = pp if !pp.empty? && File.file?(pp)
    end
    clean
  rescue
    default_materials
  end

  def material_editor_payload(inst, role = 'body')
    raise 'Zgjidh një korpus AJ Cabinet.' unless inst && inst.valid?
    d = inst.definition
    live_dims = component_finder_source?(d) ? component_finder_instance_dims_mm(inst) : nil
    mats = material_editor_library_rows.map do |r|
      {
        'id'=>r['id'].to_s,
        'name'=>r['name'].to_s,
        'folder'=>r['folder'].to_s,
        'manufacturer'=>r['manufacturer'].to_s,
        'collection'=>r['collection'].to_s,
        'code'=>r['code'].to_s,
        'thumbnail'=>r['thumbnail'].to_s,
        'url'=>r['url'].to_s,
        'source'=>r['source'].to_s.empty? ? (r['id'].to_s.start_with?('DEFAULT-') ? 'default' : 'aj_cabinet') : r['source'].to_s
      }
    end
    {
      'pid'=>persistent_id(inst),
      'name'=>d.get_attribute(DICT,'name',d.name).to_s,
      'code'=>d.get_attribute(DICT,'code','').to_s,
      'source'=>d.get_attribute(DICT,'source','catalog').to_s,
      'width'=>(live_dims ? live_dims[0] : d.get_attribute(DICT,'width_mm',0).to_f),
      'height'=>(live_dims ? live_dims[1] : d.get_attribute(DICT,'height_mm',0).to_f),
      'depth'=>(live_dims ? live_dims[2] : d.get_attribute(DICT,'depth_mm',0).to_f),
      'shelf_count'=>cabinet_shelf_count(inst),
      'column_bottom_section_mm'=>d.get_attribute(DICT,'column_bottom_section_mm',0).to_f,
      'column_lower_front_height_mm'=>d.get_attribute(DICT,'column_lower_front_height_mm',0).to_f,
      'column_lock_total_height'=>d.get_attribute(DICT,'column_lock_total_height',true) ? true : false,
      'column_compensation_mode'=>d.get_attribute(DICT,'column_compensation_mode','TOP_FRONT_AUTO').to_s,
      'column_info'=>column_info_for(inst),
      'role'=>(MATERIAL_ROLES.include?(role.to_s) ? role.to_s : 'body'),
      'role_map'=>parse_json_attribute(d,'role_texture_materials_json',{}),
      'structure_profile'=>role_material_profile_for_definition(d),
      'project_structure_profile'=>project_role_material_profile,
      'materials'=>mats,
      'linked_folders'=>load_material_library_folders
    }
  end

  def refresh_material_editor(inst = nil)
    return unless @material_editor_dialog && @material_editor_dialog.visible?
    inst ||= find_instance(@material_editor_pid) || selected_cabinet_instance
    return unless inst && inst.valid?
    @material_editor_pid = persistent_id(inst)
    @material_editor_role = 'body' unless MATERIAL_ROLES.include?(@material_editor_role.to_s)
    payload = material_editor_payload(inst, @material_editor_role)
    @material_editor_dialog.execute_script("window.AJMat.boot(#{JSON.generate(payload)})")
  rescue => e
    @material_editor_dialog.execute_script("window.AJMat.fail(#{JSON.generate(e.message)})") rescue nil
  end

  def show_material_editor(inst, role = 'body')
    return unless inst && inst.valid?
    role = role.to_s
    role = 'body' unless MATERIAL_ROLES.include?(role)
    @material_editor_pid = persistent_id(inst)
    @material_editor_role = role

    if @material_editor_dialog && @material_editor_dialog.visible?
      @material_editor_dialog.bring_to_front
      refresh_material_editor(inst)
      return
    end

    dlg = UI::HtmlDialog.new(
      dialog_title: 'AJ Cabinet — Material Editor PRO',
      preferences_key: 'AJCabinetMaterialEditorPRO',
      scrollable: false,
      resizable: true,
      width: 1240,
      height: 820,
      min_width: 900,
      min_height: 620,
      style: UI::HtmlDialog::STYLE_DIALOG
    )
    dlg.set_file(MATERIAL_EDITOR_UI_FILE)
    @material_editor_dialog = dlg
    dlg.set_on_closed { @material_editor_dialog = nil }

    dlg.add_action_callback('bootMaterialEditor') { |_c,_| refresh_material_editor(find_instance(@material_editor_pid) || selected_cabinet_instance) }
    dlg.add_action_callback('refreshMaterialEditor') do |_c,_|
      refresh_material_library_caches!
      refresh_material_editor(find_instance(@material_editor_pid) || selected_cabinet_instance)
    end
    dlg.add_action_callback('materialEditorRoleChanged') do |_c, role_name|
      @material_editor_role = MATERIAL_ROLES.include?(role_name.to_s) ? role_name.to_s : 'body'
    end
    dlg.add_action_callback('requestMaterialEditorPreviews') do |_c, raw|
      req = JSON.parse(raw.to_s) rescue {}
      ids = Array(req['ids']).map(&:to_s).uniq.first(32)
      payload = ids.each_with_object({}) { |id,h| h[id] = material_preview_data_uri(id) }
      dlg.execute_script("window.AJMat.receivePreviews(#{JSON.generate(payload)})")
    end
    dlg.add_action_callback('importMaterialEditorOne') do |_c,_|
      import_user_material
      refresh_material_editor(find_instance(@material_editor_pid) || selected_cabinet_instance)
    end
    dlg.add_action_callback('importMaterialEditorFolder') do |_c,_|
      import_user_material_folder
      refresh_material_editor(find_instance(@material_editor_pid) || selected_cabinet_instance)
    end
    dlg.add_action_callback('linkMaterialEditorFolder') do |_c,_|
      link_material_library_folder
      refresh_material_library_caches!
      refresh_material_editor(find_instance(@material_editor_pid) || selected_cabinet_instance)
    end
    dlg.add_action_callback('unlinkMaterialEditorFolder') do |_c, raw|
      req = JSON.parse(raw.to_s) rescue {}
      unlink_material_library_folder(req['path'].to_s)
      refresh_material_library_caches!
      refresh_material_editor(find_instance(@material_editor_pid) || selected_cabinet_instance)
    end
    dlg.add_action_callback('applyMaterialStructure') do |_c, raw|
      req = JSON.parse(raw.to_s)
      req['pid'] = @material_editor_pid
      if bool_value(req['apply_all'], false)
        apply_role_materials_to_project(req)
      else
        apply_role_materials(req)
      end
      inst2 = selected_cabinet_instance || find_instance(@material_editor_pid)
      @material_editor_pid = persistent_id(inst2) if inst2
      refresh_material_editor(inst2)
      dlg.execute_script("window.AJMat.structureApplied(#{JSON.generate('Struktura fizike u aplikua: Korpus / MDF fronte / HDF shpinë / Cokëll sipas zgjedhjes.')})")
    rescue => e
      dlg.execute_script("window.AJMat.fail(#{JSON.generate(e.message)})") rescue nil
    end

    dlg.add_action_callback('applyMaterialEditor') do |_c, raw|
      req = JSON.parse(raw.to_s)
      req['pid'] = @material_editor_pid
      @material_editor_role = req['role'].to_s if MATERIAL_ROLES.include?(req['role'].to_s)
      apply_user_material(req)
      inst2 = selected_cabinet_instance || find_instance(@material_editor_pid)
      @material_editor_pid = persistent_id(inst2) if inst2
      refresh_material_editor(inst2)
      label = {'body'=>'Korpusi','front'=>'Dera / fronti','back'=>'Shpina','plinth'=>'Cokëlla','filler'=>'Paneli anësor','gola'=>'GOLA'}[@material_editor_role] || 'Korpusi'
      dlg.execute_script("window.AJMat.applied(#{JSON.generate("Materiali u aplikua te #{label}.")})")
    rescue => e
      dlg.execute_script("window.AJMat.fail(#{JSON.generate(e.message)})") rescue nil
    end
    dlg.add_action_callback('openGlobalMaterialFinder') do |_c, role_name|
      @material_editor_role = MATERIAL_ROLES.include?(role_name.to_s) ? role_name.to_s : @material_editor_role
      open_material_finder_for_role(find_instance(@material_editor_pid) || selected_cabinet_instance, @material_editor_role)
    end

    dlg.show
    UI.start_timer(0.12,false) { refresh_material_editor(inst) }
  end

  # ---------------------------------------------------------------------------
  # v5.6.15 — CNC FRONT GENERATOR PRO
  # Katalog me preview + aplikim real 3D mbi frontet e korpusit të zgjedhur.
  # Dekori CNC krijohet si nën-grup i frontit dhe nuk deformon trupin e derës.
  # ---------------------------------------------------------------------------
  CNC_FRONT_MODELS = JSON.parse(%q~[{"code":"001","name":"Klasike Tradicionale 57 mm","family":"Klasik Industrial","description":"Klasike tradicionale CNC — kornizë standarde 57.2 mm dhe panel qendror i ulur","frames":[[30,3.2,1.4],[43,2.4,1.8]],"splits":[],"motifs":[],"panel_pocket":{"shape":"rect","border_mm":57.2,"depth_mm":6.0}},{"code":"002","name":"Klasike Dyfishtë 60 mm","family":"Klasik Industrial","description":"Kornizë klasike dyfishtë me panel qendror të ulur","frames":[[27,3.2,1.3],[41,2.8,1.7]],"splits":[],"motifs":[],"panel_pocket":{"shape":"rect","border_mm":60.0,"depth_mm":5.5}},{"code":"003","name":"Klasike Kornizë e Gjerë 72 mm","family":"Klasik Industrial","description":"Kornizë klasike e gjerë me panel qendror të ulur","frames":[[32,4.0,1.5],[49,2.6,1.9]],"splits":[],"motifs":[],"panel_pocket":{"shape":"rect","border_mm":72.0,"depth_mm":5.5}},{"code":"004","name":"Kornizë e Hollë","family":"Modern","description":"Kornizë e Hollë","frames":[[26,5,1.2],[43,3,1.8]],"splits":[],"motifs":[]},{"code":"005","name":"Klasike Panel Qendror","family":"Klasik Industrial","description":"Panel qendror klasik me profil të shumëfishtë","frames":[[29,3.0,1.2],[43,2.5,1.6],[54,2.0,1.9]],"splits":[],"motifs":[],"panel_pocket":{"shape":"rect","border_mm":68.0,"depth_mm":7.0}},{"code":"006","name":"Shaker Klasik 57 mm","family":"Shaker Industrial","description":"Shaker standard me stile/rails 57.2 mm dhe qendër të ulur","frames":[],"splits":[],"motifs":[],"panel_pocket":{"shape":"rect","border_mm":57.2,"depth_mm":6.0}},{"code":"007","name":"Shaker i Hollë 42 mm","family":"Shaker Industrial","description":"Shaker i hollë me qendër të ulur","frames":[],"splits":[],"motifs":[],"panel_pocket":{"shape":"rect","border_mm":42.0,"depth_mm":5.0}},{"code":"008","name":"Klasike Profil Treshe","family":"Klasik Industrial","description":"Kornizë klasike treshe me panel qendror","frames":[[25,2.8,1.1],[38,2.4,1.5],[49,2.0,1.8]],"splits":[],"motifs":[],"panel_pocket":{"shape":"rect","border_mm":65.0,"depth_mm":6.5}},{"code":"009","name":"Klasike Panel i Thellë","family":"Klasik Industrial","description":"Klasike me panel të thellë","frames":[[28,3.5,1.3],[44,2.5,1.8]],"splits":[],"motifs":[],"panel_pocket":{"shape":"rect","border_mm":65.0,"depth_mm":8.0}},{"code":"010","name":"Klasike Elegante","family":"Klasik Industrial","description":"Klasike elegante me profil të hollë dhe panel të ulur","frames":[[31,2.8,1.2],[45,2.2,1.6]],"splits":[],"motifs":[],"panel_pocket":{"shape":"rect","border_mm":60.0,"depth_mm":6.0}},{"code":"011","name":"Dy Panele Vertikale","family":"Panel","description":"Dy Panele Vertikale","frames":[[32,8,1.5]],"splits":[["v",0.5,8,1.7]],"motifs":[]},{"code":"012","name":"Tre Panele Vertikale","family":"Panel","description":"Tre Panele Vertikale","frames":[[30,7,1.4]],"splits":[["v",0.34,7,1.6],["v",0.66,7,1.6]],"motifs":[]},{"code":"013","name":"Dy Panele Horizontale","family":"Panel","description":"Dy Panele Horizontale","frames":[[30,8,1.5]],"splits":[["h",0.5,8,1.7]],"motifs":[]},{"code":"014","name":"Tre Panele Horizontale","family":"Panel","description":"Tre Panele Horizontale","frames":[[28,7,1.4]],"splits":[["h",0.34,7,1.6],["h",0.66,7,1.6]],"motifs":[]},{"code":"015","name":"Katër Panele","family":"Panel","description":"Katër Panele","frames":[[30,7,1.4]],"splits":[["h",0.5,7,1.7],["v",0.5,7,1.7]],"motifs":[]},{"code":"016","name":"Gjashtë Panele","family":"Panel","description":"Gjashtë Panele","frames":[[28,6,1.3]],"splits":[["h",0.5,6,1.5],["v",0.34,6,1.5],["v",0.66,6,1.5]],"motifs":[]},{"code":"017","name":"Shaker me Brez Qendror","family":"Shaker","description":"Shaker me Brez Qendror","frames":[[38,10,1.6]],"splits":[["h",0.5,9,1.8]],"motifs":[]},{"code":"018","name":"Shaker me Dy Breza","family":"Shaker","description":"Shaker me Dy Breza","frames":[[36,9,1.5]],"splits":[["h",0.36,8,1.7],["h",0.68,8,1.7]],"motifs":[]},{"code":"019","name":"Klasike Kuti e Brendshme","family":"Klasik Industrial","description":"Kornizë klasike me profil të brendshëm","frames":[[31,3.0,1.2],[48,2.4,1.7]],"splits":[],"motifs":[],"panel_pocket":{"shape":"rect","border_mm":68.0,"depth_mm":6.0}},{"code":"020","name":"Klasike Premium","family":"Klasik Industrial","description":"Profil klasik premium me panel qendror të thellë","frames":[[25,3.0,1.1],[38,2.5,1.5],[50,2.0,1.8]],"splits":[],"motifs":[],"panel_pocket":{"shape":"rect","border_mm":72.0,"depth_mm":8.0}},{"code":"021","name":"Hark i Butë","family":"Hark","description":"Hark i Butë","frames":[[34,8,1.5]],"splits":[],"motifs":[],"panel_pocket":{"shape":"soft_arch_top","border_mm":48.0,"rise_mm":42.0,"depth_mm":5.0},"motifs_on_panel":false},{"code":"022","name":"Hark i Butë Dyfishtë","family":"Hark","description":"Hark i Butë Dyfishtë","frames":[[30,7,1.4]],"splits":[],"motifs":[],"panel_pocket":{"shape":"soft_arch_both","border_mm":44.0,"rise_mm":38.0,"depth_mm":5.0},"motifs_on_panel":false},{"code":"023","name":"Katedrale e Butë","family":"Katedrale","description":"Katedrale e Butë","frames":[[34,8,1.5]],"splits":[],"motifs":[],"panel_pocket":{"shape":"cathedral","border_mm":48.0,"rise_mm":54.0,"depth_mm":5.0},"motifs_on_panel":false},{"code":"024","name":"Katedrale e Theksuar","family":"Katedrale","description":"Katedrale e Theksuar","frames":[[30,7,1.4]],"splits":[],"motifs":[],"panel_pocket":{"shape":"cathedral","border_mm":44.0,"rise_mm":72.0,"depth_mm":5.0},"motifs_on_panel":false},{"code":"025","name":"Hark Sipër me Panel","family":"Hark","description":"Hark Sipër me Panel","frames":[[28,6,1.3]],"splits":[],"motifs":[],"panel_pocket":{"shape":"soft_arch_top","border_mm":48.0,"rise_mm":44.0,"depth_mm":5.0},"motifs_on_panel":false},{"code":"026","name":"Hark Sipër dhe Poshtë","family":"Hark","description":"Hark Sipër dhe Poshtë","frames":[[30,7,1.4]],"splits":[],"motifs":[],"panel_pocket":{"shape":"soft_arch_both","border_mm":48.0,"rise_mm":40.0,"depth_mm":5.0},"motifs_on_panel":false},{"code":"027","name":"Katedrale Dyfishtë","family":"Katedrale","description":"Katedrale Dyfishtë","frames":[[30,7,1.4]],"splits":[],"motifs":[],"panel_pocket":{"shape":"cathedral","border_mm":46.0,"rise_mm":56.0,"depth_mm":5.0},"motifs_on_panel":false},{"code":"028","name":"Hark Modern","family":"Modern","description":"Hark Modern","frames":[[24,5,1.2]],"splits":[],"motifs":[],"panel_pocket":{"shape":"soft_arch_top","border_mm":44.0,"rise_mm":34.0,"depth_mm":5.0},"motifs_on_panel":false},{"code":"029","name":"Hark Klasik Premium","family":"Premium","description":"Hark Klasik Premium","frames":[[30,8,1.4]],"splits":[],"motifs":[],"panel_pocket":{"shape":"soft_arch_top","border_mm":46.0,"rise_mm":52.0,"depth_mm":6.0},"motifs_on_panel":false},{"code":"030","name":"Katedrale Premium","family":"Premium","description":"Katedrale Premium","frames":[[30,8,1.4]],"splits":[],"motifs":[],"panel_pocket":{"shape":"cathedral","border_mm":46.0,"rise_mm":70.0,"depth_mm":6.0},"motifs_on_panel":false},{"code":"031","name":"Diamant Qendror","family":"Gjeometrik","description":"Diamant Qendror","frames":[[30,7,1.4]],"splits":[],"motifs":[["diamond",58,7,1.9]]},{"code":"032","name":"Diamant Dyfishtë","family":"Gjeometrik","description":"Diamant Dyfishtë","frames":[[28,6,1.3]],"splits":[],"motifs":[["diamond",48,6,1.7],["diamond",78,4,2.2]]},{"code":"033","name":"Kryq Klasik","family":"Gjeometrik","description":"Kryq Klasik","frames":[[30,7,1.4]],"splits":[["h",0.5,7,1.7],["v",0.5,7,1.7]],"motifs":[]},{"code":"034","name":"X Diagonal","family":"Gjeometrik","description":"X Diagonal","frames":[[30,7,1.4]],"splits":[],"motifs":[["x",54,7,1.9]]},{"code":"035","name":"Diamant me Kornizë","family":"Gjeometrik","description":"Diamant me Kornizë","frames":[[28,6,1.3],[64,4,2.0]],"splits":[],"motifs":[["diamond",56,6,2.0]]},{"code":"036","name":"Kryq me Kornizë Dyfishtë","family":"Gjeometrik","description":"Kryq me Kornizë Dyfishtë","frames":[[26,5,1.2],[54,5,1.8]],"splits":[["h",0.5,6,1.8],["v",0.5,6,1.8]],"motifs":[]},{"code":"037","name":"Romb i Madh","family":"Gjeometrik","description":"Romb i Madh","frames":[[24,5,1.2]],"splits":[],"motifs":[["diamond",36,10,2.1]]},{"code":"038","name":"Romb i Vogël","family":"Gjeometrik","description":"Romb i Vogël","frames":[[34,7,1.4]],"splits":[],"motifs":[["diamond",86,5,2.0]]},{"code":"039","name":"Gjeometrik 4 Zona","family":"Gjeometrik","description":"Gjeometrik 4 Zona","frames":[[26,5,1.2]],"splits":[["h",0.5,6,1.7],["v",0.5,6,1.7]],"motifs":[["diamond",90,3,1.8]]},{"code":"040","name":"Gjeometrik 6 Zona","family":"Gjeometrik","description":"Gjeometrik 6 Zona","frames":[[26,5,1.2]],"splits":[["h",0.34,5,1.5],["h",0.67,5,1.5],["v",0.5,5,1.5]],"motifs":[]},{"code":"041","name":"Vija Vertikale 3","family":"Vija","description":"Vija Vertikale 3","frames":[[28,6,1.3]],"splits":[],"motifs":[["flutes_v",3,58,5,1.5]]},{"code":"042","name":"Vija Vertikale 5","family":"Vija","description":"Vija Vertikale 5","frames":[[26,5,1.2]],"splits":[],"motifs":[["flutes_v",5,52,4,1.4]]},{"code":"043","name":"Vija Vertikale 7","family":"Vija","description":"Vija Vertikale 7","frames":[[24,5,1.2]],"splits":[],"motifs":[["flutes_v",7,48,3.5,1.3]]},{"code":"044","name":"Vija Horizontale 3","family":"Vija","description":"Vija Horizontale 3","frames":[[28,6,1.3]],"splits":[],"motifs":[["flutes_h",3,58,5,1.5]]},{"code":"045","name":"Vija Horizontale 5","family":"Vija","description":"Vija Horizontale 5","frames":[[26,5,1.2]],"splits":[],"motifs":[["flutes_h",5,52,4,1.4]]},{"code":"046","name":"Vija Kryqëzuese","family":"Vija","description":"Vija Kryqëzuese","frames":[[26,5,1.2]],"splits":[],"motifs":[["flutes_v",3,60,4,1.3],["flutes_h",3,60,4,1.3]]},{"code":"047","name":"Brez Vertikal Qendror","family":"Modern","description":"Brez Vertikal Qendror","frames":[[30,6,1.3]],"splits":[["v",0.5,12,1.8]],"motifs":[]},{"code":"048","name":"Dy Breza Vertikalë","family":"Modern","description":"Dy Breza Vertikalë","frames":[[28,5,1.2]],"splits":[["v",0.36,8,1.6],["v",0.64,8,1.6]],"motifs":[]},{"code":"049","name":"Dy Breza Horizontalë","family":"Modern","description":"Dy Breza Horizontalë","frames":[[28,5,1.2]],"splits":[["h",0.36,8,1.6],["h",0.64,8,1.6]],"motifs":[]},{"code":"050","name":"Kryq Modern","family":"Modern","description":"Kryq Modern","frames":[[22,4,1.1]],"splits":[["h",0.5,5,1.4],["v",0.5,5,1.4]],"motifs":[]},{"code":"051","name":"Sirtar Klasik","family":"Sirtar","description":"Sirtar Klasik","frames":[[24,7,1.4],[40,3,1.9]],"splits":[],"motifs":[]},{"code":"052","name":"Sirtar Shaker","family":"Sirtar","description":"Sirtar Shaker","frames":[[28,9,1.5]],"splits":[],"motifs":[]},{"code":"053","name":"Sirtar Dyfish","family":"Sirtar","description":"Sirtar Dyfish","frames":[[22,6,1.2],[37,5,1.8]],"splits":[],"motifs":[]},{"code":"054","name":"Sirtar Premium","family":"Sirtar","description":"Sirtar Premium","frames":[[20,5,1.2],[34,4,1.7],[47,2.5,2.1]],"splits":[],"motifs":[]},{"code":"055","name":"Sirtar me Brez","family":"Sirtar","description":"Sirtar me Brez","frames":[[22,6,1.2]],"splits":[["v",0.5,7,1.5]],"motifs":[]},{"code":"056","name":"Sirtar me Hark","family":"Sirtar","description":"Sirtar me Hark","frames":[[22,5,1.2]],"splits":[],"motifs":[["soft_arch_top",32,5,18,1.5]]},{"code":"057","name":"Sirtar Gjeometrik","family":"Sirtar","description":"Sirtar Gjeometrik","frames":[[22,5,1.2]],"splits":[],"motifs":[["diamond",38,5,1.5]]},{"code":"058","name":"Sirtar Modern","family":"Sirtar","description":"Sirtar Modern","frames":[[16,4,1.0],[30,3,1.4]],"splits":[],"motifs":[]},{"code":"059","name":"Sirtar Kornizë e Gjerë","family":"Sirtar","description":"Sirtar Kornizë e Gjerë","frames":[[24,12,1.5]],"splits":[],"motifs":[]},{"code":"060","name":"Sirtar Kornizë e Hollë","family":"Sirtar","description":"Sirtar Kornizë e Hollë","frames":[[18,4,1.0],[29,3,1.4]],"splits":[],"motifs":[]},{"code":"061","name":"Klasik i Pasur","family":"Premium","description":"Klasik i Pasur","frames":[[28,8,1.4],[46,6,1.9],[64,4,2.4],[79,2.5,2.8]],"splits":[],"motifs":[]},{"code":"062","name":"Hark i Brendshëm","family":"Premium","description":"Hark i Brendshëm","frames":[[28,7,1.3],[56,4,1.9]],"splits":[],"motifs":[["soft_arch_top",66,5,34,2.1]]},{"code":"063","name":"Panel i Ngritur","family":"Premium","description":"Panel i Ngritur","frames":[[36,10,1.6],[62,8,2.3],[82,4,3.0]],"splits":[],"motifs":[]},{"code":"064","name":"Panel i Ulët","family":"Modern","description":"Panel i Ulët","frames":[[42,5,1.2],[68,3,1.7]],"splits":[],"motifs":[]},{"code":"065","name":"Kornizë me Dy Breza","family":"Premium","description":"Kornizë me Dy Breza","frames":[[28,6,1.3],[52,4,1.8]],"splits":[["h",0.38,6,1.7],["h",0.66,6,1.7]],"motifs":[]},{"code":"066","name":"Shaker me Kornizë Dyfishtë","family":"Shaker","description":"Shaker me Kornizë Dyfishtë","frames":[[36,10,1.6],[60,4,2.0]],"splits":[],"motifs":[]},{"code":"067","name":"Hark me Vija Vertikale","family":"Premium","description":"Hark me Vija Vertikale","frames":[[28,6,1.3]],"splits":[],"motifs":[["soft_arch_top",46,6,42,1.9],["flutes_v",3,72,3.5,1.4]]},{"code":"068","name":"Katedrale me Brez","family":"Premium","description":"Katedrale me Brez","frames":[[28,6,1.3]],"splits":[["h",0.72,6,1.7]],"motifs":[["cathedral_top",46,6,58,2.1]]},{"code":"069","name":"Diamant me Brez","family":"Premium","description":"Diamant me Brez","frames":[[28,6,1.3]],"splits":[["h",0.72,5,1.6]],"motifs":[["diamond",64,5,1.9]]},{"code":"070","name":"Kornizë Katërshkallëshe","family":"Premium","description":"Kornizë Katërshkallëshe","frames":[[24,5,1.1],[38,5,1.5],[52,4,1.9],[66,3,2.3]],"splits":[],"motifs":[]},{"code":"071","name":"Kornizë Pesëshkallëshe","family":"Premium","description":"Kornizë Pesëshkallëshe","frames":[[22,4,1.0],[34,4,1.3],[46,4,1.7],[58,3,2.0],[70,2.5,2.4]],"splits":[],"motifs":[]},{"code":"072","name":"Royal Premium","family":"Premium","description":"Royal Premium","frames":[[28,7,1.3],[48,6,1.8],[66,4,2.3]],"splits":[],"motifs":[["cathedral_top",50,6,54,2.5],["soft_arch_bottom",62,4,26,2.0]]},{"code":"073","name":"Vija Vertikale 9","family":"Vija Vertikale","description":"Vija Vertikale 9","frames":[],"splits":[],"motifs":[["flutes_v",9,24,3.2,1.2]]},{"code":"074","name":"Vija Vertikale 11","family":"Vija Vertikale","description":"Vija Vertikale 11","frames":[],"splits":[],"motifs":[["flutes_v",11,24,3.2,1.2]]},{"code":"075","name":"Vija Vertikale 13","family":"Vija Vertikale","description":"Vija Vertikale 13","frames":[],"splits":[],"motifs":[["flutes_v",13,24,3.2,1.2]]},{"code":"076","name":"Vija Vertikale 15","family":"Vija Vertikale","description":"Vija Vertikale 15","frames":[],"splits":[],"motifs":[["flutes_v",15,24,3.2,1.2]]},{"code":"077","name":"Vija Vertikale 17","family":"Vija Vertikale","description":"Vija Vertikale 17","frames":[],"splits":[],"motifs":[["flutes_v",17,24,2.5,1.2]]},{"code":"078","name":"Vija Vertikale 19","family":"Vija Vertikale","description":"Vija Vertikale 19","frames":[],"splits":[],"motifs":[["flutes_v",19,24,2.5,1.2]]},{"code":"079","name":"Vija Vertikale 21","family":"Vija Vertikale","description":"Vija Vertikale 21","frames":[],"splits":[],"motifs":[["flutes_v",21,24,2.5,1.2]]},{"code":"080","name":"Vija Vertikale 25","family":"Vija Vertikale","description":"Vija Vertikale 25","frames":[],"splits":[],"motifs":[["flutes_v",25,24,2.5,1.2]]},{"code":"081","name":"Vija Horizontale 7","family":"Vija Horizontale","description":"Vija Horizontale 7","frames":[],"splits":[],"motifs":[["flutes_h",7,24,3.2,1.2]]},{"code":"082","name":"Vija Horizontale 9","family":"Vija Horizontale","description":"Vija Horizontale 9","frames":[],"splits":[],"motifs":[["flutes_h",9,24,3.2,1.2]]},{"code":"083","name":"Vija Horizontale 11","family":"Vija Horizontale","description":"Vija Horizontale 11","frames":[],"splits":[],"motifs":[["flutes_h",11,24,3.2,1.2]]},{"code":"084","name":"Vija Horizontale 13","family":"Vija Horizontale","description":"Vija Horizontale 13","frames":[],"splits":[],"motifs":[["flutes_h",13,24,3.2,1.2]]},{"code":"085","name":"Vija Horizontale 15","family":"Vija Horizontale","description":"Vija Horizontale 15","frames":[],"splits":[],"motifs":[["flutes_h",15,24,2.5,1.2]]},{"code":"086","name":"Vija Horizontale 17","family":"Vija Horizontale","description":"Vija Horizontale 17","frames":[],"splits":[],"motifs":[["flutes_h",17,24,2.5,1.2]]},{"code":"087","name":"Vija Horizontale 19","family":"Vija Horizontale","description":"Vija Horizontale 19","frames":[],"splits":[],"motifs":[["flutes_h",19,24,2.5,1.2]]},{"code":"088","name":"Vija Horizontale 23","family":"Vija Horizontale","description":"Vija Horizontale 23","frames":[],"splits":[],"motifs":[["flutes_h",23,24,2.5,1.2]]},{"code":"089","name":"Vija Diagonale Djathtas 5","family":"Diagonal","description":"Vija Diagonale Djathtas 5","frames":[],"splits":[],"motifs":[["flutes_diag_pos",5,16,3.2,1.2]]},{"code":"090","name":"Vija Diagonale Djathtas 7","family":"Diagonal","description":"Vija Diagonale Djathtas 7","frames":[],"splits":[],"motifs":[["flutes_diag_pos",7,16,3.2,1.2]]},{"code":"091","name":"Vija Diagonale Djathtas 9","family":"Diagonal","description":"Vija Diagonale Djathtas 9","frames":[],"splits":[],"motifs":[["flutes_diag_pos",9,16,3.2,1.2]]},{"code":"092","name":"Vija Diagonale Djathtas 11","family":"Diagonal","description":"Vija Diagonale Djathtas 11","frames":[],"splits":[],"motifs":[["flutes_diag_pos",11,16,3.2,1.2]]},{"code":"093","name":"Vija Diagonale Djathtas 13","family":"Diagonal","description":"Vija Diagonale Djathtas 13","frames":[],"splits":[],"motifs":[["flutes_diag_pos",13,16,3.2,1.2]]},{"code":"094","name":"Vija Diagonale Djathtas 15","family":"Diagonal","description":"Vija Diagonale Djathtas 15","frames":[],"splits":[],"motifs":[["flutes_diag_pos",15,16,2.4,1.2]]},{"code":"095","name":"Vija Diagonale Djathtas 17","family":"Diagonal","description":"Vija Diagonale Djathtas 17","frames":[],"splits":[],"motifs":[["flutes_diag_pos",17,16,2.4,1.2]]},{"code":"096","name":"Vija Diagonale Djathtas 19","family":"Diagonal","description":"Vija Diagonale Djathtas 19","frames":[],"splits":[],"motifs":[["flutes_diag_pos",19,16,2.4,1.2]]},{"code":"097","name":"Vija Diagonale Djathtas 23","family":"Diagonal","description":"Vija Diagonale Djathtas 23","frames":[],"splits":[],"motifs":[["flutes_diag_pos",23,16,2.4,1.2]]},{"code":"098","name":"Vija Diagonale Djathtas 27","family":"Diagonal","description":"Vija Diagonale Djathtas 27","frames":[],"splits":[],"motifs":[["flutes_diag_pos",27,16,2.4,1.2]]},{"code":"099","name":"Vija Diagonale Majtas 5","family":"Diagonal","description":"Vija Diagonale Majtas 5","frames":[],"splits":[],"motifs":[["flutes_diag_neg",5,16,3.2,1.2]]},{"code":"100","name":"Vija Diagonale Majtas 7","family":"Diagonal","description":"Vija Diagonale Majtas 7","frames":[],"splits":[],"motifs":[["flutes_diag_neg",7,16,3.2,1.2]]},{"code":"101","name":"Vija Diagonale Majtas 9","family":"Diagonal","description":"Vija Diagonale Majtas 9","frames":[],"splits":[],"motifs":[["flutes_diag_neg",9,16,3.2,1.2]]},{"code":"102","name":"Vija Diagonale Majtas 11","family":"Diagonal","description":"Vija Diagonale Majtas 11","frames":[],"splits":[],"motifs":[["flutes_diag_neg",11,16,3.2,1.2]]},{"code":"103","name":"Vija Diagonale Majtas 13","family":"Diagonal","description":"Vija Diagonale Majtas 13","frames":[],"splits":[],"motifs":[["flutes_diag_neg",13,16,3.2,1.2]]},{"code":"104","name":"Vija Diagonale Majtas 15","family":"Diagonal","description":"Vija Diagonale Majtas 15","frames":[],"splits":[],"motifs":[["flutes_diag_neg",15,16,2.4,1.2]]},{"code":"105","name":"Vija Diagonale Majtas 17","family":"Diagonal","description":"Vija Diagonale Majtas 17","frames":[],"splits":[],"motifs":[["flutes_diag_neg",17,16,2.4,1.2]]},{"code":"106","name":"Vija Diagonale Majtas 19","family":"Diagonal","description":"Vija Diagonale Majtas 19","frames":[],"splits":[],"motifs":[["flutes_diag_neg",19,16,2.4,1.2]]},{"code":"107","name":"Vija Diagonale Majtas 23","family":"Diagonal","description":"Vija Diagonale Majtas 23","frames":[],"splits":[],"motifs":[["flutes_diag_neg",23,16,2.4,1.2]]},{"code":"108","name":"Vija Diagonale Majtas 27","family":"Diagonal","description":"Vija Diagonale Majtas 27","frames":[],"splits":[],"motifs":[["flutes_diag_neg",27,16,2.4,1.2]]},{"code":"109","name":"Lamela Vertikale 4","family":"Lamela","description":"Lamela Vertikale 4","frames":[],"splits":[],"motifs":[["flutes_v",4,20,10,2.0]]},{"code":"110","name":"Lamela Vertikale 5","family":"Lamela","description":"Lamela Vertikale 5","frames":[],"splits":[],"motifs":[["flutes_v",5,20,9,2.0]]},{"code":"111","name":"Lamela Vertikale 6","family":"Lamela","description":"Lamela Vertikale 6","frames":[],"splits":[],"motifs":[["flutes_v",6,20,8,2.0]]},{"code":"112","name":"Lamela Vertikale 7","family":"Lamela","description":"Lamela Vertikale 7","frames":[],"splits":[],"motifs":[["flutes_v",7,20,8,2.0]]},{"code":"113","name":"Lamela Vertikale 8","family":"Lamela","description":"Lamela Vertikale 8","frames":[],"splits":[],"motifs":[["flutes_v",8,20,7,2.0]]},{"code":"114","name":"Lamela Vertikale 9","family":"Lamela","description":"Lamela Vertikale 9","frames":[],"splits":[],"motifs":[["flutes_v",9,20,7,2.0]]},{"code":"115","name":"Lamela Vertikale 11","family":"Lamela","description":"Lamela Vertikale 11","frames":[],"splits":[],"motifs":[["flutes_v",11,20,6,2.0]]},{"code":"116","name":"Lamela Vertikale 13","family":"Lamela","description":"Lamela Vertikale 13","frames":[],"splits":[],"motifs":[["flutes_v",13,20,5.5,2.0]]},{"code":"117","name":"Lamela Horizontale 4","family":"Lamela","description":"Lamela Horizontale 4","frames":[],"splits":[],"motifs":[["flutes_h",4,20,10,2.0]]},{"code":"118","name":"Lamela Horizontale 5","family":"Lamela","description":"Lamela Horizontale 5","frames":[],"splits":[],"motifs":[["flutes_h",5,20,9,2.0]]},{"code":"119","name":"Lamela Horizontale 6","family":"Lamela","description":"Lamela Horizontale 6","frames":[],"splits":[],"motifs":[["flutes_h",6,20,8,2.0]]},{"code":"120","name":"Lamela Horizontale 7","family":"Lamela","description":"Lamela Horizontale 7","frames":[],"splits":[],"motifs":[["flutes_h",7,20,8,2.0]]},{"code":"121","name":"Lamela Horizontale 8","family":"Lamela","description":"Lamela Horizontale 8","frames":[],"splits":[],"motifs":[["flutes_h",8,20,7,2.0]]},{"code":"122","name":"Lamela Horizontale 9","family":"Lamela","description":"Lamela Horizontale 9","frames":[],"splits":[],"motifs":[["flutes_h",9,20,7,2.0]]},{"code":"123","name":"Lamela Horizontale 11","family":"Lamela","description":"Lamela Horizontale 11","frames":[],"splits":[],"motifs":[["flutes_h",11,20,6,2.0]]},{"code":"124","name":"Lamela Horizontale 13","family":"Lamela","description":"Lamela Horizontale 13","frames":[],"splits":[],"motifs":[["flutes_h",13,20,5.5,2.0]]},{"code":"125","name":"Chevron Lart 2","family":"Chevron","description":"Chevron Lart 2","frames":[],"splits":[],"motifs":[["chevrons_up",2,22,4.0,1.6]]},{"code":"126","name":"Chevron Lart 3","family":"Chevron","description":"Chevron Lart 3","frames":[],"splits":[],"motifs":[["chevrons_up",3,22,4.0,1.6]]},{"code":"127","name":"Chevron Lart 4","family":"Chevron","description":"Chevron Lart 4","frames":[],"splits":[],"motifs":[["chevrons_up",4,22,4.0,1.6]]},{"code":"128","name":"Chevron Lart 5","family":"Chevron","description":"Chevron Lart 5","frames":[],"splits":[],"motifs":[["chevrons_up",5,22,4.0,1.6]]},{"code":"129","name":"Chevron Lart 6","family":"Chevron","description":"Chevron Lart 6","frames":[],"splits":[],"motifs":[["chevrons_up",6,22,4.0,1.6]]},{"code":"130","name":"Chevron Lart 7","family":"Chevron","description":"Chevron Lart 7","frames":[],"splits":[],"motifs":[["chevrons_up",7,22,4.0,1.6]]},{"code":"131","name":"Chevron Lart 8","family":"Chevron","description":"Chevron Lart 8","frames":[],"splits":[],"motifs":[["chevrons_up",8,22,4.0,1.6]]},{"code":"132","name":"Chevron Lart 10","family":"Chevron","description":"Chevron Lart 10","frames":[],"splits":[],"motifs":[["chevrons_up",10,22,4.0,1.6]]},{"code":"133","name":"Chevron Poshtë 2","family":"Chevron","description":"Chevron Poshtë 2","frames":[],"splits":[],"motifs":[["chevrons_down",2,22,4.0,1.6]]},{"code":"134","name":"Chevron Poshtë 3","family":"Chevron","description":"Chevron Poshtë 3","frames":[],"splits":[],"motifs":[["chevrons_down",3,22,4.0,1.6]]},{"code":"135","name":"Chevron Poshtë 4","family":"Chevron","description":"Chevron Poshtë 4","frames":[],"splits":[],"motifs":[["chevrons_down",4,22,4.0,1.6]]},{"code":"136","name":"Chevron Poshtë 5","family":"Chevron","description":"Chevron Poshtë 5","frames":[],"splits":[],"motifs":[["chevrons_down",5,22,4.0,1.6]]},{"code":"137","name":"Chevron Poshtë 6","family":"Chevron","description":"Chevron Poshtë 6","frames":[],"splits":[],"motifs":[["chevrons_down",6,22,4.0,1.6]]},{"code":"138","name":"Chevron Poshtë 7","family":"Chevron","description":"Chevron Poshtë 7","frames":[],"splits":[],"motifs":[["chevrons_down",7,22,4.0,1.6]]},{"code":"139","name":"Chevron Poshtë 8","family":"Chevron","description":"Chevron Poshtë 8","frames":[],"splits":[],"motifs":[["chevrons_down",8,22,4.0,1.6]]},{"code":"140","name":"Chevron Poshtë 10","family":"Chevron","description":"Chevron Poshtë 10","frames":[],"splits":[],"motifs":[["chevrons_down",10,22,4.0,1.6]]},{"code":"141","name":"Kornizë me Vija Vertikale 5","family":"Kombinuar","description":"Kornizë me Vija Vertikale 5","frames":[[32,7,1.3]],"splits":[],"motifs":[["flutes_v",5,52,3.0,1.2]]},{"code":"142","name":"Kornizë me Vija Vertikale 7","family":"Kombinuar","description":"Kornizë me Vija Vertikale 7","frames":[[36,5,1.3]],"splits":[],"motifs":[["flutes_v",7,52,3.0,1.2]]},{"code":"143","name":"Kornizë me Vija Vertikale 9","family":"Kombinuar","description":"Kornizë me Vija Vertikale 9","frames":[[28,7,1.3]],"splits":[],"motifs":[["flutes_v",9,52,3.0,1.2]]},{"code":"144","name":"Kornizë me Vija Vertikale 11","family":"Kombinuar","description":"Kornizë me Vija Vertikale 11","frames":[[32,5,1.3],[50,3.5,1.8]],"splits":[],"motifs":[["flutes_v",11,52,3.0,1.2]]},{"code":"145","name":"Kornizë me Vija Vertikale 13","family":"Kombinuar","description":"Kornizë me Vija Vertikale 13","frames":[[36,7,1.3]],"splits":[],"motifs":[["flutes_v",13,52,3.0,1.2]]},{"code":"146","name":"Kornizë me Vija Vertikale 15","family":"Kombinuar","description":"Kornizë me Vija Vertikale 15","frames":[[28,5,1.3]],"splits":[],"motifs":[["flutes_v",15,52,2.3,1.2]]},{"code":"147","name":"Kornizë me Vija Vertikale 17","family":"Kombinuar","description":"Kornizë me Vija Vertikale 17","frames":[[32,7,1.3]],"splits":[],"motifs":[["flutes_v",17,52,2.3,1.2]]},{"code":"148","name":"Kornizë me Vija Vertikale 19","family":"Kombinuar","description":"Kornizë me Vija Vertikale 19","frames":[[36,5,1.3],[50,3.5,1.8]],"splits":[],"motifs":[["flutes_v",19,52,2.3,1.2]]},{"code":"149","name":"Kornizë me Vija Vertikale 21","family":"Kombinuar","description":"Kornizë me Vija Vertikale 21","frames":[[28,7,1.3]],"splits":[],"motifs":[["flutes_v",21,52,2.3,1.2]]},{"code":"150","name":"Kornizë me Vija Vertikale 25","family":"Kombinuar","description":"Kornizë me Vija Vertikale 25","frames":[[32,5,1.3],[50,3.5,1.8]],"splits":[],"motifs":[["flutes_v",25,52,2.3,1.2]]},{"code":"151","name":"Kornizë me Vija Horizontale 5","family":"Kombinuar","description":"Kornizë me Vija Horizontale 5","frames":[[32,7,1.3]],"splits":[],"motifs":[["flutes_h",5,52,3.0,1.2]]},{"code":"152","name":"Kornizë me Vija Horizontale 7","family":"Kombinuar","description":"Kornizë me Vija Horizontale 7","frames":[[36,5,1.3]],"splits":[],"motifs":[["flutes_h",7,52,3.0,1.2]]},{"code":"153","name":"Kornizë me Vija Horizontale 9","family":"Kombinuar","description":"Kornizë me Vija Horizontale 9","frames":[[28,7,1.3],[52,3.5,1.8]],"splits":[],"motifs":[["flutes_h",9,52,3.0,1.2]]},{"code":"154","name":"Kornizë me Vija Horizontale 11","family":"Kombinuar","description":"Kornizë me Vija Horizontale 11","frames":[[32,5,1.3]],"splits":[],"motifs":[["flutes_h",11,52,3.0,1.2]]},{"code":"155","name":"Kornizë me Vija Horizontale 13","family":"Kombinuar","description":"Kornizë me Vija Horizontale 13","frames":[[36,7,1.3]],"splits":[],"motifs":[["flutes_h",13,52,3.0,1.2]]},{"code":"156","name":"Kornizë me Vija Horizontale 15","family":"Kombinuar","description":"Kornizë me Vija Horizontale 15","frames":[[28,5,1.3]],"splits":[],"motifs":[["flutes_h",15,52,2.3,1.2]]},{"code":"157","name":"Kornizë me Vija Horizontale 17","family":"Kombinuar","description":"Kornizë me Vija Horizontale 17","frames":[[32,7,1.3],[52,3.5,1.8]],"splits":[],"motifs":[["flutes_h",17,52,2.3,1.2]]},{"code":"158","name":"Kornizë me Vija Horizontale 19","family":"Kombinuar","description":"Kornizë me Vija Horizontale 19","frames":[[36,5,1.3]],"splits":[],"motifs":[["flutes_h",19,52,2.3,1.2]]},{"code":"159","name":"Kornizë me Vija Horizontale 21","family":"Kombinuar","description":"Kornizë me Vija Horizontale 21","frames":[[28,7,1.3]],"splits":[],"motifs":[["flutes_h",21,52,2.3,1.2]]},{"code":"160","name":"Kornizë me Vija Horizontale 23","family":"Kombinuar","description":"Kornizë me Vija Horizontale 23","frames":[[32,5,1.3],[52,3.5,1.8]],"splits":[],"motifs":[["flutes_h",23,52,2.3,1.2]]},{"code":"161","name":"Shaker me Vija Vertikale","family":"Shaker Special","description":"Shaker me Vija Vertikale","frames":[[38,8,1.5]],"splits":[],"motifs":[["flutes_v",7,58,3.0,1.3]]},{"code":"162","name":"Shaker me Vija Horizontale","family":"Shaker Special","description":"Shaker me Vija Horizontale","frames":[[32,8,1.5]],"splits":[],"motifs":[["flutes_h",7,58,3.0,1.3]]},{"code":"163","name":"Shaker me Diagonal Djathtas","family":"Shaker Special","description":"Shaker me Diagonal Djathtas","frames":[[38,8,1.5]],"splits":[],"motifs":[["flutes_diag_pos",9,54,2.8,1.3]]},{"code":"164","name":"Shaker me Diagonal Majtas","family":"Shaker Special","description":"Shaker me Diagonal Majtas","frames":[[32,8,1.5]],"splits":[],"motifs":[["flutes_diag_neg",9,54,2.8,1.3]]},{"code":"165","name":"Shaker me Chevron Lart","family":"Shaker Special","description":"Shaker me Chevron Lart","frames":[[38,8,1.5]],"splits":[],"motifs":[["chevrons_up",4,52,3.2,1.4]]},{"code":"166","name":"Shaker me Chevron Poshtë","family":"Shaker Special","description":"Shaker me Chevron Poshtë","frames":[[32,8,1.5]],"splits":[],"motifs":[["chevrons_down",4,52,3.2,1.4]]},{"code":"167","name":"Shaker me Lamela Vertikale","family":"Shaker Special","description":"Shaker me Lamela Vertikale","frames":[[38,6,1.5]],"splits":[],"motifs":[["flutes_v",9,52,6.0,1.8]]},{"code":"168","name":"Shaker me Lamela Horizontale","family":"Shaker Special","description":"Shaker me Lamela Horizontale","frames":[[32,6,1.5]],"splits":[],"motifs":[["flutes_h",9,52,6.0,1.8]]},{"code":"169","name":"Shaker me Ventilator Sipër","family":"Shaker Special","description":"Shaker me Ventilator Sipër","frames":[[38,6,1.5]],"splits":[],"motifs":[["fan_top",9,55,3.0,1.4]]},{"code":"170","name":"Shaker me Ventilator Poshtë","family":"Shaker Special","description":"Shaker me Ventilator Poshtë","frames":[[32,6,1.5]],"splits":[],"motifs":[["fan_bottom",9,55,3.0,1.4]]},{"code":"171","name":"Dy Diamante","family":"Gjeometrik Premium","description":"Dy Diamante","frames":[[26,5,1.3]],"splits":[],"motifs":[["diamond",46,6,1.8],["diamond",78,4,2.0]]},{"code":"172","name":"Tre Diamante","family":"Gjeometrik Premium","description":"Tre Diamante","frames":[[30,5,1.3]],"splits":[],"motifs":[["diamond",38,5,1.5],["diamond",62,4,1.8],["diamond",84,3,2.0]]},{"code":"173","name":"X me Vija Vertikale","family":"Gjeometrik Premium","description":"X me Vija Vertikale","frames":[[34,5,1.3]],"splits":[],"motifs":[["x",50,6,1.8],["flutes_v",5,58,2.8,1.2]]},{"code":"174","name":"X me Vija Horizontale","family":"Gjeometrik Premium","description":"X me Vija Horizontale","frames":[[26,5,1.3]],"splits":[],"motifs":[["x",50,6,1.8],["flutes_h",5,58,2.8,1.2]]},{"code":"175","name":"Diamant me Vija Vertikale","family":"Gjeometrik Premium","description":"Diamant me Vija Vertikale","frames":[[30,5,1.3]],"splits":[],"motifs":[["diamond",52,5,1.8],["flutes_v",7,62,2.6,1.2]]},{"code":"176","name":"Diamant me Vija Horizontale","family":"Gjeometrik Premium","description":"Diamant me Vija Horizontale","frames":[[34,5,1.3]],"splits":[],"motifs":[["diamond",52,5,1.8],["flutes_h",7,62,2.6,1.2]]},{"code":"177","name":"Ventilator Sipër","family":"Gjeometrik Premium","description":"Ventilator Sipër","frames":[[26,5,1.3]],"splits":[],"motifs":[["fan_top",13,34,2.8,1.4]]},{"code":"178","name":"Ventilator Poshtë","family":"Gjeometrik Premium","description":"Ventilator Poshtë","frames":[[30,5,1.3]],"splits":[],"motifs":[["fan_bottom",13,34,2.8,1.4]]},{"code":"179","name":"Ventilator Dyfish","family":"Gjeometrik Premium","description":"Ventilator Dyfish","frames":[[34,5,1.3]],"splits":[],"motifs":[["fan_top",9,42,2.6,1.3],["fan_bottom",9,42,2.6,1.3]]},{"code":"180","name":"Kryq me Chevron","family":"Gjeometrik Premium","description":"Kryq me Chevron","frames":[[26,5,1.3]],"splits":[],"motifs":[["chevrons_up",4,46,3.0,1.4],["chevrons_down",4,46,3.0,1.4]]},{"code":"181","name":"Hark me Lamela Vertikale","family":"Hark Premium","description":"Hark me Lamela Vertikale","frames":[[28,6,1.4]],"splits":[],"motifs":[["flutes_v",7,58,3,1.2]],"panel_pocket":{"shape":"soft_arch_top","border_mm":44.0,"rise_mm":38.0,"depth_mm":5.0},"motifs_on_panel":true},{"code":"182","name":"Hark me Lamela Horizontale","family":"Hark Premium","description":"Hark me Lamela Horizontale","frames":[[32,6,1.4]],"splits":[],"motifs":[["flutes_h",7,58,3,1.2]],"panel_pocket":{"shape":"soft_arch_top","border_mm":44.0,"rise_mm":38.0,"depth_mm":5.0},"motifs_on_panel":true},{"code":"183","name":"Katedrale me Lamela Vertikale","family":"Hark Premium","description":"Katedrale me Lamela Vertikale","frames":[[28,6,1.4]],"splits":[],"motifs":[["flutes_v",7,58,3,1.2]],"panel_pocket":{"shape":"cathedral","border_mm":44.0,"rise_mm":54.0,"depth_mm":5.0},"motifs_on_panel":true},{"code":"184","name":"Katedrale me Lamela Horizontale","family":"Hark Premium","description":"Katedrale me Lamela Horizontale","frames":[[32,6,1.4]],"splits":[],"motifs":[["flutes_h",7,58,3,1.2]],"panel_pocket":{"shape":"cathedral","border_mm":44.0,"rise_mm":54.0,"depth_mm":5.0},"motifs_on_panel":true},{"code":"185","name":"Hark me Diagonal Djathtas","family":"Hark Premium","description":"Hark me Diagonal Djathtas","frames":[[28,6,1.4]],"splits":[],"motifs":[["flutes_diag_pos",9,54,2.6,1.2]],"panel_pocket":{"shape":"soft_arch_top","border_mm":44.0,"rise_mm":38.0,"depth_mm":5.0},"motifs_on_panel":true},{"code":"186","name":"Hark me Diagonal Majtas","family":"Hark Premium","description":"Hark me Diagonal Majtas","frames":[[32,6,1.4]],"splits":[],"motifs":[["flutes_diag_neg",9,54,2.6,1.2]],"panel_pocket":{"shape":"soft_arch_top","border_mm":44.0,"rise_mm":38.0,"depth_mm":5.0},"motifs_on_panel":true},{"code":"187","name":"Katedrale me Chevron","family":"Hark Premium","description":"Katedrale me Chevron","frames":[[28,6,1.4]],"splits":[],"motifs":[["chevrons_up",4,54,3.0,1.3]],"panel_pocket":{"shape":"cathedral","border_mm":44.0,"rise_mm":58.0,"depth_mm":5.0},"motifs_on_panel":true},{"code":"188","name":"Hark Dyfish me Vija","family":"Hark Premium","description":"Hark Dyfish me Vija","frames":[[32,6,1.4]],"splits":[],"motifs":[["flutes_v",5,60,2.8,1.2]],"panel_pocket":{"shape":"soft_arch_both","border_mm":44.0,"rise_mm":36.0,"depth_mm":5.0},"motifs_on_panel":true},{"code":"189","name":"Katedrale Royal me Vija","family":"Hark Premium","description":"Katedrale Royal me Vija","frames":[[28,6,1.4]],"splits":[],"motifs":[["flutes_v",9,58,2.5,1.3]],"panel_pocket":{"shape":"cathedral","border_mm":44.0,"rise_mm":64.0,"depth_mm":6.0},"motifs_on_panel":true},{"code":"190","name":"Hark Royal me Ventilator","family":"Hark Premium","description":"Hark Royal me Ventilator","frames":[[32,6,1.4]],"splits":[],"motifs":[["fan_top",9,54,2.8,1.3]],"panel_pocket":{"shape":"soft_arch_top","border_mm":44.0,"rise_mm":46.0,"depth_mm":6.0},"motifs_on_panel":true},{"code":"191","name":"Modern Vija Vetëm Majtas","family":"Modern CNC","description":"Modern Vija Vetëm Majtas","frames":[[22,4,1.2]],"splits":[["v",0.34,8,1.5]],"motifs":[["flutes_v",5,28,4,1.4]]},{"code":"192","name":"Modern Vija Vetëm Djathtas","family":"Modern CNC","description":"Modern Vija Vetëm Djathtas","frames":[[22,4,1.2]],"splits":[["v",0.66,8,1.5]],"motifs":[["flutes_v",5,28,4,1.4]]},{"code":"193","name":"Modern Brez Sipër","family":"Modern CNC","description":"Modern Brez Sipër","frames":[[22,4,1.2]],"splits":[["h",0.28,9,1.6]],"motifs":[["flutes_h",5,26,4,1.4]]},{"code":"194","name":"Modern Brez Poshtë","family":"Modern CNC","description":"Modern Brez Poshtë","frames":[[22,4,1.2]],"splits":[["h",0.72,9,1.6]],"motifs":[["flutes_h",5,26,4,1.4]]},{"code":"195","name":"Modern Diagonal Minimal","family":"Modern CNC","description":"Modern Diagonal Minimal","frames":[],"splits":[],"motifs":[["flutes_diag_pos",7,24,3,1.2]]},{"code":"196","name":"Modern Diagonal Kundërt","family":"Modern CNC","description":"Modern Diagonal Kundërt","frames":[],"splits":[],"motifs":[["flutes_diag_neg",7,24,3,1.2]]},{"code":"197","name":"Modern Chevron Minimal","family":"Modern CNC","description":"Modern Chevron Minimal","frames":[],"splits":[],"motifs":[["chevrons_up",3,30,3,1.3]]},{"code":"198","name":"Modern Vija Kryq","family":"Modern CNC","description":"Modern Vija Kryq","frames":[],"splits":[],"motifs":[["flutes_v",5,36,2.6,1.2],["flutes_h",5,36,2.6,1.2]]},{"code":"199","name":"Vija CNC Vertikale të Dendura","family":"Vija CNC","description":"Kanale vertikale të frezuara si modeli i fotos","frames":[],"splits":[],"motifs":[["flutes_v",27,8,1.8,1.2]]},{"code":"200","name":"Vija CNC Horizontale të Dendura","family":"Vija CNC","description":"Kanale horizontale të frezuara, të dendura","frames":[],"splits":[],"motifs":[["flutes_h",23,8,1.8,1.2]]},{"code":"201","name":"Klasike 60 mm — Qendër 8 mm","family":"Klasik Industrial","description":"Kornizë 60 mm në të katër anët; fusha qendrore frezohet 8 mm poshtë faqes së derës.","frames":[],"splits":[],"motifs":[],"panel_pocket":{"shape":"rect","border_mm":60.0,"depth_mm":8.0},"industrial_note":"60 mm stile/rail; center pocket 8 mm"}]~).freeze unless const_defined?(:CNC_FRONT_MODELS)

  def cnc_front_model(code)
    CNC_FRONT_MODELS.find { |m| m['code'].to_s == code.to_s }
  end

  def cnc_model_pass_count(model)
    n=Array(model['frames']).length + Array(model['splits']).length
    n += 1 if model['panel_pocket'].is_a?(Hash)
    Array(model['motifs']).each do |mo|
      kind=mo[0].to_s
      count=[mo[1].to_i,1].max
      n += case kind
           when 'x' then 2
           when 'flutes_v','flutes_h','flutes_diag_pos','flutes_diag_neg','fan_top','fan_bottom' then count
           when 'chevrons_up','chevrons_down' then count
           else 1
           end
    end
    n
  end

  def cnc_model_payload(model)
    model.merge(
      'profile_passes'=>cnc_model_pass_count(model),
      'engine'=>'INDUSTRIAL PROFILE V5.6.34 • ADAPTIVE PITCH',
      'geometry_source'=>'SAME MODEL DEFINITION AS PREVIEW + PANEL POCKET + PHYSICAL PITCH'
    )
  end

  def cnc_front_candidate?(e)
    return false unless e && (e.is_a?(Sketchup::Group) || e.is_a?(Sketchup::ComponentInstance))
    role = e.get_attribute(PART_DICT,'role','').to_s
    smart = e.get_attribute(PART_DICT,'smart_role','').to_s.downcase
    name = e.get_attribute(PART_DICT,'name', e.respond_to?(:name) ? e.name : '').to_s.downcase
    code = e.get_attribute(PART_DICT,'code','').to_s.upcase
    label = [name, code.downcase].join(' ')
    return false if role.start_with?('Hardware') || role == 'Back' || role == 'Shelf' || role == 'SideLeft' || role == 'SideRight'
    return false if drawer_front_entity?(e) || label.include?('sirtar') || label.include?('drawer')
    return true if role == 'Front' || smart == 'door' || smart == 'front'
    return true if label.include?('dera') || label.include?('derë') || label.include?('door') || label.include?('front')
    false
  rescue
    false
  end

  def cnc_front_key(front, index=nil)
    code = front.get_attribute(PART_DICT,'code','').to_s rescue ''
    return "CODE:#{code}" unless code.empty?
    pid = persistent_id(front) rescue nil
    return "PID:#{pid}" if pid && pid.to_i > 0
    "IDX:#{index || front.object_id}"
  end

  def cnc_front_entities(inst)
    return [] unless inst && inst.valid?
    found = []
    found << inst if cnc_front_candidate?(inst)
    part_entities_recursive(inst.definition.entities).each { |e| found << e if cnc_front_candidate?(e) }
    found = found.uniq
    # Fallback për komponentë të importuar pa metadata: merr vetëm pllaka të holla
    # që në emër kanë një sinjal tipik të frontit. Nuk hamendësojmë anësoret.
    if found.empty?
      part_entities_recursive(inst.definition.entities).each do |e|
        next unless e.is_a?(Sketchup::Group) || e.is_a?(Sketchup::ComponentInstance)
        nm = (e.respond_to?(:name) ? e.name : '').to_s.downcase
        next unless nm =~ /(door|front|dera|derë)/
        bb = cnc_front_local_bounds(e) rescue nil
        next unless bb
        ds = [bb.width.to_mm,bb.depth.to_mm,bb.height.to_mm].sort
        found << e if ds[0] <= 45.0 && ds[1] >= 80.0 && ds[2] >= 120.0
      end
    end
    found.uniq
  rescue
    []
  end

  def cnc_front_local_entities(front)
    front.is_a?(Sketchup::Group) ? front.entities : front.definition.entities
  end

  def cnc_front_local_bounds(front)
    if front.is_a?(Sketchup::Group)
      return front.local_bounds if front.respond_to?(:local_bounds)
      bb=Geom::BoundingBox.new
      front.entities.each do |e|
        next unless e.respond_to?(:bounds)
        eb=e.bounds
        8.times{|i| bb.add(eb.corner(i))}
      end
      bb
    else
      front.definition.bounds
    end
  end

  def cnc_backup_definition_name(front)
    front.get_attribute(PART_DICT,'cnc_backup_definition','').to_s
  rescue
    ''
  end

  def cnc_copy_attributes(source, target)
    source.attribute_dictionaries.to_a.each do |dict|
      dict.each_pair { |k,v| target.set_attribute(dict.name,k,v) }
    end if source.respond_to?(:attribute_dictionaries) && source.attribute_dictionaries
    target
  rescue
    target
  end

  def cnc_ensure_backup_definition!(front)
    name = cnc_backup_definition_name(front)
    defs = Sketchup.active_model.definitions
    return defs[name] if !name.empty? && defs[name]
    stamp = (persistent_id(front) rescue front.entityID rescue rand(1_000_000)).to_s
    name = "AJ_CNC_ORIGINAL_FRONT_#{stamp}_#{Time.now.to_i}"
    backup = defs.add(name)
    if front.is_a?(Sketchup::ComponentInstance)
      tmp = backup.entities.add_instance(front.definition, Geom::Transformation.new)
      tmp.explode
    elsif front.is_a?(Sketchup::Group)
      copy = front.copy
      comp = copy.to_component
      tmp = backup.entities.add_instance(comp.definition, Geom::Transformation.new)
      tmp.explode
      comp.erase! if comp && comp.valid?
    else
      raise 'Fronti nuk është Group/Component i vlefshëm për backup CNC.'
    end
    front.set_attribute(PART_DICT,'cnc_backup_definition',name)
    backup.set_attribute(PART_DICT,'cnc_backup_source','ARMENDI_CNC_FRONT')
    backup
  end

  def cnc_restore_front_from_backup!(front)
    name = cnc_backup_definition_name(front)
    return false if name.empty?
    backup = Sketchup.active_model.definitions[name]
    return false unless backup
    ents = cnc_front_local_entities(front)
    ents.to_a.each { |e| e.erase! if e.valid? }
    tmp = ents.add_instance(backup, Geom::Transformation.new)
    tmp.explode
    true
  end

  def cnc_remove_existing!(front)
    restored = cnc_restore_front_from_backup!(front)
    unless restored
      ents = cnc_front_local_entities(front)
      ents.to_a.each do |e|
        next unless (e.is_a?(Sketchup::Group) || e.is_a?(Sketchup::ComponentInstance))
        role = e.get_attribute(PART_DICT,'role','').to_s rescue ''
        e.erase! if role == 'CNCDecoration'
      end
    end
    %w[cnc_model_code cnc_model_name cnc_generator cnc_front_width_mm cnc_front_height_mm cnc_toolpath_mode cnc_groove_depth_mm cnc_visual_mode cnc_front_face_mode cnc_cut_count cnc_profile_passes cnc_adaptive_pitch cnc_pattern_repeat_json].each do |key|
      front.delete_attribute(PART_DICT,key) rescue nil
    end
    true
  end

  def cnc_transform_to_entity(entities, target, parent_tr = Geom::Transformation.new, visited = {})
    entities.each do |e|
      next unless e.valid?
      if e.equal?(target)
        return parent_tr * (e.respond_to?(:transformation) ? e.transformation : Geom::Transformation.new)
      end
      next unless e.is_a?(Sketchup::Group) || e.is_a?(Sketchup::ComponentInstance)
      child_ents = e.is_a?(Sketchup::Group) ? e.entities : e.definition.entities
      key = [child_ents.object_id, e.object_id]
      next if visited[key]
      visited[key] = true
      tr = parent_tr * e.transformation
      found = cnc_transform_to_entity(child_ents, target, tr, visited)
      return found if found
    end
    nil
  end

  def cnc_dot(a,b)
    a.x.to_f*b.x.to_f + a.y.to_f*b.y.to_f + a.z.to_f*b.z.to_f
  end

  def cnc_face_owner_candidates(entities, owner_tr = Geom::Transformation.new, out = [], visited = {})
    key = entities.object_id
    return out if visited[key]
    visited[key] = true
    entities.each do |e|
      next unless e.valid?
      if e.is_a?(Sketchup::Face) && e.area.to_f > 1.0
        out << {'face'=>e,'entities'=>entities,'owner_tr'=>owner_tr}
      elsif e.is_a?(Sketchup::Group) || e.is_a?(Sketchup::ComponentInstance)
        begin
          if e.is_a?(Sketchup::ComponentInstance) && e.respond_to?(:make_unique) && e.definition.instances.length > 1
            e.make_unique
          end
        rescue
          nil
        end
        child = e.is_a?(Sketchup::Group) ? e.entities : e.definition.entities
        cnc_face_owner_candidates(child, owner_tr * e.transformation, out, visited)
      end
    end
    out
  rescue
    out
  end

  def cnc_face_basis(face, total_tr)
    normal = face.normal.clone
    normal.normalize! if normal.length > 0
    dirs=[]
    verts=face.vertices.map(&:position)
    # v5.6.21: use ONLY the outer loop for the UV basis. A front can already
    # contain old split/engraving edges; face.edges may then pick an internal
    # groove direction and rotate the UV frame incorrectly.
    basis_edges = begin
      face.outer_loop ? face.outer_loop.edges : face.edges
    rescue
      face.edges
    end
    basis_edges.each do |edge|
      a=edge.start.position; b=edge.end.position
      v=b-a
      next if v.length <= 0.001.mm
      v.normalize!
      next if dirs.any? { |d| cnc_dot(d,v).abs > 0.985 }
      dirs << v
    end
    # Rectangular cabinet fronts normally expose two edge directions. If the
    # outline is more complex, derive a stable in-plane direction from global Z.
    if dirs.length < 2
      z_local = Z_AXIS.transform(total_tr.inverse) rescue Geom::Vector3d.new(0,0,1)
      dz=cnc_dot(z_local,normal)
      proj = Geom::Vector3d.new(z_local.x-normal.x*dz, z_local.y-normal.y*dz, z_local.z-normal.z*dz)
      if proj.length > 0.001.mm
        proj.normalize!
        dirs << proj unless dirs.any? { |d| cnc_dot(d,proj).abs > 0.985 }
      end
    end
    if dirs.length < 2
      seed = normal.x.abs < 0.8 ? Geom::Vector3d.new(1,0,0) : Geom::Vector3d.new(0,1,0)
      v = normal.cross(seed)
      v.normalize! if v.length > 0
      dirs << v unless dirs.any? { |d| cnc_dot(d,v).abs > 0.985 }
    end
    raise 'Ballina nuk ka dy drejtime të vlefshme për CNC.' if dirs.length < 2

    # Height follows cabinet Z as closely as possible. Width is the strongest
    # perpendicular remaining direction. This works even with rotated local axes.
    h_dir = dirs.max_by do |d|
      rd=d.transform(total_tr)
      rd.z.abs
    end
    w_candidates=dirs.reject { |d| cnc_dot(d,h_dir).abs > 0.94 }
    w_dir=(w_candidates.empty? ? dirs.find { |d| !d.equal?(h_dir) } : w_candidates.max_by do |d|
      rd=d.transform(total_tr)
      Math.sqrt(rd.x.to_f*rd.x.to_f + rd.y.to_f*rd.y.to_f)
    end)
    raise 'Ballina nuk ka bosht të vlefshëm gjerësie.' unless w_dir
    h_dir=h_dir.clone; w_dir=w_dir.clone
    h_dir.normalize!; w_dir.normalize!
    # Orthogonalize width to height in the face plane for numerical stability.
    dot=cnc_dot(w_dir,h_dir)
    w_dir = Geom::Vector3d.new(w_dir.x-h_dir.x*dot,w_dir.y-h_dir.y*dot,w_dir.z-h_dir.z*dot)
    w_dir.normalize! if w_dir.length > 0
    [w_dir,h_dir,normal,verts]
  end

  def cnc_project_uv(point, origin, u_axis, v_axis)
    vec=point-origin
    [cnc_dot(vec,u_axis),cnc_dot(vec,v_axis)]
  end

  def cnc_front_surface_info(inst, front)
    front_ents = cnc_front_local_entities(front)
    front_to_cabinet = cnc_transform_to_entity(inst.definition.entities, front) || (front.respond_to?(:transformation) ? front.transformation : Geom::Transformation.new)
    candidates = cnc_face_owner_candidates(front_ents)
    raise 'Dera nuk ka faqe gjeometrike për frezim CNC.' if candidates.empty?

    # Find the pair of large broad faces, then choose the one physically closest
    # to cabinet front (-Y in AJ cabinet coordinates). Nested geometry is allowed.
    max_area=candidates.map { |c| c['face'].area.to_f }.max.to_f
    broad=candidates.select { |c| c['face'].area.to_f >= max_area*0.60 }
    broad=candidates.sort_by { |c| -c['face'].area.to_f }.first(8) if broad.empty?
    selected=broad.min_by do |c|
      total_tr=front_to_cabinet * c['owner_tr']
      center=c['face'].bounds.center.transform(total_tr)
      n=c['face'].normal.transform(total_tr)
      # Primary: frontmost Y. Secondary: prefer normals facing along cabinet Y.
      [center.y.to_f, -n.y.abs]
    end
    face=selected['face']; ents=selected['entities']; owner_tr=selected['owner_tr']
    total_tr=front_to_cabinet * owner_tr
    u_axis,v_axis,normal,verts=cnc_face_basis(face,total_tr)
    origin=verts.first

    # v5.6.21: a door face can already be split into several coplanar faces
    # (for example by an older failed CNC attempt). Build the UV envelope from
    # the complete coplanar front patch instead of only the largest fragment.
    owner_key = owner_tr.to_a.map { |x| x.to_f.round(9) }
    coplanar = candidates.select do |c|
      next false unless c['entities'].equal?(ents)
      begin
        next false unless c['owner_tr'].to_a.map { |x| x.to_f.round(9) } == owner_key
      rescue
        next false
      end
      f=c['face']
      next false unless f && f.valid?
      next false if cnc_dot(f.normal,normal).abs < 0.985
      f.vertices.all? do |vert|
        cnc_dot(vert.position-origin,normal).abs <= 0.15.mm.to_f
      end
    end
    coplanar=[selected] if coplanar.empty?
    patch_vertices = coplanar.flat_map { |c| c['face'].vertices.map(&:position) }
    uv=patch_vertices.map { |pt| cnc_project_uv(pt,origin,u_axis,v_axis) }
    uvals=uv.map(&:first); vvals=uv.map(&:last)
    w0,w1=uvals.minmax; h0,h1=vvals.minmax
    raise 'Faqja ballore e derës është shumë e vogël për CNC.' if (w1-w0).abs <= 1.mm || (h1-h0).abs <= 1.mm
    root_normal=normal.transform(total_tr)
    {
      'entities'=>ents,'face'=>face,'plane_faces'=>coplanar.map{|c|c['face']},'origin'=>origin,'u_axis'=>u_axis,'v_axis'=>v_axis,
      'normal'=>normal,'owner_tr'=>owner_tr,'transform'=>total_tr,'root_normal'=>root_normal,
      'w0'=>w0,'w1'=>w1,'h0'=>h0,'h1'=>h1,
      'face_area'=>coplanar.sum{|c|c['face'].area.to_f},
      'face_mode'=>'SMART_UV_COPLANAR_FRONT_PATCH_V5622'
    }
  end

  def cnc_uv_point(surface,u,v)
    o=surface['origin']; ua=surface['u_axis']; va=surface['v_axis']
    o.offset(ua,u).offset(va,v)
  end

  def cnc_point_in_polygon_2d?(u,v,poly)
    inside=false
    j=poly.length-1
    poly.each_with_index do |p,i|
      piu,piv=p; pju,pjv=poly[j]
      hit=((piv>v)!=(pjv>v)) && (u < (pju-piu)*(v-piv)/((pjv-piv).abs < 1e-12 ? 1e-12 : (pjv-piv)) + piu)
      inside=!inside if hit
      j=i
    end
    inside
  end

  def cnc_polygon_area_2d(poly)
    return 0.0 if poly.length < 3
    sum=0.0
    poly.each_with_index do |p,i|
      q=poly[(i+1)%poly.length]
      sum += p[0]*q[1]-q[0]*p[1]
    end
    sum.abs*0.5
  end

  def cnc_face_centroid_uv(face, surface)
    pts=face.vertices.map(&:position)
    vals=pts.map { |p| cnc_project_uv(p,surface['origin'],surface['u_axis'],surface['v_axis']) }
    [vals.sum{|x|x[0]}/vals.length.to_f, vals.sum{|x|x[1]}/vals.length.to_f]
  end

  def cnc_face_on_surface_plane?(face, surface, tolerance = 0.06.mm)
    n0=surface['normal']; o=surface['origin']
    n=face.normal
    return false if cnc_dot(n,n0).abs < 0.985
    face.vertices.all? do |vert|
      dist=cnc_dot(vert.position-o,n0).abs
      dist <= tolerance.to_f
    end
  rescue
    false
  end

  def cnc_cut_polygon!(surface, uv_points, depth, material=nil)
    ents=surface['entities']
    pts=uv_points.map{|u,v| cnc_uv_point(surface,u,v)}
    return false if pts.length < 3
    expected_area=cnc_polygon_area_2d(uv_points)
    return false if expected_area <= 0

    before_ids={}
    ents.grep(Sketchup::Face).each { |f| before_ids[f.entityID]=true if f.valid? }
    loop_edges=[]
    pts.each_with_index do |a,i|
      b=pts[(i+1)%pts.length]
      begin
        e=ents.add_line(a,b)
        loop_edges << e if e && e.valid?
      rescue
        nil
      end
    end
    # Edge#find_faces resolves a closed groove loop into real face regions.
    loop_edges.each { |e| e.find_faces rescue nil }

    score_faces = lambda do |extra_face=nil|
      pool=[]
      pool << extra_face if extra_face && extra_face.valid?
      loop_edges.each { |e| pool.concat(e.faces.to_a) if e && e.valid? }
      pool.concat(ents.grep(Sketchup::Face))
      pool=pool.compact.select{|f| f.valid?}.uniq
      scored=[]
      pool.each do |f|
        next unless cnc_face_on_surface_plane?(f,surface,0.12.mm)
        fa=f.area.to_f
        next if fa < expected_area*0.005
        # Never select the large parent door face. A groove may be split into
        # smaller pieces by old coplanar edges, therefore small pieces are valid.
        next if fa > expected_area*1.35
        u,v=cnc_face_centroid_uv(f,surface)
        next unless cnc_point_in_polygon_2d?(u,v,uv_points)
        adjacency=loop_edges.count { |e| e.valid? && e.faces.include?(f) }
        fresh=before_ids[f.entityID] ? 0 : 1
        scored << [f,adjacency,fresh,fa]
      end
      [scored,pool.length]
    end

    scored,pool_count=score_faces.call
    # Only if the edge imprint did not yield a groove region, ask SketchUp to
    # create/heal the exact loop as a face. This avoids duplicate coplanar faces
    # in the normal successful path.
    if scored.empty?
      direct_face = begin
        f=ents.add_face(pts)
        f if f && f.valid?
      rescue
        nil
      end
      loop_edges.each { |e| e.find_faces rescue nil }
      scored,pool_count=score_faces.call(direct_face)
    end

    if scored.empty?
      surface['last_error']="No groove face after imprint: edges=#{loop_edges.length}, pool=#{pool_count}, expected=#{expected_area.round(6)}"
      return false
    end

    # Every selected piece must touch at least one edge of the new groove loop.
    # This keeps old unrelated coplanar islands out of the push/pull operation.
    selected=scored.select{|x| x[1] > 0}
    selected=scored.sort_by{|x| [-x[2],(x[3]-expected_area).abs]}.first(1) if selected.empty?
    selected=selected.sort_by{|x| [-x[1],-x[2],x[3]]}

    # A previously split door can divide one groove into several pieces. Recess
    # enough adjacent pieces to cover the requested groove area, but never more
    # than a small numerical allowance.
    chosen=[]; area_sum=0.0
    selected.each do |row|
      break if area_sum >= expected_area*0.985
      next if area_sum + row[3] > expected_area*1.22 && !chosen.empty?
      chosen << row
      area_sum += row[3]
    end
    chosen=selected.first(1) if chosen.empty?

    pushed=0
    chosen.each do |row|
      target=row[0]
      next unless target && target.valid?
      begin
        target.material=material if material
        target.back_material=material if material
        same_dir=cnc_dot(target.normal,surface['normal']) >= 0
        distance=depth.abs * (same_dir ? -1.0 : 1.0)
        target.pushpull(distance, false)
        pushed += 1
      rescue => e
        surface['last_error']="#{e.class}: #{e.message}"
      end
    end
    if pushed <= 0
      surface['last_error'] ||= "Groove faces found but pushpull failed: candidates=#{chosen.length}"
      return false
    end
    true
  rescue => e
    surface['last_error']="#{e.class}: #{e.message}" rescue nil
    false
  end

  def cnc_cut_rect!(surface,u0,u1,v0,v1,depth,material=nil)
    a,b=[u0,u1].minmax; c,d=[v0,v1].minmax
    return false if b-a <= 0.2.mm || d-c <= 0.2.mm
    cnc_cut_polygon!(surface,[[a,c],[b,c],[b,d],[a,d]],depth,material)
  end

  # v5.6.24 — INDUSTRIAL MULTI-PASS PROFILE ENGINE
  # Industrial MDF door programs separate a geometry template from routing/profile
  # passes.  A single preview stroke therefore maps to one physical cut zone.
  # These helpers batch-imprint all zones of one profile pass before push/pull so
  # classic nested frames do not fail after the first side is recessed.
  def cnc_imprint_zone!(surface, uv_points)
    ents=surface['entities']
    pts=uv_points.map{|u,v| cnc_uv_point(surface,u,v)}
    area=cnc_polygon_area_2d(uv_points)
    return nil if pts.length < 3 || area <= 0
    edges=[]
    pts.each_with_index do |a,i|
      b=pts[(i+1)%pts.length]
      begin
        e=ents.add_line(a,b)
        edges << e if e && e.valid?
      rescue
        nil
      end
    end
    edges.each{|e| e.find_faces rescue nil}
    {'uv'=>uv_points,'edges'=>edges,'area'=>area}
  end

  def cnc_zone_faces(surface, zone)
    edges=Array(zone['edges']).select{|e| e && e.valid?}
    pool=[]
    edges.each{|e| pool.concat(e.faces.to_a) rescue nil}
    pool.concat(surface['entities'].grep(Sketchup::Face))
    pool=pool.compact.select{|f| f.valid?}.uniq
    expected=zone['area'].to_f
    scored=[]
    pool.each do |f|
      next unless cnc_face_on_surface_plane?(f,surface,0.14.mm)
      fa=f.area.to_f
      next if fa < expected*0.002 || fa > expected*1.45
      u,v=cnc_face_centroid_uv(f,surface)
      next unless cnc_point_in_polygon_2d?(u,v,zone['uv'])
      adj=edges.count{|e| e.valid? && e.faces.include?(f)}
      scored << [f,adj,fa]
    end
    scored.sort_by!{|row| [-row[1], (row[2]-expected).abs]}
    chosen=[]; area_sum=0.0
    scored.each do |row|
      next if chosen.any?{|x| x.equal?(row[0])}
      # Prefer faces that physically touch the newly imprinted zone.
      next if row[1] <= 0 && !chosen.empty?
      break if area_sum >= expected*0.985
      chosen << row[0]
      area_sum += row[2]
    end
    chosen
  end

  def cnc_cut_polygons_batch!(surface, polygons, depth, material=nil)
    zones=Array(polygons).map{|poly| cnc_imprint_zone!(surface,poly)}.compact
    return 0 if zones.empty?
    zones.each{|z| Array(z['edges']).each{|e| e.find_faces rescue nil}}
    faces=[]
    zones.each{|z| faces.concat(cnc_zone_faces(surface,z))}
    faces=faces.compact.select{|f| f.valid?}.uniq
    pushed=0
    faces.each do |target|
      next unless target && target.valid?
      begin
        target.material=material if material
        target.back_material=material if material
        same_dir=cnc_dot(target.normal,surface['normal']) >= 0
        target.pushpull(depth.abs * (same_dir ? -1.0 : 1.0), false)
        pushed += 1
      rescue => e
        surface['last_error']="#{e.class}: #{e.message}"
      end
    end
    if pushed <= 0
      surface['last_error'] ||= "Industrial batch pass failed: zones=#{zones.length}, faces=#{faces.length}"
    end
    pushed
  rescue => e
    surface['last_error']="#{e.class}: #{e.message}" rescue nil
    0
  end

  def cnc_frame_polygons(left,right,bottom,top,rail)
    return [] if right <= left || top <= bottom || rail <= 0
    r=[rail,(right-left)*0.22,(top-bottom)*0.22].min
    return [] if r <= 0.2.mm
    [
      [[left,bottom],[left+r,bottom],[left+r,top],[left,top]],
      [[right-r,bottom],[right,bottom],[right,top],[right-r,top]],
      [[left+r,bottom],[right-r,bottom],[right-r,bottom+r],[left+r,bottom+r]],
      [[left+r,top-r],[right-r,top-r],[right-r,top],[left+r,top]]
    ]
  end

  def cnc_cut_frame_profile!(surface,left,right,bottom,top,rail,depth,material=nil)
    # v5.6.24: Route each side as its own pass. In SketchUp, push/pull on the first
    # region can invalidate Face objects collected for the remaining sides. By
    # imprinting + cutting one side at a time, every pass resolves against the
    # current live topology. Horizontal rails are already trimmed between the
    # vertical stiles, so the four zones do not overlap.
    polys=cnc_frame_polygons(left,right,bottom,top,rail)
    return 0 if polys.empty?
    made=0
    polys.each do |poly|
      ok=cnc_cut_polygon!(surface,poly,depth,material)
      unless ok
        # Retry slightly narrower for very small/fragmented front faces.
        c0=poly.sum{|q|q[0]}/poly.length.to_f; c1=poly.sum{|q|q[1]}/poly.length.to_f
        retry_poly=poly.map{|q| [c0+(q[0]-c0)*0.82,c1+(q[1]-c1)*0.82]}
        ok=cnc_cut_polygon!(surface,retry_poly,depth,material)
      end
      made += 1 if ok
    end
    made == polys.length ? made : 0
  end

  def cnc_segment_strip_polygon(a,b,rail)
    dx=b[0].to_f-a[0].to_f; dy=b[1].to_f-a[1].to_f
    len=Math.sqrt(dx*dx+dy*dy)
    return nil if len <= 1.0e-9 || rail.to_f <= 0
    nx=-dy/len*(rail.to_f/2.0); ny=dx/len*(rail.to_f/2.0)
    [[a[0]+nx,a[1]+ny],[b[0]+nx,b[1]+ny],[b[0]-nx,b[1]-ny],[a[0]-nx,a[1]-ny]]
  end

  def cnc_panel_pocket_polygon(surface, pocket)
    w0=surface['w0']; w1=surface['w1']; h0=surface['h0']; h1=surface['h1']
    w=(w1-w0).abs; h=(h1-h0).abs
    min_side=[w,h].min
    border=[pocket['border_mm'].to_f.mm, 18.mm].max
    border=[border,min_side*0.34].min
    left=w0+border; right=w1-border; bottom=h0+border; top=h1-border
    return nil if right-left <= 20.mm || top-bottom <= 20.mm
    shape=pocket['shape'].to_s
    rise=[pocket['rise_mm'].to_f.mm, 20.mm].max
    rise=[rise,(top-bottom)*0.30].min
    case shape
    when 'soft_arch_top','cathedral'
      base=top-rise
      top_pts=[]
      33.times do |i|
        t=i/32.0
        s=Math.sin(Math::PI*t)
        s=s**0.55 if shape=='cathedral'
        top_pts << [left+(right-left)*t,base+rise*s]
      end
      [[left,bottom],[right,bottom]] + top_pts.reverse
    when 'soft_arch_bottom'
      base=bottom+rise
      bot=[]
      33.times do |i|
        t=i/32.0
        bot << [left+(right-left)*t,base-rise*Math.sin(Math::PI*t)]
      end
      bot + [[right,top],[left,top]]
    when 'soft_arch_both'
      top_base=top-rise; bot_base=bottom+rise
      bot=[]; top_pts=[]
      33.times do |i|
        t=i/32.0
        bot << [left+(right-left)*t,bot_base-rise*Math.sin(Math::PI*t)]
        top_pts << [left+(right-left)*t,top_base+rise*Math.sin(Math::PI*t)]
      end
      bot + top_pts.reverse
    else
      [[left,bottom],[right,bottom],[right,top],[left,top]]
    end
  rescue
    nil
  end

  def cnc_surface_offset(surface, depth)
    shifted=surface.dup
    shifted['origin']=surface['origin'].offset(surface['normal'],-depth.abs)
    shifted['face']=nil
    shifted['plane_faces']=[]
    shifted['last_error']=''
    shifted['face_mode']="#{surface['face_mode']}_POCKET_FLOOR"
    shifted
  end

  # 2D offset/buffer for an open CNC centerline.  This turns an arch, chevron or
  # other preview path into ONE continuous pocket instead of many disconnected
  # rectangles, matching industrial profile-tool behavior much more closely.
  def cnc_buffer_open_polyline(points, rail)
    pts=Array(points).map{|p| [p[0].to_f,p[1].to_f]}
    return nil if pts.length < 2 || rail.to_f <= 0
    half=rail.to_f/2.0
    seg_norm=[]
    (0...(pts.length-1)).each do |i|
      dx=pts[i+1][0]-pts[i][0]; dy=pts[i+1][1]-pts[i][1]
      len=Math.sqrt(dx*dx+dy*dy)
      return nil if len <= 1.0e-9
      seg_norm << [-dy/len,dx/len]
    end
    left=[]; right=[]
    pts.each_with_index do |pt,i|
      if i==0
        nx,ny=seg_norm[0]; scale=half
      elsif i==pts.length-1
        nx,ny=seg_norm[-1]; scale=half
      else
        a=seg_norm[i-1]; b=seg_norm[i]
        mx=a[0]+b[0]; my=a[1]+b[1]; ml=Math.sqrt(mx*mx+my*my)
        if ml <= 1.0e-9
          nx,ny=b; scale=half
        else
          nx=mx/ml; ny=my/ml
          dot=nx*b[0]+ny*b[1]
          scale=half/[dot.abs,0.28].max
          scale=[scale,half*3.0].min
        end
      end
      left << [pt[0]+nx*scale,pt[1]+ny*scale]
      right << [pt[0]-nx*scale,pt[1]-ny*scale]
    end
    poly=left+right.reverse
    cnc_polygon_area_2d(poly) > 1.0e-9 ? poly : nil
  rescue
    nil
  end

  def cnc_path_closed?(points)
    return false if points.length < 3
    a=points.first; b=points.last
    Math.sqrt((a[0]-b[0])**2+(a[1]-b[1])**2) <= 0.15.mm.to_f
  end

  def cnc_cut_path_strip!(surface,points,rail,depth,material=nil)
    # v5.6.24 robust path router. A multi-segment V/chevron/diamond is no longer
    # buffered into one self-intersection-prone polygon. Each line segment is a
    # real narrow CNC pocket resolved against the current SketchUp topology.
    points=Array(points)
    return 0 if points.length < 2
    segments=points.each_cons(2).to_a
    return 0 if segments.empty?
    made=0
    segments.each do |a,b|
      poly=cnc_segment_strip_polygon(a,b,rail)
      next unless poly
      ok=cnc_cut_polygon!(surface,poly,depth,material)
      unless ok
        poly2=cnc_segment_strip_polygon(a,b,[rail.to_f*0.72,0.55.mm.to_f].max)
        ok=poly2 && cnc_cut_polygon!(surface,poly2,depth,material)
      end
      made += 1 if ok
    end
    made == segments.length ? made : 0
  end

  def cnc_line_rect_segment(left,right,bottom,top,slope,intercept)
    pts=[]
    [[left, slope*left+intercept],[right, slope*right+intercept]].each do |x,y|
      pts << [x,y] if y >= bottom-0.001 && y <= top+0.001
    end
    unless slope.abs < 1.0e-9
      [[(bottom-intercept)/slope,bottom],[(top-intercept)/slope,top]].each do |x,y|
        pts << [x,y] if x >= left-0.001 && x <= right+0.001
      end
    end
    pts=pts.uniq{|p| [p[0].round(6),p[1].round(6)]}
    return nil if pts.length < 2
    best=nil; best_d=-1.0
    pts.combination(2) do |a,b|
      d=(a[0]-b[0])**2+(a[1]-b[1])**2
      if d>best_d; best=[a,b]; best_d=d; end
    end
    best
  end

  # v5.6.34 — physical pitch engine. Repeated CNC lines must keep the same
  # real-world spacing on narrow and wide fronts; only the repeat count changes.
  # The catalog was historically authored around a 595×716 mm reference front.
  CNC_PATTERN_REFERENCE_WIDTH_MM = 595.0 unless const_defined?(:CNC_PATTERN_REFERENCE_WIDTH_MM)
  CNC_PATTERN_REFERENCE_HEIGHT_MM = 716.0 unless const_defined?(:CNC_PATTERN_REFERENCE_HEIGHT_MM)

  def cnc_adaptive_repeat_count(kind, nominal_count, nominal_inset_mm, usable_span_length)
    n=[nominal_count.to_i,1].max
    inset=[nominal_inset_mm.to_f,0.0].max
    reference_span_mm = case kind.to_s
                        when 'flutes_v','flutes_diag_pos','flutes_diag_neg' then CNC_PATTERN_REFERENCE_WIDTH_MM
                        else CNC_PATTERN_REFERENCE_HEIGHT_MM
                        end
    reference_usable=[reference_span_mm - 2.0*inset, 20.0].max
    pitch_mm=reference_usable/(n+1).to_f
    actual_mm=usable_span_length.respond_to?(:to_mm) ? usable_span_length.to_mm.to_f : usable_span_length.to_f
    return n if actual_mm <= 0 || pitch_mm <= 0
    adaptive=[(actual_mm/pitch_mm).round - 1,1].max
    [[adaptive,1].max,120].min
  rescue
    [nominal_count.to_i,1].max
  end

  def cnc_motif_paths(kind, w0,w1,h0,h1, spec, scale=1.0)
    scale=[[scale.to_f,0.22].max,1.65].min
    inset=spec[1].to_f.mm*scale
    rail=[spec[2].to_f.mm*scale,0.7.mm].max
    rise=(spec[3] || 36).to_f.mm*scale
    left=w0+inset; right=w1-inset; bottom=h0+inset; top=h1-inset
    return [] if right<=left || top<=bottom
    paths=[]
    case kind
    when 'soft_arch_top','cathedral_top'
      base=top-rise; pts=[]
      24.times do |i|
        t=i/23.0; shape=Math.sin(Math::PI*t); shape=shape**0.55 if kind=='cathedral_top'
        pts << [left+(right-left)*t, base+rise*shape]
      end
      paths << [pts,rail]
    when 'soft_arch_bottom'
      base=bottom+rise; pts=[]
      24.times do |i|
        t=i/23.0; pts << [left+(right-left)*t, base-rise*Math.sin(Math::PI*t)]
      end
      paths << [pts,rail]
    when 'diamond'
      cx=(left+right)/2.0; cy=(bottom+top)/2.0
      paths << [[[cx,top],[right,cy],[cx,bottom],[left,cy],[cx,top]],rail]
    when 'x'
      paths << [[[left,bottom],[right,top]],rail]; paths << [[[left,top],[right,bottom]],rail]
    when 'flutes_v','flutes_h'
      nominal_count=[spec[1].to_i,1].max
      nominal_inset=(spec[2] || 50).to_f
      nominal_rail=(spec[3] || 4).to_f
      # Physical values stay constant across fronts. Only repeat count changes.
      max_inset=[(w1-w0).abs,(h1-h0).abs].min*0.22
      inset=[nominal_inset.mm,max_inset].min
      rail=[[nominal_rail.mm,0.65.mm].max,8.0.mm].min
      l=w0+inset; r=w1-inset; b=h0+inset; t=h1-inset
      if r>l && t>b
        span = kind=='flutes_v' ? (r-l) : (t-b)
        count=cnc_adaptive_repeat_count(kind,nominal_count,nominal_inset,span)
        count.times do |i|
          if kind=='flutes_v'
            x=l+(r-l)*(i+1).to_f/(count+1); paths << [[[x,b],[x,t]],rail]
          else
            y=b+(t-b)*(i+1).to_f/(count+1); paths << [[[l,y],[r,y]],rail]
          end
        end
      end
    when 'flutes_diag_pos','flutes_diag_neg'
      nominal_count=[spec[1].to_i,1].max
      nominal_inset=(spec[2] || 30).to_f
      nominal_rail=(spec[3] || 4).to_f
      max_inset=[(w1-w0).abs,(h1-h0).abs].min*0.22
      inset=[nominal_inset.mm,max_inset].min
      rail=[[nominal_rail.mm,0.65.mm].max,8.0.mm].min
      l=w0+inset; r=w1-inset; b=h0+inset; t=h1-inset
      if r>l && t>b
        count=cnc_adaptive_repeat_count(kind,nominal_count,nominal_inset,(r-l))
        slope=(t-b)/(r-l) * (kind=='flutes_diag_pos' ? 1.0 : -1.0)
        cx=(l+r)/2.0; cy=(b+t)/2.0; base_c=cy-slope*cx; span=(t-b)*1.75
        count.times do |i|
          off=((i+1).to_f/(count+1)-0.5)*span; seg=cnc_line_rect_segment(l,r,b,t,slope,base_c+off); paths << [seg,rail] if seg
        end
      end
    when 'chevrons_up','chevrons_down'
      nominal_count=[spec[1].to_i,1].max
      nominal_inset=(spec[2] || 30).to_f
      nominal_rail=(spec[3] || 4).to_f
      max_inset=[(w1-w0).abs,(h1-h0).abs].min*0.22
      inset=[nominal_inset.mm,max_inset].min
      rail=[[nominal_rail.mm,0.65.mm].max,8.0.mm].min
      l=w0+inset; r=w1-inset; b=h0+inset; t=h1-inset; cx=(l+r)/2.0
      if r>l && t>b
        count=cnc_adaptive_repeat_count(kind,nominal_count,nominal_inset,(t-b))
        step=(t-b)/(count+1).to_f; amp=[step*0.62,(t-b)*0.12].min
        count.times do |i|
          y=b+step*(i+1); mid_y=kind=='chevrons_up' ? y+amp : y-amp; paths << [[[l,y],[cx,mid_y],[r,y]],rail]
        end
      end
    when 'fan_top','fan_bottom'
      count=[spec[1].to_i,3].max; inset=(spec[2] || 40).to_f.mm*scale; rail=[(spec[3] || 3).to_f.mm*scale,0.65.mm].max
      l=w0+inset; r=w1-inset; b=h0+inset; t=h1-inset
      if r>l && t>b
        origin=kind=='fan_top' ? [(l+r)/2.0,b] : [(l+r)/2.0,t]; target_y=kind=='fan_top' ? t : b
        count.times do |i|
          x=l+(r-l)*i.to_f/[count-1,1].max; paths << [[origin,[x,target_y]],rail]
        end
      end
    end
    paths
  end

  # v5.6.24 — CNC groove finish follows the actual door/front finish.
  # No brown "shadow" material is injected anymore. The physical recess is
  # visible from geometry/light while keeping exactly the same finish as the door.
  def cnc_entity_materials_recursive(entity, out = [])
    return out unless entity && entity.valid?
    out << entity.material if entity.respond_to?(:material) && entity.material
    ents = if entity.is_a?(Sketchup::Group)
             entity.entities
           elsif entity.is_a?(Sketchup::ComponentInstance)
             entity.definition.entities
           end
    return out unless ents
    ents.to_a.each do |child|
      if child.is_a?(Sketchup::Face)
        out << child.material if child.material
        out << child.back_material if child.back_material
      elsif child.is_a?(Sketchup::Group) || child.is_a?(Sketchup::ComponentInstance)
        cnc_entity_materials_recursive(child, out)
      end
    end
    out
  rescue
    out
  end

  def cnc_front_finish_material(front, surface = nil)
    # Exact visible front face wins. If it inherits, the front instance material
    # wins. Only then fall back to the dominant nested face finish.
    if surface && surface['face'] && surface['face'].valid?
      return surface['face'].material if surface['face'].material
      return surface['face'].back_material if surface['face'].back_material
    end
    return front.material if front.respond_to?(:material) && front.material
    candidates=cnc_entity_materials_recursive(front, []).compact
    candidates.empty? ? nil : candidates.group_by { |m| m }.max_by { |_m, arr| arr.length }&.first
  rescue
    nil
  end

  def cnc_groove_material(front = nil, surface = nil)
    cnc_front_finish_material(front, surface)
  rescue
    nil
  end

  def cnc_groove_depth_for(model, default_mm = 1.2)
    depths = []
    Array(model['frames']).each { |x| depths << x[2].to_f if x[2] }
    Array(model['splits']).each { |x| depths << x[3].to_f if x[3] }
    Array(model['motifs']).each { |x| depths << x[4].to_f if x[4] }
    depths << model.dig('panel_pocket','depth_mm').to_f if model['panel_pocket'].is_a?(Hash)
    d = depths.select { |x| x > 0 }.max || default_mm.to_f
    [[d, 0.6].max, 9.0].min
  end

  def cnc_apply_model_to_front!(inst, front, model)
    front.make_unique if front.is_a?(Sketchup::ComponentInstance) && front.respond_to?(:make_unique) && front.definition.instances.length > 1
    backup = cnc_ensure_backup_definition!(front)
    cnc_restore_front_from_backup!(front) if backup
    surface = cnc_front_surface_info(inst,front)
    w0=surface['w0']; w1=surface['w1']; h0=surface['h0']; h1=surface['h1']
    w=(w1-w0).abs; h=(h1-h0).abs
    raise 'Fronti nuk ka dimensione të vlefshme.' if w <= 1.mm || h <= 1.mm
    min_mm=[w.to_mm,h.to_mm].min
    scale=[[min_mm/500.0,0.24].max,1.55].min
    profile_scale=[[scale,0.55].max,1.15].min
    safe_margin=[8.0.mm,[w,h].min*0.08].min
    material=cnc_groove_material(front, surface) || (front.respond_to?(:material) ? front.material : nil)
    cuts=0
    planned_passes=0
    failed_passes=[]
    local_dims=[cnc_front_local_bounds(front).width.to_mm,cnc_front_local_bounds(front).depth.to_mm,cnc_front_local_bounds(front).height.to_mm].select{|x|x>0}.sort
    thickness_mm=local_dims.first.to_f
    shallow_max=[[thickness_mm*0.28,0.8].max,4.0].min.mm
    deep_max=[[thickness_mm*0.48,1.0].max,9.0].min.mm

    # OUTER PROFILE — these passes remain on the original face, outside the panel field.
    Array(model['frames']).each do |fr|
      inset=[fr[0].to_f.mm*scale,[w,h].min*0.22].min; inset=[inset,safe_margin].max
      rail=[fr[1].to_f.mm*scale,[w,h].min*0.10].min; rail=[rail,0.8.mm].max
      prof=[fr[2].to_f.mm*profile_scale,0.45.mm].max
      left=w0+inset; right=w1-inset; bottom=h0+inset; top=h1-inset
      next if right-left <= rail*2 || top-bottom <= rail*2
      depth=[prof,shallow_max].min
      planned_passes += 1
      made=cnc_cut_frame_profile!(surface,left,right,bottom,top,rail,depth,material)
      cuts += made
      failed_passes << "FRAME-#{planned_passes}" if made <= 0
    end

    # Splits without a recessed center panel stay on the original door face.
    unless model['panel_pocket'].is_a?(Hash)
      Array(model['splits']).each do |sp|
        orient=sp[0].to_s; ratio=[[sp[1].to_f,0.08].max,0.92].min; rail=[sp[2].to_f.mm*scale,0.8.mm].max; prof=[sp[3].to_f.mm*profile_scale,0.45.mm].max
        inset=[42.mm*scale,safe_margin].max; inset=[inset,[w,h].min*0.18].min; depth=[prof,shallow_max].min
        planned_passes += 1
        made=false
        if orient=='h'
          cy=h0+h*ratio
          made = w > inset*2+rail && cnc_cut_rect!(surface,w0+inset,w1-inset,cy-rail/2.0,cy+rail/2.0,depth,material)
        else
          cx=w0+w*ratio
          made = h > inset*2+rail && cnc_cut_rect!(surface,cx-rail/2.0,cx+rail/2.0,h0+inset,h1-inset,depth,material)
        end
        cuts += 1 if made
        failed_passes << "SPLIT-#{planned_passes}" unless made
      end
    end

    # INDUSTRIAL CENTER PANEL — one closed pocket is far more robust than four
    # disconnected frame faces and matches how one-piece MDF doors are modelled:
    # stile/rail width + center panel profile are separate parameters.
    motif_surface=surface
    if model['panel_pocket'].is_a?(Hash)
      pocket=model['panel_pocket']
      poly=cnc_panel_pocket_polygon(surface,pocket)
      planned_passes += 1
      requested=[pocket['depth_mm'].to_f.mm,0.8.mm].max
      pocket_depth=[requested,deep_max].min
      made=poly && cnc_cut_polygon!(surface,poly,pocket_depth,material)
      if made
        cuts += 1
        motif_surface=cnc_surface_offset(surface,pocket_depth)
      else
        failed_passes << "PANEL-#{planned_passes}"
      end
    end

    # If a model has inner details (lamella/chevron/fan) on a recessed arch or
    # cathedral, route those details on the NEW panel floor, not the old top face.
    active_surface=(model['motifs_on_panel'] && model['panel_pocket'].is_a?(Hash)) ? motif_surface : surface
    Array(model['motifs']).each do |mo|
      prof=[(mo[4] || 1.8).to_f.mm*profile_scale,0.45.mm].max
      depth=[prof,shallow_max].min
      paths=cnc_motif_paths(mo[0].to_s,w0,w1,h0,h1,mo,scale)
      if paths.empty?
        planned_passes += 1
        failed_passes << "MOTIF-#{mo[0]}-#{planned_passes}"
      else
        paths.each do |path,rail|
          planned_passes += 1
          made=cnc_cut_path_strip!(active_surface,path,rail,depth,material)
          cuts += made
          failed_passes << "MOTIF-#{mo[0]}-#{planned_passes}" if made <= 0
        end
      end
    end

    if cuts <= 0 || !failed_passes.empty?
      cnc_restore_front_from_backup!(front)
      detail=(active_surface['last_error'].to_s.empty? ? surface['last_error'].to_s : active_surface['last_error'].to_s)
      detail = detail.empty? ? '' : " (#{detail})"
      missing = failed_passes.empty? ? '' : " Kalimet që dështuan: #{failed_passes.first(6).join(', ')}#{failed_passes.length>6 ? '…' : ''}."
      raise "Modeli #{model['code']} nuk u krijua komplet. Ballina #{w.to_mm.round(1)}×#{h.to_mm.round(1)} mm, INDUSTRIAL PROFILE V5.6.34.#{missing}#{detail}"
    end
    front.set_attribute(PART_DICT,'cnc_model_code',model['code'])
    front.set_attribute(PART_DICT,'cnc_model_name',model['name'])
    front.set_attribute(PART_DICT,'cnc_generator','ARMENDI_CNC_FRONT_V5634_PROJECT_BATCH_ADAPTIVE_PITCH')
    front.set_attribute(PART_DICT,'cnc_front_width_mm',w.to_mm.round(2))
    front.set_attribute(PART_DICT,'cnc_front_height_mm',h.to_mm.round(2))
    front.set_attribute(PART_DICT,'cnc_toolpath_mode','INDUSTRIAL_PROFILE_PANEL_AND_GROOVE')
    front.set_attribute(PART_DICT,'cnc_groove_depth_mm',cnc_groove_depth_for(model).round(2))
    front.set_attribute(PART_DICT,'cnc_visual_mode','PREVIEW_MATCHED_REAL_FACE_PROFILE_V5634_ADAPTIVE_PITCH')
    front.set_attribute(PART_DICT,'cnc_front_face_mode',surface['face_mode'].to_s)
    front.set_attribute(PART_DICT,'cnc_cut_count',cuts)
    front.set_attribute(PART_DICT,'cnc_profile_passes',planned_passes)
    repeat_stats=[]
    Array(model['motifs']).each do |mo|
      kind=mo[0].to_s
      next unless %w[flutes_v flutes_h flutes_diag_pos flutes_diag_neg chevrons_up chevrons_down].include?(kind)
      nominal_count=[mo[1].to_i,1].max
      nominal_inset=(mo[2] || 0).to_f
      max_inset=[w.to_mm,h.to_mm].min*0.22
      actual_inset=[nominal_inset,max_inset].min
      span_mm = %w[flutes_v flutes_diag_pos flutes_diag_neg].include?(kind) ? (w.to_mm-2.0*actual_inset) : (h.to_mm-2.0*actual_inset)
      next if span_mm <= 0
      count=cnc_adaptive_repeat_count(kind,nominal_count,nominal_inset,span_mm.mm)
      pitch=span_mm/(count+1).to_f
      repeat_stats << {'kind'=>kind,'count'=>count,'pitch_mm'=>pitch.round(3),'inset_mm'=>actual_inset.round(3)}
    end
    front.set_attribute(PART_DICT,'cnc_adaptive_pitch',true) unless repeat_stats.empty?
    front.set_attribute(PART_DICT,'cnc_pattern_repeat_json',JSON.generate(repeat_stats)) unless repeat_stats.empty?
    front.set_attribute(PART_DICT,'cnc_panel_border_mm',model.dig('panel_pocket','border_mm').to_f.round(2)) if model['panel_pocket'].is_a?(Hash)
    front.set_attribute(PART_DICT,'cnc_panel_depth_mm',model.dig('panel_pocket','depth_mm').to_f.round(2)) if model['panel_pocket'].is_a?(Hash)
    true
  end

  def cnc_front_payload(inst)
    current_pid = inst && inst.valid? ? persistent_id(inst) : nil
    cabinets=model_cabinet_instances.select{|c| c && c.valid?}
    rows=[]
    cabinet_rows=[]
    cabinets.each_with_index do |cab,ci|
      d=cab.definition
      pid=persistent_id(cab)
      cname=d.get_attribute(DICT,'name',d.name).to_s
      ccode=d.get_attribute(DICT,'code','').to_s
      fronts=cnc_front_entities(cab)
      cabinet_rows << {'pid'=>pid,'name'=>cname,'code'=>ccode,'front_count'=>fronts.length,'current'=>(pid==current_pid)}
      fronts.each_with_index do |f,i|
        bb=cnc_front_local_bounds(f); dims=[bb.width.to_mm,bb.depth.to_mm,bb.height.to_mm].sort
        raw_code=f.get_attribute(PART_DICT,'code','').to_s
        display_code=raw_code.empty? ? "FRONT-#{i+1}" : raw_code
        rows << {
          'id'=>(persistent_id(f) rescue nil),'key'=>cnc_front_key(f,i),'front_index'=>i,'code'=>display_code,
          'raw_code'=>raw_code,'name'=>f.get_attribute(PART_DICT,'name',"Dera #{i+1}").to_s,'dims'=>dims.map{|x|x.round(1)},
          'model_code'=>f.get_attribute(PART_DICT,'cnc_model_code','').to_s,'cabinet_pid'=>pid,'cabinet_name'=>cname,
          'cabinet_code'=>ccode,'cabinet_position'=>ci+1,'current_cabinet'=>(pid==current_pid)
        }
      end
    end
    focus = cabinets.find{|c| persistent_id(c)==current_pid} || inst
    {
      'pid'=>current_pid,
      'cabinet_name'=>(focus && focus.valid? ? focus.definition.get_attribute(DICT,'name',focus.definition.name).to_s : 'Projekti'),
      'cabinet_code'=>(focus && focus.valid? ? focus.definition.get_attribute(DICT,'code','').to_s : ''),
      'cabinets'=>cabinet_rows,
      'project_cabinet_count'=>cabinet_rows.length,
      'project_front_count'=>rows.length,
      'fronts'=>rows,
      'adaptive_pitch'=>true,
      'pitch_reference_width_mm'=>CNC_PATTERN_REFERENCE_WIDTH_MM,
      'pitch_reference_height_mm'=>CNC_PATTERN_REFERENCE_HEIGHT_MM,
      'models'=>CNC_FRONT_MODELS.map { |m| cnc_model_payload(m) }
    }
  end

  def cnc_resolve_request_targets(req, make_unique=false)
    targets=Array(req['targets'])
    resolved=[]
    if !targets.empty?
      targets.group_by{|t| t['cabinet_pid'].to_i}.each do |pid,list|
        inst=find_instance(pid)
        next unless inst && inst.valid?
        if make_unique && inst.respond_to?(:make_unique) && inst.definition.instances.length > 1
          inst.make_unique
        end
        fronts=cnc_front_entities(inst)
        list.each do |t|
          key=t['key'].to_s
          raw=t['raw_code'].to_s
          idx=t['front_index'].to_i
          found=nil
          if idx>=0 && idx<fronts.length
            candidate=fronts[idx]
            candidate_code=candidate.get_attribute(PART_DICT,'code','').to_s rescue ''
            found=candidate if raw.empty? || candidate_code==raw
          end
          found ||= fronts.find{|f| !raw.empty? && f.get_attribute(PART_DICT,'code','').to_s==raw} unless raw.empty?
          found ||= fronts.each_with_index.find{|f,i| cnc_front_key(f,i)==key}&.first unless key.empty?
          resolved << [inst,found] if found && found.valid?
        end
      end
    else
      inst=find_instance(req['pid']) || selected_cabinet_instance
      return [] unless inst && inst.valid?
      inst.make_unique if make_unique && inst.respond_to?(:make_unique) && inst.definition.instances.length > 1
      fronts=cnc_front_entities(inst)
      selected=Array(req['front_codes']).map(&:to_s)
      fronts=fronts.each_with_index.select{|f,i| selected.include?(cnc_front_key(f,i)) || selected.include?(f.get_attribute(PART_DICT,'code','').to_s)}.map(&:first) unless selected.empty?
      fronts.each{|f| resolved << [inst,f]}
    end
    resolved.uniq{|pair| [persistent_id(pair[0]), (persistent_id(pair[1]) rescue pair[1].object_id)]}
  end

  def apply_cnc_front_model(req)
    model=cnc_front_model(req['model_code'])
    raise 'Modeli CNC nuk u gjet.' unless model
    skp=Sketchup.active_model
    skp.start_operation("AJ CNC Front #{model['code']} — Project Batch",true)
    targets=cnc_resolve_request_targets(req,true)
    raise 'Nuk u gjet asnjë derë/front për aplikim.' if targets.empty?
    targets.each{|inst,front| cnc_apply_model_to_front!(inst,front,model)}
    targets.map(&:first).uniq.each{|inst| inst.definition.set_attribute(DICT,'cnc_front_last_model',model['code'])}
    skp.commit_operation
    skp.active_view.invalidate
    focus=find_instance(req['pid']) || targets.first&.first
    {'ok'=>true,'note'=>"Modeli #{model['code']} — #{model['name']} u aplikua në #{targets.length} derë/front nga #{targets.map(&:first).uniq.length} korpuse.",'data'=>cnc_front_payload(focus)}
  rescue => e
    Sketchup.active_model.abort_operation rescue nil
    {'ok'=>false,'note'=>"CNC Front nuk u aplikua: #{e.message}"}
  end

  def remove_cnc_front_model(req)
    skp=Sketchup.active_model
    skp.start_operation('AJ CNC Front Remove — Project Batch',true)
    targets=cnc_resolve_request_targets(req,true)
    raise 'Nuk u gjet asnjë derë/front për heqje.' if targets.empty?
    targets.each{|_inst,front| cnc_remove_existing!(front)}
    skp.commit_operation
    skp.active_view.invalidate
    focus=find_instance(req['pid']) || targets.first&.first
    {'ok'=>true,'note'=>"Modeli CNC u hoq nga #{targets.length} derë/front.",'data'=>cnc_front_payload(focus)}
  rescue => e
    Sketchup.active_model.abort_operation rescue nil
    {'ok'=>false,'note'=>"Heqja e modelit CNC dështoi: #{e.message}"}
  end

  def show_cnc_front_editor(inst)
    return unless inst && inst.valid?
    @cnc_front_pid=persistent_id(inst)
    if @cnc_front_dialog && @cnc_front_dialog.visible?
      @cnc_front_dialog.bring_to_front
      @cnc_front_dialog.execute_script("loadCncData(#{JSON.generate(cnc_front_payload(inst))})")
      return
    end
    dlg=UI::HtmlDialog.new(
      dialog_title:'ARMENDI CNC FRONT GENERATOR PRO',preferences_key:'AJCabinetCNCFront_v5617',
      scrollable:true,resizable:true,width:1050,height:760,min_width:760,min_height:560,
      style:UI::HtmlDialog::STYLE_DIALOG
    )
    dlg.set_file(CNC_FRONT_UI_FILE)
    @cnc_front_dialog=dlg
    dlg.set_on_closed{@cnc_front_dialog=nil}
    dlg.add_action_callback('bootCncFront'){|_c,_| i=find_instance(@cnc_front_pid); dlg.execute_script("loadCncData(#{JSON.generate(cnc_front_payload(i))})") if i}
    dlg.add_action_callback('applyCncFront') do |_c,raw|
      req=JSON.parse(raw); req['pid']=@cnc_front_pid
      res=apply_cnc_front_model(req)
      dlg.execute_script("cncActionResult(#{JSON.generate(res)})")
    end
    dlg.add_action_callback('removeCncFront') do |_c,raw|
      req=JSON.parse(raw); req['pid']=@cnc_front_pid
      res=remove_cnc_front_model(req)
      dlg.execute_script("cncActionResult(#{JSON.generate(res)})")
    end
    dlg.show
    # HtmlDialog callback bridge can appear a little after DOM load on some SketchUp builds.
    # Push payload from Ruby as well, twice, so the catalog/front list never stays blank.
    UI.start_timer(0.12,false) do
      i=find_instance(@cnc_front_pid) || inst
      dlg.execute_script("loadCncData(#{JSON.generate(cnc_front_payload(i))})") if i && dlg.visible?
    end
    UI.start_timer(0.45,false) do
      i=find_instance(@cnc_front_pid) || inst
      dlg.execute_script("loadCncData(#{JSON.generate(cnc_front_payload(i))})") if i && dlg.visible?
    end
  rescue => e
    UI.messagebox("CNC Front Generator nuk u hap.\n\n#{e.message}")
  end

  # ---------------------------------------------------------------------------
  # FRONT EDITOR / GENERATOR PRO v5.6.40
  # ---------------------------------------------------------------------------
  def front_editor_payload(inst)
    raise 'Zgjidh një korpus AJ Cabinet.' unless inst && inst.valid?
    overrides=part_overrides_for(inst.definition)
    rows=dynamic_parts_for(inst).select{|r| r['role'].to_s=='Front' && !r['code'].to_s.empty?}
    fronts=rows.map do |r|
      code=r['code'].to_s
      entity=part_group_by_code(inst.definition,code)
      bb=entity && entity.valid? ? entity.bounds : nil
      ov=overrides[code].is_a?(Hash) ? overrides[code] : {}
      actual_w=bb ? bb.width.to_mm.abs : (r['front_width_mm'].to_f>0 ? r['front_width_mm'].to_f : [r['length'].to_f,r['width'].to_f].min)
      actual_h=bb ? bb.height.to_mm.abs : (r['front_height_mm'].to_f>0 ? r['front_height_mm'].to_f : [r['length'].to_f,r['width'].to_f].max)
      {
        'code'=>code,'name'=>r['name'].to_s,'role'=>r['role'].to_s,
        'width_mm'=>(ov['front_width_mm'].to_f>0 ? ov['front_width_mm'].to_f : actual_w).round(2),
        'height_mm'=>(ov['front_height_mm'].to_f>0 ? ov['front_height_mm'].to_f : actual_h).round(2),
        'thickness_mm'=>r['thickness'].to_f.round(2),
        'inset_mm'=>[ov['front_inset_mm'].to_f,0.0].max.round(2),
        'anchor_x'=>(%w[left center right].include?(ov['front_anchor_x'].to_s) ? ov['front_anchor_x'].to_s : 'center'),
        'anchor_z'=>(%w[bottom center top].include?(ov['front_anchor_z'].to_s) ? ov['front_anchor_z'].to_s : 'center'),
        'corners'=>normalize_front_corner_config(ov['front_corners']),
        'material'=>r['material'].to_s,'decor'=>r['decor'].to_s
      }
    end
    {
      'pid'=>persistent_id(inst),'cabinet'=>inst.definition.get_attribute(DICT,'name',inst.definition.name).to_s,
      'source'=>inst.definition.get_attribute(DICT,'source','catalog').to_s,
      'fronts'=>fronts,'version'=>EXTENSION_VERSION
    }
  end

  def refresh_front_editor(inst=nil)
    return unless @front_editor_dialog && @front_editor_dialog.visible?
    inst ||= find_instance(@front_editor_pid) || selected_cabinet_instance
    return unless inst && inst.valid?
    @front_editor_pid=persistent_id(inst)
    @front_editor_dialog.execute_script("window.FrontEditor.boot(#{JSON.generate(front_editor_payload(inst))})")
  rescue => e
    @front_editor_dialog.execute_script("window.FrontEditor.fail(#{JSON.generate(e.message)})") rescue nil
  end

  def show_front_editor(inst)
    return unless inst && inst.valid?
    @front_editor_pid=persistent_id(inst)
    if @front_editor_dialog && @front_editor_dialog.visible?
      @front_editor_dialog.bring_to_front
      refresh_front_editor(inst)
      return
    end
    dlg=UI::HtmlDialog.new(
      dialog_title:'AJ Cabinet — Front Editor / Generator PRO',
      preferences_key:'AJCabinetFrontEditorGeneratorPRO_v5640',
      scrollable:true,resizable:true,width:980,height:760,min_width:760,min_height:560,
      style:UI::HtmlDialog::STYLE_DIALOG
    )
    dlg.set_file(FRONT_EDITOR_UI_FILE)
    @front_editor_dialog=dlg
    dlg.set_on_closed{@front_editor_dialog=nil}
    dlg.add_action_callback('bootFrontEditor'){|_c,_| refresh_front_editor(find_instance(@front_editor_pid) || inst)}
    dlg.add_action_callback('selectFrontInModel') do |_c,code|
      i=find_instance(@front_editor_pid) || selected_cabinet_instance
      select_part_in_model(persistent_id(i),code.to_s) if i
    end
    dlg.add_action_callback('applyFrontEditor') do |_c,raw|
      req=JSON.parse(raw); req['pid']=@front_editor_pid
      new_inst=apply_front_editor(req)
      @front_editor_pid=persistent_id(new_inst) if new_inst
      refresh_front_editor(new_inst)
      refresh_quick_editor(new_inst) if new_inst
    end
    dlg.add_action_callback('applyFrontStyleAll') do |_c,raw|
      req=JSON.parse(raw); req['pid']=@front_editor_pid
      new_inst=apply_front_style_all(req)
      @front_editor_pid=persistent_id(new_inst) if new_inst
      refresh_front_editor(new_inst)
      refresh_quick_editor(new_inst) if new_inst
    end
    dlg.add_action_callback('resetFrontEditor') do |_c,code|
      i=find_instance(@front_editor_pid) || selected_cabinet_instance
      new_inst=reset_front_editor(i,code.to_s)
      @front_editor_pid=persistent_id(new_inst) if new_inst
      refresh_front_editor(new_inst)
      refresh_quick_editor(new_inst) if new_inst
    end
    dlg.show
    UI.start_timer(0.12,false){refresh_front_editor(inst)}
  rescue => e
    UI.messagebox("Front Editor / Generator PRO nuk u hap.\n\n#{e.message}")
  end

  def front_editor_override_from_request(req, existing={})
    ov=existing.is_a?(Hash) ? existing.dup : {}
    fw=req['front_width_mm'].to_f; fh=req['front_height_mm'].to_f
    raise 'Gjerësia e frontit duhet të jetë mbi 0 mm.' if fw<=0
    raise 'Lartësia e frontit duhet të jetë mbi 0 mm.' if fh<=0
    ov['front_width_mm']=fw.round(3); ov['front_height_mm']=fh.round(3)
    ov['front_inset_mm']=[[req['front_inset_mm'].to_f,0.0].max,100.0].min.round(3)
    ov['front_anchor_x']=%w[left center right].include?(req['front_anchor_x'].to_s) ? req['front_anchor_x'].to_s : 'center'
    ov['front_anchor_z']=%w[bottom center top].include?(req['front_anchor_z'].to_s) ? req['front_anchor_z'].to_s : 'center'
    ov['front_corners']=normalize_front_corner_config(req['front_corners'])
    ov['front_editor_version']='5.6.40'
    ov['geometry_override']=true
    # Keep manufacturing dimensions synchronized with the visual front.
    cut=[fw,fh].sort.reverse
    ov['length']=cut[0].round(3); ov['width']=cut[1].round(3)
    ov
  end

  def apply_front_editor(req)
    inst=find_instance(req['pid']) || selected_cabinet_instance
    raise 'Korpusi nuk u gjet.' unless inst
    code=req['code'].to_s
    row=dynamic_parts_for(inst).find{|r| r['code'].to_s==code && r['role'].to_s=='Front'}
    raise 'Fronti nuk u gjet.' unless row
    overrides=part_overrides_for(inst.definition)
    overrides[code]=front_editor_override_from_request(req,overrides[code]||{})
    new_inst=rebuild_with_part_overrides(inst,overrides,'AJ Cabinet - Front Editor / Generator PRO')
    reapply_role_texture_materials(new_inst) if new_inst
    new_inst
  end

  def apply_front_style_all(req)
    inst=find_instance(req['pid']) || selected_cabinet_instance
    raise 'Korpusi nuk u gjet.' unless inst
    corners=normalize_front_corner_config(req['front_corners'])
    inset=[[req['front_inset_mm'].to_f,0.0].max,100.0].min.round(3)
    overrides=part_overrides_for(inst.definition)
    codes=dynamic_parts_for(inst).select{|r|r['role'].to_s=='Front'}.map{|r|r['code'].to_s}.reject(&:empty?)
    raise 'Ky korpus nuk ka fronte të editueshme.' if codes.empty?
    codes.each do |code|
      ov=(overrides[code]||{}).dup
      ov['front_inset_mm']=inset
      ov['front_corners']=corners
      ov['front_editor_version']='5.6.40'
      ov['geometry_override']=true
      overrides[code]=ov
    end
    new_inst=rebuild_with_part_overrides(inst,overrides,'AJ Cabinet - Apliko stilin në të gjitha frontet')
    reapply_role_texture_materials(new_inst) if new_inst
    new_inst
  end

  def reset_front_editor(inst, code)
    raise 'Korpusi nuk u gjet.' unless inst && inst.valid?
    overrides=part_overrides_for(inst.definition)
    ov=(overrides[code]||{}).dup
    %w[front_width_mm front_height_mm front_inset_mm front_anchor_x front_anchor_z front_corners front_editor_version].each{|k|ov.delete(k)}
    # Only clear manufacturing width/length if they were created by this front editor.
    if (overrides[code]||{})['front_editor_version'].to_s!=''
      ov.delete('length'); ov.delete('width')
      ov.delete('geometry_override') unless ov['thickness'].to_f>0
    end
    if ov.empty? then overrides.delete(code) else overrides[code]=ov end
    new_inst=rebuild_with_part_overrides(inst,overrides,'AJ Cabinet - Rikthe frontin origjinal')
    reapply_role_texture_materials(new_inst) if new_inst
    new_inst
  end

  # ---------------------------------------------------------------------------
  # v5.6.74 — EDITO SIRTARËT GOLA
  # ---------------------------------------------------------------------------
  def gola_drawer_editor_payload(inst)
    raise 'Zgjidh një korpus GOLA.' unless inst && inst.valid?
    d = inst.definition
    source = d.get_attribute(DICT,'source','').to_s
    raise 'Ky editor përdoret vetëm për korpuset GOLA.' unless source == 'gola'
    orientation = d.get_attribute(DICT,'gola_orientation','Horizontal').to_s
    raise 'Editori i sirtarëve GOLA kërkon GOLA horizontale.' unless orientation.downcase.start_with?('horizontal')

    fronts = part_groups_by_role(d,'Front').select { |g| g && g.valid? }.sort_by { |g| -g.bounds.center.z.to_f }
    raise 'Korpusi nuk ka fronte për editim.' if fronts.empty?
    saved = drawer_gola_config_from_overrides({'drawer_gola_editor_json'=>d.get_attribute(DICT,'drawer_gola_editor_json','')})
    saved_rows = saved['rows'].to_a.each_with_object({}) { |r,h| h[r['code'].to_s]=r if r.is_a?(Hash) }
    cabinet_text = [d.get_attribute(DICT,'code',''),d.get_attribute(DICT,'name',''),d.name].join(' ').upcase
    template_drawers = !!(cabinet_text =~ /(?:\d+DR|DRAWER|SIRTAR)/)
    rows = fronts.each_with_index.map do |g,i|
      code = g.get_attribute(PART_DICT,'code','').to_s
      sr = saved_rows[code].is_a?(Hash) ? saved_rows[code] : {}
      ft = sr['type'].to_s.downcase
      ft = g.get_attribute(PART_DICT,'front_function','').to_s.downcase if ft.empty?
      name = g.get_attribute(PART_DICT,'name',code).to_s
      ft = ((template_drawers || name.downcase =~ /(sirtar|drawer)/) ? 'drawer' : 'door') unless %w[drawer door].include?(ft)
      {
        'code'=>code, 'name'=>name, 'index'=>i+1,
        'height_mm'=>(sr['height_mm'].to_f > 0 ? sr['height_mm'].to_f : g.bounds.height.to_mm.round(3)),
        'type'=>ft,
        'gola_above'=>(sr.key?('gola_above') ? bool_value(sr['gola_above'],true) : true),
        'auto_height'=>bool_value(sr['auto_height'],false),
        'current_bottom_mm'=>g.bounds.min.z.to_mm.round(3),
        'current_top_mm'=>g.bounds.max.z.to_mm.round(3)
      }
    end
    hw = hardware_config_for(d)
    box = saved['drawer_box'].is_a?(Hash) ? saved['drawer_box'] : {}
    preset_code = box['preset_code'].to_s
    preset_code = hw.dig('drawer','preset_code').to_s if preset_code.empty?
    box = {
      'preset_code'=>preset_code,
      'box_mode'=>(box['box_mode'].to_s.empty? ? 'auto' : box['box_mode'].to_s),
      'drawer_side_height_mm'=>(box['drawer_side_height_mm'].to_f > 0 ? box['drawer_side_height_mm'].to_f : 120.0),
      'side_thickness_mm'=>(box['side_thickness_mm'].to_f > 0 ? box['side_thickness_mm'].to_f : 16.0),
      'bottom_thickness_mm'=>(box['bottom_thickness_mm'].to_f > 0 ? box['bottom_thickness_mm'].to_f : 16.0),
      'nominal_depth_mm'=>box['nominal_depth_mm'].to_f,
      'width_deduction_mm'=>(box['width_deduction_mm'].to_f > 0 ? box['width_deduction_mm'].to_f : 42.0),
      'depth_deduction_mm'=>(box['depth_deduction_mm'].to_f > 0 ? box['depth_deduction_mm'].to_f : 20.0),
      'front_inset_mm'=>(box['front_inset_mm'].to_f > 0 ? box['front_inset_mm'].to_f : 35.0),
      'bottom_offset_from_front_mm'=>(box['bottom_offset_from_front_mm'].to_f > 0 ? box['bottom_offset_from_front_mm'].to_f : 22.0)
    }
    {
      'pid'=>persistent_id(inst),'code'=>d.get_attribute(DICT,'code','').to_s,
      'name'=>d.get_attribute(DICT,'name',d.name).to_s,
      'width'=>d.get_attribute(DICT,'width_mm',0).to_f,'height'=>d.get_attribute(DICT,'height_mm',0).to_f,'depth'=>d.get_attribute(DICT,'depth_mm',0).to_f,
      'rows'=>rows,
      'settings'=>{
        'enabled'=>(saved.empty? ? true : bool_value(saved['enabled'],true)),
        'upper_visible_gap_mm'=>(saved['upper_visible_gap_mm'].to_f > 0 ? saved['upper_visible_gap_mm'].to_f : 30.0),
        'central_visible_gap_mm'=>(saved['central_visible_gap_mm'].to_f > 0 ? saved['central_visible_gap_mm'].to_f : 30.0),
        'front_gap_mm'=>(saved['front_gap_mm'].to_f > 0 ? saved['front_gap_mm'].to_f : 3.0),
        'top_reveal_mm'=>(saved.key?('top_reveal_mm') ? saved['top_reveal_mm'].to_f : 2.0),
        'bottom_reveal_mm'=>(saved.key?('bottom_reveal_mm') ? saved['bottom_reveal_mm'].to_f : 2.0)
      },
      'drawer_box'=>box,
      'drawer_catalog'=>aux_data['drawers'].to_a.select { |r| r['active'].to_i != 0 }.map do |r|
        r.merge('metal_system'=>drawer_box_metal_system?(r['preset_code'],r))
      end
    }
  end

  def show_gola_drawer_editor(inst)
    return unless inst && inst.valid?
    begin
      payload = gola_drawer_editor_payload(inst)
    rescue => e
      UI.messagebox(e.message)
      return
    end
    @gola_drawer_pid = persistent_id(inst)
    if @gola_drawer_dialog && @gola_drawer_dialog.visible?
      @gola_drawer_dialog.bring_to_front
      refresh_gola_drawer_editor(inst)
      return
    end
    dlg = UI::HtmlDialog.new(
      dialog_title:'AJ Cabinet — Edito sirtarët GOLA PRO',
      preferences_key:'AJCabinetGolaDrawerEditor_v573',
      scrollable:true,resizable:true,width:1040,height:800,min_width:820,min_height:650,
      style:UI::HtmlDialog::STYLE_DIALOG
    )
    dlg.set_file(DRAWER_GOLA_UI_FILE)
    @gola_drawer_dialog = dlg
    dlg.set_on_closed { @gola_drawer_dialog=nil }
    dlg.add_action_callback('bootGolaDrawer') { |_c,_| refresh_gola_drawer_editor(find_instance(@gola_drawer_pid)) }
    dlg.add_action_callback('applyGolaDrawer') do |_c,raw|
      begin
        req = JSON.parse(raw.to_s)
        req['pid'] = @gola_drawer_pid
        new_inst = apply_gola_drawer_editor(req)
        @gola_drawer_pid = persistent_id(new_inst) if new_inst
        refresh_gola_drawer_editor(new_inst)
        refresh_quick_editor(new_inst) if new_inst
        dlg.execute_script("window.GD.applied(#{JSON.generate({'ok'=>true,'message'=>'Sirtarët/frontet GOLA u aplikuan.'})})") rescue nil
      rescue => e
        dlg.execute_script("window.GD.error(#{JSON.generate(e.message)})") rescue nil
      end
    end
    dlg.add_action_callback('resetGolaDrawer') do |_c,_raw|
      begin
        inst0=find_instance(@gola_drawer_pid)
        raise 'Korpusi nuk u gjet.' unless inst0
        new_inst=rebuild_with_definition_overrides(inst0, {'drawer_gola_editor_json'=>''}, 'AJ Cabinet - Rikthe GOLA origjinale')
        @gola_drawer_pid=persistent_id(new_inst) if new_inst
        refresh_gola_drawer_editor(new_inst)
      rescue => e
        dlg.execute_script("window.GD.error(#{JSON.generate(e.message)})") rescue nil
      end
    end
    dlg.show
    UI.start_timer(0.12,false){ dlg.execute_script("window.GD.boot(#{JSON.generate(payload)})") rescue nil }
  end

  def refresh_gola_drawer_editor(inst=nil)
    return unless @gola_drawer_dialog && @gola_drawer_dialog.visible?
    inst ||= find_instance(@gola_drawer_pid)
    return unless inst && inst.valid?
    @gola_drawer_pid=persistent_id(inst)
    @gola_drawer_dialog.execute_script("window.GD.boot(#{JSON.generate(gola_drawer_editor_payload(inst))})")
  rescue => e
    @gola_drawer_dialog.execute_script("window.GD.error(#{JSON.generate(e.message)})") rescue nil
  end

  def apply_gola_drawer_editor(req)
    inst=find_instance(req['pid']) || selected_cabinet_instance
    raise 'Korpusi nuk u gjet.' unless inst && inst.valid?
    d=inst.definition
    raise 'Editori punon vetëm me korpuse GOLA.' unless d.get_attribute(DICT,'source','').to_s=='gola'
    code=d.get_attribute(DICT,'code','').to_s
    payload=load_template(code,'gola')
    dims=[d.get_attribute(DICT,'width_mm',0).to_f,d.get_attribute(DICT,'height_mm',0).to_f,d.get_attribute(DICT,'depth_mm',0).to_f]
    config=req['config'].is_a?(Hash) ? req['config'] : {}
    config['enabled']=true
    current_codes=part_groups_by_role(d,'Front').select { |g| g && g.valid? }.sort_by { |g| -g.bounds.center.z.to_f }.map { |g| g.get_attribute(PART_DICT,'code','').to_s }.reject(&:empty?)
    rows=config['rows'].to_a.select { |r| r.is_a?(Hash) && current_codes.include?(r['code'].to_s) }.map do |r|
      type=%w[drawer door].include?(r['type'].to_s.downcase) ? r['type'].to_s.downcase : 'drawer'
      h=r['height_mm'].to_f
      raise "Lartësia e frontit #{r['code']} duhet të jetë mbi 10 mm." if h > 0 && h < 10.0
      {'code'=>r['code'].to_s,'type'=>type,'height_mm'=>h,'gola_above'=>bool_value(r['gola_above'],true),'auto_height'=>bool_value(r['auto_height'],false)}
    end
    raise 'Nuk u gjet asnjë front i vlefshëm.' if rows.empty?
    # Preserve top-to-bottom order from the real cabinet, regardless of HTML sorting.
    order=current_codes.each_with_index.to_h
    rows.sort_by! { |r| order.fetch(r['code'],9999) }
    config['rows']=rows
    config['upper_visible_gap_mm']=[config['upper_visible_gap_mm'].to_f,1.0].max
    config['central_visible_gap_mm']=[config['central_visible_gap_mm'].to_f,1.0].max
    config['front_gap_mm']=[config['front_gap_mm'].to_f,1.0].max
    config['top_reveal_mm']=[config['top_reveal_mm'].to_f,0.0].max
    config['bottom_reveal_mm']=[config['bottom_reveal_mm'].to_f,0.0].max
    config['drawer_box']=config['drawer_box'].is_a?(Hash) ? config['drawer_box'] : {}

    test_overrides=preserved_definition_overrides(d).merge('drawer_gola_editor'=>config,'drawer_gola_editor_json'=>JSON.generate(config))
    plan=drawer_gola_layout_bundle(payload,dims,test_overrides)
    raise 'Konfigurimi i fronteve nuk mund të llogaritet.' unless plan
    if plan['overflow']
      raise "Frontet janë më të gjata se hapësira e korpusit. Mungojnë #{(config['bottom_reveal_mm'].to_f-plan['remaining_bottom_mm'].to_f).abs.round(1)} mm. Përdor AUTO te dera e poshtme ose zvogëlo lartësitë."
    end
    # Store the normalized/calculated AUTO height so reopening the editor shows exactly
    # the manufacturing geometry that was generated.
    normalized_by_code=plan['rows'].each_with_object({}){|r,h|h[r['code'].to_s]=r}
    config['rows'].each do |r|
      nr=normalized_by_code[r['code'].to_s]
      r['height_mm']=nr['height_mm'].to_f.round(3) if nr
    end

    hw=hardware_config_for(d)
    preset_code=config.dig('drawer_box','preset_code').to_s
    drawer_qty=config['rows'].count{|r|r['type'].to_s=='drawer'}
    if drawer_qty>0 && !preset_code.empty?
      hw['drawer']={'preset_code'=>preset_code,'target_code'=>'','quantity'=>drawer_qty,
        'box_mode'=>config.dig('drawer_box','box_mode').to_s,
        'bottom_thickness_mm'=>config.dig('drawer_box','bottom_thickness_mm').to_f,
        'side_thickness_mm'=>config.dig('drawer_box','side_thickness_mm').to_f,
        'drawer_side_height_mm'=>config.dig('drawer_box','drawer_side_height_mm').to_f}
    elsif drawer_qty<=0
      hw['drawer']={}
    end
    rebuild_with_definition_overrides(inst, {
      'drawer_gola_editor_json'=>JSON.generate(config),
      'hardware_config_json'=>JSON.generate(hw)
    }, 'AJ Cabinet - Edito sirtarët GOLA')
  end

  # ---------------------------------------------------------------------------
  # STANDARD DRAWER EDITOR PRO — same manufacturing depth as GOLA, no GOLA profile.
  # ---------------------------------------------------------------------------
  def standard_drawer_editor_payload(inst)
    raise 'Korpusi nuk u gjet.' unless inst && inst.valid?
    d=inst.definition
    raise 'Ky editor është vetëm për korpuse STANDARD. Për GOLA përdor editorin GOLA.' if d.get_attribute(DICT,'source','catalog').to_s=='gola'
    saved=parse_json_attribute(d,'drawer_standard_editor_json',{})
    saved_rows=saved['rows'].to_a.each_with_object({}){|r,h|h[r['code'].to_s]=r if r.is_a?(Hash)}
    fronts=part_groups_by_role(d,'Front').select{|g|g&&g.valid?}.sort_by{|g|-g.bounds.center.z.to_f}
    raise 'Korpusi nuk ka fronte për editorin e sirtarëve.' if fronts.empty?
    rows=fronts.each_with_index.map do |g,i|
      code=g.get_attribute(PART_DICT,'code','').to_s
      sr=saved_rows[code].is_a?(Hash) ? saved_rows[code] : {}
      name=g.get_attribute(PART_DICT,'name',code).to_s
      ft=sr['type'].to_s.downcase
      ft=g.get_attribute(PART_DICT,'front_function','').to_s.downcase if ft.empty?
      ft=(name.downcase =~ /(sirtar|drawer)/ ? 'drawer' : 'door') unless %w[drawer door].include?(ft)
      {'code'=>code,'name'=>name,'index'=>i+1,'height_mm'=>(sr['height_mm'].to_f>0 ? sr['height_mm'].to_f : g.bounds.height.to_mm.round(3)),
       'type'=>ft,'auto_height'=>bool_value(sr['auto_height'],false)}
    end
    if saved['rows'].is_a?(Array) && !saved['rows'].empty?
      # Geometry already contains these codes after rebuild; preserve saved naming/order.
      order=fronts.each_with_index.to_h{|g,i|[g.get_attribute(PART_DICT,'code','').to_s,i]}
      rows.sort_by!{|r|order.fetch(r['code'],999)}
    end
    hw=hardware_config_for(d)
    box=saved['drawer_box'].is_a?(Hash) ? saved['drawer_box'] : {}
    preset_code=box['preset_code'].to_s
    preset_code=hw.dig('drawer','preset_code').to_s if preset_code.empty?
    box={
      'preset_code'=>preset_code,'box_mode'=>(box['box_mode'].to_s.empty? ? 'auto' : box['box_mode'].to_s),
      'drawer_side_height_mm'=>(box['drawer_side_height_mm'].to_f>0 ? box['drawer_side_height_mm'].to_f : 120.0),
      'side_thickness_mm'=>(box['side_thickness_mm'].to_f>0 ? box['side_thickness_mm'].to_f : 16.0),
      'bottom_thickness_mm'=>(box['bottom_thickness_mm'].to_f>0 ? box['bottom_thickness_mm'].to_f : 16.0),
      'nominal_depth_mm'=>box['nominal_depth_mm'].to_f,
      'width_deduction_mm'=>(box['width_deduction_mm'].to_f>0 ? box['width_deduction_mm'].to_f : 42.0),
      'depth_deduction_mm'=>(box['depth_deduction_mm'].to_f>0 ? box['depth_deduction_mm'].to_f : 20.0),
      'front_inset_mm'=>(box['front_inset_mm'].to_f>0 ? box['front_inset_mm'].to_f : 35.0),
      'bottom_offset_from_front_mm'=>(box['bottom_offset_from_front_mm'].to_f>0 ? box['bottom_offset_from_front_mm'].to_f : 22.0)
    }
    {
      'pid'=>persistent_id(inst),'code'=>d.get_attribute(DICT,'code','').to_s,'name'=>d.get_attribute(DICT,'name',d.name).to_s,
      'width'=>d.get_attribute(DICT,'width_mm',0).to_f,'height'=>d.get_attribute(DICT,'height_mm',0).to_f,'depth'=>d.get_attribute(DICT,'depth_mm',0).to_f,
      'rows'=>rows,'settings'=>{
        'enabled'=>(saved.empty? ? true : bool_value(saved['enabled'],true)),
        'front_gap_mm'=>(saved['front_gap_mm'].to_f>0 ? saved['front_gap_mm'].to_f : 3.0),
        'top_reveal_mm'=>(saved.key?('top_reveal_mm') ? saved['top_reveal_mm'].to_f : 2.0),
        'bottom_reveal_mm'=>(saved.key?('bottom_reveal_mm') ? saved['bottom_reveal_mm'].to_f : 5.0)
      },'drawer_box'=>box,
      'drawer_catalog'=>aux_data['drawers'].to_a.select{|r|r['active'].to_i!=0}.map{|r|r.merge('metal_system'=>drawer_box_metal_system?(r['preset_code'],r))}
    }
  end

  def show_standard_drawer_editor(inst)
    return unless inst && inst.valid?
    begin; payload=standard_drawer_editor_payload(inst); rescue=>e;UI.messagebox(e.message);return;end
    @standard_drawer_pid=persistent_id(inst)
    if @standard_drawer_dialog && @standard_drawer_dialog.visible?
      @standard_drawer_dialog.bring_to_front;refresh_standard_drawer_editor(inst);return
    end
    dlg=UI::HtmlDialog.new(dialog_title:'AJ Cabinet — Edito sirtarët STANDARD PRO',preferences_key:'AJCabinetStandardDrawerEditor_v56106',scrollable:true,resizable:true,width:1080,height:820,min_width:840,min_height:650,style:UI::HtmlDialog::STYLE_DIALOG)
    dlg.set_file(DRAWER_STANDARD_UI_FILE);@standard_drawer_dialog=dlg
    dlg.set_on_closed{@standard_drawer_dialog=nil}
    dlg.add_action_callback('bootStandardDrawer'){|_c,_|refresh_standard_drawer_editor(find_instance(@standard_drawer_pid))}
    dlg.add_action_callback('applyStandardDrawer') do |_c,raw|
      begin
        req=JSON.parse(raw.to_s);req['pid']=@standard_drawer_pid;ni=apply_standard_drawer_editor(req);@standard_drawer_pid=persistent_id(ni) if ni
        refresh_standard_drawer_editor(ni);refresh_quick_editor(ni) if ni
        dlg.execute_script("window.SD.applied(#{JSON.generate({'ok'=>true,'message'=>'Sirtarët/frontet STANDARD u aplikuan.'})})") rescue nil
      rescue=>e;dlg.execute_script("window.SD.error(#{JSON.generate(e.message)})") rescue nil;end
    end
    dlg.add_action_callback('resetStandardDrawer') do |_c,_raw|
      begin
        i=find_instance(@standard_drawer_pid);raise 'Korpusi nuk u gjet.' unless i
        ni=rebuild_with_definition_overrides(i,{'drawer_standard_editor_json'=>''},'AJ Cabinet - Rikthe frontet STANDARD origjinale');@standard_drawer_pid=persistent_id(ni) if ni;refresh_standard_drawer_editor(ni)
      rescue=>e;dlg.execute_script("window.SD.error(#{JSON.generate(e.message)})") rescue nil;end
    end
    dlg.show;UI.start_timer(0.12,false){dlg.execute_script("window.SD.boot(#{JSON.generate(payload)})") rescue nil}
  end

  def refresh_standard_drawer_editor(inst=nil)
    return unless @standard_drawer_dialog && @standard_drawer_dialog.visible?
    inst ||= find_instance(@standard_drawer_pid);return unless inst&&inst.valid?
    @standard_drawer_pid=persistent_id(inst);@standard_drawer_dialog.execute_script("window.SD.boot(#{JSON.generate(standard_drawer_editor_payload(inst))})")
  rescue=>e;@standard_drawer_dialog.execute_script("window.SD.error(#{JSON.generate(e.message)})") rescue nil;end

  def apply_standard_drawer_editor(req)
    inst=find_instance(req['pid']) || selected_cabinet_instance;raise 'Korpusi nuk u gjet.' unless inst&&inst.valid?
    d=inst.definition;raise 'Editori STANDARD nuk aplikohet te korpuset GOLA.' if d.get_attribute(DICT,'source','catalog').to_s=='gola'
    config=req['config'].is_a?(Hash) ? req['config'] : {};config['enabled']=true
    rows=config['rows'].to_a.select{|r|r.is_a?(Hash)}.first(12).map.with_index do |r,i|
      type=%w[drawer door].include?(r['type'].to_s.downcase) ? r['type'].to_s.downcase : 'drawer'
      h=r['height_mm'].to_f;raise "Lartësia e rreshtit #{i+1} duhet të jetë mbi 10 mm." if h>0&&h<10
      code=r['code'].to_s.strip;code="AJSTD-FRONT-%02d"%(i+1) if code.empty?
      {'code'=>code,'name'=>(r['name'].to_s.strip.empty? ? (type=='drawer' ? "Sirtar #{i+1}" : "Derë #{i+1}") : r['name'].to_s.strip),'type'=>type,'height_mm'=>h,'auto_height'=>bool_value(r['auto_height'],false)}
    end
    raise 'Shto së paku një front/sirtar.' if rows.empty?
    # Keep one AUTO row at most; by convention prefer the lowest selected row.
    autos=rows.each_index.select{|i|rows[i]['auto_height']};if autos.length>1;keep=autos.max;rows.each_with_index{|r,i|r['auto_height']=(i==keep)};end
    config['rows']=rows;config['front_gap_mm']=[config['front_gap_mm'].to_f,1.0].max;config['top_reveal_mm']=[config['top_reveal_mm'].to_f,0.0].max;config['bottom_reveal_mm']=[config['bottom_reveal_mm'].to_f,0.0].max;config['drawer_box']=config['drawer_box'].is_a?(Hash) ? config['drawer_box'] : {}
    dims=[d.get_attribute(DICT,'width_mm',0).to_f,d.get_attribute(DICT,'height_mm',0).to_f,d.get_attribute(DICT,'depth_mm',0).to_f]
    test=preserved_definition_overrides(d).merge('drawer_standard_editor'=>config,'drawer_standard_editor_json'=>JSON.generate(config));plan=drawer_standard_layout_bundle(dims,test);raise 'Konfigurimi nuk mund të llogaritet.' unless plan
    if plan['overflow'];raise "Frontet tejkalojnë korpusin me #{(config['bottom_reveal_mm'].to_f-plan['remaining_bottom_mm'].to_f).abs.round(1)} mm. Aktivizo AUTO te rreshti i fundit ose zvogëlo lartësitë.";end
    by=plan['rows'].each_with_object({}){|r,h|h[r['code']]=r};config['rows'].each{|r|r['height_mm']=by[r['code']]['height_mm'].to_f.round(3) if by[r['code']]}
    hw=hardware_config_for(d);preset=config.dig('drawer_box','preset_code').to_s;qty=config['rows'].count{|r|r['type']=='drawer'}
    if qty>0 && !preset.empty?
      hw['drawer']={'preset_code'=>preset,'target_code'=>'','quantity'=>qty,'box_mode'=>config.dig('drawer_box','box_mode').to_s,'bottom_thickness_mm'=>config.dig('drawer_box','bottom_thickness_mm').to_f,'side_thickness_mm'=>config.dig('drawer_box','side_thickness_mm').to_f,'drawer_side_height_mm'=>config.dig('drawer_box','drawer_side_height_mm').to_f}
    elsif qty<=0;hw['drawer']={};end
    rebuild_with_definition_overrides(inst,{'drawer_standard_editor_json'=>JSON.generate(config),'hardware_config_json'=>JSON.generate(hw)},'AJ Cabinet - Edito sirtarët STANDARD')
  end

  # ---------------------------------------------------------------------------
  # EDITORË MODULARË — një dritare për çdo funksion
  # ---------------------------------------------------------------------------
  MODULE_KINDS = %w[materials dimensions fronts edge handles legs hardware transform gola production accessories column].freeze unless const_defined?(:MODULE_KINDS)

  def show_module_editor(inst, kind)
    return unless inst && inst.valid?
    kind = kind.to_s
    kind = 'dimensions' unless MODULE_KINDS.include?(kind)
    if kind == 'materials'
      show_material_editor(inst, @material_editor_role || 'body')
      return
    elsif kind == 'fronts'
      show_front_editor(inst)
      return
    end
    @module_dialogs ||= {}
    @module_pids ||= {}
    @module_pids[kind] = persistent_id(inst)
    existing = @module_dialogs[kind]
    if existing && existing.visible?
      existing.bring_to_front
      refresh_module_editor(kind, inst)
      return
    end
    titles = {
      'materials'=>'AJ Cabinet — Edito ngjyrat / materialet',
      'dimensions'=>'AJ Cabinet — Edito dimensionet',
      'fronts'=>'AJ Cabinet — Front Editor / Generator PRO',
      'edge'=>'AJ Cabinet — Editor Kantimi PRO',
      'handles'=>'AJ Cabinet — Edito dorezat',
      'legs'=>'AJ Cabinet — Edito këmbët / cokllën / panelin',
      'hardware'=>'AJ Cabinet — Mekanizma / mentesha / sirtarë',
      'transform'=>'AJ Cabinet — Pozicionimi / rotacioni',
      'gola'=>'AJ Cabinet — Edito GOLA',
      'production'=>'AJ Cabinet — Materialet e prodhimit',
      'accessories'=>'AJ Cabinet — Banaku / backsplash / lavapjata',
      'column'=>'AJ Cabinet — Editor i Kolonës PRO'
    }
    dlg = UI::HtmlDialog.new(
      dialog_title: titles[kind] || 'AJ Cabinet — Editor modular',
      preferences_key: (kind == 'column' ? "AJCabinetColumnEditor_UNIFIED_STANDARD_GOLA_v537" : "AJCabinetModule_v560_#{kind}"),
      scrollable: true, resizable: true,
      width: (kind == 'hardware' ? 860 : (kind == 'edge' ? 900 : (kind == 'column' ? 820 : (kind == 'materials' ? 650 : 620)))),
      height: (kind == 'hardware' ? 760 : (kind == 'edge' ? 760 : (kind == 'column' ? 760 : (kind == 'materials' ? 560 : 650)))),
      min_width: 500, min_height: 420,
      style: UI::HtmlDialog::STYLE_DIALOG
    )
    dlg.set_file(MODULE_UI_FILE)
    @module_dialogs[kind] = dlg
    dlg.set_on_closed { @module_dialogs.delete(kind) if @module_dialogs }
    dlg.add_action_callback('bootModule') { |_c,_| refresh_module_editor(kind, find_instance(@module_pids[kind])) }
    dlg.add_action_callback('applyModuleUpdate') do |_c,raw|
      req = JSON.parse(raw); req['pid'] = @module_pids[kind]
      inst0 = find_instance(@module_pids[kind]); qp = quick_payload(inst0)
      req['width'] = qp['width'] unless req.key?('width')
      req['height'] = qp['height'] unless req.key?('height')
      req['depth'] = qp['depth'] unless req.key?('depth')
      update_cabinet(req)
      inst2 = selected_cabinet_instance || find_instance(@module_pids[kind])
      @module_pids[kind] = persistent_id(inst2) if inst2
      refresh_module_editor(kind, inst2)
      refresh_quick_editor(inst2)
    end
    dlg.add_action_callback('applyModuleGola') do |_c,raw|
      req = JSON.parse(raw); req['pid'] = @module_pids[kind]
      finish_code = req.delete('finish_code').to_s
      inst0 = find_instance(@module_pids[kind]); qp = quick_payload(inst0)
      req['width'] = qp['width'] unless req.key?('width')
      req['height'] = qp['height'] unless req.key?('height')
      req['depth'] = qp['depth'] unless req.key?('depth')
      update_cabinet(req)
      inst2 = selected_cabinet_instance || find_instance(@module_pids[kind])
      @module_pids[kind] = persistent_id(inst2) if inst2
      set_gola_finish({'pid'=>@module_pids[kind],'code'=>finish_code}) if inst2 && !finish_code.empty?
      refresh_module_editor(kind, inst2)
      refresh_quick_editor(inst2)
    end
    dlg.add_action_callback('applyModuleGolaFinish') do |_c,raw|
      req=JSON.parse(raw); req['pid']=@module_pids[kind]; set_gola_finish(req)
      refresh_module_editor(kind, selected_cabinet_instance || find_instance(@module_pids[kind]))
    end
    dlg.add_action_callback('applyModuleRoleClasses') do |_c,raw|
      req=JSON.parse(raw); req['pid']=@module_pids[kind]
      if bool_value(req['apply_all'], false)
        apply_role_materials_to_project(req)
      else
        apply_role_materials(req)
      end
      # Çdo ndryshim i materialeve e bën cache-in e Cut List/Nesting të pavlefshëm.
      # UI kryesore rifreskohet menjëherë që lista dhe optimizer-i të përdorin të njëjtin material real.
      execute_js('window.AJ.productionMaterialsChanged', {'message'=>'Materialet e prodhimit u ruajtën dhe u sinkronizuan në Cut List / Nesting.','project_role_materials'=>project_role_material_profile,'project_production_materials'=>project_production_material_settings}) rescue nil
      refresh_module_editor(kind, selected_cabinet_instance || find_instance(@module_pids[kind]))
    end
    dlg.add_action_callback('applyModuleMachineMaterials') do |_c,raw|
      req=JSON.parse(raw) rescue {}; inst0=find_instance(@module_pids[kind]) || selected_cabinet_instance
      raise 'Korpusi nuk u gjet.' unless inst0
      profile=normalize_role_material_profile(parse_json_attribute(inst0.definition,'role_materials_json',{}))
      mid=req['machine_id'].to_s
      %w[body front back].each do |role|
        mm=req["#{role}_machine_material"].to_s.strip; next if mm.empty?
        rp=profile[role] || {}
        save_machine_material_alias({'machine_id'=>mid,'material'=>rp['material'],'decor'=>rp['decor'],'thickness'=>rp['thickness'],'machine_material'=>mm})
      end
      refresh_module_editor(kind,inst0)
    rescue => e
      dlg.execute_script("window.AJModule.fail(#{JSON.generate(e.message)})") rescue nil
    end
    dlg.add_action_callback('applyModuleEdgeDrafts') do |_c, raw|
      req = JSON.parse(raw); req['pid'] = @module_pids[kind]
      result = apply_part_edges_map(req)
      inst2 = selected_cabinet_instance || find_instance(result['cabinet_pid']) || find_instance(@module_pids[kind])
      @module_pids[kind] = persistent_id(inst2) if inst2
      refresh_module_editor(kind, inst2)
      refresh_quick_editor(inst2)
      dlg.execute_script("window.AJModule.edgeCommitDone(#{JSON.generate(result)})") rescue nil
    end
    dlg.add_action_callback('toggleModuleCabinetOpen') do |_c, _|
      inst2 = selected_cabinet_instance || find_instance(@module_pids[kind])
      toggle_cabinet_open(inst2) if inst2
    end
    dlg.add_action_callback('moduleRotate') do |_c,deg|
      rotate_cabinet(@module_pids[kind], deg.to_f); refresh_module_editor(kind, find_instance(@module_pids[kind]))
    end
    dlg.add_action_callback('moduleMove') do |_c,raw|
      req=JSON.parse(raw); move_cabinet(@module_pids[kind],req['dx'],req['dy'],req['dz'],req['mode']); refresh_module_editor(kind,find_instance(@module_pids[kind]))
    end
    dlg.add_action_callback('moduleFloor') { |_c,_| place_on_floor(@module_pids[kind]); refresh_module_editor(kind,find_instance(@module_pids[kind])) }
    dlg.add_action_callback('moduleMirror') do |_c,axis|
      mirror_cabinet(@module_pids[kind],axis.to_s); refresh_module_editor(kind,find_instance(@module_pids[kind]))
    end
    dlg.add_action_callback('openRoleMaterialFinder') do |_c, role|
      open_material_finder_for_role(find_instance(@module_pids[kind]), role.to_s)
    end
    dlg.add_action_callback('applyModuleHardware') do |_c, raw|
      req = JSON.parse(raw); req['pid'] = @module_pids[kind]
      apply_hardware_system(req)
      inst2 = selected_cabinet_instance || find_instance(@module_pids[kind])
      @module_pids[kind] = persistent_id(inst2) if inst2
      refresh_module_editor(kind, inst2)
      refresh_quick_editor(inst2)
    end
    dlg.add_action_callback('clearModuleHardware') do |_c, raw|
      req = JSON.parse(raw); req['pid'] = @module_pids[kind]
      clear_hardware_system(req)
      inst2 = selected_cabinet_instance || find_instance(@module_pids[kind])
      @module_pids[kind] = persistent_id(inst2) if inst2
      refresh_module_editor(kind, inst2)
      refresh_quick_editor(inst2)
    end
    dlg.add_action_callback('openModuleHardwareSource') do |_c, raw|
      open_hardware_source(JSON.parse(raw))
    end
    dlg.add_action_callback('addModuleWorktop') do |_c,raw|
      req=JSON.parse(raw); req['pid']=@module_pids[kind]; add_worktop_accessory(req); refresh_module_editor(kind,selected_cabinet_instance || find_instance(@module_pids[kind]))
    end
    dlg.add_action_callback('addModuleBacksplash') do |_c,raw|
      req=JSON.parse(raw); req['pid']=@module_pids[kind]; add_backsplash_accessory(req); refresh_module_editor(kind,selected_cabinet_instance || find_instance(@module_pids[kind]))
    end
    dlg.add_action_callback('addModuleSink') do |_c,raw|
      req=JSON.parse(raw); req['pid']=@module_pids[kind]; add_sink_accessory(req); refresh_module_editor(kind,selected_cabinet_instance || find_instance(@module_pids[kind]))
    end
    dlg.show
    UI.start_timer(0.12,false){ refresh_module_editor(kind,inst) }
  end

  def refresh_module_editor(kind, inst=nil)
    return unless @module_dialogs && (dlg=@module_dialogs[kind]) && dlg.visible?
    inst ||= find_instance(@module_pids[kind])
    return unless inst && inst.valid?
    @module_pids[kind] = persistent_id(inst)
    payload = quick_payload(inst).merge('module'=>kind)
    if kind == 'production'
      payload['machine_profiles'] = MACHINE_EXPORT_PROFILES.map { |p| {'id'=>p['id'],'maker'=>p['maker'],'family'=>p['family'],'models'=>p['models']} }
      payload['machine_material_db'] = machine_material_db_payload
    end
    if kind == 'edge'
      rows = dynamic_parts_for(inst).select do |r|
        r['nestable'] != false && r['thickness'].to_f > 0 && r['code'].to_s != '' &&
          r['role'].to_s !~ /Hardware|GolaProfile|GlassPane|GlassFrame/i
      end
      payload['edge_parts'] = rows.map do |r|
        {
          'code'=>r['code'].to_s, 'name'=>r['name'].to_s, 'role'=>r['role'].to_s,
          'role_sq'=>r['role_sq'].to_s, 'length'=>r['length'].to_f.round(2),
          'width'=>r['width'].to_f.round(2), 'thickness'=>r['thickness'].to_f.round(2),
          'quantity'=>[r['quantity'].to_i,1].max, 'material'=>r['material'].to_s,
          'decor'=>r['decor'].to_s, 'edge'=>normalize_edge(r['edge'] || {})
        }
      end
    end
    if kind == 'hardware'
      rows = dynamic_parts_for(inst)
      payload['hardware_catalog'] = {
        'hinges'=>aux_data['hinges'].to_a.select { |r| r['active'].to_i != 0 },
        'drawers'=>aux_data['drawers'].to_a.select { |r| r['active'].to_i != 0 },
        'mechanisms'=>aux_data['mechanisms'].to_a.select { |r| r['active'].to_i != 0 }
      }
      payload['hardware_current'] = hardware_config_for(inst.definition)
      payload['hardware_targets'] = rows.select { |r| ['Front','Drawer'].include?(r['role'].to_s) || r['name'].to_s.downcase =~ /(der|front|sirtar|drawer)/ }.map { |r| {'code'=>r['code'].to_s,'name'=>r['name'].to_s,'role'=>r['role'].to_s} }
    end
    dlg.execute_script("window.AJModule.boot(#{JSON.generate(payload)})")
  rescue => e
    dlg.execute_script("window.AJModule.fail(#{JSON.generate(e.message)})") rescue nil
  end

  def open_material_finder_for_role(inst, role='body')
    raise 'Zgjidh një korpus.' unless inst && inst.valid?
    if defined?(::ArmendiEditionDizajni3D::VendorLoader)
      ::ArmendiEditionDizajni3D::VendorLoader.load_component_finder
    end
    raise 'Material Finder nuk u ngarkua.' unless defined?(::ArmendComponentFinder)
    role = role.to_s
    role = 'body' unless %w[body front back plinth filler gola legs].include?(role)
    context = {'pid'=>persistent_id(inst),'role'=>role,'source'=>'aj_cabinet'}
    ::ArmendComponentFinder.open_materials_dialog(context)
  end

  def sketchup_material_from_external_path(path)
    path = File.expand_path(path.to_s)
    raise 'Skedari i materialit nuk u gjet.' unless File.file?(path)
    model = Sketchup.active_model
    base = File.basename(path, '.*')
    folder = File.basename(File.dirname(path))
    safe = "AJ Finder • #{folder} • #{base}"
    mat = model.materials[safe] || model.materials.add(safe)
    mat.texture = path
    mat
  end

  def apply_external_material_path(req)
    inst = find_instance(req['pid']) || selected_cabinet_instance
    raise 'Zgjidh një korpus AJ Cabinet.' unless inst
    path = req['path'].to_s
    role = req['role'].to_s
    raise 'Roli i materialit nuk është zgjedhur.' unless %w[body front back plinth filler gola legs].include?(role)
    mat = sketchup_material_from_external_path(path)
    orientation = req['orientation'].to_s == 'vertical' ? 'vertical' : 'horizontal'
    mapping_mode = req['mode'].to_s == 'real' ? 'real' : 'stretch'
    texture_scale = req['scale'].to_f; texture_scale = 1.0 if texture_scale <= 0
    model = Sketchup.active_model
    model.start_operation('AJ Cabinet - Material Finder', true)
    inst.make_unique if inst.respond_to?(:make_unique)
    targets = part_entities_recursive(inst.definition.entities).select do |e|
      e.respond_to?(:get_attribute) && role_matches_group?(role,e.get_attribute(PART_DICT,'role','').to_s)
    end
    manager = component_finder_material_manager
    if manager && manager.respond_to?(:position_material_on_entities) && mat.texture
      manager.position_material_on_entities(targets,mat,orientation:orientation,scale:texture_scale,mode:mapping_mode,scope:'definition')
    else
      targets.each{|e| apply_material_recursive(e,mat)}
    end
    overrides=part_overrides_for(inst.definition)
    dynamic_parts_for(inst).each do |part|
      next unless role_matches_group?(role,part['role'])
      ov=(overrides[part['code'].to_s]||{}).dup
      ov['visual_material']=mat.display_name.to_s
      ov['visual_color']=material_hex(mat)
      overrides[part['code'].to_s]=ov
    end
    inst.definition.set_attribute(DICT,'part_overrides_json',JSON.generate(overrides))
    role_map=parse_json_attribute(inst.definition,'role_texture_materials_json',{})
    role_map[role]={'path'=>File.expand_path(path),'visual_material'=>mat.display_name.to_s,'name'=>File.basename(path,' .*'),'orientation'=>orientation,'mode'=>mapping_mode,'scale'=>texture_scale}
    inst.definition.set_attribute(DICT,'role_texture_materials_json',JSON.generate(role_map))
    model.commit_operation
    refresh_ui
    refresh_quick_editor(inst)
    @module_dialogs.to_h.each_key{|k| refresh_module_editor(k,inst) rescue nil}
    true
  rescue
    model.abort_operation rescue nil
    raise
  end

  # ---------------------------------------------------------------------------
  # EDITORI I SHPEJTË I PANELIT / FRONTIT
  # ---------------------------------------------------------------------------
  def part_quick_payload(inst, part_code)
    row = dynamic_parts_for(inst).find { |p| p['code'].to_s == part_code.to_s }
    raise 'Pjesa nuk u gjet.' unless row
    {
      'pid'=>persistent_id(inst),'cabinet'=>inst.definition.get_attribute(DICT,'name',inst.definition.name).to_s,
      'part'=>row,'hinges'=>aux_data['hinges'].to_a,'drawers'=>aux_data['drawers'].to_a,'mechanisms'=>aux_data['mechanisms'].to_a,
      'edge_presets'=>['Pa kant','ABS 0.4 mm','ABS 0.8 mm','ABS 1 mm','ABS 2 mm','PVC','Melamine'],
      'is_back'=>row['role'].to_s=='Back','is_front'=>FRONT_ROLES.include?(row['role'].to_s)
    }
  end

  def refresh_part_quick_editor(inst=nil, part_code=nil)
    return unless @part_quick_dialog && @part_quick_dialog.visible?
    inst ||= find_instance(@part_quick_pid)
    part_code ||= @part_quick_code
    return unless inst && part_code
    @part_quick_pid = persistent_id(inst); @part_quick_code = part_code.to_s
    @part_quick_dialog.execute_script("window.AJPart.boot(#{JSON.generate(part_quick_payload(inst, part_code))})")
  rescue => e
    @part_quick_dialog.execute_script("window.AJPart.fail(#{JSON.generate(e.message)})") rescue nil
  end

  def show_part_quick_editor(inst, part)
    return unless inst && inst.valid? && part
    @part_quick_pid = persistent_id(inst)
    @part_quick_code = part.get_attribute(PART_DICT,'code','').to_s
    return if @part_quick_code.empty?
    if @part_quick_dialog && @part_quick_dialog.visible?
      @part_quick_dialog.bring_to_front
      refresh_part_quick_editor(inst,@part_quick_code)
      return
    end
    @part_quick_dialog = UI::HtmlDialog.new(dialog_title:'AJ Cabinet — Paneli / fronti',preferences_key:'AJCabinetPartQuick',scrollable:true,resizable:true,width:610,height:760,min_width:520,min_height:600,style:UI::HtmlDialog::STYLE_DIALOG)
    @part_quick_dialog.set_file(PART_QUICK_UI_FILE)
    @part_quick_dialog.add_action_callback('bootPartQuick'){|_c,_| refresh_part_quick_editor(find_instance(@part_quick_pid),@part_quick_code)}
    @part_quick_dialog.add_action_callback('savePartQuick') do |_c,raw|
      req=JSON.parse(raw); req['pid']=@part_quick_pid; req['code']=@part_quick_code
      new_inst=update_part(req); @part_quick_pid=persistent_id(new_inst) if new_inst; refresh_part_quick_editor(new_inst,@part_quick_code)
    end
    @part_quick_dialog.add_action_callback('applyPartQuickDimensions') do |_c,raw|
      req=JSON.parse(raw); req['pid']=@part_quick_pid; req['code']=@part_quick_code
      new_inst=update_part(req)
      @part_quick_pid=persistent_id(new_inst) if new_inst
      refresh_part_quick_editor(new_inst,@part_quick_code)
      @module_dialogs.to_h.each_key{|k| refresh_module_editor(k,new_inst) rescue nil}
    end
    @part_quick_dialog.add_action_callback('applyPartQuickHardware') do |_c,raw|
      req=JSON.parse(raw); req['pid']=@part_quick_pid; req['part_code']=@part_quick_code
      apply_hardware_system(req); inst2=selected_cabinet_instance || find_instance(@part_quick_pid); @part_quick_pid=persistent_id(inst2) if inst2; refresh_part_quick_editor(inst2,@part_quick_code)
    end
    @part_quick_dialog.add_action_callback('addLedGroove') do |_c,raw|
      req=JSON.parse(raw); add_led_groove(@part_quick_pid,@part_quick_code,req); inst2=selected_cabinet_instance || find_instance(@part_quick_pid); @part_quick_pid=persistent_id(inst2) if inst2; refresh_part_quick_editor(inst2,@part_quick_code)
    end
    @part_quick_dialog.add_action_callback('shrinkBackQuick') do |_c,raw|
      req=JSON.parse(raw); shrink_back_panel(@part_quick_pid,@part_quick_code,req); inst2=selected_cabinet_instance || find_instance(@part_quick_pid); @part_quick_pid=persistent_id(inst2) if inst2; refresh_part_quick_editor(inst2,@part_quick_code)
    end
    @part_quick_dialog.add_action_callback('openFullPartEditor'){|_c,_| show_dialog('builder'); UI.start_timer(0.2,false){sync_selection_to_ui}}
    @part_quick_dialog.show
    UI.start_timer(0.12,false){refresh_part_quick_editor(inst,@part_quick_code)}
  end

  def add_led_groove(pid, code, req)
    inst=find_instance(pid); raise 'Korpusi nuk u gjet.' unless inst
    row=dynamic_parts_for(inst).find{|p|p['code'].to_s==code.to_s}; raise 'Pjesa nuk u gjet.' unless row
    width=req['width_mm'].to_f; width=20.0 if width<=0
    depth=req['depth_mm'].to_f; depth=8.0 if depth<=0
    length=req['length_mm'].to_f; length=row['length'].to_f-40.0 if length<=0
    length=[length,row['length'].to_f].min
    offset=req['offset_mm'].to_f; offset=20.0 if offset<0
    op={'type'=>'LED_GROOVE','name'=>'Kanal LED','width_mm'=>width,'depth_mm'=>depth,'length_mm'=>length,'offset_mm'=>offset,'face'=>req['face'].to_s.empty? ? 'brenda' : req['face'].to_s,'note'=>'Operacion CNC/frezim për profil LED'}
    overrides=part_overrides_for(inst.definition); ov=(overrides[code.to_s]||{}).dup; ops=Array(ov['ops']).reject{|x|x.is_a?(Hash)&&x['type']=='LED_GROOVE'}; ops<<op; ov['ops']=ops; overrides[code.to_s]=ov
    rebuild_with_part_overrides(inst,overrides,'AJ Cabinet - Kanal LED')
  end

  def shrink_back_panel(pid, code, req)
    inst=find_instance(pid); raise 'Korpusi nuk u gjet.' unless inst
    row=dynamic_parts_for(inst).find{|p|p['code'].to_s==code.to_s}; raise 'Zgjidh shpinën.' unless row && row['role'].to_s=='Back'
    dl=req['deduct_length_mm'].to_f; dw=req['deduct_width_mm'].to_f
    new_l=[row['length'].to_f-dl,10.0].max; new_w=[row['width'].to_f-dw,10.0].max
    update_part({'pid'=>pid,'code'=>code,'length'=>new_l,'width'=>new_w,'thickness'=>row['thickness'],'notes'=>"Shpina e zvogëluar: -#{dl.round(1)} / -#{dw.round(1)} mm"})
  end

  # ---------------------------------------------------------------------------
  # v5.6.0 — HAP / MBYLL KORPUSIN
  # Visual motion is applied to real SketchUp entities. The closed and open
  # transformations are stored on each moving entity so a second click restores
  # the exact closed pose. Geometry/BOM dimensions are not edited.
  # ---------------------------------------------------------------------------
  OPEN_VISUAL_DICT = 'AJ_CABINET_OPEN_VISUAL'.freeze unless const_defined?(:OPEN_VISUAL_DICT)

  def visual_transform_array(entity, key)
    raw = entity.get_attribute(OPEN_VISUAL_DICT, key, '').to_s
    arr = raw.empty? ? nil : JSON.parse(raw)
    return nil unless arr.is_a?(Array) && arr.length == 16
    arr.map(&:to_f)
  rescue
    nil
  end

  def visual_set_transform(entity, tr)
    if entity.respond_to?(:move!)
      entity.move!(tr)
    elsif entity.respond_to?(:transformation=)
      entity.transformation = tr
    end
  end

  def visual_root_parts(definition)
    part_entities_recursive(definition.entities).select do |e|
      (e.is_a?(Sketchup::Group) || e.is_a?(Sketchup::ComponentInstance)) && e.valid? &&
        !e.get_attribute(PART_DICT,'role','').to_s.empty?
    end.uniq
  end

  def drawer_front_entity?(entity)
    role = entity.get_attribute(PART_DICT,'role','').to_s
    name = entity.get_attribute(PART_DICT,'name', entity.respond_to?(:name) ? entity.name : '').to_s.downcase
    code = entity.get_attribute(PART_DICT,'code','').to_s.upcase
    role == 'Drawer' || name.include?('sirtar') || name.include?('drawer') || code.include?('DRAW') || code.include?('FRONT-S')
  end

  def default_opening_for_definition(definition)
    source = definition.get_attribute(DICT,'source','catalog').to_s
    code = definition.get_attribute(DICT,'code','').to_s
    payload = load_template(code, source) rescue {}
    spec = payload.is_a?(Hash) ? (payload['spec'] || {}) : {}
    (spec['front_layout'] || {})['opening'].to_s.downcase
  rescue
    ''
  end

  def hinge_side_for_front(definition, front, ordered_fronts)
    code = front.get_attribute(PART_DICT,'code','').to_s
    # Prioritet absolut: ana e ruajtur direkt në front nga Edito Mekanizmat.
    direct = front.get_attribute(PART_DICT,'opening_side','').to_s.downcase
    return direct if %w[left right top bottom].include?(direct)

    cfg = hardware_config_for(definition)
    hinges = cfg['hinges'].is_a?(Hash) ? cfg['hinges'] : {}
    assignment = hinges[code]
    unless assignment.is_a?(Hash)
      norm = code.upcase.gsub(/[^A-Z0-9]/,'')
      pair = hinges.find do |k,_v|
        kn = k.to_s.upcase.gsub(/[^A-Z0-9]/,'')
        kn == norm || (!kn.empty? && !norm.empty? && (kn.end_with?(norm) || norm.end_with?(kn)))
      end
      assignment = pair && pair[1]
    end
    side = assignment.is_a?(Hash) ? assignment['side'].to_s.downcase : ''
    return side if %w[left right top bottom].include?(side)

    fronts = Array(ordered_fronts).select { |x| x && x.valid? rescue false }
    family = column_family_for(definition, part_groups_by_role(definition,'ApplianceVolume')) rescue 'GENERIC'
    if family != 'GENERIC' && fronts.length > 1
      vertical = fronts.sort_by { |f| f.bounds.center.z.to_f }
      return 'left' if front == vertical.first
      return 'right' if front == vertical.last
      return 'left'
    end

    # Korpus standard me dy dyer: dera e majtë hapet majtas, dera e djathtë djathtas.
    if fronts.length > 1
      horizontal = fronts.sort_by { |f| hinge_front_axes(f)['width_axis'] == :x ? f.bounds.center.x.to_f : f.bounds.center.y.to_f }
      return horizontal.index(front).to_i < (horizontal.length / 2.0).ceil ? 'left' : 'right'
    end
    fallback = default_opening_for_definition(definition)
    fallback.include?('djatht') || fallback.include?('right') ? 'right' : 'left'
  end

  def opening_angle_for_front(definition, front)
    code = front.get_attribute(PART_DICT,'code','').to_s
    cfg = hardware_config_for(definition)
    assignment = cfg.dig('hinges', code) || {}
    preset = aux_preset('hinges', assignment['preset_code']) || {}
    a = preset['opening_angle_deg'].to_f
    a = 100.0 if a <= 0
    [[a, 125.0].min, 70.0].max
  rescue
    100.0
  end

  def drawer_travel_mm(definition)
    cfg = hardware_config_for(definition)
    preset = aux_preset('drawers', (cfg['drawer'] || {})['preset_code']) || {}
    n = preset['nominal_length_mm'].to_f
    depth = definition.get_attribute(DICT,'depth_mm',560).to_f
    n = [depth * 0.72, 450.0].min if n <= 0
    [[n * 0.78, 120.0].max, [depth - 40.0, 500.0].min].min
  rescue
    300.0
  end

  def open_motion_transform(entity, type, params={})
    base = entity.transformation
    reference = params[:reference] || entity
    bb = reference.bounds
    case type
    when :hinge
      # v5.6.65 — 4-DIRECTION HINGE OPENING
      # Ana e menteshave është burimi i vetëm i drejtimit të hapjes:
      # left/right = bosht vertikal; top/bottom = bosht horizontal.
      side = params[:side].to_s.downcase
      side = 'left' unless %w[left right top bottom].include?(side)
      local_bb = if reference.respond_to?(:definition) && reference.definition
                   reference.definition.bounds
                 else
                   bb
                 end
      x_span = (local_bb.max.x - local_bb.min.x).abs
      y_span = (local_bb.max.y - local_bb.min.y).abs
      width_axis = x_span >= y_span ? :x : :y
      depth_mid_x = (local_bb.min.x + local_bb.max.x) / 2.0
      depth_mid_y = (local_bb.min.y + local_bb.max.y) / 2.0

      if %w[top bottom].include?(side)
        z = side == 'top' ? local_bb.max.z : local_bb.min.z
        if width_axis == :x
          pivot_local = Geom::Point3d.new(local_bb.min.x, depth_mid_y, z)
          axis_local_end = Geom::Point3d.new(local_bb.max.x, depth_mid_y, z)
          # Fronti standard del jashtë në -Y: TOP rrotullohet -X, BOTTOM +X.
          sign = side == 'top' ? -1.0 : 1.0
        else
          pivot_local = Geom::Point3d.new(depth_mid_x, local_bb.min.y, z)
          axis_local_end = Geom::Point3d.new(depth_mid_x, local_bb.max.y, z)
          # Për frontet e rrotulluara (gjerësi në Y), jashtë është -X.
          sign = side == 'top' ? 1.0 : -1.0
        end
      else
        if width_axis == :x
          x = side == 'left' ? local_bb.min.x : local_bb.max.x
          pivot_local = Geom::Point3d.new(x, depth_mid_y, local_bb.min.z)
          axis_local_end = Geom::Point3d.new(x, depth_mid_y, local_bb.max.z)
        else
          y = side == 'left' ? local_bb.min.y : local_bb.max.y
          pivot_local = Geom::Point3d.new(depth_mid_x, y, local_bb.min.z)
          axis_local_end = Geom::Point3d.new(depth_mid_x, y, local_bb.max.z)
        end
        # Edhe për frontet e rrotulluara ruaje lëvizjen e fletës kah jashtë korpusit.
        sign = if width_axis == :x
                 side == 'left' ? -1.0 : 1.0
               else
                 side == 'left' ? 1.0 : -1.0
               end
      end

      pivot = pivot_local.transform(reference.transformation)
      axis_end = axis_local_end.transform(reference.transformation)
      axis = axis_end - pivot
      axis = (%w[top bottom].include?(side) ? X_AXIS : Z_AXIS) if !axis.respond_to?(:length) || axis.length <= 0.001
      deg = params[:angle].to_f * sign
      Geom::Transformation.rotation(pivot, axis, deg.degrees) * base
    when :drawer
      Geom::Transformation.translation([0, -params[:travel].to_f.mm, 0]) * base
    when :lift
      pivot = Geom::Point3d.new(bb.center.x, bb.min.y, bb.max.z)
      rot = Geom::Transformation.rotation(pivot, X_AXIS, -params[:angle].to_f.degrees)
      rise = Geom::Transformation.translation([0, -params[:out].to_f.mm, params[:rise].to_f.mm])
      rise * rot * base
    else
      base
    end
  end

  def cabinet_open_motions(inst)
    d = inst.definition
    entities = visual_root_parts(d)
    # Include wardrobe glass-door assemblies as animatable fronts. Their frame rails/stiles
    # and glass panes are separate tagged parts, so include all of them in the motion set.
    fronts = entities.select do |e|
      role = e.get_attribute(PART_DICT,'role','').to_s
      door_type = e.get_attribute(PART_DICT,'door_type','').to_s.downcase
      role == 'Front' || (door_type == 'glass_frame') || (role == 'GlassPane' && e.get_attribute(PART_DICT,'door_index',nil))
    end
    fronts = fronts.sort_by { |e| e.bounds.center.x.to_f }
    family = d.get_attribute(DICT,'aventos_family','').to_s.upcase
    if family.empty?
      mech = Array(hardware_config_for(d)['mechanisms']).map { |x| [x['preset_code'],x['model'],x['category']].join(' ') }.join(' ').upcase
      family = 'HF' if mech.include?('AVENTOS') && mech.include?('HF')
      family = 'HK' if family.empty? && mech.include?('AVENTOS') && mech.include?('HK')
      family = 'LIFT' if family.empty? && mech.include?('AVENTOS')
    end
    motions = []
    moved = {}

    # AVENTOS first so lift fronts never also receive a hinge rotation.
    if !family.empty?
      lift_fronts = fronts.select do |f|
        f.get_attribute(PART_DICT,'opening_mode','').to_s == 'BI_FOLD_LINKED' ||
          f.get_attribute(PART_DICT,'opening_system','').to_s.upcase.include?('AVENTOS') || family != ''
      end
      if family == 'HF' && lift_fronts.length >= 2
        # AVENTOS HF is a linked two-part bi-fold front. Blum documents that the
        # two fronts fold in the centre while opening. Keep the joint connected:
        # rotate/lift the upper leaf first, then move the lower leaf's top edge to
        # the transformed centre joint and fold the lower leaf further upward.
        lower = lift_fronts.min_by { |f| f.bounds.center.z.to_f }
        upper = lift_fronts.max_by { |f| f.bounds.center.z.to_f }
        upper_bb = upper.bounds
        upper_pivot = Geom::Point3d.new(upper_bb.center.x, upper_bb.min.y, upper_bb.max.z)
        upper_op = Geom::Transformation.translation([0,-35.mm,55.mm]) * Geom::Transformation.rotation(upper_pivot,X_AXIS,-58.degrees)
        upper_target = upper_op * upper.transformation
        motions << [upper, upper_target]; moved[upper.object_id] = true

        joint_old = Geom::Point3d.new(upper_bb.center.x, upper_bb.min.y, upper_bb.min.z)
        joint_new = joint_old.transform(upper_op)
        lower_bb = lower.bounds
        lower_top = Geom::Point3d.new(lower_bb.center.x, lower_bb.min.y, lower_bb.max.z)
        link_move = Geom::Transformation.translation(joint_new - lower_top)
        lower_fold = Geom::Transformation.rotation(joint_new, X_AXIS, -108.degrees)
        lower_op = lower_fold * link_move
        motions << [lower, lower_op * lower.transformation]; moved[lower.object_id] = true

        [[upper,upper_op],[lower,lower_op]].each do |front,op|
          target = front.get_attribute(PART_DICT,'code','').to_s
          entities.each do |e|
            next if moved[e.object_id]
            role = e.get_attribute(PART_DICT,'role','').to_s
            t = e.get_attribute(PART_DICT,'target_part','').to_s
            if t == target && %w[HardwareHandle HardwareHinge GlassFrameStile GlassFrameRail GlassPane GlassDoorVertical GlassDoorHorizontal DoorFrameStile DoorFrameRail].include?(role)
              motions << [e, op * e.transformation]
              moved[e.object_id] = true
            end
          end
        end
      else
        lift_fronts.each do |f|
          angle = 72.0; rise = 95.0; out = 45.0
          target_tr = open_motion_transform(f,:lift,angle:angle,rise:rise,out:out)
          motions << [f, target_tr]
          moved[f.object_id] = true
          op = target_tr * f.transformation.inverse
          target = f.get_attribute(PART_DICT,'code','').to_s
          entities.each do |e|
            next if moved[e.object_id]
            role = e.get_attribute(PART_DICT,'role','').to_s
            t = e.get_attribute(PART_DICT,'target_part','').to_s
            if t == target && %w[HardwareHandle HardwareHinge GlassFrameStile GlassFrameRail GlassPane GlassDoorVertical GlassDoorHorizontal DoorFrameStile DoorFrameRail].include?(role)
              motions << [e, op * e.transformation]
              moved[e.object_id] = true
            end
          end
        end
      end
    end

    # Drawer fronts move out along cabinet depth axis. Matching drawer hardware
    # and handles move together with their target front.
    travel = drawer_travel_mm(d)
    fronts.select { |f| drawer_front_entity?(f) }.each do |f|
      next if moved[f.object_id]
      target = f.get_attribute(PART_DICT,'code','').to_s
      motions << [f, open_motion_transform(f,:drawer,travel:travel)]
      moved[f.object_id] = true
      entities.each do |e|
        next if moved[e.object_id]
        role = e.get_attribute(PART_DICT,'role','').to_s
        t = e.get_attribute(PART_DICT,'target_part','').to_s
        if t == target && %w[HardwareHandle HardwareDrawerRunner].include?(role)
          motions << [e, open_motion_transform(e,:drawer,travel:travel)]
          moved[e.object_id] = true
        end
      end
    end

    # Remaining fronts act as hinged doors. Handles targeted to the door follow it.
    fronts.each do |f|
      next if moved[f.object_id]
      side = hinge_side_for_front(d, f, fronts.reject { |x| drawer_front_entity?(x) })
      side = 'left' if f.get_attribute(PART_DICT,'door_type','').to_s == 'glass_frame' && !%w[left right top bottom].include?(side.to_s)
      angle = opening_angle_for_front(d, f)
      angle = 105.0 if f.get_attribute(PART_DICT,'door_type','').to_s == 'glass_frame' && angle.to_f.abs < 1.0
      target = f.get_attribute(PART_DICT,'code','').to_s
      tr = open_motion_transform(f,:hinge,side:side,angle:angle)
      motions << [f,tr]; moved[f.object_id] = true
      entities.each do |e|
        next if moved[e.object_id]
        role = e.get_attribute(PART_DICT,'role','').to_s
        t = e.get_attribute(PART_DICT,'target_part','').to_s
        if t == target && %w[HardwareHandle HardwareHinge GlassFrameStile GlassFrameRail GlassPane GlassDoorVertical GlassDoorHorizontal DoorFrameStile DoorFrameRail].include?(role)
          motions << [e, open_motion_transform(e,:hinge,side:side,angle:angle,reference:f)]
          moved[e.object_id] = true
        end
      end
    end
    motions
  end

  def animate_cabinet_visual(inst, opening)
    raise 'Animimi i korpusit është ende duke u kryer.' if @cabinet_animation_running
    @cabinet_animation_running = true
    model = Sketchup.active_model
    d = inst.definition
    motions = if opening
      cabinet_open_motions(inst).map do |entity, target|
        closed = entity.transformation
        entity.set_attribute(OPEN_VISUAL_DICT,'closed_transform',JSON.generate(closed.to_a))
        entity.set_attribute(OPEN_VISUAL_DICT,'open_transform',JSON.generate(target.to_a))
        [entity, closed, target]
      end
    else
      visual_root_parts(d).filter_map do |entity|
        c = visual_transform_array(entity,'closed_transform')
        o = visual_transform_array(entity,'open_transform')
        next unless c && o
        [entity, Geom::Transformation.new(o), Geom::Transformation.new(c)]
      end
    end
    raise 'Ky korpus nuk ka dyer, sirtarë ose front AVENTOS për animim.' if motions.empty?

    frames = 16
    frame = 0
    timer = nil
    timer = UI.start_timer(0.025, true) do
      frame += 1
      t = [frame.to_f / frames, 1.0].min
      ease = t * t * (3.0 - 2.0 * t)
      motions.each do |entity, from_tr, to_tr|
        next unless entity && entity.valid?
        visual_set_transform(entity, Geom::Transformation.interpolate(from_tr, to_tr, ease))
      end
      model.active_view.invalidate
      if frame >= frames
        UI.stop_timer(timer) if timer
        d.set_attribute(DICT,'cabinet_open_visual', opening ? true : false)
        @cabinet_animation_running = false
      end
    end
    true
  rescue => e
    UI.stop_timer(timer) rescue nil
    @cabinet_animation_running = false
    raise e
  end

  def toggle_cabinet_open(inst=nil)
    inst ||= selected_cabinet_instance
    raise 'Selekto një korpus.' unless inst && inst.valid?
    # The animation edits child transforms in the definition. Make the selected
    # instance unique first so duplicate cabinets elsewhere do not open together.
    inst.make_unique if inst.respond_to?(:make_unique) && inst.definition.instances.length > 1
    opening = !inst.definition.get_attribute(DICT,'cabinet_open_visual',false)
    animate_cabinet_visual(inst, opening)
  rescue => e
    UI.messagebox("Hap / Mbyll nuk u krye.\n\n#{e.message}")
    false
  end

  def selected_part_entity(selection = Sketchup.active_model.selection)
    selection.to_a.find do |e|
      e.respond_to?(:get_attribute) && !e.get_attribute(PART_DICT, 'code', '').to_s.empty?
    end
  end

  def cabinet_from_active_path(model = Sketchup.active_model)
    path = model.active_path
    return nil unless path
    path.to_a.find { |e| component_instance?(e) }
  rescue
    nil
  end

  def selected_cabinet_instance(selection = Sketchup.active_model.selection)
    direct = selection.to_a.find { |e| component_instance?(e) }
    direct || cabinet_from_active_path
  end

  def sync_selection_to_ui(selection = Sketchup.active_model.selection)
    inst = selected_cabinet_instance(selection)
    part = selected_part_entity(selection)
    payload = if inst
      {
        'pid'=>persistent_id(inst),
        'part_code'=>(part ? part.get_attribute(PART_DICT,'code','').to_s : ''),
        'part_role'=>(part ? part.get_attribute(PART_DICT,'role','').to_s : ''),
        'part_name'=>(part ? part.get_attribute(PART_DICT,'name',part.respond_to?(:name) ? part.name : '').to_s : '')
      }
    else
      {'pid'=>nil,'part_code'=>'','part_role'=>'','part_name'=>''}
    end
    execute_js('window.AJ.selectFromSketchup', payload)
    direct = selection.to_a.find { |e| component_instance?(e) }
    if part && inst
      UI.start_timer(0.12, false) { show_part_quick_editor(inst, part) if inst.valid? }
    elsif direct
      UI.start_timer(0.12, false) { show_quick_editor(direct) if direct.valid? }
    end
  rescue
    nil
  end

  # Coalesce the 2-4 SelectionObserver callbacks SketchUp can emit for one click.
  # sync_selection_to_ui itself is untouched, therefore the modular editor still opens exactly as before.
  def schedule_selection_sync(_selection = Sketchup.active_model.selection, delay = 0.06)
    @aj_selection_sync_ticket = (@aj_selection_sync_ticket || 0) + 1
    ticket = @aj_selection_sync_ticket
    UI.start_timer(delay.to_f, false) do
      sync_selection_to_ui(Sketchup.active_model.selection) if ticket == @aj_selection_sync_ticket
    end
    true
  rescue
    sync_selection_to_ui(Sketchup.active_model.selection)
  end

  class AJSelectionObserver < Sketchup::SelectionObserver
    def onSelectionBulkChange(selection)
      AJCabinetProductionSystem.schedule_selection_sync(selection)
    end
    def onSelectionAdded(selection, _entity)
      AJCabinetProductionSystem.schedule_selection_sync(selection)
    end
    def onSelectionRemoved(selection, _entity)
      AJCabinetProductionSystem.schedule_selection_sync(selection)
    end
    def onSelectionCleared(selection)
      AJCabinetProductionSystem.schedule_selection_sync(selection)
    end
  end

  class AJAppObserver < Sketchup::AppObserver
    def onNewModel(model)
      AJCabinetProductionSystem.install_selection_observer(model)
    end
    def onOpenModel(model)
      AJCabinetProductionSystem.install_selection_observer(model)
    end
  end

  def install_selection_observer(model = Sketchup.active_model)
    @selection_observer ||= AJSelectionObserver.new
    begin
      model.selection.add_observer(@selection_observer)
    rescue
      nil
    end
  end

  def install_context_menu
    return if @context_menu_installed
    UI.add_context_menu_handler do |menu|
      inst = selected_cabinet_instance
      next unless inst
      pid = persistent_id(inst)
      menu.add_separator
      submenu = menu.add_submenu('AJ Cabinet')
      submenu.add_item('Redakto komponentin') do
        show_dialog('builder')
        UI.start_timer(0.2, false) { sync_selection_to_ui }
      end
      submenu.add_item('Materiale / GOLA / Doreza / Dimensione') { show_quick_editor(inst) }
      submenu.add_item('Ruaj si .SKP') { save_component_skp(pid) }
      submenu.add_separator
      submenu.add_item('Hap brendësinë / fshih frontet') { set_front_visibility(pid, false) }
      submenu.add_item('Mbyll / shfaq frontet') { set_front_visibility(pid, true) }
      submenu.add_separator
      submenu.add_item('Rrotullo 90° majtas') { rotate_cabinet(pid, 90) }
      submenu.add_item('Rrotullo 90° djathtas') { rotate_cabinet(pid, -90) }
      submenu.add_item('Pasqyro majtas/djathtas') { mirror_cabinet(pid, 'x') }
      submenu.add_item('Vendos në dysheme (Z=0)') { place_on_floor(pid) }
    end
    @context_menu_installed = true
  end

  def part_visual_map(inst)
    map = {}
    # Korpuset parametrike kanë kryesisht grupe në nivelin e parë, ndërsa
    # masterët SKP të dollapëve mund të kenë komponentë/grupe të futura në disa nivele.
    # Lexo të gjitha pjesët recursive që materiali/ngjyra reale e SketchUp-it të ruhet
    # në Cut List/Nesting edhe për masterët e importuar.
    part_entities_recursive(inst.definition.entities).each do |g|
      next unless g.respond_to?(:get_attribute)
      code = g.get_attribute(PART_DICT, 'code', '').to_s
      next if code.empty?
      sig = group_material_signature(g)
      map[code] ||= sig.merge({
        'role'=>g.get_attribute(PART_DICT,'role','').to_s,
        'material_meta'=>g.get_attribute(PART_DICT,'material','').to_s,
        'decor_meta'=>g.get_attribute(PART_DICT,'decor','').to_s
      })
    end
    map
  end

  def visual_for_part(visual_map, code)
    return visual_map[code] if visual_map.key?(code)
    found = visual_map.find { |k,_v| k == code || k.start_with?(code.to_s + '-') || code.to_s.start_with?(k.to_s + '-') }
    found ? found[1] : {'name'=>'','color'=>'#D0D5DB','texture'=>''}
  end

  def edge_length_m_for(part)
    e = normalize_edge(part['edge'])
    total = 0.0
    total += part['length'].to_f if !e['top'].empty? && e['top'].downcase != 'none'
    total += part['length'].to_f if !e['bottom'].empty? && e['bottom'].downcase != 'none'
    total += part['width'].to_f if !e['left'].empty? && e['left'].downcase != 'none'
    total += part['width'].to_f if !e['right'].empty? && e['right'].downcase != 'none'
    (total * part['quantity'].to_i / 1000.0).round(3)
  end

  def accessory_rows_for(inst)
    d = inst.definition
    rows = []
    visual_map = part_visual_map(inst)
    body_material = d.get_attribute(DICT,'material','').to_s
    body_decor = d.get_attribute(DICT,'decor','').to_s
    leg_h = d.get_attribute(DICT,'leg_height_mm',0).to_f
    leg_count = d.get_attribute(DICT,'leg_count',0).to_i
    leg_count = (d.get_attribute(DICT,'width_mm',0).to_f > 1000 ? 6 : 4) if leg_h > 0 && leg_count <= 0
    if leg_h > 0
      rows << {
        'code'=>'LEGS','name'=>"Këmbë niveluese H#{leg_h.round}",'role'=>'HardwareFoot','length'=>leg_h,'width'=>ACCESSORY_PRESETS['leg_diameter_mm'],'thickness'=>ACCESSORY_PRESETS['leg_diameter_mm'],
        'quantity'=>leg_count,'material'=>'Këmbë teknike / Plastic','decor'=>'Sipas Material Editor','grain'=>'','edge'=>{},'category'=>'Hardware','notes'=>'Këmbë të dukshme në model; lartësi e lirë 0–300 mm','ops'=>[],'nestable'=>false,
        'sketchup_material'=>(visual_for_part(visual_map,'LEG-1')['name'].to_s),'sketchup_color'=>(visual_for_part(visual_map,'LEG-1')['color'].to_s.empty? ? INDUSTRIAL_DEFAULTS['white_hex'] : visual_for_part(visual_map,'LEG-1')['color'].to_s),'sketchup_texture'=>visual_for_part(visual_map,'LEG-1')['texture'].to_s,'edge_m'=>0.0,'overridden'=>false
      }
    end

    if d.get_attribute(DICT,'plinth_enabled',false) && leg_h > 0
      ph = d.get_attribute(DICT,'plinth_height_mm',leg_h).to_f
      ph = leg_h if ph <= 0
      pm = d.get_attribute(DICT,'plinth_material',INDUSTRIAL_DEFAULTS['plinth_material']).to_s
      sig = visual_for_part(visual_map,'PLINTH-FRONT')
      nestable = !(%w[pvc aluminium aluminum].any? { |x| pm.downcase.include?(x) })
      rows << {
        'code'=>'PLINTH-FRONT','name'=>"Cokëll / Plinth H#{ph.round}",'role'=>'Plinth','length'=>d.get_attribute(DICT,'width_mm',0).to_f,'width'=>ph,'thickness'=>d.get_attribute(DICT,'plinth_thickness_mm',18).to_f,
        'quantity'=>1,'material'=>pm,'decor'=>body_decor,'grain'=>'length','edge'=>{},'category'=>'Plinth','notes'=>"Setback #{d.get_attribute(DICT,'plinth_setback_mm',60).to_f.round(1)} mm",'ops'=>[],'nestable'=>nestable,
        'sketchup_material'=>sig['name'].to_s,'sketchup_color'=>sig['color'].to_s,'sketchup_texture'=>sig['texture'].to_s,'edge_m'=>0.0,'overridden'=>false
      }
    end

    side = d.get_attribute(DICT,'filler_side','none').to_s.downcase
    ft = d.get_attribute(DICT,'filler_thickness_mm',18).to_f
    fd = d.get_attribute(DICT,'filler_depth_mm',0).to_f
    fd = d.get_attribute(DICT,'depth_mm',0).to_f + 20.0 if fd <= 0
    to_floor = d.get_attribute(DICT,'filler_to_floor',false)
    fh = d.get_attribute(DICT,'height_mm',0).to_f + ((to_floor && leg_h > 0) ? leg_h : 0.0)
    fm = d.get_attribute(DICT,'filler_material','').to_s
    fm = body_material if fm.empty?
    fdcr = d.get_attribute(DICT,'filler_decor','').to_s
    fdcr = body_decor if fdcr.empty?
    [['left','FILLER-L','Panel anësor / veshje majtas'],['right','FILLER-R','Panel anësor / veshje djathtas']].each do |which,code,name|
      next unless side == which || side == 'both'
      sig = visual_for_part(visual_map,code)
      rows << {
        'code'=>code,'name'=>name,'role'=>'FillerPanel','length'=>fh,'width'=>fd,'thickness'=>ft,'quantity'=>1,
        'material'=>fm,'decor'=>fdcr,'grain'=>'length','edge'=>{},'category'=>'Panel','notes'=>to_floor ? 'Panel deri në dysheme' : 'Panel deri në fund të korpusit','ops'=>[],'nestable'=>true,
        'sketchup_material'=>sig['name'].to_s,'sketchup_color'=>sig['color'].to_s,'sketchup_texture'=>sig['texture'].to_s,'edge_m'=>0.0,'overridden'=>false
      }
    end
    extra_raw = parse_json_attribute(d,'extra_accessories_json',[])
    extra_raw.to_a.each do |a|
      next unless a.is_a?(Hash)
      rows << {
        'code'=>a['code'].to_s,'name'=>a['name'].to_s,'role'=>a['role'].to_s,'role_sq'=>a['role_sq'].to_s,
        'length'=>a['length'].to_f,'width'=>a['width'].to_f,'thickness'=>a['thickness'].to_f,'quantity'=>(a['quantity'].to_i>0 ? a['quantity'].to_i : 1),
        'material'=>a['material'].to_s,'decor'=>a['decor'].to_s,'grain'=>a['grain'].to_s,'edge'=>a['edge']||{},'category'=>a['category'].to_s,
        'notes'=>a['notes'].to_s,'ops'=>a['ops']||[],'nestable'=>a.key?('nestable') ? !!a['nestable'] : true,
        'sketchup_material'=>a['sketchup_material'].to_s,'sketchup_color'=>a['sketchup_color'].to_s.empty? ? '#D0D5DB' : a['sketchup_color'].to_s,
        'edge_m'=>edge_length_m_for(a.merge('quantity'=>(a['quantity'].to_i>0 ? a['quantity'].to_i : 1))),'overridden'=>false
      }
    end
    rows.concat(handle_rows_for(inst))
    rows.concat(hardware_rows_for(inst))
    rows
  end

  PART_ROLE_SQ = {
    'SideLeft'=>'Anësorja majtas','SideRight'=>'Anësorja djathtas','Bottom'=>'Fundi','Top'=>'Tavani',
    'Back'=>'Shpina','Shelf'=>'Rafti','Stretcher'=>'Traversa','Front'=>'Dera / Fronti','GlassPane'=>'Xhami',
    'GlassFrameStile'=>'Korniza vertikale e xhamit','GlassFrameRail'=>'Korniza horizontale e xhamit',
    'Plinth'=>'Coklla','FillerPanel'=>'Paneli anësor / veshja','HardwareFoot'=>'Këmba niveluese','Worktop'=>'Banaku','Backsplash'=>'Paneli i murit','Sink'=>'Lavapjata',
    'GolaProfile'=>'Profili GOLA','GolaAssembly'=>'Komponenti GOLA','HardwareHandle'=>'Doreza','ApplianceVolume'=>'Pajisja / hapësira teknike',
    'Drawer'=>'Sirtari / Fioka','HardwareRail'=>'Shufra e varëses','Hardware'=>'Pajisja / Aksesori','Panel'=>'Paneli'
  }.freeze

  def part_role_sq(role)
    PART_ROLE_SQ[role.to_s] || role.to_s.gsub(/([a-z])([A-Z])/, '\\1 \\2')
  end

  def part_name_sq(name, role, index = nil)
    raw = name.to_s
    return raw if raw =~ /[ëçËÇ]/ || raw.downcase =~ /ana|fundi|tavani|shpina|raft|travers|derë|dera|sirtar|cokëll|panel|këmbë|gola|xham/
    base = part_role_sq(role)
    index ? "#{base} #{index}" : base
  end

  # v5.6.56 — Garderoba PRO authoritative production bridge.
  # Once a Component Finder cabinet is edited by Garderoba PRO, the CURRENT
  # SketchUp geometry is the production truth. Cut List, Nesting, Optimizer,
  # Kantimi, labels and reports must never fall back to the stale Component
  # Finder BOM for that cabinet.
  def wardrobe_authoritative_parts_for(inst, overrides = nil)
    return [] unless inst && inst.valid?
    d = inst.definition
    wardrobe_pro = (d.get_attribute(DICT,'wardrobe_pro_component',false) rescue false) ||
                   (d.get_attribute('AJ_WARDROBE_DESIGNER_PRO','wardrobe_editor_enabled',false) rescue false)
    return [] unless wardrobe_pro
    return [] unless defined?(::ArmendiCabinetStudioPro::WardrobeDesignerPro)

    # Component Finder parts may not yet carry AJ_CABINET_PART metadata if the
    # production window has never been opened. Annotate the ORIGINAL leaves
    # first, then scan the entire edited definition (original + Garderoba PRO).
    begin
      ensure_component_finder_parts!(inst) if component_finder_source?(d)
    rescue => e
      puts("AJ Cabinet wardrobe CF annotate warning: #{e.message}")
    end

    rows = Array(::ArmendiCabinetStudioPro::WardrobeDesignerPro.wardrobe_production_snapshot(d))
    return [] if rows.empty?
    overrides ||= part_overrides_for(d)

    normalized = rows.map do |raw|
      row = raw.dup
      code = row['code'].to_s
      role = row['role'].to_s
      row['role_sq'] = part_role_sq(role)
      row['name'] = part_name_sq(row['name'], role)
      row['edge'] = normalize_edge(row['edge'] || {})
      row['quantity'] = [row['quantity'].to_i, 1].max
      row['nestable'] = !(role.start_with?('Hardware') || role == 'HardwareRail') if row['nestable'].nil?
      row['category'] = (role.start_with?('Hardware') || role == 'HardwareRail' ? 'Hardware' : 'Panel') if row['category'].to_s.empty?
      row['source'] = 'wardrobe_pro_live_geometry'
      row['wardrobe_pro'] = true
      row['wardrobe_authoritative_bom'] = true
      row = apply_part_values(row, overrides[code] || {}) if !code.empty? && overrides.key?(code)
      apply_front_row_override!(row, overrides[code] || {}) if role == 'Front' && !code.empty? && overrides.key?(code)
      row['edge'] = normalize_edge(row['edge'] || {})
      row['edge_m'] = edge_length_m_for(row)
      row
    end

    # Persist only as a compatibility/export snapshot. Production reads the live
    # geometry again every time through this method.
    begin
      d.set_attribute(DICT,'wardrobe_parts_json',JSON.generate(normalized))
      d.set_attribute(DICT,'wardrobe_parts_count',normalized.length)
      d.set_attribute(DICT,'part_count',normalized.length)
      d.set_attribute(DICT,'wardrobe_optimizer_live_sync',true)
      d.set_attribute(DICT,'wardrobe_bom_mode','LIVE_GEOMETRY_AUTHORITATIVE')
      d.set_attribute(DICT,'wardrobe_component_finder_bridge','5.6.56')
      d.set_attribute(DICT,'wardrobe_bom_refresh_at',Time.now.to_i)
    rescue => e
      puts("AJ Cabinet wardrobe authoritative BOM persist warning: #{e.message}")
    end
    normalized
  rescue => e
    puts("AJ Cabinet wardrobe authoritative BOM warning: #{e.message}")
    []
  end

  def dynamic_parts_for(inst)
    d = inst.definition
    code = d.get_attribute(DICT, 'code', '')
    source = d.get_attribute(DICT, 'source', 'catalog')
    dims = [d.get_attribute(DICT,'width_mm',0).to_f,d.get_attribute(DICT,'height_mm',0).to_f,d.get_attribute(DICT,'depth_mm',0).to_f]
    overrides = part_overrides_for(d)
    visual_map = part_visual_map(inst)
    rows = []

    # v5.6.76 — AJ Under Stairs Studio PRO is an overlay on top of the current
    # authoritative cabinet/editor BOM. Re-enter dynamic_parts_for with this overlay
    # disabled, then replace/remove only the parts physically changed by the slope.
    if defined?(::ArmendiCabinetStudioPro::UnderStairsStudioPro) && ::ArmendiCabinetStudioPro::UnderStairsStudioPro.enabled_definition?(d)
      begin
        base_rows = ::ArmendiCabinetStudioPro::UnderStairsStudioPro.with_disabled(d) { dynamic_parts_for(inst) }
        return ::ArmendiCabinetStudioPro::UnderStairsStudioPro.merge_rows(inst, base_rows)
      rescue => e
        puts("AJ Under Stairs production bridge warning: #{e.message}")
      end
    end

    # v5.6.100 — Custom Part Editor PRO is an additive authoritative overlay for every cabinet type.
    # It never rebuilds or replaces the base cabinet: it only merges real user-added panels
    # into Cut List / BOM / Nesting / machine export.
    if defined?(::ArmendiCabinetStudioPro::CustomCabinetPartEditorPro) && ::ArmendiCabinetStudioPro::CustomCabinetPartEditorPro.enabled_definition?(d)
      begin
        base_rows = ::ArmendiCabinetStudioPro::CustomCabinetPartEditorPro.with_disabled(d) { dynamic_parts_for(inst) }
        return ::ArmendiCabinetStudioPro::CustomCabinetPartEditorPro.merge_rows(inst, base_rows)
      rescue => e
        puts("Custom Part Editor PRO production bridge warning: #{e.message}")
      end
    end

    # v5.6.56 — THIS RUNS BEFORE Component Finder. If Garderoba PRO has edited
    # the cabinet, all downstream production modules receive the real current
    # parts, including every added/moved shelf, divider, drawer and door.
    wardrobe_live_rows = wardrobe_authoritative_parts_for(inst, overrides)
    return wardrobe_live_rows unless wardrobe_live_rows.empty?

    # v5.6.62 — Door Editor PRO is authoritative for replaced fronts only.
    # The base cabinet BOM remains intact; hidden source fronts are removed from BOM
    # and the real generated ComponentInstances are added with their exact cut sizes.
    if defined?(::ArmendiCabinetStudioPro::DoorEditorPro) && ::ArmendiCabinetStudioPro::DoorEditorPro.enabled_definition?(d)
      begin
        base_rows = ::ArmendiCabinetStudioPro::DoorEditorPro.with_disabled(d) { dynamic_parts_for(inst) }
        return ::ArmendiCabinetStudioPro::DoorEditorPro.merge_rows(inst, base_rows)
      rescue => e
        puts("Door Editor PRO production bridge warning: #{e.message}")
      end
    end

    # v5.6.72 — Under-stairs cabinets are native geometry from Corner Editor and
    # do not have a catalogue JSON template. Their generated components are therefore
    # authoritative for Cut List / Nesting / Shop Drawing, including cut-angle metadata.
    if defined?(::ArmendiCabinetStudioPro::CornerCabinetEditorPro) && ::ArmendiCabinetStudioPro::CornerCabinetEditorPro.enabled_definition?(d) && (d.get_attribute('AJ_CORNER_EDITOR_PRO','under_stairs',false) rescue false)
      return ::ArmendiCabinetStudioPro::CornerCabinetEditorPro.merge_rows(inst, [])
    end

    # Corner Editor adds real custom/shelf components to ordinary catalogue corner
    # cabinets without replacing the proven base-template rows.
    if defined?(::ArmendiCabinetStudioPro::CornerCabinetEditorPro) && ::ArmendiCabinetStudioPro::CornerCabinetEditorPro.enabled_definition?(d)
      begin
        base_rows = ::ArmendiCabinetStudioPro::CornerCabinetEditorPro.with_disabled(d) { dynamic_parts_for(inst) }
        return ::ArmendiCabinetStudioPro::CornerCabinetEditorPro.merge_rows(inst, base_rows)
      rescue => e
        puts("Corner Cabinet Editor PRO production bridge warning: #{e.message}")
      end
    end

    # v5.6.55 — legacy hard bridge kept only as fallback for old/corrupt models.
    if source == 'component_finder'
      cf_rows = component_finder_parts_for(inst)
      wardrobe_pro_cf = (d.get_attribute(DICT,'wardrobe_pro_component',false) rescue false) || (d.get_attribute('AJ_WARDROBE_DESIGNER_PRO','wardrobe_editor_enabled',false) rescue false)
      if wardrobe_pro_cf && defined?(::ArmendiCabinetStudioPro::WardrobeDesignerPro)
        begin
          generated = ::ArmendiCabinetStudioPro::WardrobeDesignerPro.generated_component_rows(d)
          by_code={}
          cf_rows.each { |r| by_code[r['code'].to_s]=true unless r['code'].to_s.empty? }
          generated.each do |r|
            c=r['code'].to_s
            idx=(!c.empty? ? cf_rows.index { |x| x['code'].to_s==c } : nil)
            if idx
              cf_rows[idx]=r.dup
            else
              cf_rows << r.dup
            end
            by_code[c]=true unless c.empty?
          end
          if generated.empty?
            Array(::ArmendiCabinetStudioPro::WardrobeDesignerPro.wardrobe_production_snapshot(d)).each do |r|
              c=r['code'].to_s; next if !c.empty? && by_code[c]; cf_rows << r.dup; by_code[c]=true unless c.empty?
            end
          end
          cf_rows.each do |row|
            row['role_sq']=part_role_sq(row['role']); row['name']=part_name_sq(row['name'],row['role']); row['edge']=normalize_edge(row['edge']||{}); row['edge_m']=edge_length_m_for(row)
          end
          d.set_attribute(DICT,'wardrobe_parts_json',JSON.generate(generated)); d.set_attribute(DICT,'wardrobe_parts_count',generated.length); d.set_attribute(DICT,'wardrobe_optimizer_live_sync',true); d.set_attribute(DICT,'wardrobe_component_finder_bridge','5.6.55')
        rescue => e
          puts("AJ Cabinet CF+Wardrobe hard bridge warning: #{e.message}")
        end
      end
      return cf_rows
    end

    # v5.6.53 — Garderoba PRO live production bridge.
    # Never trust only a cached wardrobe_parts_json: shelves/dividers/drawer fillers
    # created by Garderoba PRO must be visible to Cut List/Nesting immediately.
    wardrobe_pro = (d.get_attribute(DICT,'wardrobe_pro_component',false) rescue false) ||
                   (d.get_attribute('AJ_WARDROBE_DESIGNER_PRO','wardrobe_editor_enabled',false) rescue false)
    if wardrobe_pro && defined?(::ArmendiCabinetStudioPro::WardrobeDesignerPro)
      begin
        live_rows = ::ArmendiCabinetStudioPro::WardrobeDesignerPro.wardrobe_production_snapshot(d)
        if live_rows.is_a?(Array) && !live_rows.empty?
          d.set_attribute(DICT,'wardrobe_parts_json',JSON.generate(live_rows))
          d.set_attribute(DICT,'wardrobe_parts_count',live_rows.length)
          d.set_attribute(DICT,'part_count',live_rows.length)
          d.set_attribute(DICT,'wardrobe_optimizer_live_sync',true)
        end
      rescue => e
        puts("AJ Cabinet wardrobe live Cut List bridge warning: #{e.message}")
      end
    end

    wardrobe_rows = parse_json_attribute(d,'wardrobe_parts_json',[])
    if !wardrobe_rows.to_a.empty?
      wardrobe_rows.to_a.each do |r|
        row = r.dup
        row['role_sq'] = part_role_sq(row['role'])
        row['name'] = part_name_sq(row['name'], row['role'])
        row['edge'] = normalize_edge(row['edge'] || {})
        row['edge_m'] = edge_length_m_for(row)
        rows << row
      end
      return rows
    end

    role_profile = role_material_profile_for_definition(d)
    if source == 'catalog'
      payload = load_template(code, source)
      base_dims = payload['base_dims'].map(&:to_f)
      payload['parts'].each do |p|
        vals = interpolated_part(p,dims,base_dims)
        role = p['role'].to_s
        fixed_technical = %w[GlassPane GlassFrameStile GlassFrameRail].include?(role)
        role_kind = material_role_for({'role'=>role,'name'=>p['name'].to_s})
        rv = role_profile[role_kind] || {}
        part_material = fixed_technical ? p['material'].to_s : (rv['material'].to_s.empty? ? d.get_attribute(DICT,'material',p['material']).to_s : rv['material'].to_s)
        part_decor = fixed_technical ? p['decor'].to_s : (rv['decor'].to_s.empty? ? d.get_attribute(DICT,'decor',p['decor']).to_s : rv['decor'].to_s)
        category_text = p['category'].to_s.downcase
        base = {
          'code'=>p['code'],'name'=>part_name_sq(p['name'],role),'role'=>role,'role_sq'=>part_role_sq(role),'length'=>vals[0],'width'=>vals[1],'thickness'=>vals[2],
          'quantity'=>[p['quantity'].to_i,1].max,'material'=>part_material,
          'decor'=>part_decor,'grain'=>p['grain'].to_s,'edge'=>p['edge'] || {},
          'category'=>p['category'],'notes'=>p['notes'].to_s,'ops'=>p['ops'] || [],'nestable'=>category_text !~ /hardware|mekaniz|profil|xham|glass/
        }
        eff = apply_part_values(base, overrides[p['code'].to_s] || {})
        apply_front_row_override!(eff, overrides[p['code'].to_s] || {}) if role == 'Front'
        if !(overrides[p['code'].to_s].is_a?(Hash) && overrides[p['code'].to_s]['thickness'].to_f > 0) && !fixed_technical && rv['thickness'].to_f > 0
          eff['thickness'] = rv['thickness'].to_f.round(3)
        end
        sig = visual_for_part(visual_map, p['code'].to_s)
        eff['sketchup_material'] = sig['name'].to_s
        eff['sketchup_color'] = sig['color'].to_s
        eff['sketchup_texture'] = sig['texture'].to_s
        eff['edge_m'] = edge_length_m_for(eff)
        eff['overridden'] = overrides.key?(p['code'].to_s)
        eff['ops'] = Array(eff['ops']) + hardware_ops_for_part(inst, eff)
        rows << eff
      end
    else
      payload = load_template(code, source)
      bw = payload['w'].to_f; bh = payload['h'].to_f; bd = payload['dp'].to_f
      sx = dims[0] / [bw,1].max; sy = dims[2] / [bd,1].max; sz = dims[1] / [bh,1].max
      gola_enabled = d.get_attribute(DICT,'gola_enabled',true) ? true : false
      no_gola_front_layout = gola_enabled ? {} : gola_disabled_front_layout(payload, dims)

      # v5.6.78 — PRODUCTION TRUTH FOR VERTICAL GOLA SIDE RECESS.
      # The 3D builder shortens the active structural side at the FRONT by an exact mm
      # value (normally 18 mm). Historically the payload BOM still reported the old
      # depth, so Nesting/Optimizer could cut the pre-edit dimension. Mirror the same
      # explicit manufacturing rule here before sorting L/W/T. This is deliberately
      # limited to vertical appliance GOLA (fridge/oven/microwave/tall appliance) and
      # only to SideLeft/SideRight; decorative filler/end panels remain untouched.
      prod_gola_orientation = d.get_attribute(DICT,'gola_orientation',payload.dig('gola','orientation')).to_s
      prod_gola_placement = d.get_attribute(DICT,'gola_placement',payload.dig('gola','placement')).to_s
      prod_gola_side = d.get_attribute(DICT,'gola_side','auto').to_s.downcase
      if prod_gola_side.empty? || prod_gola_side == 'auto'
        pl = prod_gola_placement.downcase
        prod_gola_side = pl.include?('majtas') ? 'left' : (pl.include?('djathtas') ? 'right' : '')
      end
      prod_side_recess_enabled = gola_enabled &&
        bool_value(d.get_attribute(DICT,'gola_vertical_side_recess_enabled',false), false) &&
        prod_gola_orientation.downcase.start_with?('vertical') && appliance_vertical_gola_payload?(payload)
      prod_side_recess_mm = d.get_attribute(DICT,'gola_side_front_recess_mm',18.0).to_f
      prod_side_recess_mm = 18.0 if prod_side_recess_mm <= 0.0

      payload['p'].each do |p|
        role = p['r'].to_s
        s0 = (p['s'] || [1,1,1]).map(&:to_f)
        if role == 'GolaProfile'
          next unless gola_enabled
          # One production row per complete GOLA extrusion. WEB identifies the actual
          # profile; lip/web solids are only the 3D section representation inside the
          # nested GOLA component and must not become separate BOM/Cut List parts.
          next unless p['c'].to_s.end_with?('-WEB')
          scaled = if payload.dig('gola','orientation').to_s.downcase.start_with?('vertical')
                     [s0[0], s0[1], s0[2]*sz]
                   else
                     [s0[0], s0[1]*sx, s0[2]]
                   end
          length_mm = scaled.max.to_f.round(3)
          profile_kind = p['n'].to_s.downcase.include?('central') ? 'Central' : (p['n'].to_s.downcase.include?('upper') ? 'Upper' : 'Vertical')
          profile_label_sq = profile_kind == 'Upper' ? 'Sipër' : (profile_kind == 'Central' ? 'Qendror' : 'Vertikal')
          sys_id = d.get_attribute(DICT,'gola_profile_system','AJ_STANDARD_CLEAN').to_s
          sys_id = 'AJ_STANDARD_CLEAN' if sys_id.empty? || sys_id == 'GOLA-E'
          sys = GOLA_PROFILE_SYSTEMS[sys_id] || GOLA_PROFILE_SYSTEMS['AJ_STANDARD_CLEAN']
          section_key = case profile_kind
                        when 'Upper' then sys['upper']
                        when 'Central' then sys['central']
                        else appliance_vertical_gola_payload?(payload) ? sys['vertical_fridge'] : sys['vertical_tall']
                        end
          section = GOLA_TECH[section_key] || GOLA_TECH['upper']
          rgb = p['m'] || [158,162,164]
          color = '#%02X%02X%02X' % rgb.map(&:to_i)
          base = {
            'code'=>p['c'].to_s.sub(/-WEB$/,''), 'name'=>"Profili GOLA #{profile_label_sq.downcase} — komponent", 'role'=>'GolaProfile','role_sq'=>'Profili GOLA',
            'length'=>length_mm, 'width'=>(section['section_depth_mm'] || section['projection_mm'] || section['overall_width_mm'] || 24.5).to_f,
            'thickness'=>(section['section_height_mm'] || section['overall_depth_mm'] || section['section_envelope_mm'] || 0).to_f, 'quantity'=>1,
            'material'=>'Aluminium GOLA', 'decor'=>d.get_attribute(DICT,'profile_finish','').to_s,
            'grain'=>'', 'edge'=>{}, 'category'=>'Profil GOLA', 'notes'=>"Komponent i vetëm GOLA • #{section['manufacturer']} #{section['code']} • #{payload.dig('gola','orientation')} • #{d.get_attribute(DICT,'gola_placement',payload.dig('gola','placement')).to_s}",
            'ops'=>[], 'nestable'=>false, 'profile_type'=>"#{profile_label_sq} / #{section['manufacturer']} #{section['code']}",
            'stock_lengths_mm'=>(section['stock_lengths_mm'] || GOLA_TECH.dig('vertical','stock_lengths_mm') || [])
          }
          eff = apply_part_values(base, overrides[p['c'].to_s] || {})
          eff['sketchup_material'] = "GOLA #{d.get_attribute(DICT,'profile_finish','').to_s}"
          eff['sketchup_color'] = color
          eff['edge_m'] = 0.0
          eff['overridden'] = false
          rows << eff
          next
        end

        scaled = [s0[0]*sy, s0[1]*sx, s0[2]*sz]

        # v5.6.78 — if the GOLA editor shortened the structural side, production
        # dimensions MUST use the same real depth. Example: D 560 - 18 = 542 mm.
        # Apply before part overrides so an explicit manual panel override can still
        # intentionally win. The physical panel is shortened from the front only;
        # cut size only needs the resulting depth.
        if prod_side_recess_enabled &&
           ((prod_gola_side == 'left' && role == 'SideLeft') || (prod_gola_side == 'right' && role == 'SideRight'))
          max_recess = [scaled[0].to_f - 1.0, 0.0].max
          recess = [[prod_side_recess_mm, 0.0].max, max_recess].min
          if recess > 0.001
            scaled[0] = scaled[0].to_f - recess
          end
        end

        if !gola_enabled && role == 'Front'
          adj = no_gola_front_layout[p['c'].to_s] || {}
          scaled[2] = adj['height'].to_f if adj['height']
          scaled[1] = adj['width'].to_f if adj['width']
        end
        sorted = scaled.sort.reverse
        role_kind = material_role_for({'role'=>role,'name'=>p['n'].to_s})
        rv = role_profile[role_kind] || {}
        role_material = rv['material'].to_s.empty? ? d.get_attribute(DICT,'material','').to_s : rv['material'].to_s
        role_decor = rv['decor'].to_s.empty? ? d.get_attribute(DICT,'decor','').to_s : rv['decor'].to_s
        role_category = p['category'] || 'Panel'
        role_nestable = true
        if role == 'GlassPane'
          role_material = 'Xham i tymosur'
          role_decor = 'Smoked / Tinted Black'
          role_category = 'Xham'
          role_nestable = false
        elsif %w[GlassFrameStile GlassFrameRail].include?(role)
          role_material = 'Profil alumini'
          role_decor = 'E zezë mat'
          role_category = 'Profil alumini / Kornizë xhami'
          role_nestable = false
        end
        base = {
          'code'=>p['c'],'name'=>part_name_sq(p['n'],role),'role'=>role,'role_sq'=>part_role_sq(role),'length'=>sorted[0].round(3),'width'=>sorted[1].round(3),'thickness'=>sorted[2].round(3),
          'quantity'=>1,'material'=>role_material,'decor'=>role_decor,
          'grain'=>'','edge'=>{},'category'=>role_category,
          'notes'=>p['notes'].to_s,'ops'=>(gola_enabled && %w[SideLeft SideRight].include?(role) ? gola_horizontal_notches(payload,dims,{'gola_profile_system'=>d.get_attribute(DICT,'gola_profile_system','AJ_STANDARD_CLEAN')}).map{|n| {'type'=>'GOLA_NOTCH','profile'=>"#{n['manufacturer']} #{n['code']}",'depth_mm'=>n['depth'],'height_mm'=>n['z1'].to_f-n['z0'].to_f,'radius_mm'=>n['radius'],'z0_mm'=>n['z0'],'z1_mm'=>n['z1']} } : []),'nestable'=>role_nestable
        }
        eff = apply_part_values(base, overrides[p['c'].to_s] || {})
        apply_front_row_override!(eff, overrides[p['c'].to_s] || {}) if role == 'Front'
        if !(overrides[p['c'].to_s].is_a?(Hash) && overrides[p['c'].to_s]['thickness'].to_f > 0) && role_nestable && rv['thickness'].to_f > 0
          eff['thickness'] = rv['thickness'].to_f.round(3)
        end
        sig = visual_for_part(visual_map, p['c'].to_s)
        eff['sketchup_material'] = sig['name'].to_s
        eff['sketchup_color'] = sig['color'].to_s
        eff['sketchup_texture'] = sig['texture'].to_s
        eff['edge_m'] = edge_length_m_for(eff)
        eff['overridden'] = overrides.key?(p['c'].to_s)
        eff['ops'] = Array(eff['ops']) + hardware_ops_for_part(inst, eff)
        rows << eff
      end
    end
    if d.get_attribute(DICT,'shelf_override_active',false)
      cnt=d.get_attribute(DICT,'shelf_count',0).to_i
      spec=parse_json_attribute(d,'shelf_spec_json',{})
      rows.reject!{|r| r['role'].to_s=='Shelf'}
      shelf_entities=part_entities_recursive(d.entities).select do |e|
        e.respond_to?(:get_attribute) && e.get_attribute(PART_DICT,'role','').to_s=='Shelf' && e.get_attribute(PART_DICT,'code','').to_s.start_with?('AJ-SHELF-')
      end.sort_by{|e| e.get_attribute(PART_DICT,'code','').to_s}
      if cnt>0 && !spec.empty?
        cnt.times do |i|
          code=format('AJ-SHELF-%02d',i+1)
          ent=shelf_entities.find{|e| e.get_attribute(PART_DICT,'code','').to_s==code}
          ov=overrides[code].is_a?(Hash) ? overrides[code] : {}
          length=ent ? ent.get_attribute(PART_DICT,'cut_length_mm',spec['length']).to_f : spec['length'].to_f
          width=ent ? ent.get_attribute(PART_DICT,'cut_width_mm',spec['width']).to_f : spec['width'].to_f
          thick=ent ? ent.get_attribute(PART_DICT,'cut_thickness_mm',spec['thickness']).to_f : spec['thickness'].to_f
          base_edge=ent ? (parse_json_attribute(ent,'edge_json',{}) rescue {}) : (JSON.parse(spec['edge_json'].to_s) rescue {})
          edge_val=ov.key?('edge') ? normalize_edge(ov['edge']) : normalize_edge(base_edge)
          material_val=ov['material'].to_s.empty? ? (ent ? ent.get_attribute(PART_DICT,'material',spec['material']).to_s : spec['material'].to_s) : ov['material'].to_s
          decor_val=ov['decor'].to_s.empty? ? (ent ? ent.get_attribute(PART_DICT,'decor',spec['decor']).to_s : spec['decor'].to_s) : ov['decor'].to_s
          sig=visual_for_part(visual_map,code)
          row={'code'=>code,'name'=>"Rafti #{i+1}",'role'=>'Shelf','role_sq'=>'Rafti','length'=>length,'width'=>width,'thickness'=>thick,'quantity'=>1,
            'material'=>material_val,'decor'=>decor_val,'grain'=>'Sipas gjatësisë','edge'=>edge_val,'category'=>'Panel','notes'=>'Raft dinamik individual — shfaqet veçmas në Kantim','ops'=>[],'nestable'=>true,
            'sketchup_material'=>sig['name'].to_s,'sketchup_color'=>sig['color'].to_s,'sketchup_texture'=>sig['texture'].to_s,'overridden'=>overrides.key?(code)}
          row['edge_m']=edge_length_m_for(row)
          rows << row
        end
      end
    end
    col=parse_json_attribute(d,'column_adjustment_json',{})
    Array(col['top_fronts']).each do |fr|
      row=rows.find{|r| r['code'].to_s==fr['code'].to_s}
      row['length']=fr['new_length'].to_f if row && fr['new_length'].to_f>0
    end
    rows.concat(accessory_rows_for(inst))
    rows.each_with_index do |row, i|
      row['role_sq'] ||= part_role_sq(row['role'])
      row['name'] = part_name_sq(row['name'], row['role'], i + 1) if row['name'].to_s.strip.empty? || row['name'].to_s =~ /P\d{3}-/i
    end
    rows
  end

  # v5.6.60 — identitet fizik i materialit për optimizer.
  # SketchUp/AJ mund të krijojë emra të ndryshëm për të njëjtën pllakë vetëm nga roli,
  # p.sh. ..._Bottom, ..._Shelf, ..._Top. Këto suffix-e NUK duhet ta ndajnë
  # materialin në pllaka të veçanta. Ruajmë dallimin MDF/HDF/Iverpllak/material real.
  def canonical_panel_material_name(row)
    raw = row['sketchup_material'].to_s.strip
    raw = row['material'].to_s.strip if raw.empty?
    n = raw.downcase.tr('\\','/').strip
    n = File.basename(n) if n.include?('/')
    n = n.gsub(/[._-]+/, ' ').gsub(/\s+/, ' ').strip
    n = n.sub(/\Aaj\s+/, '')
    roles = '(?:body|panel|part|side\s*(?:l|r|left|right)?|sideleft|sideright|ana\s*(?:majtas|djathtas)?|bottom|fund|top|tavan|shelf|raft|divider|ndarje|back|shpin[ëe]?|front|door|der[ëe]|drawer\s*(?:side|back|bottom|front)?|sirtar(?:i)?(?:\s*(?:an[ëe]sore|prapa|fund|front))?|filler|stretcher|crossbar|travers[ëe]?|appliance\s*support\s*(?:top|bottom)|appliancesupport(?:top|bottom))'
    # Prefix roli: BODY_Iverpllak..., Shelf Iverpllak...
    3.times { n = n.sub(/\A#{roles}\s+/, '').strip }
    # Suffix roli: ..._Bottom, ..._Shelf, ..._Front etj.
    4.times { n = n.sub(/\s+#{roles}(?:\s*\d+)?\z/, '').strip }
    n.gsub(/\s+/, ' ').strip
  rescue
    row['sketchup_material'].to_s.strip.downcase
  end

  def panel_finish_identity(row)
    tex = row['sketchup_texture'].to_s.strip.tr('\\','/').downcase
    base = canonical_panel_material_name(row)
    return (base.empty? ? "texture:#{tex}" : "material:#{base}|texture:#{tex}") unless tex.empty?
    color = row['sketchup_color'].to_s.strip.upcase
    # Emri bazë + RGB: i njëjti material me suffix role të ndryshme bashkohet;
    # MDF/HDF/Iverpllak ose dekore realisht të ndryshme mbeten të ndara.
    return "material:#{base}|color:#{color}" unless base.empty? || !color.match?(/\A#[0-9A-F]{6}\z/)
    decor = row['decor'].to_s.strip.downcase
    return "material:#{base}|decor:#{decor}" unless base.empty? || decor.empty? || ['none','pa dekor','sipas material editor','default','—','-'].include?(decor)
    return "material:#{base}" unless base.empty?
    return "color:#{color}" if color.match?(/\A#[0-9A-F]{6}\z/)
    "decor:#{decor}"
  end

  def physical_panel_group_key(row)
    if row['production_material_real'] || !row['machine_material'].to_s.strip.empty?
      ident = row['machine_material'].to_s.strip
      ident = row['material'].to_s.strip if ident.empty?
      return ["machine_real:#{ident.downcase}", row['thickness'].to_f.round(2)]
    end
    [panel_finish_identity(row), row['thickness'].to_f.round(2)]
  end

  def production_requirements(rows, edge_summary = nil)
    all = Array(rows)
    panels = all.select { |r| r['nestable'] != false && r['length'].to_f > 0 && r['width'].to_f > 0 }
    panel_groups = panels.group_by { |r| physical_panel_group_key(r) }.map do |_key, items|
      rep = items.first || {}
      qty = items.sum { |r| [r['quantity'].to_i, 1].max }
      area = items.sum { |r| r['length'].to_f * r['width'].to_f * [r['quantity'].to_i, 1].max / 1_000_000.0 }
      {
        'material'=>rep['material'].to_s, 'decor'=>rep['decor'].to_s, 'sketchup_material'=>rep['sketchup_material'].to_s, 'color'=>rep['sketchup_color'].to_s, 'thickness_mm'=>rep['thickness'].to_f.round(2),
        'pieces'=>qty, 'net_area_m2'=>area.round(3)
      }
    end.sort_by { |r| [-r['net_area_m2'].to_f, r['material'].to_s] }

    non_panels = all.select { |r| r['nestable'] == false }
    hardware_groups = non_panels.reject { |r| r['role'].to_s == 'GolaProfile' }.group_by do |r|
      [r['role'].to_s, r['code'].to_s, r['name'].to_s, r['material'].to_s]
    end.map do |key, items|
      qty = items.sum { |r| [r['quantity'].to_i, 1].max }
      length_m = items.sum { |r| r['length'].to_f * [r['quantity'].to_i, 1].max / 1000.0 }
      {'role'=>key[0], 'code'=>key[1], 'name'=>key[2], 'material'=>key[3], 'quantity'=>qty, 'linear_m'=>length_m.round(3)}
    end.sort_by { |r| [r['role'].to_s, r['name'].to_s] }

    gola_groups = all.select { |r| r['role'].to_s == 'GolaProfile' }.group_by do |r|
      [r['code'].to_s, r['name'].to_s, r['decor'].to_s, r['profile_type'].to_s]
    end.map do |key, items|
      qty = items.sum { |r| [r['quantity'].to_i, 1].max }
      meters = items.sum { |r| r['length'].to_f * [r['quantity'].to_i, 1].max / 1000.0 }
      {'code'=>key[0], 'name'=>key[1], 'finish'=>key[2], 'profile_type'=>key[3], 'quantity'=>qty, 'linear_m'=>meters.round(3)}
    end

    abs_rows = Array(edge_summary)
    legs = hardware_groups.select { |r| r['role'].to_s == 'HardwareFoot' }.sum { |r| r['quantity'].to_i }
    handles = hardware_groups.select { |r| r['role'].to_s == 'HardwareHandle' }.sum { |r| r['quantity'].to_i }
    hinges = hardware_groups.select { |r| r['role'].to_s == 'HardwareHinge' }.sum { |r| r['quantity'].to_i }
    drawer_systems = hardware_groups.select { |r| r['role'].to_s == 'HardwareDrawerSystem' }.sum { |r| r['quantity'].to_i }
    mechanisms = hardware_groups.select { |r| r['role'].to_s == 'HardwareMechanism' }.sum { |r| r['quantity'].to_i }
    {
      'panels'=>panel_groups,
      'abs'=>abs_rows,
      'hardware'=>hardware_groups,
      'gola'=>gola_groups,
      'totals'=>{
        'panel_pieces'=>panels.sum { |r| [r['quantity'].to_i,1].max },
        'panel_net_area_m2'=>panel_groups.sum { |r| r['net_area_m2'].to_f }.round(3),
        'abs_m'=>abs_rows.sum { |r| r['meters'].to_f }.round(3),
        'gola_m'=>gola_groups.sum { |r| r['linear_m'].to_f }.round(3),
        'legs'=>legs, 'handles'=>handles, 'hinges'=>hinges, 'drawer_systems'=>drawer_systems, 'mechanisms'=>mechanisms
      }
    }
  end

  def cut_list_data
    rows = []
    model_cabinet_instances.each_with_index do |inst, idx|
      name = inst.definition.get_attribute(DICT, 'name', inst.definition.name)
      production_material_truth_rows(inst, dynamic_parts_for(inst)).each do |p|
        rows << p.merge({'position'=>idx+1,'cabinet'=>name,'pid'=>persistent_id(inst)})
      end
      # Hardware i konfiguruar (mentesha, sisteme sirtarësh, mekanizma) është pjesë e së
      # njëjtës listë prodhimi, që sasitë e furnizimit të jenë reale dhe jo vetëm paneli.
      hardware_rows_for(inst).each do |p|
        rows << p.merge({'position'=>idx+1,'cabinet'=>name,'pid'=>persistent_id(inst)})
      end
    end
    # Merge AJ CNC Machining Studio operations stored on the real SketchUp part.
    # This keeps Cut List, labels, barcode packages and downstream exports on one part identity.
    cnc_merge_ops_into_rows!(rows) if respond_to?(:cnc_merge_ops_into_rows!)

    totals = {
      'cabinets'=>model_cabinet_instances.length,
      'lines'=>rows.length,
      'pieces'=>rows.sum { |r| r['quantity'].to_i },
      'area_m2'=>rows.select{|r| r['nestable'] != false}.sum { |r| r['length'].to_f*r['width'].to_f*r['quantity'].to_i/1_000_000.0 }.round(3),
      'edge_m'=>rows.sum { |r| r['edge_m'].to_f }.round(3),
      'gola_profile_m'=>rows.select{|r| r['role']=='GolaProfile'}.sum { |r| r['length'].to_f*r['quantity'].to_i/1000.0 }.round(3)
    }
    color_groups = rows.select{|r| r['nestable'] != false}.group_by { |r| physical_panel_group_key(r) }.map do |_key, items|
      rep = items.first || {}
      {'material'=>rep['sketchup_material'].to_s.empty? ? rep['material'].to_s : rep['sketchup_material'].to_s,'color'=>rep['sketchup_color'].to_s,'thickness'=>rep['thickness'].to_f.round(2),'pieces'=>items.sum{|x|x['quantity'].to_i},'area_m2'=>items.sum{|x|x['length'].to_f*x['width'].to_f*x['quantity'].to_i/1_000_000.0}.round(3)}
    end
    edge_groups = Hash.new { |h,k| h[k] = 0.0 }
    rows.each do |r|
      e = normalize_edge(r['edge'])
      side_lengths = {'top'=>r['length'].to_f,'bottom'=>r['length'].to_f,'left'=>r['width'].to_f,'right'=>r['width'].to_f}
      side_lengths.each do |side,len|
        code = e[side].to_s
        next if code.empty? || code.downcase == 'none'
        edge_groups[[code,e['material'],e['thickness_mm']]] += len*r['quantity'].to_i/1000.0
      end
    end
    edge_summary = edge_groups.map { |k,v| {'edge'=>k[0],'material'=>k[1],'thickness_mm'=>k[2],'meters'=>v.round(3)} }
    requirements = production_requirements(rows, edge_summary)
    {'rows'=>rows,'totals'=>totals,'color_groups'=>color_groups,'edge_summary'=>edge_summary,'requirements'=>requirements}
  end

  def gola_profile_optimization(kerf_mm = 3.0)
    profiles = cut_list_data['rows'].select { |r| r['role'].to_s == 'GolaProfile' }
    grouped = profiles.group_by { |r| [r['decor'].to_s, r['profile_type'].to_s, Array(r['stock_lengths_mm']).map(&:to_f).sort] }
    results = []
    grouped.each do |(finish, profile_type, stock_lengths), rows|
      cuts = rows.flat_map { |r| [r['quantity'].to_i,1].max.times.map { r['length'].to_f } }.sort.reverse
      candidates = stock_lengths.reject { |x| x <= 0 }
      candidates = profile_type.to_s.downcase.include?('vertical') ? [2350.0,2550.0] : [2350.0,3900.0] if candidates.empty?
      bars = []
      cuts.each do |cut|
        placed = false
        bars.each do |bar|
          needed = cut + (bar['cuts'].empty? ? 0.0 : kerf_mm)
          if bar['remaining'] + 0.001 >= needed
            bar['cuts'] << cut
            bar['used'] += needed
            bar['remaining'] -= needed
            placed = true
            break
          end
        end
        next if placed
        stock = candidates.find { |len| len + 0.001 >= cut } || candidates.max || cut
        bar = {'finish'=>finish,'profile_type'=>profile_type,'stock_length'=>stock,'cuts'=>[cut],'used'=>cut,'remaining'=>stock-cut}
        bars << bar
      end
      bars.each_with_index do |bar, idx|
        results << bar.merge('bar_no'=>idx+1,'waste_pct'=>(bar['stock_length']>0 ? bar['remaining']/bar['stock_length']*100.0 : 0.0).round(2))
      end
    end
    results
  end

  def export_gola_optimization_csv
    rows = gola_profile_optimization
    path = save_panel('Ruaj optimizimin e profileve GOLA', 'AJ_Cabinet_GOLA_Profile_Optimization.csv', '.csv', nil)
    return unless path
    CSV.open(path, 'wb') do |csv|
      csv << ['Finish','Tipi profilit','Shufra','Gjatësia shufrës mm','Prerjet mm','Përdorur mm','Mbetje mm','Humbje %']
      rows.each do |r|
        csv << [r['finish'],r['profile_type'],r['bar_no'],r['stock_length'],r['cuts'].map{|x|x.round(2)}.join(' + '),r['used'].round(2),r['remaining'].round(2),r['waste_pct']]
      end
    end
    UI.messagebox("Optimizimi GOLA u ruajt:\n#{path}")
  end

  def printable_html(title, subtitle, body)
    project=project_data
    <<~HTML
    <!doctype html><html lang="sq"><head><meta charset="utf-8"><title>#{CGI.escapeHTML(title)}</title>
    <style>@page{size:A4;margin:10mm}*{box-sizing:border-box}body{font-family:Arial,sans-serif;color:#17243a;margin:0}header{border-bottom:3px solid #173b63;padding-bottom:8px;margin-bottom:12px;display:flex;justify-content:space-between}h1{font-size:20px;margin:0;color:#173b63}h2{font-size:15px;color:#173b63;margin:16px 0 7px}.small{font-size:9pt;color:#66788d}table{width:100%;border-collapse:collapse;font-size:8.5pt}th{background:#173b63;color:white}th,td{border:1px solid #d3dce6;padding:5px;text-align:left}.badge{display:inline-block;border:1px solid #9fb0c1;border-radius:10px;padding:2px 6px}.pagebreak{break-before:page}.right{text-align:right}.edge{font-weight:700;color:#b45309}</style></head><body>
    <header><div><h1>AJ CABINET PRODUCTION SYSTEM</h1><div>#{CGI.escapeHTML(title)}</div></div><div class="right"><b>#{CGI.escapeHTML(project['name'].to_s)}</b><br><span class="small">#{Time.now.strftime('%d.%m.%Y %H:%M')}</span></div></header>
    <div class="small">Klienti: #{CGI.escapeHTML(project['client'].to_s)} • Projekt ID: #{CGI.escapeHTML(project['id'].to_s)}</div>
    #{subtitle.to_s.empty? ? '' : "<p>#{CGI.escapeHTML(subtitle.to_s)}</p>"}
    #{body}
    <script>window.print()</script></body></html>
    HTML
  end

  def open_print_report(title, filename, body, subtitle='')
    dir=File.join(Sketchup.temp_dir,'AJ_Cabinet_Reports'); FileUtils.mkdir_p(dir)
    path=File.join(dir,filename)
    File.binwrite(path,printable_html(title,subtitle,body).encode('UTF-8'))
    UI.openURL("file:///#{path.tr('\\','/')}")
    path
  end

  def print_requirements_report(nesting_data = nil)
    data = cut_list_data
    req = data['requirements'] || {}
    t = req['totals'] || {}
    body = '<h2>Lista e plotë e materialeve për prodhim</h2>'
    body << "<table><tbody><tr><th>Panele neto</th><td>#{t['panel_pieces']} copë • #{t['panel_net_area_m2']} m²</td></tr><tr><th>ABS</th><td>#{t['abs_m']} m</td></tr><tr><th>Profile GOLA</th><td>#{t['gola_m']} m</td></tr><tr><th>Këmbë</th><td>#{t['legs']} copë</td></tr><tr><th>Doreza</th><td>#{t['handles']} copë</td></tr><tr><th>Mentesha</th><td>#{t['hinges']} copë</td></tr><tr><th>Sisteme sirtarësh</th><td>#{t['drawer_systems']} set</td></tr><tr><th>Mekanizma</th><td>#{t['mechanisms']} set/copë</td></tr></tbody></table>"

    body << '<h2>Panelet / materialet</h2><table><thead><tr><th>Substrati</th><th>Dekori</th><th>Materiali SketchUp</th><th>Trash.</th><th>Pjesë</th><th>m² neto</th></tr></thead><tbody>'
    body << Array(req['panels']).map { |r| "<tr><td>#{CGI.escapeHTML(r['material'].to_s)}</td><td>#{CGI.escapeHTML(r['decor'].to_s)}</td><td>#{CGI.escapeHTML(r['sketchup_material'].to_s)}</td><td>#{r['thickness_mm']} mm</td><td>#{r['pieces']}</td><td>#{r['net_area_m2']}</td></tr>" }.join
    body << '</tbody></table>'

    body << '<h2>ABS / kantimi</h2><table><thead><tr><th>Tipi</th><th>Materiali</th><th>Trash.</th><th>Metra</th></tr></thead><tbody>'
    body << Array(req['abs']).map { |r| "<tr><td>#{CGI.escapeHTML(r['edge'].to_s)}</td><td>#{CGI.escapeHTML(r['material'].to_s)}</td><td>#{r['thickness_mm']} mm</td><td>#{r['meters']} m</td></tr>" }.join
    body << '</tbody></table>'

    body << '<h2>Mekanizma / këmbë / doreza / hardware</h2><table><thead><tr><th>Roli</th><th>Kodi</th><th>Artikulli</th><th>Materiali</th><th>Sasia</th><th>Metra</th></tr></thead><tbody>'
    body << Array(req['hardware']).map { |r| "<tr><td>#{CGI.escapeHTML(part_role_sq(r['role']))}</td><td>#{CGI.escapeHTML(r['code'].to_s)}</td><td>#{CGI.escapeHTML(r['name'].to_s)}</td><td>#{CGI.escapeHTML(r['material'].to_s)}</td><td>#{r['quantity']}</td><td>#{r['linear_m'].to_f > 0 ? r['linear_m'] : '—'}</td></tr>" }.join
    body << '</tbody></table>'

    unless Array(req['gola']).empty?
      body << '<h2>Profilet GOLA</h2><table><thead><tr><th>Kodi</th><th>Profili</th><th>Finish</th><th>Sasia prerje</th><th>Metra</th></tr></thead><tbody>'
      body << Array(req['gola']).map { |r| "<tr><td>#{CGI.escapeHTML(r['code'].to_s)}</td><td>#{CGI.escapeHTML(r['name'].to_s)}</td><td>#{CGI.escapeHTML(r['finish'].to_s)}</td><td>#{r['quantity']}</td><td>#{r['linear_m']}</td></tr>" }.join
      body << '</tbody></table>'
    end
    stock = nesting_data.is_a?(Hash) ? Array(nesting_data['stock']) : []
    unless stock.empty?
      body << '<h2>Pllakat reale nga Nesting-u</h2><table><thead><tr><th>Materiali / grupi</th><th>Trash.</th><th>Format</th><th>Pllaka</th><th>m² neto</th><th>m² stok</th><th>Rendiment</th><th>Humbje</th></tr></thead><tbody>'
      body << stock.map { |r| "<tr><td>#{CGI.escapeHTML(r['group'].to_s)}</td><td>#{r['thickness_mm']} mm</td><td>#{r['sheet_w_mm']}×#{r['sheet_h_mm']}</td><td><b>#{r['sheets']}</b></td><td>#{r['net_area_m2']}</td><td>#{r['stock_area_m2']}</td><td>#{r['yield_pct']}%</td><td>#{r['waste_pct']}%</td></tr>" }.join
      body << '</tbody></table>'
    end
    subtitle = stock.empty? ? 'Sasitë bazohen në pjesët dhe konfigurimet reale të korpuseve në model. Për numrin real të pllakave, gjenero Nesting-un para raportit.' : 'Raporti përfshin edhe numrin real të pllakave dhe humbjen sipas Nesting-ut të fundit.'
    open_print_report('Lista e plotë e materialeve / ABS / mekanizmave','AJ_Cabinet_Lista_Plotë_Materialeve.html',body,subtitle)
  end

  def export_requirements_csv(nesting_data = nil)
    req = cut_list_data['requirements'] || {}
    path = save_panel('Ruaj listën e plotë të materialeve', 'AJ_Cabinet_Lista_Plotë_Materialeve.csv', '.csv', nil)
    return unless path
    CSV.open(path, 'wb') do |csv|
      csv << ['SEKSION','ROL/KATEGORI','KOD','EMRI/MATERIALI','DEKORI','TRASHESIA_MM','SASIA','NJESIA','VLERA']
      Array(req['panels']).each { |r| csv << ['PANELE','Panel','',r['material'],r['decor'],r['thickness_mm'],r['pieces'],'m2_net',r['net_area_m2']] }
      Array(req['abs']).each { |r| csv << ['ABS',r['edge'],'',r['material'],'',r['thickness_mm'],'','m',r['meters']] }
      Array(req['hardware']).each { |r| csv << ['HARDWARE',r['role'],r['code'],r['name'],'','',r['quantity'],'cope',r['linear_m'].to_f > 0 ? r['linear_m'] : ''] }
      Array(req['gola']).each { |r| csv << ['GOLA','GolaProfile',r['code'],r['name'],r['finish'],'',r['quantity'],'m',r['linear_m']] }
      stock = nesting_data.is_a?(Hash) ? Array(nesting_data['stock']) : []
      stock.each { |r| csv << ['NESTING_STOCK','Pllaka',r['group'],"#{r['sheet_w_mm']}x#{r['sheet_h_mm']}",'',r['thickness_mm'],r['sheets'],'pllaka',"net=#{r['net_area_m2']}m2; stok=#{r['stock_area_m2']}m2; rendiment=#{r['yield_pct']}%; humbje=#{r['waste_pct']}%"] }
    end
    UI.messagebox("Lista e plotë u ruajt:
#{path}")
  end

  def print_abs_report
    data=cut_list_data
    rows=data['edge_summary'].to_a
    body="<h2>Lista e ABS / kantimit</h2><table><thead><tr><th>Tipi</th><th>Materiali</th><th>Trashësia</th><th>Metra</th></tr></thead><tbody>"+
      rows.map{|r|"<tr><td>#{CGI.escapeHTML(r['edge'].to_s)}</td><td>#{CGI.escapeHTML(r['material'].to_s)}</td><td>#{r['thickness_mm']} mm</td><td>#{r['meters']} m</td></tr>"}.join+"</tbody></table>"
    open_print_report('Raporti i ABS / kantimit','AJ_Cabinet_ABS_Report.html',body,'Kantet llogariten nga T/B/L/R të çdo paneli.')
  end

  def assembly_connector_plan(parts)
    rows=[]
    parts.each do |p|
      role=p['role'].to_s
      l=[p['length'].to_f,p['width'].to_f].max
      joints = case role
               when 'Bottom','Top' then 2
               when 'Stretcher','Divider','ShelfFixed','ApplianceSupportBottom','ApplianceSupportTop' then 2
               else 0
               end
      qty = joints > 0 ? joints * [2,(l/250.0).ceil].max : 0
      rows << {'part'=>p['name'],'code'=>p['code'],'qty'=>qty,'rule'=>'Preset montimi AJ - planifikim'} if qty>0
    end
    rows
  end

  def assembly_steps_for(inst)
    parts=dynamic_parts_for(inst)
    roles=parts.group_by{|p|p['role'].to_s}
    steps=[]
    add=lambda{|title,rs,note| selected=rs.flat_map{|r|roles[r].to_a}; steps << {'title'=>title,'parts'=>selected,'note'=>note} unless selected.empty?}
    add.call('Kontrollo kodet, dimensionet, ABS dhe faqet e dukshme', roles.keys, 'Kontroll para montimit; krahaso etiketën me Cut List.')
    add.call('Monto fundin dhe anësoret', %w[Bottom SideLeft SideRight], 'Mbaj diagonalen dhe këndin 90°.')
    add.call('Monto tavanin / traversat', %w[Top Stretcher], 'Respekto pozicionin parametrik dhe frontin.')
    add.call('Monto ndarëset dhe mbështetëset e pajisjeve', %w[Divider ShelfFixed ApplianceSupportBottom ApplianceSupportTop], 'Mos ndrysho zonat e furrës/mikrovalës/frigoriferit.')
    add.call('Monto shpinën', %w[Back], 'Kontrollo rabatin/kanalin dhe diagonalet para fiksimit.')
    add.call('Monto këmbët dhe kapëset e cokllës', %w[TechnicalLeg Plinth], 'Nivelimi final bëhet pasi korpusi të jetë në pozicion.')
    add.call('Vendos raftet', %w[Shelf ShelfMovable], 'Raftet e lëvizshme: 4 mbajtëse për raft si preset fillestar.')
    add.call('Monto sirtarët dhe shinat', %w[Drawer DrawerBox], 'Përdor artikullin e zgjedhur të mekanizmit dhe udhëzimin e prodhuesit.')
    add.call('Monto frontet / xhamin / menteshat', %w[Front Glass], 'Rregullo fugat, hapjen dhe nivelin.')
    add.call('Monto GOLA, filler-at dhe panelet përfundimtare', %w[GolaProfile Filler EndPanel], 'Profilet GOLA montohen sipas profilit të ruajtur në korpus.')
    steps
  end

  # ---------------------------------------------------------------------------
  # RAPORTI TEKNIK I KORPUSEVE — EXPLODED / NJË NGA NJË
  # ---------------------------------------------------------------------------
  def technical_explosion_offset(role, ordinal = 0)
    n = ordinal.to_i
    case role.to_s
    when 'SideLeft' then [0.mm, -260.mm, 0.mm]
    when 'SideRight' then [0.mm, 260.mm, 0.mm]
    when 'Bottom' then [0.mm, 0.mm, -220.mm]
    when 'Top' then [0.mm, 0.mm, 260.mm]
    when 'Back' then [260.mm, 0.mm, 0.mm]
    when 'Front','GlassPane','GlassFrameStile','GlassFrameRail' then [-300.mm, 0.mm, (n % 5) * 35.mm]
    when 'Shelf','ShelfFixed','ShelfMovable' then [40.mm, 0.mm, ((n % 5) - 2) * 90.mm]
    when 'Divider' then [0.mm, ((n % 5) - 2) * 90.mm, 50.mm]
    when 'Stretcher' then [-80.mm, 0.mm, ((n % 4) - 1) * 95.mm]
    when 'Drawer','DrawerBox' then [-360.mm, ((n % 3) - 1) * 70.mm, ((n % 5) - 2) * 75.mm]
    when 'GolaProfile','GolaAssembly' then [-180.mm, 0.mm, 160.mm]
    when 'Plinth' then [-80.mm, 0.mm, -300.mm]
    when 'HardwareFoot' then [0.mm, ((n % 4) - 2) * 80.mm, -300.mm]
    when 'FillerPanel','EndPanel' then [0.mm, (n.even? ? -330.mm : 330.mm), 0.mm]
    when 'Hardware','HardwareHandle','HardwareRail' then [-420.mm, ((n % 4) - 2) * 55.mm, 0.mm]
    else
      [((n % 3) - 1) * 70.mm, ((n % 5) - 2) * 50.mm, ((n % 7) - 3) * 35.mm]
    end
  end

  def explode_entities_for_report!(entities, counter = {'i'=>0})
    entities.to_a.each do |entity|
      next unless entity && entity.valid?
      role = entity.respond_to?(:get_attribute) ? entity.get_attribute(PART_DICT,'role','').to_s : ''
      if !role.empty? && entity.respond_to?(:transform!)
        counter['i'] += 1
        off = technical_explosion_offset(role, counter['i'])
        entity.transform!(Geom::Transformation.translation(off))
        next
      end
      begin
        if entity.is_a?(Sketchup::Group)
          entity.make_unique if entity.respond_to?(:make_unique)
          explode_entities_for_report!(entity.entities, counter)
        elsif entity.is_a?(Sketchup::ComponentInstance)
          entity.make_unique if entity.respond_to?(:make_unique)
          explode_entities_for_report!(entity.definition.entities, counter)
        end
      rescue
      end
    end
    counter['i']
  end

  def capture_exploded_cabinet_image(inst, index, out_dir)
    model = Sketchup.active_model
    view = model.active_view
    cam = view.camera
    saved_camera = {
      'eye'=>cam.eye.clone, 'target'=>cam.target.clone, 'up'=>cam.up.clone,
      'perspective'=>cam.perspective?, 'fov'=>(cam.fov rescue nil), 'height'=>(cam.height rescue nil)
    }
    saved_selection = model.selection.to_a
    path = File.join(out_dir, format('cabinet_%03d_exploded.png', index.to_i + 1))
    model.start_operation('AJ Cabinet - Technical Exploded Capture', true)
    begin
      copy = model.active_entities.add_instance(inst.definition, inst.transformation)
      copy.make_unique if copy.respond_to?(:make_unique)
      # Move the temporary technical copy away from the actual project so only it
      # enters the exported frame. This operation is aborted after the image.
      copy.transform!(Geom::Transformation.translation([1_000_000.mm, 0, 0]))
      explode_entities_for_report!(copy.definition.entities)
      model.selection.clear
      model.selection.add(copy)
      view.zoom(copy)
      view.refresh
      opts = { filename: path, width: 1500, height: 1100, antialias: true, transparent: false }
      view.write_image(opts)
      raise 'SketchUp nuk krijoi imazhin e exploded view.' unless File.file?(path) && File.size?(path).to_i > 0
      path
    ensure
      model.abort_operation rescue nil
      begin
        restore = Sketchup::Camera.new(saved_camera['eye'], saved_camera['target'], saved_camera['up'], saved_camera['perspective'])
        if saved_camera['perspective'] && saved_camera['fov']
          restore.fov = saved_camera['fov'] rescue nil
        elsif saved_camera['height']
          restore.height = saved_camera['height'] rescue nil
        end
        view.camera = restore
        model.selection.clear
        saved_selection.each { |e| model.selection.add(e) if e && e.valid? }
        view.refresh
      rescue
      end
    end
  rescue
    begin model.abort_operation rescue nil end
    nil
  end

  def technical_exploded_svg(inst, parts)
    d = inst.definition
    w = d.get_attribute(DICT,'width_mm',0).to_f
    h = d.get_attribute(DICT,'height_mm',0).to_f
    dep = d.get_attribute(DICT,'depth_mm',0).to_f
    # Guaranteed fallback drawing: schematic exploded view from real part roles.
    panels = Array(parts).reject { |p| p['role'].to_s =~ /HardwareFoot|HardwareHandle|HardwareRail|Hardware$/ }
    by_role = panels.group_by { |p| p['role'].to_s }
    svg = []
    svg << '<svg viewBox="0 0 1000 620" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Pamje e shpërbërë teknike">'
    svg << '<rect width="1000" height="620" rx="18" fill="#f7fafc" stroke="#d8e2ec"/>'
    svg << '<g stroke="#173b63" stroke-width="3" fill="#ffffff">'
    # central carcass reference
    svg << '<rect x="350" y="150" width="300" height="320" fill="#eef3f8" stroke-dasharray="8 7"/>'
    # sides
    svg << '<rect x="125" y="170" width="110" height="280"/><line x1="235" y1="310" x2="350" y2="310"/>' if by_role['SideLeft']
    svg << '<rect x="765" y="170" width="110" height="280"/><line x1="650" y1="310" x2="765" y2="310"/>' if by_role['SideRight']
    # top / bottom
    svg << '<rect x="365" y="35" width="270" height="70"/><line x1="500" y1="105" x2="500" y2="150"/>' if by_role['Top']
    svg << '<rect x="365" y="520" width="270" height="70"/><line x1="500" y1="470" x2="500" y2="520"/>' if by_role['Bottom']
    # back / fronts
    svg << '<rect x="680" y="190" width="42" height="240" fill="#e6edf4"/><line x1="650" y1="310" x2="680" y2="310"/>' if by_role['Back']
    front_count = (by_role['Front'].to_a + by_role['GlassPane'].to_a).length
    [front_count, 4].min.times do |i|
      y=180+i*68
      svg << %Q(<rect x="25" y="#{y}" width="70" height="54" fill="#{by_role['GlassPane'].to_a[i] ? '#d9edf2' : '#ffffff'}"/><line x1="95" y1="#{y+27}" x2="125" y2="#{y+27}"/> )
    end
    # shelves / drawers
    [by_role['Shelf'].to_a.length + by_role['ShelfFixed'].to_a.length + by_role['ShelfMovable'].to_a.length, 4].min.times do |i|
      y=215+i*55
      svg << %Q(<rect x="405" y="#{y}" width="190" height="24" fill="#fefefe"/>)
    end
    [by_role['Drawer'].to_a.length + by_role['DrawerBox'].to_a.length, 3].min.times do |i|
      y=205+i*78
      svg << %Q(<rect x="280" y="#{y}" width="54" height="58" fill="#ffffff"/><line x1="334" y1="#{y+29}" x2="350" y2="#{y+29}"/>)
    end
    svg << '</g>'
    svg << '<g font-family="Arial,sans-serif" fill="#173b63"><text x="28" y="28" font-size="18" font-weight="700">EXPLODED VIEW — SKICË TEKNIKE</text>'
    svg << %Q(<text x="500" y="505" text-anchor="middle" font-size="14">Korpusi #{w.round} × #{h.round} × #{dep.round} mm</text>)
    svg << '<text x="180" y="475" text-anchor="middle" font-size="13">Anësorja M</text>' if by_role['SideLeft']
    svg << '<text x="820" y="475" text-anchor="middle" font-size="13">Anësorja D</text>' if by_role['SideRight']
    svg << '<text x="500" y="125" text-anchor="middle" font-size="13">Tavani</text>' if by_role['Top']
    svg << '<text x="500" y="610" text-anchor="middle" font-size="13">Fundi</text>' if by_role['Bottom']
    svg << '</g></svg>'
    svg.join
  end

  def print_technical_exploded_report(instances = nil)
    cabinets = Array(instances).compact
    cabinets = model_cabinet_instances if cabinets.empty?
    if cabinets.empty?
      UI.messagebox('Nuk ka korpuse AJ Cabinet / Component Finder në projekt për raport teknik.')
      return
    end
    report_dir = File.join(Sketchup.temp_dir, 'AJ_Cabinet_Reports', "Technical_#{Time.now.strftime('%Y%m%d_%H%M%S')}")
    FileUtils.mkdir_p(report_dir)
    body = []
    cabinets.each_with_index do |inst, i|
      d = inst.definition
      ensure_component_finder_parts!(inst) if component_finder_source?(d) rescue nil
      parts = dynamic_parts_for(inst)
      hardware = hardware_rows_for(inst)
      dims = [d.get_attribute(DICT,'width_mm',0).to_f, d.get_attribute(DICT,'height_mm',0).to_f, d.get_attribute(DICT,'depth_mm',0).to_f]
      live = component_finder_source?(d) ? component_finder_instance_dims_mm(inst) : nil
      dims = live.map(&:to_f) if live.is_a?(Array) && live.length >= 3 && live.first(3).all? { |v| v.to_f > 0 }
      name = d.get_attribute(DICT,'name',d.name).to_s
      code = d.get_attribute(DICT,'code','').to_s
      source = d.get_attribute(DICT,'source','catalog').to_s
      image_path = capture_exploded_cabinet_image(inst, i, report_dir)
      image_html = if image_path && File.file?(image_path)
                     uri = 'file:///' + image_path.tr('\\','/').sub(%r{\A/+}, '').gsub(' ','%20')
                     %Q(<img class="exploded-img" src="#{CGI.escapeHTML(uri)}" alt="Exploded view #{i+1}">)
                   else
                     technical_exploded_svg(inst, parts)
                   end
      section_class = i.zero? ? 'technical-cabinet' : 'technical-cabinet pagebreak'
      body << %Q(<section class="#{section_class}"><h2>Poz. #{i+1} — #{CGI.escapeHTML(name)}</h2>)
      body << %Q(<div class="tech-meta"><b>Kodi:</b> #{CGI.escapeHTML(code.empty? ? '—' : code)} • <b>Burimi:</b> #{CGI.escapeHTML(source)} • <b>Dimensionet:</b> #{dims[0].round(1)} × #{dims[1].round(1)} × #{dims[2].round(1)} mm • <b>Cabinet ID:</b> #{persistent_id(inst)}</div>)
      body << %Q(<div class="exploded-wrap">#{image_html}</div>)
      body << '<h2>Lista teknike e pjesëve</h2><table><thead><tr><th>#</th><th>Kodi</th><th>Pjesa / roli</th><th>Dimensionet mm</th><th>Sasi</th><th>Material / dekor</th><th>ABS T/B/L/R</th><th>Operacione</th></tr></thead><tbody>'
      parts.each_with_index do |p, pi|
        e = normalize_edge(p['edge'] || {})
        ops = Array(p['ops']).map { |o| o.is_a?(Hash) ? (o['type'] || o['name'] || o.to_s) : o.to_s }.join(' • ')
        mat = [p['material'],p['decor']].map(&:to_s).reject(&:empty?).join(' / ')
        body << %Q(<tr><td>#{pi+1}</td><td>#{CGI.escapeHTML(p['code'].to_s)}</td><td>#{CGI.escapeHTML(part_name_sq(p['name'],p['role']))}<br><span class="small">#{CGI.escapeHTML(part_role_sq(p['role']))}</span></td><td>#{p['length'].to_f.round(1)} × #{p['width'].to_f.round(1)} × #{p['thickness'].to_f.round(1)}</td><td>#{[p['quantity'].to_i,1].max}</td><td>#{CGI.escapeHTML(mat)}</td><td>T:#{CGI.escapeHTML(e['top'].to_s)} B:#{CGI.escapeHTML(e['bottom'].to_s)} L:#{CGI.escapeHTML(e['left'].to_s)} R:#{CGI.escapeHTML(e['right'].to_s)}</td><td>#{CGI.escapeHTML(ops.empty? ? '—' : ops)}</td></tr>)
      end
      body << '</tbody></table>'
      unless hardware.empty?
        body << '<h2>Mekanizmat / hardware</h2><table><thead><tr><th>Kodi</th><th>Artikulli</th><th>Sasia</th><th>Shënim</th></tr></thead><tbody>'
        hardware.each do |r|
          body << %Q(<tr><td>#{CGI.escapeHTML(r['code'].to_s)}</td><td>#{CGI.escapeHTML(r['name'].to_s)}</td><td>#{r['quantity']}</td><td>#{CGI.escapeHTML(r['notes'].to_s)}</td></tr>)
        end
        body << '</tbody></table>'
      end
      steps = assembly_steps_for(inst)
      unless steps.empty?
        body << '<h2>Rendi i montimit</h2><ol class="assembly-steps">'
        steps.each { |st| body << %Q(<li><b>#{CGI.escapeHTML(st['title'].to_s)}</b> — #{CGI.escapeHTML(st['note'].to_s)}</li>) }
        body << '</ol>'
      end
      body << '</section>'
    end
    custom_css = '<style>.technical-cabinet{break-inside:avoid}.tech-meta{font-size:9pt;padding:7px 9px;background:#eef4f8;border:1px solid #d4e0e9;border-radius:6px;margin:7px 0 10px}.exploded-wrap{width:100%;min-height:310px;display:flex;align-items:center;justify-content:center;border:1px solid #d8e2ec;border-radius:8px;background:#f8fbfd;padding:8px;margin:8px 0 14px}.exploded-img{display:block;max-width:100%;max-height:430px;object-fit:contain}.exploded-wrap svg{width:100%;max-height:430px}.assembly-steps{font-size:9pt;line-height:1.5;padding-left:22px}</style>'
    body.unshift(custom_css)
    open_print_report('Raporti teknik i korpuseve — Exploded','AJ_Cabinet_Raporti_Teknik_Exploded.html',body.join,"Çdo korpus i projektit paraqitet një nga një me pamje të shpërbërë, dimensione, pjesë, ABS, materiale, mekanizma dhe rend montimi. Pamja fotografike krijohet nga modeli real kur SketchUp e lejon; përndryshe përdoret skica teknike fallback.")
  end


  # ---------------------------------------------------------------------------
  # v5.4.0 — SHOP DRAWING A3 PRO (stil vizatimi industrial si referencat e përdoruesit)
  # ---------------------------------------------------------------------------
  def shop_svg_dimension(x1,y1,x2,y2,label,vertical=false)
    if vertical
      %Q(<g class="dim"><line x1="#{x1}" y1="#{y1}" x2="#{x2}" y2="#{y2}"/><line x1="#{x1-7}" y1="#{y1}" x2="#{x1+7}" y2="#{y1}"/><line x1="#{x2-7}" y1="#{y2}" x2="#{x2+7}" y2="#{y2}"/><text x="#{x1-12}" y="#{(y1+y2)/2}" transform="rotate(-90 #{x1-12} #{(y1+y2)/2})">#{CGI.escapeHTML(label.to_s)}</text></g>)
    else
      %Q(<g class="dim"><line x1="#{x1}" y1="#{y1}" x2="#{x2}" y2="#{y2}"/><line x1="#{x1}" y1="#{y1-7}" x2="#{x1}" y2="#{y1+7}"/><line x1="#{x2}" y1="#{y2-7}" x2="#{x2}" y2="#{y2+7}"/><text x="#{(x1+x2)/2}" y="#{y1-8}">#{CGI.escapeHTML(label.to_s)}</text></g>)
    end
  end

  def technical_orthographic_svg(inst, parts)
    d = inst.definition
    w = d.get_attribute(DICT,'width_mm',0).to_f
    h = d.get_attribute(DICT,'height_mm',0).to_f
    dep = d.get_attribute(DICT,'depth_mm',0).to_f
    w = 600.0 if w <= 0
    h = 720.0 if h <= 0
    dep = 560.0 if dep <= 0

    # A technical reference layout inspired by conventional manufacturing sheets:
    # front / side / top / isometric views, all with dimension lines and item callouts.
    max_h = 255.0
    max_w = 190.0
    sc = [max_w / w, max_h / h].min
    fw = w * sc
    fh = h * sc
    side_w = [dep * sc, 145.0].min
    top_d = [dep * sc, 110.0].min
    fx = 72.0; fy = 74.0
    sx = 335.0; sy = 74.0
    tx = 575.0; ty = 74.0

    fronts = Array(parts).select { |pp| %w[Front GlassPane].include?(pp['role'].to_s) }
    panels = Array(parts).reject { |pp| pp['role'].to_s.start_with?('Hardware') }

    out = []
    out << '<svg viewBox="0 0 920 520" xmlns="http://www.w3.org/2000/svg" class="shop-svg">'
    out << '<defs><pattern id="dotfill" width="8" height="8" patternUnits="userSpaceOnUse"><circle cx="2" cy="2" r=".8" fill="#777"/></pattern><marker id="arr" markerWidth="7" markerHeight="7" refX="3.5" refY="3.5" orient="auto"><path d="M0,0 L7,3.5 L0,7 z" fill="#222"/></marker></defs>'

    # Front view.
    out << %Q(<g class="view"><text x="#{fx}" y="35" class="view-title">PAMJA BALLORE</text><rect x="#{fx}" y="#{fy}" width="#{fw}" height="#{fh}"/>)
    if fronts.length == 2
      out << %Q(<line x1="#{fx+fw/2}" y1="#{fy}" x2="#{fx+fw/2}" y2="#{fy+fh}"/>)
    elsif fronts.length > 2
      step = fh / fronts.length
      fronts.length.times { |i| out << %Q(<line x1="#{fx}" y1="#{fy+i*step}" x2="#{fx+fw}" y2="#{fy+i*step}"/>) if i > 0 }
    end
    out << shop_svg_dimension(fx, fy+fh+31, fx+fw, fy+fh+31, "#{w.round(1)}")
    out << shop_svg_dimension(fx-31, fy, fx-31, fy+fh, "#{h.round(1)}", true)
    out << '</g>'

    # Side view.
    out << %Q(<g class="view"><text x="#{sx}" y="35" class="view-title">PAMJA ANËSORE</text><rect x="#{sx}" y="#{sy}" width="#{side_w}" height="#{fh}"/>)
    shelves = Array(parts).count { |pp| pp['role'].to_s =~ /Shelf|Stretcher|Bottom|Top/ }
    [shelves-2, 0].max.times do |i|
      yy = sy + fh * (i+1) / ([shelves-1,2].max)
      out << %Q(<line x1="#{sx}" y1="#{yy}" x2="#{sx+side_w}" y2="#{yy}"/>)
    end
    out << shop_svg_dimension(sx, sy+fh+31, sx+side_w, sy+fh+31, "#{dep.round(1)}")
    out << '</g>'

    # Top view.
    out << %Q(<g class="view"><text x="#{tx}" y="35" class="view-title">PAMJA SIPËR</text><rect x="#{tx}" y="#{ty}" width="#{fw}" height="#{top_d}"/>)
    out << shop_svg_dimension(tx, ty+top_d+31, tx+fw, ty+top_d+31, "#{w.round(1)}")
    out << shop_svg_dimension(tx-25, ty, tx-25, ty+top_d, "#{dep.round(1)}", true)
    out << '</g>'

    # Isometric assembled wireframe.
    ix = 545.0; iy = 300.0; iw = 210.0; ih = 150.0; dx = 72.0; dy = -42.0
    out << '<g class="iso">'
    out << %Q(<text x="#{ix}" y="#{iy-24}" class="view-title">IZOMETRIKE</text>)
    out << %Q(<polygon points="#{ix},#{iy} #{ix+iw},#{iy} #{ix+iw},#{iy+ih} #{ix},#{iy+ih}"/>)
    out << %Q(<polygon points="#{ix},#{iy} #{ix+dx},#{iy+dy} #{ix+iw+dx},#{iy+dy} #{ix+iw},#{iy}"/>)
    out << %Q(<polygon points="#{ix+iw},#{iy} #{ix+iw+dx},#{iy+dy} #{ix+iw+dx},#{iy+ih+dy} #{ix+iw},#{iy+ih}"/>)
    out << %Q(<line x1="#{ix}" y1="#{iy}" x2="#{ix}" y2="#{iy+ih}"/>)
    if fronts.length == 2
      out << %Q(<line x1="#{ix+iw/2}" y1="#{iy}" x2="#{ix+iw/2}" y2="#{iy+ih}"/>)
    end
    out << '</g>'

    # Item balloons around assembled view; item numbers are shared with Parts List.
    panels.first(7).each_with_index do |pp,i|
      left = i.even?
      bx = left ? ix-48-(i%3)*8 : ix+iw+dx+44+(i%3)*8
      by = iy+18+(i*27)%130
      cx = left ? ix+12 : ix+iw+dx-8
      cy = iy+20+(i*19)%120
      out << %Q(<line x1="#{cx}" y1="#{cy}" x2="#{bx}" y2="#{by}" class="leader"/>)
      out << %Q(<circle cx="#{bx}" cy="#{by}" r="14" class="balloon"/><text x="#{bx}" y="#{by+4}" class="balloon-text">#{i+1}</text>)
    end

    out << '</svg>'
    out.join
  end

  def technical_exploded_balloon_svg(inst, parts)
    panels = Array(parts).reject { |p| p['role'].to_s.start_with?('Hardware') }.first(10)
    out = []
    out << '<svg viewBox="0 0 760 500" xmlns="http://www.w3.org/2000/svg" class="shop-svg">'
    out << '<g class="iso" stroke="#111" fill="#fff">'
    # Exploded schematic with separated side/top/bottom/front panels.
    out << '<polygon points="275,125 470,170 470,385 275,340"/>'
    out << '<polygon points="275,125 360,85 555,130 470,170"/>'
    out << '<polygon points="470,170 555,130 555,345 470,385"/>'
    out << '<polygon points="225,145 258,137 258,332 225,340"/>'
    out << '<polygon points="575,150 608,142 608,337 575,345"/>'
    out << '<polygon points="310,65 505,110 555,88 360,43"/>'
    out << '<polygon points="308,407 503,452 553,430 358,385"/>'
    out << '</g>'
    panels.each_with_index do |p,i|
      left = i.even?
      bx = left ? 88-(i%3)*8 : 660+(i%3)*8
      by = 72+(i*38)%355
      cx = left ? 250 : 575
      cy = 120+(i*25)%255
      out << %Q(<line x1="#{cx}" y1="#{cy}" x2="#{bx}" y2="#{by}" class="leader"/>)
      out << %Q(<circle cx="#{bx}" cy="#{by}" r="15" class="balloon"/><text x="#{bx}" y="#{by+5}" class="balloon-text">#{i+1}</text>)
    end
    out << '<text x="20" y="25" class="view-title">PAMJE E SHPËRBËRË / EXPLODED</text></svg>'
    out.join
  end

  def technical_detail_ab_svg(parts)
    panel = Array(parts).find { |p| p['thickness'].to_f > 0 && !p['role'].to_s.start_with?('Hardware') } || {}
    t = panel['thickness'].to_f
    t = 18.0 if t <= 0
    %Q(<svg viewBox="0 0 760 190" xmlns="http://www.w3.org/2000/svg" class="detail-svg">
      <g><text x="24" y="22" class="view-title">DETAJI A (1:2)</text><circle cx="130" cy="104" r="63"/><path d="M72 120 L111 80 L178 80 L192 96"/><circle cx="133" cy="108" r="10"/><line x1="55" y1="165" x2="205" y2="165"/><text x="130" y="181">Trashësia panelit #{t.round(1)} mm</text></g>
      <g transform="translate(370 0)"><text x="24" y="22" class="view-title">DETAJI B (1:2)</text><circle cx="130" cy="104" r="63"/><path d="M70 72 L174 72 L188 90 L188 143 L146 143"/><line x1="155" y1="75" x2="155" y2="142"/><text x="130" y="181">Vrimat / hardware sipas mekanizmit të zgjedhur</text></g>
    </svg>)
  end

  # v5.6.66 — A3 SHOP DRAWING PRO / PANEL-BY-PANEL TECHNICAL SHEET
  # The report is generated from the authoritative production rows of every cabinet.
  # No perspective screenshot is used: every panel is redrawn flat/straight so the
  # production sheet remains readable even when the SketchUp camera/model is complex.
  def shop_report_dims(inst)
    d = inst.definition
    dims = [
      d.get_attribute(DICT,'width_mm',0).to_f,
      d.get_attribute(DICT,'height_mm',0).to_f,
      d.get_attribute(DICT,'depth_mm',0).to_f
    ]
    begin
      live = component_finder_source?(d) ? component_finder_instance_dims_mm(inst) : nil
      if live.is_a?(Array) && live.length >= 3 && live.first(3).all? { |v| v.to_f > 0 }
        dims = live.first(3).map(&:to_f)
      end
    rescue
    end
    dims[0] = 600.0 if dims[0] <= 0
    dims[1] = 720.0 if dims[1] <= 0
    dims[2] = 560.0 if dims[2] <= 0
    dims
  end

  def shop_panel_rows(parts)
    Array(parts).select do |p|
      role = p['role'].to_s
      p['length'].to_f > 0 && p['width'].to_f > 0 && p['thickness'].to_f > 0 &&
        role !~ /\AHardware/ &&
        !%w[GolaProfile GolaAssembly ApplianceVolume HardwareRail HardwareHandle HardwareFoot].include?(role)
    end
  end

  def shop_under_stairs_info(inst)
    d=inst.definition
    enabled=(d.get_attribute('AJ_CORNER_EDITOR_PRO','under_stairs',false) rescue false) || (d.get_attribute(DICT,'under_stairs',false) rescue false)
    return nil unless enabled
    settings=JSON.parse(d.get_attribute('AJ_CORNER_EDITOR_PRO','settings_json','{}').to_s) rescue {}
    w,h,dep=shop_report_dims(inst)
    low=settings['low_height'].to_f;low=[[h*0.45,450.0].max,h-150.0].min if low<=0
    fam=settings['family'].to_s;fam=d.get_attribute(DICT,'code','').to_s if fam.empty?
    angle=d.get_attribute('AJ_CORNER_EDITOR_PRO','slope_angle_deg',0).to_f rescue 0.0
    angle=Math.atan2([h-low,1.0].max,[w,1.0].max)*180.0/Math::PI if angle<=0
    {'width'=>w,'height'=>h,'depth'=>dep,'low_height'=>low,'family'=>fam,'angle'=>angle,'side'=>(fam.end_with?('-R')?'right':'left'),'steps'=>[[settings['step_count'].to_i,2].max,10].min,'doors'=>[[settings['door_count'].to_i,1].max,8].min}
  rescue
    nil
  end

  def shop_under_stairs_front_view_svg(inst, info)
    w=info['width'].to_f;h=info['height'].to_f;low=info['low_height'].to_f
    sc=[230.0/[w,1].max,250.0/[h,1].max].min;rw=w*sc;rh=h*sc;x=42+(240-rw)/2.0;y=34+(258-rh)/2.0
    low_y=y+rh-low*sc; high_left=info['side']=='left'; stepped=info['family'].to_s.include?('STEP')
    out=[];out<<'<svg viewBox="0 0 320 330" xmlns="http://www.w3.org/2000/svg" class="tech-svg">';out<<'<text x="14" y="18" class="view-title">PAMJE BALLORE — NËN SHKALL</text>'
    if stepped
      steps=info['steps'];sw=rw/steps.to_f;delta=rh-low*sc;pts=[[x,y+rh],[x+rw,y+rh]]
      if high_left
        steps.downto(1) do |j|
          xx=x+j*sw;hh=low*sc+delta*(steps-j+0.5)/steps.to_f;yy=y+rh-hh
          pts<<[xx,yy];pts<<[x+(j-1)*sw,yy]
        end
      else
        steps.times do |j|
          xx=x+j*sw;hh=low*sc+delta*(j+0.5)/steps.to_f;yy=y+rh-hh
          pts<<[xx,yy];pts<<[x+(j+1)*sw,yy]
        end
      end
      out<<%Q(<polygon points="#{pts.map{|a|a.join(',')}.join(' ')}" class="bodyline filllight"/>)
    else
      top_left=high_left ? y : low_y;top_right=high_left ? low_y : y
      out<<%Q(<polygon points="#{x},#{y+rh} #{x+rw},#{y+rh} #{x+rw},#{top_right} #{x},#{top_left}" class="bodyline filllight"/>)
      # angle leader / label
      ax=high_left ? x+rw*0.64 : x+rw*0.36;ay=high_left ? (y+(low_y-y)*0.64) : (low_y-(low_y-y)*0.36)
      out<<%Q(<text x="#{ax}" y="#{ay-8}" class="caption">KËND PRERJEJE #{info['angle'].round(2)}°</text>)
    end
    doors=info['doors'];(1...doors).each do |i|;xx=x+rw*i/doors.to_f;out<<%Q(<line x1="#{xx}" y1="#{y+rh}" x2="#{xx}" y2="#{y+10}" class="ghost"/>);end
    out<<shop_svg_dimension(x,y+rh+25,x+rw,y+rh+25,"#{w.round(1)} mm");out<<shop_svg_dimension(x-26,y,x-26,y+rh,"#{h.round(1)} mm",true)
    out<<%Q(<text x="#{x+rw+4}" y="#{low_y}" class="caption">H ulët #{low.round(1)} mm</text>);out<<'</svg>';out.join
  end

  def shop_front_view_svg(inst, parts)
    under_info=shop_under_stairs_info(inst)
    return shop_under_stairs_front_view_svg(inst,under_info) if under_info
    w,h,_dep = shop_report_dims(inst)
    fronts = shop_panel_rows(parts).select { |p| %w[Front GlassPane].include?(p['role'].to_s) }
    shelves = shop_panel_rows(parts).select { |p| %w[Shelf ShelfFixed ShelfMovable Stretcher Divider].include?(p['role'].to_s) }
    sc = [230.0/[w,1].max, 250.0/[h,1].max].min
    rw = w*sc; rh = h*sc; x = 42 + (240-rw)/2.0; y = 34 + (258-rh)/2.0
    out=[]
    out << '<svg viewBox="0 0 320 330" xmlns="http://www.w3.org/2000/svg" class="tech-svg">'
    out << '<text x="14" y="18" class="view-title">PAMJE BALLORE</text>'
    out << %Q(<rect x="#{x.round(2)}" y="#{y.round(2)}" width="#{rw.round(2)}" height="#{rh.round(2)}" class="bodyline"/>)
    if fronts.length > 1
      step = rh/fronts.length.to_f
      fronts.length.times do |i|
        next if i == 0
        yy=y+i*step
        out << %Q(<line x1="#{x}" y1="#{yy}" x2="#{x+rw}" y2="#{yy}" class="thin"/>)
      end
    elsif fronts.length == 1
      out << %Q(<rect x="#{x+4}" y="#{y+4}" width="#{[rw-8,1].max}" height="#{[rh-8,1].max}" class="frontline"/>)
    else
      # Shelves are only used as a schematic aid when no fronts exist.
      [shelves.length,5].min.times do |i|
        yy=y+rh*(i+1)/([shelves.length+1,2].max)
        out << %Q(<line x1="#{x+4}" y1="#{yy}" x2="#{x+rw-4}" y2="#{yy}" class="thin"/>)
      end
    end
    out << shop_svg_dimension(x, y+rh+25, x+rw, y+rh+25, "#{w.round(1)} mm")
    out << shop_svg_dimension(x-26, y, x-26, y+rh, "#{h.round(1)} mm", true)
    out << '</svg>'
    out.join
  end

  def shop_side_view_svg(inst, parts)
    _w,h,dep = shop_report_dims(inst)
    shelves = shop_panel_rows(parts).select { |p| %w[Shelf ShelfFixed ShelfMovable Stretcher Bottom Top].include?(p['role'].to_s) }
    sc = [150.0/[dep,1].max, 250.0/[h,1].max].min
    rw=dep*sc; rh=h*sc; x=56+(170-rw)/2.0; y=34+(258-rh)/2.0
    out=[]
    out << '<svg viewBox="0 0 250 330" xmlns="http://www.w3.org/2000/svg" class="tech-svg">'
    out << '<text x="12" y="18" class="view-title">PAMJE ANËSORE</text>'
    out << %Q(<rect x="#{x}" y="#{y}" width="#{rw}" height="#{rh}" class="bodyline"/>)
    [shelves.length-2,5].min.clamp(0,5).times do |i|
      yy=y+rh*(i+1)/([shelves.length-1,2].max)
      out << %Q(<line x1="#{x+3}" y1="#{yy}" x2="#{x+rw-3}" y2="#{yy}" class="thin"/>)
    end
    out << shop_svg_dimension(x, y+rh+25, x+rw, y+rh+25, "#{dep.round(1)} mm")
    out << shop_svg_dimension(x-25, y, x-25, y+rh, "#{h.round(1)} mm", true)
    out << '</svg>'
    out.join
  end

  # v5.6.67 — REAL WORKPLACE ISOMETRIC CAPTURE
  # The A3 Shop Drawing must show the exact cabinet geometry that exists in the
  # SketchUp workplace, not a generic rectangular placeholder. A temporary copy
  # of the real instance is framed with an orthographic isometric camera and
  # exported as PNG. The model operation is always aborted afterwards, so the
  # user's project is never changed.
  def capture_shop_isometric_cabinet_image(inst, index, out_dir)
    model = Sketchup.active_model
    view = model.active_view
    cam = view.camera
    saved_camera = {
      'eye'=>cam.eye.clone, 'target'=>cam.target.clone, 'up'=>cam.up.clone,
      'perspective'=>cam.perspective?, 'fov'=>(cam.fov rescue nil), 'height'=>(cam.height rescue nil)
    }
    saved_selection = model.selection.to_a
    path = File.join(out_dir, format('cabinet_%03d_workplace_iso.png', index.to_i + 1))

    model.start_operation('AJ Cabinet - Workplace Isometric Capture', true)
    begin
      # Same definition + same instance transformation = the exact geometry,
      # dimensions, fronts, shelves, GOLA, handles and nested parts seen in the
      # workplace. The large translation only isolates it for the screenshot.
      copy = model.active_entities.add_instance(inst.definition, inst.transformation)
      copy.transform!(Geom::Transformation.translation([1_000_000.mm, 0, 0]))

      model.selection.clear
      bounds = copy.bounds
      center = bounds.center
      tr = copy.transformation

      # Camera follows the cabinet LOCAL axes, therefore rotated cabinets still
      # receive the same clean front/right/top isometric orientation.
      vx = tr.xaxis.clone; vx.normalize!
      vy = tr.yaxis.clone; vy.normalize!
      vz = tr.zaxis.clone; vz.normalize!
      dir = Geom::Vector3d.new(
        vx.x * 1.18 - vy.x * 1.42 + vz.x * 0.92,
        vx.y * 1.18 - vy.y * 1.42 + vz.y * 0.92,
        vx.z * 1.18 - vy.z * 1.42 + vz.z * 0.92
      )
      dir.normalize!
      distance = [bounds.diagonal.to_f * 2.4, 120.0].max
      eye = center.offset(dir, distance)
      iso_camera = Sketchup::Camera.new(eye, center, vz, false)
      view.camera = iso_camera
      view.zoom(copy)
      # Give the cabinet a small breathing margin while keeping its true aspect.
      begin
        view.camera.height = view.camera.height.to_f * 1.12 unless view.camera.perspective?
      rescue
      end
      view.refresh

      opts = { filename: path, width: 1800, height: 1400, antialias: true, transparent: false }
      view.write_image(opts)
      raise 'SketchUp nuk krijoi pamjen izometrike reale.' unless File.file?(path) && File.size?(path).to_i > 0
      path
    ensure
      model.abort_operation rescue nil
      begin
        restore = Sketchup::Camera.new(saved_camera['eye'], saved_camera['target'], saved_camera['up'], saved_camera['perspective'])
        if saved_camera['perspective'] && saved_camera['fov']
          restore.fov = saved_camera['fov'] rescue nil
        elsif saved_camera['height']
          restore.height = saved_camera['height'] rescue nil
        end
        view.camera = restore
        model.selection.clear
        saved_selection.each { |e| model.selection.add(e) if e && e.valid? }
        view.refresh
      rescue
      end
    end
  rescue => e
    begin model.abort_operation rescue nil end
    puts("AJ Cabinet workplace isometric capture warning: #{e.message}")
    nil
  end

  def shop_isometric_view_svg(inst, parts)
    # Guaranteed fallback only. The normal v5.6.67 path uses the real Workplace
    # capture generated by capture_shop_isometric_cabinet_image.
    w,h,dep = shop_report_dims(inst)
    fronts = shop_panel_rows(parts).select { |p| %w[Front GlassPane].include?(p['role'].to_s) }
    shelves = shop_panel_rows(parts).select { |p| %w[Shelf ShelfFixed ShelfMovable].include?(p['role'].to_s) }
    x=70.0; y=88.0; fw=185.0; fh=190.0
    dx=[74.0, dep/[w,1].max*92.0].min; dy=-42.0
    out=[]
    out << '<svg viewBox="0 0 360 330" xmlns="http://www.w3.org/2000/svg" class="tech-svg">'
    out << '<text x="12" y="18" class="view-title">PAMJE IZOMETRIKE TEKNIKE — FALLBACK</text>'
    out << %Q(<polygon points="#{x},#{y} #{x+fw},#{y} #{x+fw},#{y+fh} #{x},#{y+fh}" class="bodyline"/>)
    out << %Q(<polygon points="#{x},#{y} #{x+dx},#{y+dy} #{x+fw+dx},#{y+dy} #{x+fw},#{y}" class="bodyline filllight"/>)
    out << %Q(<polygon points="#{x+fw},#{y} #{x+fw+dx},#{y+dy} #{x+fw+dx},#{y+fh+dy} #{x+fw},#{y+fh}" class="bodyline filllight"/>)
    if fronts.length > 1
      step=fh/fronts.length.to_f
      fronts.length.times do |i|
        next if i==0
        yy=y+i*step
        out << %Q(<line x1="#{x}" y1="#{yy}" x2="#{x+fw}" y2="#{yy}" class="thin"/>)
      end
    end
    [shelves.length,4].min.times do |i|
      yy=y+fh*(i+1)/([shelves.length+1,2].max)
      out << %Q(<line x1="#{x+6}" y1="#{yy}" x2="#{x+fw-6}" y2="#{yy}" class="ghost"/>)
    end
    out << %Q(<text x="#{x+fw/2}" y="315" class="caption">#{w.round(0)} × #{h.round(0)} × #{dep.round(0)} mm</text>)
    out << '</svg>'
    out.join
  end

  def shop_isometric_view_html(inst, parts, index, out_dir)
    image_path = capture_shop_isometric_cabinet_image(inst, index, out_dir)
    return shop_isometric_view_svg(inst, parts) unless image_path && File.file?(image_path)

    uri = 'file:///' + image_path.tr('\\','/').sub(%r{\A/+}, '').gsub(' ','%20')
    w,h,dep = shop_report_dims(inst)
    %Q(<div class="iso-real-wrap">
      <div class="iso-real-title">PAMJE IZOMETRIKE TEKNIKE — MODEL REAL NGA WORKPLACE</div>
      <img class="iso-real-img" src="#{CGI.escapeHTML(uri)}" alt="Pamja izometrike reale e korpusit #{index.to_i + 1}">
      <div class="iso-real-caption">#{w.round(0)} × #{h.round(0)} × #{dep.round(0)} mm • Gjeometria reale e korpusit</div>
    </div>)
  rescue => e
    puts("AJ Cabinet shop isometric HTML warning: #{e.message}")
    shop_isometric_view_svg(inst, parts)
  end

  def shop_exploded_rows(parts)
    key_roles = %w[Top Bottom SideLeft SideRight Back Shelf ShelfFixed ShelfMovable Front Divider Stretcher]
    shop_panel_rows(parts).sort_by { |p| idx=key_roles.index(p['role'].to_s); [idx || 99, p['code'].to_s] }.first(12)
  end

  def shop_clean_exploded_svg(inst, parts)
    ordered = shop_exploded_rows(parts)
    out=[]
    out << '<svg viewBox="0 0 470 330" xmlns="http://www.w3.org/2000/svg" class="tech-svg exploded-svg">'
    out << '<text x="12" y="18" class="view-title">PAMJE E SHPËRTHYER — E PASTËR</text>'
    # central dashed reference
    out << '<rect x="172" y="78" width="126" height="188" class="ghostbox"/>'
    positions=[
      [185,32,100,24],[185,286,100,24],[40,84,34,170],[396,84,34,170],
      [318,86,54,160],[142,135,75,18],[142,175,75,18],[84,98,48,70],
      [84,190,48,70],[225,122,22,125],[226,72,72,14],[225,252,72,14]
    ]
    ordered.each_with_index do |p,i|
      px,py,pw,ph=positions[i] || [20+(i%6)*70,70+(i/6)*120,58,70]
      role=p['role'].to_s
      fill = role=='Back' ? '#eaf0f5' : (role=='GlassPane' ? '#e6f5fa' : '#ffffff')
      out << %Q(<rect x="#{px}" y="#{py}" width="#{pw}" height="#{ph}" fill="#{fill}" class="bodyline"/>)
      bx=px+pw/2.0; by=py+ph/2.0
      out << %Q(<circle cx="#{bx}" cy="#{by}" r="11" class="balloon"/><text x="#{bx}" y="#{by+4}" class="balloon-text">#{i+1}</text>)
      # connection leader toward center only when useful
      cx=[[bx,172].max,298].min; cy=[[by,78].max,266].min
      out << %Q(<line x1="#{bx}" y1="#{by}" x2="#{cx}" y2="#{cy}" class="leader ghost"/>) unless (172..298).cover?(bx) && (78..266).cover?(by)
    end
    out << '</svg>'
    out.join
  end

  def shop_panel_card_html(part, index, project, position)
    l = part['length'].to_f
    w = part['width'].to_f
    t = part['thickness'].to_f
    max_dim = [l,w,1.0].max
    rw = 92.0*l/max_dim
    rh = 62.0*w/max_dim
    rw = [rw,18.0].max
    rh = [rh,12.0].max
    x = (118-rw)/2.0
    y = 18+(66-rh)/2.0
    e = normalize_edge(part['edge'] || {})
    barcode = panel_barcode_id({'position'=>position,'cabinet'=>part['cabinet'],'code'=>part['code']}, nil, project)
    edge_text = "T:#{label_edge_value(e,'top')} B:#{label_edge_value(e,'bottom')} L:#{label_edge_value(e,'left')} R:#{label_edge_value(e,'right')}"
    name = part_name_sq(part['name'],part['role'])
    color = part['sketchup_color'].to_s
    color = '#f7f9fb' unless color =~ /\A#[0-9a-f]{6}\z/i
    cut_angle=part['cut_angle_deg'].to_f.abs
    polygonal=cut_angle>0.01 || %w[TRAPEZOID SLOPED_STRIP].include?(part['shape'].to_s.upcase)
    if polygonal
      rise=[rh*0.34,12.0].min
      if part['slope_side'].to_s=='right'
        points=[[x,y+rise],[x+rw,y],[x+rw,y+rh],[x,y+rh]]
      else
        points=[[x,y],[x+rw,y+rise],[x+rw,y+rh],[x,y+rh]]
      end
      panel_shape=%Q(<polygon points="#{points.map{|q|q.join(',')}.join(' ')}" fill="#{CGI.escapeHTML(color)}" class="panel-rect"/>)
    else
      panel_shape=%Q(<rect x="#{x.round(2)}" y="#{y.round(2)}" width="#{rw.round(2)}" height="#{rh.round(2)}" fill="#{CGI.escapeHTML(color)}" class="panel-rect"/>)
    end
    angle_note=cut_angle>0.01 ? " • KËND #{cut_angle.round(2)}° #{part['cut_angle_edge']}" : ''
    %Q(<div class="panel-card">
      <div class="panel-head"><span class="num">#{index}</span><b>#{CGI.escapeHTML(name)}</b></div>
      <svg viewBox="0 0 118 94" xmlns="http://www.w3.org/2000/svg" class="panel-svg">
        #{panel_shape}
        <line x1="#{x}" y1="#{y+rh+8}" x2="#{x+rw}" y2="#{y+rh+8}" class="pdim"/><text x="#{x+rw/2}" y="#{y+rh+17}" class="pdimtxt">#{l.round(1)}</text>
        <line x1="#{x-8}" y1="#{y}" x2="#{x-8}" y2="#{y+rh}" class="pdim"/><text x="#{x-12}" y="#{y+rh/2}" transform="rotate(-90 #{x-12} #{y+rh/2})" class="pdimtxt">#{w.round(1)}</text>
      </svg>
      <div class="panel-meta"><b>#{CGI.escapeHTML(part['code'].to_s)}</b> • #{l.round(1)}×#{w.round(1)}×#{t.round(1)} mm • x#{[part['quantity'].to_i,1].max}#{CGI.escapeHTML(angle_note)}</div>
      <div class="panel-edge">#{CGI.escapeHTML(edge_text)}</div>
      <div class="panel-barcode">#{code128_svg(barcode, 18, 0.72)}</div>
    </div>)
  end

  def shop_parts_tables_html(parts, project, position)
    rows = shop_panel_rows(parts)
    return '<div class="empty-note">Nuk u gjetën panele fizike me dimensione të vlefshme.</div>' if rows.empty?
    halves = rows.each_slice((rows.length/2.0).ceil).to_a
    halves.map.with_index do |slice,half_i|
      table = +'<table class="shop-parts-table"><thead><tr><th>#</th><th>Kodi / pjesa</th><th>Dimensionet mm</th><th>Sasia</th><th>Material / dekor</th><th>ABS T/B/L/R</th><th>Barkodi</th></tr></thead><tbody>'
      slice.each_with_index do |p,j|
        idx = half_i*((rows.length/2.0).ceil)+j+1
        e = normalize_edge(p['edge'] || {})
        mat = [p['material'],p['decor'],p['sketchup_material']].map(&:to_s).reject(&:empty?).uniq.join(' / ')
        abs = "T:#{label_edge_value(e,'top')} B:#{label_edge_value(e,'bottom')} L:#{label_edge_value(e,'left')} R:#{label_edge_value(e,'right')}"
        barcode = panel_barcode_id({'position'=>position,'cabinet'=>p['cabinet'],'code'=>p['code']}, nil, project)
        table << %Q(<tr><td>#{idx}</td><td><b>#{CGI.escapeHTML(p['code'].to_s)}</b><br>#{CGI.escapeHTML(part_name_sq(p['name'],p['role']))}</td><td><b>#{p['length'].to_f.round(1)} × #{p['width'].to_f.round(1)} × #{p['thickness'].to_f.round(1)}</b>#{p['cut_angle_deg'].to_f.abs>0.01 ? "<br><span class='angle-note'>Kënd #{p['cut_angle_deg'].to_f.round(2)}° — #{CGI.escapeHTML(p['cut_angle_edge'].to_s)}</span>" : ''}</td><td>#{[p['quantity'].to_i,1].max}</td><td>#{CGI.escapeHTML(mat.empty? ? '—' : mat)}</td><td>#{CGI.escapeHTML(abs)}</td><td><div class="mini-barcode">#{code128_svg(barcode,14,0.5)}</div><span class="barcode-id">#{CGI.escapeHTML(barcode)}</span></td></tr>)
      end
      table << '</tbody></table>'
      table
    end.join
  end

  def print_technical_shop_drawing_report(instances = nil, options = nil)
    cabinets = Array(instances).compact
    cabinets = model_cabinet_instances if cabinets.empty?
    return UI.messagebox('Nuk ka korpuse në projekt.') if cabinets.empty?

    opts = options.is_a?(Hash) ? options : {}
    paper_format = (opts['format'] || opts[:format] || 'A3').to_s.upcase
    paper_format = 'A3' unless %w[A3 A4].include?(paper_format)
    a4_mode = (paper_format == 'A4')

    project = project_data
    # v5.6.67: each report run gets its own folder so the real Workplace PNGs
    # cannot be mixed with cached images from an older report.
    dir = File.join(Sketchup.temp_dir,'AJ_Cabinet_Reports',"ShopDrawing_#{Time.now.strftime('%Y%m%d_%H%M%S')}")
    FileUtils.mkdir_p(dir)
    sheets = []
    cabinets.each_with_index do |inst,i|
      d = inst.definition
      begin
        ensure_component_finder_parts!(inst) if component_finder_source?(d)
      rescue => e
        puts("Shop Drawing Component Finder annotate warning: #{e.message}")
      end
      parts = dynamic_parts_for(inst)
      panels = shop_panel_rows(parts)
      hardware = hardware_rows_for(inst)
      name = d.get_attribute(DICT,'name',d.name).to_s
      code = d.get_attribute(DICT,'code','').to_s
      code = "POS-#{i+1}" if code.empty?
      dims = shop_report_dims(inst)
      pos = i+1
      # Real model image generated from this exact cabinet instance.
      iso_view = shop_isometric_view_html(inst, parts, i, dir)

      panel_count = [panels.length,1].max
      cols = panel_count <= 8 ? panel_count : (panel_count <= 24 ? 8 : 10)
      cols = 1 if cols < 1
      rows_count = (panel_count.to_f/cols).ceil
      panel_cards = panels.each_with_index.map { |p,pi| shop_panel_card_html(p,pi+1,project,pos) }.join
      panel_cards = '<div class="empty-note">Nuk u gjetën panele fizike.</div>' if panel_cards.empty?

      hw_note = if hardware.empty?
        'Mekanizma: —'
      else
        hardware.first(6).map { |r| "#{r['name']} ×#{[r['quantity'].to_i,1].max}" }.join(' • ')
      end

      sheet_class = i.zero? ? 'sheet' : 'sheet pagebreak'
      sheets << %Q(<section class="#{sheet_class}">
        <header class="shop-header">
          <div class="brand-block"><div class="brand-mark">AJ</div><div><h1>Raport teknik #{paper_format} — Shop Drawing PRO</h1><div class="subtitle">PROJEKTIM • PRERJE • KANTIM • CNC • MONTAZH</div></div></div>
          <div class="cabinet-id"><small>CABINET / KORPUS</small><b>#{CGI.escapeHTML(code)}</b><span>#{CGI.escapeHTML(name)}</span></div>
        </header>

        <div class="view-grid">
          <div class="view-card">#{shop_front_view_svg(inst,parts)}</div>
          <div class="view-card">#{shop_side_view_svg(inst,parts)}</div>
          <div class="view-card iso-view-card">#{iso_view}</div>
          <div class="view-card exploded-card">#{shop_clean_exploded_svg(inst,parts)}<div class="expl-legend">#{shop_exploded_rows(parts).each_with_index.map { |p,n| "<span><b>#{n+1}</b> #{CGI.escapeHTML(part_name_sq(p['name'],p['role']))}</span>" }.join}</div></div>
        </div>

        <section class="panel-zone">
          <div class="section-head"><b>PJESËT INDIVIDUALE — PAMJE E DREJTË / PANEL-BY-PANEL</b><span>Çdo panel merret nga korpusi real i dizajnit; dimensionet janë të prodhimit.</span></div>
          <div class="panel-grid" style="grid-template-columns:repeat(#{cols},minmax(0,1fr));grid-template-rows:repeat(#{rows_count},minmax(0,1fr))">#{panel_cards}</div>
        </section>

        <section class="parts-zone">
          <div class="section-head compact"><b>LISTA E PJESËVE / CUT LIST TEKNIK</b><span>ABS + material + barkod identifikimi</span></div>
          <div class="parts-columns">#{shop_parts_tables_html(parts,project,pos)}</div>
        </section>

        <section class="shop-notes">
          <div><b>Sqarime teknike:</b> Të gjitha dimensionet në mm. Çdo panel paraqitet i shtrirë në plan të drejtë. Vijat/dimensionet kontrollohen para prerjes. Barkodi lidhet me ID-në e pjesës dhe përdoret bashkë me etiketat e prodhimit.</div>
          <div><b>Hardware:</b> #{CGI.escapeHTML(hw_note)}</div>
        </section>

        <footer class="title-block">
          <div><small>Projekti</small><b>#{CGI.escapeHTML(project['name'].to_s.empty? ? '—' : project['name'].to_s)}</b></div>
          <div><small>Kodi i korpusit</small><b>#{CGI.escapeHTML(code)}</b></div>
          <div><small>Përshkrimi</small><b>#{CGI.escapeHTML(name)}</b></div>
          <div><small>Dimensionet</small><b>#{dims.map{|x|x.round(1)}.join(' × ')} mm</b></div>
          <div><small>Data</small><b>#{Time.now.strftime('%d.%m.%Y')}</b></div>
          <div><small>Formati</small><b>#{paper_format} Landscape</b></div>
          <div><small>Faqe</small><b>#{i+1} / #{cabinets.length}</b></div>
        </footer>
      </section>)
    end

    page_margin_mm = a4_mode ? 3 : 4
    sheet_height_mm = a4_mode ? 204 : 289
    sheet_padding_mm = a4_mode ? 2.5 : 4
    sheet_gap_mm = a4_mode ? 0.8 : 1.2
    sheet_rows = a4_mode ? '11mm 52mm 56mm 45mm 8mm 10mm' : '17mm 79mm 91mm 70mm 10mm 16mm'
    base_font_pt = a4_mode ? 5.3 : 7

    css = <<~CSS
      @page{size:#{paper_format} landscape;margin:#{page_margin_mm}mm}
      *{box-sizing:border-box}html,body{margin:0;padding:0;background:#fff;color:#14283d;font-family:Arial,Helvetica,sans-serif}
      body{font-size:#{base_font_pt}pt}.sheet{height:#{sheet_height_mm}mm;border:1px solid #173b63;padding:#{sheet_padding_mm}mm;display:grid;grid-template-rows:#{sheet_rows};gap:#{sheet_gap_mm}mm;overflow:hidden;break-inside:avoid;background:#fff}.pagebreak{break-before:page}
      .shop-header{display:flex;align-items:center;justify-content:space-between;border-bottom:1.4px solid #173b63;padding:0 2mm 2mm}.brand-block{display:flex;align-items:center;gap:3mm}.brand-mark{width:11mm;height:11mm;border:1.5px solid #173b63;display:flex;align-items:center;justify-content:center;font-size:13pt;font-weight:900;color:#173b63}.shop-header h1{font-size:16pt;margin:0;color:#173b63;line-height:1}.subtitle{font-size:6.5pt;letter-spacing:1.4px;margin-top:2mm;color:#607286}.cabinet-id{min-width:49mm;border-left:1px solid #93a4b4;padding-left:4mm;display:flex;flex-direction:column}.cabinet-id small{font-size:6pt}.cabinet-id b{font-size:15pt;color:#173b63;line-height:1.05}.cabinet-id span{font-size:7pt;margin-top:1mm}
      .view-grid{display:grid;grid-template-columns:22% 16% 28% 34%;gap:1.2mm;min-height:0}.view-card{border:1px solid #c7d2dc;background:#fbfcfd;overflow:hidden;min-width:0;min-height:0;padding:1mm}.iso-view-card{padding:0;background:#fff}.iso-real-wrap{height:100%;display:grid;grid-template-rows:7mm minmax(0,1fr) 5mm;min-height:0;background:#fff}.iso-real-title{display:flex;align-items:center;padding:0 2mm;font-size:6.3pt;font-weight:900;color:#173b63;border-bottom:1px solid #d7e0e7;background:#f4f7f9;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.iso-real-img{width:100%;height:100%;display:block;object-fit:contain;background:#fff}.iso-real-caption{display:flex;align-items:center;justify-content:center;font-size:5.4pt;color:#52677b;border-top:1px solid #e1e7ec;background:#fafbfd}.tech-svg{width:100%;height:100%;display:block}.tech-svg .bodyline{stroke:#15293d;stroke-width:1.4;fill:none}.tech-svg .frontline{stroke:#6b7c8d;stroke-width:1;fill:none}.tech-svg .thin{stroke:#516273;stroke-width:.8}.tech-svg .ghost{stroke:#9aa8b6;stroke-width:.75;stroke-dasharray:4 3}.tech-svg .filllight{fill:#edf3f7}.tech-svg .ghostbox{fill:#f3f6f9;stroke:#9ba9b6;stroke-width:1;stroke-dasharray:5 4}.tech-svg .view-title{font-size:11px;font-weight:800;fill:#173b63}.tech-svg .caption{font-size:9px;text-anchor:middle;fill:#52677b}.tech-svg .dim{stroke:#374a5d;stroke-width:.7;fill:none}.tech-svg .dim text{font-size:9px;fill:#1a2e43;stroke:none;text-anchor:middle}.tech-svg .leader{stroke:#68798a;stroke-width:.7}.tech-svg .balloon{fill:#173b63;stroke:#173b63}.tech-svg .balloon-text{fill:#fff;stroke:none;text-anchor:middle;font-size:9px;font-weight:800}.exploded-card{display:grid;grid-template-columns:66% 34%;gap:1mm}.expl-legend{font-size:6.2pt;line-height:1.25;display:flex;flex-direction:column;justify-content:center;overflow:hidden}.expl-legend span{display:block;border-bottom:1px solid #e2e8ee;padding:.7mm 0}.expl-legend b{display:inline-flex;align-items:center;justify-content:center;width:4.5mm;height:4.5mm;border-radius:50%;background:#173b63;color:#fff;margin-right:1mm}
      .panel-zone,.parts-zone{border:1px solid #c7d2dc;min-height:0;overflow:hidden;display:grid;grid-template-rows:7mm 1fr}.section-head{background:#eef3f7;border-bottom:1px solid #c7d2dc;padding:1.2mm 2mm;display:flex;align-items:center;justify-content:space-between;font-size:6.5pt}.section-head b{font-size:7.2pt;color:#173b63}.section-head.compact{height:7mm}.panel-grid{display:grid;gap:.8mm;padding:.8mm;min-height:0}.panel-card{border-right:1px solid #dde4ea;border-bottom:1px solid #dde4ea;min-width:0;min-height:0;padding:.5mm;display:grid;grid-template-rows:5mm minmax(0,1fr) 4mm 4mm 5mm;overflow:hidden;background:#fff}.panel-head{display:flex;align-items:center;gap:1mm;font-size:5.7pt;white-space:nowrap;overflow:hidden}.panel-head b{overflow:hidden;text-overflow:ellipsis}.num{width:4mm;height:4mm;border-radius:50%;background:#173b63;color:#fff;display:inline-flex;align-items:center;justify-content:center;font-size:5.7pt;font-weight:800;flex:none}.panel-svg{width:100%;height:100%;display:block}.panel-rect{stroke:#172b3f;stroke-width:1.1}.pdim{stroke:#68798a;stroke-width:.65}.pdimtxt{font-size:6.3px;fill:#1c3146;text-anchor:middle}.panel-meta,.panel-edge{font-size:5.1pt;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;text-align:center}.panel-edge{color:#80531f}.panel-barcode{height:4.7mm;overflow:hidden}.panel-barcode .barcode-svg{width:100%;height:100%}
      .parts-columns{display:grid;grid-template-columns:1fr 1fr;gap:1mm;padding:.8mm;min-height:0;overflow:hidden}.shop-parts-table{width:100%;border-collapse:collapse;table-layout:fixed;font-size:5.05pt}.shop-parts-table th,.shop-parts-table td{border:1px solid #aab7c3;padding:.55mm;vertical-align:middle;line-height:1.1;overflow:hidden}.shop-parts-table th{background:#f2f5f7;color:#173b63;font-size:4.9pt}.shop-parts-table th:nth-child(1){width:5%}.shop-parts-table th:nth-child(2){width:20%}.shop-parts-table th:nth-child(3){width:17%}.shop-parts-table th:nth-child(4){width:7%}.shop-parts-table th:nth-child(5){width:18%}.shop-parts-table th:nth-child(6){width:16%}.shop-parts-table th:nth-child(7){width:17%}.mini-barcode{height:3.5mm;overflow:hidden}.mini-barcode .barcode-svg{width:100%;height:100%}.barcode-id{display:block;font-size:3.9pt;text-align:center;white-space:nowrap;overflow:hidden}.angle-note{font-size:4.2pt;color:#a55224;font-weight:700}.empty-note{display:flex;align-items:center;justify-content:center;color:#7a8997;font-size:7pt;padding:2mm}
      .shop-notes{display:grid;grid-template-columns:65% 35%;border:1px solid #c7d2dc;font-size:5.6pt;line-height:1.25;overflow:hidden}.shop-notes>div{padding:1.2mm 2mm;border-right:1px solid #d7e0e7}.shop-notes>div:last-child{border-right:0}
      .title-block{border:1px solid #173b63;display:grid;grid-template-columns:1.3fr .85fr 1.3fr 1.25fr .75fr .8fr .55fr;min-height:0}.title-block>div{border-right:1px solid #a9b7c4;padding:1mm 1.4mm;overflow:hidden}.title-block>div:last-child{border-right:0}.title-block small{display:block;font-size:4.8pt;color:#66798a}.title-block b{display:block;font-size:6.3pt;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;margin-top:.5mm}
      #{a4_mode ? '.shop-header{padding:0 1.2mm 1mm}.brand-block{gap:2mm}.brand-mark{width:8mm;height:8mm;font-size:9pt}.shop-header h1{font-size:10.8pt}.subtitle{font-size:4.3pt;letter-spacing:.9px;margin-top:1mm}.cabinet-id{min-width:37mm;padding-left:2.2mm}.cabinet-id small{font-size:4.2pt}.cabinet-id b{font-size:10pt}.cabinet-id span{font-size:4.8pt}.view-grid{gap:.8mm;grid-template-columns:21% 15% 29% 35%}.view-card{padding:.6mm}.iso-real-wrap{grid-template-rows:5mm minmax(0,1fr) 3.5mm}.iso-real-title{padding:0 1mm;font-size:4.5pt}.iso-real-caption{font-size:4pt}.tech-svg .view-title{font-size:8px}.tech-svg .caption{font-size:6.5px}.tech-svg .dim text{font-size:6.5px}.tech-svg .balloon-text{font-size:6.5px}.expl-legend{font-size:4.4pt}.expl-legend b{width:3.3mm;height:3.3mm}.panel-zone,.parts-zone{grid-template-rows:5mm 1fr}.section-head{padding:.7mm 1.2mm;font-size:4.5pt}.section-head b{font-size:5.2pt}.section-head.compact{height:5mm}.panel-grid{gap:.45mm;padding:.45mm}.panel-card{padding:.3mm;grid-template-rows:3.5mm minmax(0,1fr) 3mm 3mm 3.5mm}.panel-head{font-size:4pt}.num{width:3mm;height:3mm;font-size:4pt}.pdimtxt{font-size:4.8px}.panel-meta,.panel-edge{font-size:3.7pt}.panel-barcode{height:3.3mm}.parts-columns{gap:.55mm;padding:.45mm}.shop-parts-table{font-size:3.75pt}.shop-parts-table th,.shop-parts-table td{padding:.3mm}.shop-parts-table th{font-size:3.5pt}.mini-barcode{height:2.6mm}.barcode-id{font-size:2.8pt}.shop-notes{font-size:4pt}.shop-notes>div{padding:.7mm 1mm}.title-block>div{padding:.5mm .7mm}.title-block small{font-size:3.4pt}.title-block b{font-size:4.4pt;margin-top:.2mm}' : ''}
      @media print{body{-webkit-print-color-adjust:exact;print-color-adjust:exact}.sheet{page-break-after:always}.sheet:last-child{page-break-after:auto}}
    CSS

    html = "<!doctype html><html lang=\"sq\"><head><meta charset=\"utf-8\"><title>AJ Cabinet — Shop Drawing PRO</title><style>#{css}</style></head><body>#{sheets.join}<script>window.print()</script></body></html>"
    path = File.join(dir,"AJ_Cabinet_Shop_Drawing_PRO_#{paper_format}.html")
    File.binwrite(path, html.encode('UTF-8'))
    UI.openURL("file:///#{path.tr('\\','/')}")
    path
  rescue => e
    UI.messagebox("Gabim gjatë Raportit teknik #{paper_format || 'A3'} — Shop Drawing PRO:\n#{e.message}")
    puts e.full_message
    nil
  end

  def print_assembly_report(instances = nil)
    cabinets = Array(instances).compact
    cabinets = model_cabinet_instances if cabinets.empty?
    body=[]
    cabinets.each_with_index do |inst,i|
      d=inst.definition; parts=dynamic_parts_for(inst); hw=hardware_rows_for(inst); steps=assembly_steps_for(inst); conn=assembly_connector_plan(parts)
      body << "<h2>Poz. #{i+1} — #{CGI.escapeHTML(d.get_attribute(DICT,'name',d.name).to_s)}</h2>"
      body << "<p class=\"small\">Cabinet ID: #{persistent_id(inst)} • #{d.get_attribute(DICT,'width_mm',0)} × #{d.get_attribute(DICT,'height_mm',0)} × #{d.get_attribute(DICT,'depth_mm',0)} mm • Sistem: #{CGI.escapeHTML(d.get_attribute(DICT,'system','').to_s)} • Seri: #{CGI.escapeHTML(d.get_attribute(DICT,'series','').to_s)}</p>"
      body << '<table><thead><tr><th>Hapi</th><th>Pjesët / kodet</th><th>Udhëzimi / kontrolli</th></tr></thead><tbody>'
      steps.each_with_index do |st,idx|
        list=st['parts'].map{|p|"#{CGI.escapeHTML(p['name'].to_s)} [#{CGI.escapeHTML(p['code'].to_s)}]"}.join('<br>')
        body << "<tr><td><b>#{idx+1}. #{CGI.escapeHTML(st['title'])}</b></td><td>#{list}</td><td>#{CGI.escapeHTML(st['note'])}</td></tr>"
      end
      body << '</tbody></table>'
      unless conn.empty?
        body << '<h2>Lidhësit e trupit — planifikim</h2><table><thead><tr><th>Pjesa</th><th>Sasia</th><th>Burimi</th></tr></thead><tbody>'+conn.map{|r|"<tr><td>#{CGI.escapeHTML(r['part'].to_s)} [#{CGI.escapeHTML(r['code'].to_s)}]</td><td>#{r['qty']}</td><td>#{r['rule']}</td></tr>"}.join+'</tbody></table>'
      end
      unless hw.empty?
        body << '<h2>Hardware / mekanizma — BOM i korpusit</h2><table><thead><tr><th>Sistemi</th><th>Sasia</th><th>Shënim</th></tr></thead><tbody>'+hw.map{|r|"<tr><td>#{CGI.escapeHTML(r['name'].to_s)}</td><td>#{r['quantity']}</td><td>#{CGI.escapeHTML(r['notes'].to_s)}</td></tr>"}.join+'</tbody></table>'
      end
      body << '<p class="small"><b>Kontroll final:</b> diagonale • nivel • fuga frontesh • sirtarë/mekanizma • etiketa • foto finale. Sasitë e lidhësve të derivuara janë planifikim; artikulli dhe manuali i prodhuesit kanë përparësi.</p>'
    end
    open_print_report('Raporti i montimit','AJ_Cabinet_Montimi.html',body.join,'Raport parametrik sipas korpuseve reale të projektit.')
  end

  PACK_DENSITY = {'mdf'=>750.0,'hdf'=>850.0,'plywood'=>650.0,'kompens'=>650.0,'xham'=>2500.0,'glass'=>2500.0,'alumin'=>2700.0}.freeze
  def estimated_part_weight(r)
    mat=r['material'].to_s.downcase
    density=680.0
    PACK_DENSITY.each{|k,v| density=v if mat.include?(k)}
    (r['length'].to_f*r['width'].to_f*r['thickness'].to_f/1_000_000_000.0*density*r['quantity'].to_i).round(2)
  end

  def packing_category(r)
    role=r['role'].to_s
    return 'Fronte' if role=='Front'
    return 'Shpina' if role=='Back'
    return 'Xham' if role=='Glass'
    return 'Profile' if role =~ /Gola|Profile/i
    return 'Pajisje' if r['nestable']==false || role =~ /Hardware|Mechanism|Handle/i
    'Trupi'
  end

  def print_packing_report
    project=project_data
    body=[]
    model_cabinet_instances.each_with_index do |inst,i|
      rows=(dynamic_parts_for(inst)+accessory_rows_for(inst)+hardware_rows_for(inst))
      groups=rows.group_by{|r|packing_category(r)}
      pkg_index=0
      groups.each do |cat,items|
        next if items.empty?
        pkg_index += 1
        pkg_id="PKG-#{project['id']}-P#{i+1}-#{pkg_index}"
        max_l=items.map{|r|[r['length'].to_f,r['width'].to_f].max}.max.to_f
        max_w=items.map{|r|[r['length'].to_f,r['width'].to_f].min}.max.to_f
        stack=items.sum{|r|r['thickness'].to_f*r['quantity'].to_i}
        net=items.sum{|r|estimated_part_weight(r)}
        outer_l=(max_l+40).round(1); outer_w=(max_w+40).round(1); outer_h=(stack+20+([items.sum{|r|r['quantity'].to_i}-1,0].max*2)).round(1)
        gross=(net*1.06+0.4).round(2)
        body << "<h2>#{CGI.escapeHTML(pkg_id)} — #{CGI.escapeHTML(cat)}</h2>"
        body << "<p class=\"small\">Poz. #{i+1} • Cabinet ID #{persistent_id(inst)} • Masë e jashtme e vlerësuar: #{outer_l}×#{outer_w}×#{outer_h} mm • Neto ~#{net.round(2)} kg • Bruto ~#{gross} kg • SSCC: __________________</p>"
        body << '<table><thead><tr><th>Kodi</th><th>Pjesa</th><th>Dimensionet</th><th>Materiali</th><th>Sasia</th><th>Peshë ~kg</th></tr></thead><tbody>'+items.map{|r|"<tr><td>#{CGI.escapeHTML(r['code'].to_s)}</td><td>#{CGI.escapeHTML(r['name'].to_s)}</td><td>#{r['length']}×#{r['width']}×#{r['thickness']}</td><td>#{CGI.escapeHTML(r['material'].to_s)}</td><td>#{r['quantity']}</td><td>#{estimated_part_weight(r)}</td></tr>"}.join+'</tbody></table>'
        body << '<p class="small">Checklist: □ sasia □ sipërfaqet □ skajet/ABS □ etiketa □ hardware □ foto e pakos. Pesha dhe masat janë vlerësime planifikimi; para transportit përdor peshim/matje reale.</p>'
      end
    end
    open_print_report('Raporti i paketimit','AJ_Cabinet_Paketimi.html',body.join,'Paketimi ndahet sipas Trupit, Shpinës, Fronteve, Xhamit, Profileve dhe Pajisjeve.')
  end

  def hardware_catalog_row(mode, code)
    key = mode.to_s == 'hinges' ? 'hinges' : (mode.to_s == 'drawers' ? 'drawers' : 'mechanisms')
    aux_data[key].to_a.find { |r| r['preset_code'].to_s == code.to_s }
  end

  def open_hardware_source(req)
    row = hardware_catalog_row(req['mode'], req['preset_code'])
    url = row && row['source_url'].to_s
    raise 'Ky preset nuk ka burim zyrtar të ruajtur.' if url.to_s.empty?
    UI.openURL(url)
  end

  def hardware_schematic_svg(mode, row)
    name = CGI.escapeHTML(row['model'].to_s)
    m = mode.to_s
    shape = if m == 'hinges'
      '<circle cx="35" cy="35" r="20" fill="none" stroke="#173b63" stroke-width="4"/><path d="M55 35 H105 L125 22 V48 L105 35" fill="none" stroke="#173b63" stroke-width="4"/>'
    elsif m == 'drawers'
      '<rect x="20" y="18" width="110" height="55" rx="3" fill="none" stroke="#173b63" stroke-width="4"/><path d="M25 80 H125" stroke="#0f927f" stroke-width="5"/><path d="M45 18 V73 M105 18 V73" stroke="#7b8da0" stroke-width="2"/>'
    else
      '<rect x="24" y="16" width="105" height="65" rx="5" fill="none" stroke="#173b63" stroke-width="4"/><path d="M35 68 Q76 24 118 38" fill="none" stroke="#0f927f" stroke-width="5"/><path d="M108 30 L122 38 L111 49" fill="none" stroke="#0f927f" stroke-width="4"/>'
    end
    "<svg viewBox=\"0 0 150 105\" width=\"150\" height=\"105\">#{shape}<text x=\"75\" y=\"101\" text-anchor=\"middle\" font-size=\"8\">#{name[0,38]}</text></svg>"
  end

  def print_hardware_report
    applied = model_cabinet_instances.flat_map { |inst| hardware_rows_for(inst).map { |r| r.merge('cabinet'=>inst.definition.get_attribute(DICT,'name',inst.definition.name).to_s) } }
    body = '<h2>Pajisjet e aplikuara në projekt</h2>'
    if applied.empty?
      body << '<p class="small">Nuk ka sisteme të aplikuara ende.</p>'
    else
      body << '<table><thead><tr><th>Korpusi</th><th>Sistemi</th><th>Sasia</th><th>Shënim</th></tr></thead><tbody>' + applied.map { |r| "<tr><td>#{CGI.escapeHTML(r['cabinet'].to_s)}</td><td>#{CGI.escapeHTML(r['name'].to_s)}</td><td>#{r['quantity']}</td><td>#{CGI.escapeHTML(r['notes'].to_s)}</td></tr>" }.join + '</tbody></table>'
    end
    [['hinges','Mentesha'],['drawers','Sisteme sirtarësh'],['mechanisms','Mekanizma']].each do |mode,title|
      rows = aux_data[mode].to_a.select { |r| r['active'].to_i != 0 }
      body << "<h2>#{title} — databaza globale (#{rows.length})</h2><table><thead><tr><th>Preview</th><th>Prodhuesi / Shteti</th><th>Familja</th><th>Verifikimi</th><th>Shënim</th></tr></thead><tbody>"
      rows.each do |r|
        verified = r['verified_dimensions'].to_i == 1 ? 'Parametra të verifikuar' : 'Familje e verifikuar — artikulli final kërkohet'
        body << "<tr><td>#{hardware_schematic_svg(mode,r)}</td><td><b>#{CGI.escapeHTML(r['manufacturer'].to_s)}</b><br>#{CGI.escapeHTML(r['country'].to_s)}</td><td>#{CGI.escapeHTML(r['model'].to_s)}<br><span class=\"small\">#{CGI.escapeHTML(r['preset_code'].to_s)}</span></td><td>#{CGI.escapeHTML(verified)}</td><td>#{CGI.escapeHTML(r['note'].to_s)}</td></tr>"
      end
      body << '</tbody></table>'
    end
    open_print_report('Raporti i pajisjeve dhe mekanizmave','AJ_Cabinet_Hardware_Report.html',body,'Preview-t janë skema AJ Cabinet; për dimensione CNC përdor artikullin dhe manualin zyrtar të prodhuesit.')
  end

  def print_material_report
    data = cut_list_data
    rows = data['rows'].to_a.select { |r| r['nestable'] != false }
    groups = rows.group_by { |r| physical_panel_group_key(r) }
    body = '<h2>Materialet / dekoret / pllakat</h2><table><thead><tr><th>Ngjyra</th><th>Substrati</th><th>Dekori</th><th>Materiali SketchUp</th><th>Trash.</th><th>Pjesë</th><th>m²</th></tr></thead><tbody>'
    groups.each do |_key,items|
      rep = items.first || {}
      mat=rep['material'].to_s; decor=rep['decor'].to_s; su=rep['sketchup_material'].to_s; color=rep['sketchup_color'].to_s; th=rep['thickness'].to_f
      qty = items.sum { |r| r['quantity'].to_i }
      area = items.sum { |r| r['length'].to_f*r['width'].to_f*r['quantity'].to_i/1_000_000.0 }
      body << "<tr><td><span style=\"display:inline-block;width:24px;height:24px;border:1px solid #777;background:#{CGI.escapeHTML(color.empty? ? '#ddd' : color)}\"></span></td><td>#{CGI.escapeHTML(mat)}</td><td>#{CGI.escapeHTML(decor)}</td><td>#{CGI.escapeHTML(su)}</td><td>#{th.round(2)}</td><td>#{qty}</td><td>#{area.round(3)}</td></tr>"
    end
    body << '</tbody></table>'
    open_print_report('Raporti i materialeve','AJ_Cabinet_Materialet.html',body,'Grupim sipas substratit + dekorit/materialit real SketchUp + trashësisë.')
  end

  def print_cnc_operations_report
    rows = cut_list_data['rows'].to_a
    body = '<h2>Operacionet CNC / kantim / hardware</h2><table><thead><tr><th>Korpusi</th><th>Kodi</th><th>Pjesa</th><th>Dimensionet</th><th>Kantet</th><th>Operacionet</th></tr></thead><tbody>'
    rows.each do |r|
      edge = normalize_edge(r['edge'] || {})
      ops = Array(r['ops']).map { |o| o.is_a?(Hash) ? (o['type'] || o['name'] || o.to_s) : o.to_s }.join(' • ')
      body << "<tr><td>#{CGI.escapeHTML(r['cabinet'].to_s)}</td><td>#{CGI.escapeHTML(r['code'].to_s)}</td><td>#{CGI.escapeHTML(r['name'].to_s)}</td><td>#{r['length']}×#{r['width']}×#{r['thickness']}</td><td>T:#{CGI.escapeHTML(edge['top'].to_s)} B:#{CGI.escapeHTML(edge['bottom'].to_s)} L:#{CGI.escapeHTML(edge['left'].to_s)} R:#{CGI.escapeHTML(edge['right'].to_s)}</td><td>#{CGI.escapeHTML(ops)}</td></tr>"
    end
    body << '</tbody></table>'
    open_print_report('Raporti CNC / operacioneve','AJ_Cabinet_CNC_Operations.html',body,'Lista e operacioneve të ruajtura në model. Për makineri specifike kërkohet postprocesori i saj.')
  end

  def dxf_safe_name(text)
    sanitized_name(text).gsub(/\s+/, '_')
  end

  def export_dxf_batch
    dir = UI.select_directory(title: 'Zgjidh folderin për DXF 2D të paneleve')
    return unless dir
    rows = cut_list_data['rows'].to_a.select { |r| r['nestable'] != false }
    count = 0
    rows.each_with_index do |r,idx|
      r['quantity'].to_i.times do |copy|
        w=r['length'].to_f; h=r['width'].to_f
        next if w<=0 || h<=0
        lines = [
          '0','SECTION','2','ENTITIES',
          '0','LWPOLYLINE','8','PANEL','90','4','70','1',
          '10','0','20','0','10',w.to_s,'20','0','10',w.to_s,'20',h.to_s,'10','0','20',h.to_s,
          '0','TEXT','8','INFO','10','10','20','10','40','8','1',"#{r['code']} #{w}x#{h}",
          '0','ENDSEC','0','EOF'
        ]
        name = format('%04d_%s_%02d.dxf',idx+1,dxf_safe_name(r['code']),copy+1)
        File.binwrite(File.join(dir,name),lines.join("\r\n"))
        count += 1
      end
    end
    UI.messagebox("U eksportuan #{count} panele DXF 2D.\nKy është format universal outline; postprocesori i makinës duhet të konfigurohet veçmas.")
  end

  def print_production_report
    data=cut_list_data; t=data['totals']||{}
    body="<h2>Përmbledhje e prodhimit</h2><table><tbody><tr><th>Korpuse</th><td>#{t['cabinets']}</td></tr><tr><th>Pjesë</th><td>#{t['pieces']}</td></tr><tr><th>Sipërfaqe panelesh</th><td>#{t['area_m2']} m²</td></tr><tr><th>Kantim</th><td>#{t['edge_m']} m</td></tr><tr><th>GOLA linear</th><td>#{t['gola_profile_m']} m</td></tr></tbody></table>"
    body << '<h2>Materialet / ngjyrat</h2><table><thead><tr><th>Materiali SketchUp</th><th>Ngjyra</th><th>Trashësia</th><th>Pjesë</th><th>m²</th></tr></thead><tbody>'+data['color_groups'].to_a.map{|r|"<tr><td>#{CGI.escapeHTML(r['material'].to_s)}</td><td><span class=\"badge\">#{CGI.escapeHTML(r['color'].to_s)}</span></td><td>#{r['thickness']} mm</td><td>#{r['pieces']}</td><td>#{r['area_m2']}</td></tr>"}.join+'</tbody></table>'
    open_print_report('Raporti i prodhimit','AJ_Cabinet_Prodhimi.html',body)
  end

  # v5.6.35 — LISTA E PRERJES PËRMBLEDHËSE
  # Bashkon vetëm pjesët që janë realisht të njëjta për prodhim: dimensione,
  # trashësi, material/dekor, fibër, kantim dhe operacione. Emri/roli nuk është
  # pjesë e çelësit, prandaj p.sh. Ana majtas + Ana djathtas me të njëjtin spec
  # dalin në një rresht dhe sasitë mblidhen.
  def summarized_cut_list_rows
    rows = cut_list_data['rows'].to_a.select do |r|
      r['nestable'] != false &&
        r['length'].to_f > 0 && r['width'].to_f > 0 && r['thickness'].to_f > 0 &&
        r['role'].to_s !~ /Gola|Profil/i && r['material'].to_s !~ /aluminium gola|aluminum gola/i
    end
    groups = {}
    rows.each do |r|
      e = normalize_edge(r['edge'] || {})
      ops = Array(r['ops']).map do |o|
        if o.is_a?(Hash)
          o.keys.sort.map { |k| "#{k}=#{o[k]}" }.join(';')
        else
          o.to_s
        end
      end.sort.join('|')
      key = [
        r['length'].to_f.round(2), r['width'].to_f.round(2), r['thickness'].to_f.round(2),
        r['material'].to_s.strip.downcase, r['decor'].to_s.strip.downcase,
        r['sketchup_material'].to_s.strip.downcase, r['sketchup_color'].to_s.strip.downcase,
        r['grain'].to_s.strip.downcase,
        e['top'].to_s, e['bottom'].to_s, e['left'].to_s, e['right'].to_s,
        e['material'].to_s, e['thickness_mm'].to_f.round(2), ops
      ]
      g = groups[key] ||= {
        'length'=>r['length'].to_f.round(2), 'width'=>r['width'].to_f.round(2), 'thickness'=>r['thickness'].to_f.round(2),
        'quantity'=>0, 'material'=>r['material'].to_s, 'decor'=>r['decor'].to_s,
        'sketchup_material'=>r['sketchup_material'].to_s, 'sketchup_color'=>r['sketchup_color'].to_s,
        'grain'=>r['grain'].to_s, 'edge'=>e, 'ops'=>Array(r['ops']),
        'names'=>[], 'roles'=>[], 'codes'=>[], 'positions'=>[], 'cabinets'=>[], 'edge_m'=>0.0
      }
      qty = [r['quantity'].to_i, 1].max
      g['quantity'] += qty
      g['edge_m'] += r['edge_m'].to_f
      g['names'] << r['name'].to_s unless r['name'].to_s.empty?
      g['roles'] << r['role'].to_s unless r['role'].to_s.empty?
      g['codes'] << r['code'].to_s unless r['code'].to_s.empty?
      g['positions'] << r['position'].to_i if r['position'].to_i > 0
      g['cabinets'] << r['cabinet'].to_s unless r['cabinet'].to_s.empty?
    end
    groups.values.each do |g|
      g['names'].uniq!
      g['roles'].uniq!
      g['codes'].uniq!
      g['positions'].uniq!
      g['positions'].sort!
      g['cabinets'].uniq!
      roles = g['roles']
      if roles.include?('SideLeft') && roles.include?('SideRight')
        g['summary_name'] = 'Anësore majtas / djathtas'
      elsif g['names'].length <= 3
        g['summary_name'] = g['names'].join(' / ')
      else
        g['summary_name'] = "#{g['names'].first(3).join(' / ')} +#{g['names'].length-3} tjera"
      end
      g['edge_m'] = g['edge_m'].round(3)
    end.sort_by { |g| [g['material'].to_s, g['decor'].to_s, g['thickness'].to_f, -g['length'].to_f, -g['width'].to_f] }
  end

  def print_summary_cut_list_report
    rows = summarized_cut_list_rows
    return UI.messagebox('Nuk ka panele të vlefshme për Listën e prerjes përmbledhëse.') if rows.empty?
    original = cut_list_data['rows'].to_a.count { |r| r['nestable'] != false && r['role'].to_s !~ /Gola|Profil/i }
    pieces = rows.sum { |r| r['quantity'].to_i }
    body = +'<h2>LISTA E PRERJES — PËRMBLEDHËSE</h2>'
    body << %Q(<p><b>Rreshta origjinalë:</b> #{original} &nbsp; • &nbsp; <b>Rreshta të bashkuar:</b> #{rows.length} &nbsp; • &nbsp; <b>Pjesë gjithsej:</b> #{pieces}</p>)
    body << '<p class="small">Pjesët bashkohen vetëm kur kanë të njëjtat dimensione, trashësi, material/dekor, drejtim fibre, kantim dhe operacione. Kjo shmang bashkimin e pjesëve që duken njësoj në madhësi por prodhohen ndryshe.</p>'
    body << '<table><thead><tr><th>#</th><th>Dimensionet mm</th><th>Sasia</th><th>Pjesa / rolet</th><th>Material / dekor</th><th>Fibra</th><th>Kantimi T/B/L/R</th><th>Pozicionet</th></tr></thead><tbody>'
    rows.each_with_index do |r,i|
      e = normalize_edge(r['edge'] || {})
      mat = [r['material'], r['decor'], r['sketchup_material']].map(&:to_s).reject(&:empty?).uniq.join(' / ')
      edge = "T:#{e['top']} B:#{e['bottom']} L:#{e['left']} R:#{e['right']}"
      positions = r['positions'].join(', ')
      body << %Q(<tr><td>#{i+1}</td><td><b>#{r['length']} × #{r['width']} × #{r['thickness']}</b></td><td><b>#{r['quantity']} copë</b></td><td>#{CGI.escapeHTML(r['summary_name'].to_s)}<br><span class="small">#{CGI.escapeHTML(r['roles'].join(' / '))}</span></td><td>#{CGI.escapeHTML(mat)}</td><td>#{CGI.escapeHTML(r['grain'].to_s)}</td><td>#{CGI.escapeHTML(edge)}</td><td>#{CGI.escapeHTML(positions)}</td></tr>)
    end
    body << '</tbody></table>'
    open_print_report('Lista e prerjes — Përmbledhëse','AJ_Cabinet_Cut_List_Permbledhese.html',body,'Dimensionet identike bashkohen dhe sasitë mblidhen automatikisht për prodhim.')
  end

  def export_summary_cut_list_csv
    rows = summarized_cut_list_rows
    return UI.messagebox('Nuk ka panele të vlefshme për eksport përmbledhës.') if rows.empty?
    path = save_panel('Ruaj Listën e prerjes përmbledhëse CSV', 'AJ_Cabinet_Cut_List_Permbledhese.csv', '.csv', nil)
    return unless path
    CSV.open(path, 'wb') do |csv|
      csv << ['#','Gjatësia mm','Gjerësia mm','Trashësia mm','Sasia','Pjesa / Rolet','Materiali','Dekori','Materiali SketchUp','Fibra','Kant Sipër','Kant Poshtë','Kant Majtas','Kant Djathtas','Pozicionet','Kodet']
      rows.each_with_index do |r,i|
        e = normalize_edge(r['edge'] || {})
        csv << [i+1,r['length'],r['width'],r['thickness'],r['quantity'],r['summary_name'],r['material'],r['decor'],r['sketchup_material'],r['grain'],e['top'],e['bottom'],e['left'],e['right'],r['positions'].join(','),r['codes'].join(' | ')]
      end
    end
    UI.messagebox("Lista përmbledhëse u ruajt:\n#{path}")
  end

  def print_cut_list_report
    cut = cut_list_data
    project = project_data
    rows = cut['rows'].to_a.select { |x| x['nestable'] != false && x['role'].to_s !~ /Gola|Profil/i }
    esc = ->(v) { CGI.escapeHTML(v.to_s) }
    body = +'<h2>Lista e prerjes - Cut List</h2>'
    body << "<p><b>Projekti:</b> #{esc.call(project['name'])} &nbsp; <b>Klienti:</b> #{esc.call(project['client'])} &nbsp; <b>Porosia:</b> #{esc.call(project['order'])}</p>"
    body << '<table><thead><tr><th>#</th><th>Poz.</th><th>Kodi</th><th>Pjesa</th><th>Material / dekor</th><th>Gjat.</th><th>Gjer.</th><th>Trash.</th><th>Sasia</th><th>Rot.</th><th>ABS T/B/L/R</th></tr></thead><tbody>'
    rows.each_with_index do |x, i|
      e = normalize_edge(x['edge'] || {})
      rot = x['grain'].to_s.downcase.include?('locked') ? 'JO' : 'PO'
      abs = "T:#{e['top']} B:#{e['bottom']} L:#{e['left']} R:#{e['right']}"
      body << "<tr><td>#{i+1}</td><td>#{x['position']}</td><td>#{esc.call(x['code'])}</td><td>#{esc.call(x['name'])}</td><td>#{esc.call([x['material'],x['decor'],x['sketchup_material']].reject{|z|z.to_s.empty?}.join(' / '))}</td><td>#{x['length']}</td><td>#{x['width']}</td><td>#{x['thickness']}</td><td>#{x['quantity']}</td><td>#{rot}</td><td>#{esc.call(abs)}</td></tr>"
    end
    body << '</tbody></table>'
    open_print_report('Lista e prerjes - AJ Cabinet','AJ_Cabinet_Cut_List.html',body,'Raport i pastër i prerjes me material, trashësi dhe kantim për çdo pjesë.')
  end

  def print_nesting_report(data)
    placements = data['placements'].to_a.reject { |x| x['role'].to_s =~ /Gola|Profil/i || x['mat'].to_s =~ /aluminium gola/i }
    if placements.empty?
      UI.messagebox('Së pari gjenero Nesting-un. Nuk ka vendosje për raport.')
      return
    end

    cut = cut_list_data
    project = project_data
    stock = data['stock'].to_a
    totals = data['totals'].is_a?(Hash) ? data['totals'] : {}
    opt = data['optimization'].is_a?(Hash) ? data['optimization'] : {}
    trim = data['trim'].is_a?(Hash) ? data['trim'] : {}
    kerf = data['kerf'].to_f

    groups = placements.group_by { |x| [x['group'].to_s, x['sheet'].to_i] }
    total_sheets = totals['sheets'].to_i > 0 ? totals['sheets'].to_i : groups.length
    total_parts = totals['pieces'].to_i > 0 ? totals['pieces'].to_i : placements.length
    used_area = totals['used_area_m2'].to_f
    stock_area = totals['stock_area_m2'].to_f
    yield_pct = totals['yield_pct'].to_f
    waste_pct = totals['waste_pct'].to_f
    cut_length = totals['cut_length_m'].to_f
    if used_area <= 0
      used_area = placements.sum { |x| x['w'].to_f * x['h'].to_f } / 1_000_000.0
    end
    if stock_area <= 0
      stock_area = stock.sum { |x| x['stock_area_m2'].to_f }
    end
    if yield_pct <= 0 && stock_area > 0
      yield_pct = used_area / stock_area * 100.0
      waste_pct = [0.0, 100.0 - yield_pct].max
    end
    if cut_length <= 0
      cut_length = stock.sum { |x| x['cut_length_m'].to_f }
    end

    edge_summary = cut['edge_summary'].to_a
    parts = cut['rows'].to_a.select { |x| x['nestable'] != false && x['role'].to_s !~ /Gola|Profil/i }

    esc = ->(v) { CGI.escapeHTML(v.to_s) }
    fmt = ->(v, n=2) { format("%.#{n}f", v.to_f) }
    placed_edge = lambda do |edge, rotated|
      e = normalize_edge(edge || {})
      rotated ? {'top'=>e['left'],'right'=>e['top'],'bottom'=>e['right'],'left'=>e['bottom']} : e
    end
    page_css = <<~CSS
      @page{size:A4 landscape;margin:7mm}
      *{box-sizing:border-box}body{font-family:Arial,sans-serif;color:#162638;margin:0;background:#fff;font-size:9pt}
      .page{page-break-after:always;min-height:190mm;position:relative}.page:last-child{page-break-after:auto}
      .hdr{display:flex;justify-content:space-between;align-items:flex-start;border-bottom:2px solid #283b50;padding:0 0 5px;margin-bottom:7px}.logo{font-size:17pt;font-weight:800;color:#173b63}.sub{font-size:8pt;color:#607286}.meta{text-align:right;font-size:8.5pt}
      h2{font-size:14pt;margin:5px 0 7px;color:#173b63}h3{font-size:10pt;margin:7px 0 4px;color:#173b63}
      table{width:100%;border-collapse:collapse;font-size:7.8pt}th,td{border:1px solid #7d8b99;padding:3px 4px;text-align:left}th{background:#d7dce1;color:#17243a;font-weight:700}.center{text-align:center}.right{text-align:right}.small{font-size:7.5pt;color:#596b7c}
      .results{display:grid;grid-template-columns:1fr 1fr;gap:8px}.box{border:1px solid #7d8b99}.boxTitle{background:#d7dce1;text-align:center;font-weight:700;padding:4px;border-bottom:1px solid #7d8b99}.kpi td:first-child{width:55%}.kpi td:last-child{text-align:right;font-weight:700}
      .legend{display:flex;gap:5px;flex-wrap:wrap;margin:4px 0}.chip{display:inline-flex;gap:4px;align-items:center;border:1px solid #a9b4bf;padding:2px 5px;border-radius:8px}.sw{width:12px;height:12px;border:1px solid #555;display:inline-block}
      .nestWrap{display:grid;grid-template-columns:minmax(0,1fr) 220px;gap:7px;align-items:start}.nestCanvas{position:relative;border:2px solid #1c2d3f;background:repeating-linear-gradient(135deg,#fff,#fff 8px,#f1f3f5 8px,#f1f3f5 16px);overflow:hidden}.piece{position:absolute;border:1px solid #25384b;overflow:hidden;display:flex;align-items:center;justify-content:center;text-align:center;font-size:6.5pt;font-weight:700;line-height:1.05}.piece .dim{font-size:6pt}.edgeMark{position:absolute;background:#8a4b08}.edgeT{height:2px;left:0;right:0;top:0}.edgeB{height:2px;left:0;right:0;bottom:0}.edgeL{width:2px;top:0;bottom:0;left:0}.edgeR{width:2px;top:0;bottom:0;right:0}.trim{position:absolute;border:1px dashed #b45309;pointer-events:none}.sheetInfo{margin:3px 0 6px;font-size:8pt}.foot{position:absolute;bottom:0;left:0;right:0;border-top:1px solid #8b99a6;padding-top:3px;display:flex;justify-content:space-between;font-size:7pt;color:#5f7080}
      .partTable th,.partTable td{font-size:7.3pt;padding:3px}.rot{font-weight:700}.abs{color:#8a4b08;font-weight:700}
    CSS

    header_html = lambda do |sheet_label = ''|
      sheet_label = '' if sheet_label.nil?
      <<~H
        <div class="hdr"><div><div class="logo">AJ CABINET - CUT LIST / NESTING PRO</div><div class="sub">ARMEND JETISHI EDITION - Optimizim industrial i pllakave</div></div><div class="meta"><b>#{esc.call(project['name'])}</b><br>Klienti: #{esc.call(project['client'])}<br>Porosia: #{esc.call(project['order'])}<br>#{Time.now.strftime('%d.%m.%Y %H:%M')} #{sheet_label}</div></div>
      H
    end

    body = +''
    body << '<div class="page">' << header_html.call
    body << '<h2>Rezultatet e optimizimit</h2><div class="results">'
    body << '<div class="box"><div class="boxTitle">Rezultatet</div><table class="kpi"><tbody>'
    body << "<tr><td>Numri i pllakave / mbetjeve</td><td>#{total_sheets}</td></tr>"
    body << "<tr><td>Numri i pjesëve</td><td>#{total_parts}</td></tr>"
    body << "<tr><td>Sipërfaqja e pjesëve</td><td>#{fmt.call(used_area,3)} m²</td></tr>"
    body << "<tr><td>Sipërfaqja e stokut</td><td>#{fmt.call(stock_area,3)} m²</td></tr>"
    body << "<tr><td>Rendimenti</td><td>#{fmt.call(yield_pct,2)}%</td></tr>"
    body << "<tr><td>Humbja</td><td>#{fmt.call(waste_pct,2)}%</td></tr>"
    body << "<tr><td>Gjatësia e prerjeve (vlerësim)</td><td>#{fmt.call(cut_length,2)} m</td></tr>"
    body << "<tr><td>Kerf</td><td>#{fmt.call(kerf,1)} mm</td></tr>"
    body << "<tr><td>Trim L/R/T/B</td><td>#{fmt.call(trim['left'],1)}/#{fmt.call(trim['right'],1)}/#{fmt.call(trim['top'],1)}/#{fmt.call(trim['bottom'],1)} mm</td></tr>"
    body << '</tbody></table></div>'
    body << '<div class="box"><div class="boxTitle">Optimizer</div><table class="kpi"><tbody>'
    body << "<tr><td>Niveli</td><td>#{esc.call(opt['level'].to_s.upcase)}</td></tr><tr><td>Objektivi</td><td>#{esc.call(opt['objective'])}</td></tr><tr><td>Drejtimi</td><td>#{esc.call(opt['preferred'])}</td></tr><tr><td>Renditja brezave</td><td>#{esc.call(opt['strip_mode'])}</td></tr><tr><td>Kandidatë të provuar</td><td>#{opt['candidates'].to_i}</td></tr><tr><td>Offcuts</td><td>#{opt['use_offcuts'] ? 'PO' : 'JO'}</td></tr>"
    body << "<tr><td>Rotacione manuale pa kufizim fibre</td><td>#{opt['manual_grain_override_count'].to_i}</td></tr>" if opt['manual_grain_override_count'].to_i > 0
    body << '</tbody></table></div></div>'
    unless edge_summary.empty?
      body << '<h3>Kantimi / ABS</h3><table><thead><tr><th>Tipi</th><th>Materiali</th><th>Trashësia</th><th>Metra</th></tr></thead><tbody>'
      edge_summary.each { |x| body << "<tr><td>#{esc.call(x['edge'])}</td><td>#{esc.call(x['material'])}</td><td>#{x['thickness_mm']} mm</td><td>#{x['meters']} m</td></tr>" }
      body << '</tbody></table>'
    end
    body << '<div class="foot"><span>Raport i gjeneruar nga modeli real SketchUp</span><span>Faqja 1</span></div></div>'

    # Parts list page(s), 28 rows each
    parts.each_slice(28).with_index do |slice, idx|
      page_no = idx + 2
      body << '<div class="page">' << header_html.call("- Lista e pjesëve") << '<h2>Lista e prerjeve - Parts</h2>'
      body << '<table class="partTable"><thead><tr><th>#</th><th>Poz.</th><th>Kodi</th><th>Pjesa</th><th>Material / dekor</th><th>Gjat.</th><th>Gjer.</th><th>Trash.</th><th>Sasia</th><th>Rot.</th><th>ABS T/B/L/R</th></tr></thead><tbody>'
      slice.each_with_index do |x, j|
        e = normalize_edge(x['edge'] || {})
        rot = x['grain'].to_s.downcase.include?('locked') ? 'JO' : 'PO'
        abs = "T:#{e['top']} B:#{e['bottom']} L:#{e['left']} R:#{e['right']}"
        body << "<tr><td>#{idx*28+j+1}</td><td>#{x['position']}</td><td>#{esc.call(x['code'])}</td><td>#{esc.call(x['name'])}</td><td>#{esc.call([x['material'],x['decor'],x['sketchup_material']].reject{|z|z.to_s.empty?}.join(' / '))}</td><td>#{x['length']}</td><td>#{x['width']}</td><td>#{x['thickness']}</td><td>#{x['quantity']}</td><td class='rot'>#{rot}</td><td class='abs'>#{esc.call(abs)}</td></tr>"
      end
      body << '</tbody></table><div class="foot"><span>Dimensionet në mm - kontrollo fibrën dhe ABS para prerjes</span><span>Faqja '+page_no.to_s+'</span></div></div>'
    end

    # Each nesting sheet gets its own landscape page, SketchCut-style
    page_no = 2 + (parts.length / 28.0).ceil
    groups.sort_by { |(g,sh),_| [g.to_s, sh.to_i] }.each do |(g, sheet_no), items|
      page_no += 1
      first = items.first
      sw = first['sheetW'].to_f
      sh = first['sheetH'].to_f
      stock_row = stock.find { |x| x['group'].to_s == g.to_s && (x['sheet_w_mm'].to_f - sw).abs < 1 && (x['sheet_h_mm'].to_f - sh).abs < 1 } || {}
      sheet_used_m2 = items.sum { |x| x['w'].to_f * x['h'].to_f } / 1_000_000.0
      sheet_area_m2 = (sw * sh) / 1_000_000.0
      sheet_yield = sheet_area_m2 > 0 ? sheet_used_m2 / sheet_area_m2 * 100.0 : 0.0
      sheet_waste = [0.0, 100.0 - sheet_yield].max
      margin_px = 12.0
      canvas_w = 920.0
      canvas_h = [520.0, canvas_w * sh / [sw,1.0].max].min
      scale = [canvas_w / [sw,1].max, canvas_h / [sh,1].max].min
      real_w = sw * scale
      real_h = sh * scale
      body << '<div class="page">' << header_html.call("- Pllaka #{sheet_no}")
      body << "<div class=\"sheetInfo\"><b>#{esc.call(g)}</b> &nbsp; | &nbsp; Material: #{esc.call(first['mat'])} &nbsp; | &nbsp; Trashësia: #{fmt.call(first['thickness'],1)} mm &nbsp; | &nbsp; Pllaka #{sheet_no}: #{fmt.call(sw,0)} x #{fmt.call(sh,0)} mm &nbsp; | &nbsp; Pjesë: #{items.length} &nbsp; | &nbsp; Sipërfaqe pjesësh: #{fmt.call(sheet_used_m2,3)} m² &nbsp; | &nbsp; Rendiment: #{fmt.call(sheet_yield,2)}% &nbsp; | &nbsp; Humbje: #{fmt.call(sheet_waste,2)}%</div>"
      body << '<div class="nestWrap"><div>'
      body << "<div class=\"nestCanvas\" style=\"width:#{real_w.round(1)}px;height:#{real_h.round(1)}px\">"
      tl=trim['left'].to_f*scale; tt=trim['top'].to_f*scale; tw=[0,sw-trim['left'].to_f-trim['right'].to_f].max*scale; th=[0,sh-trim['top'].to_f-trim['bottom'].to_f].max*scale
      body << "<div class=\"trim\" style=\"left:#{tl}px;top:#{tt}px;width:#{tw}px;height:#{th}px\"></div>"
      items.each do |x|
        color = x['color'].to_s
        color = '#d7e8f5' unless color =~ /\A#[0-9a-f]{6}\z/i
        px=x['x'].to_f*scale; py=x['y'].to_f*scale; pw=x['w'].to_f*scale; ph=x['h'].to_f*scale
        e=placed_edge.call(x['edge']||{}, x['rot'])
        marks=''
        marks << '<i class="edgeMark edgeT"></i>' if edge_value_present?(e['top'])
        marks << '<i class="edgeMark edgeB"></i>' if edge_value_present?(e['bottom'])
        marks << '<i class="edgeMark edgeL"></i>' if edge_value_present?(e['left'])
        marks << '<i class="edgeMark edgeR"></i>' if edge_value_present?(e['right'])
        manual_mark = x['grain_override'] ? '*' : ''
        label = "##{esc.call(x['label'])}<br><span class=\"dim\">#{fmt.call(x['w'],0)} x #{fmt.call(x['h'],0)}#{x['rot'] ? ' R90' : ''}#{manual_mark}</span>"
        body << "<div class=\"piece\" style=\"left:#{px}px;top:#{py}px;width:#{pw}px;height:#{ph}px;background:#{color}\">#{label}#{marks}</div>"
      end
      body << '</div></div><div>'
      body << '<table class="partTable"><thead><tr><th>R.</th><th>Kodi</th><th>Gjat.</th><th>Gjer.</th><th>Rot.</th></tr></thead><tbody>'
      items.sort_by { |x| x['cut_order'].to_i }.each do |x|
        rot_txt = x['rot'] ? '90°' : '0°'
        rot_txt += ' *' if x['grain_override']
        body << "<tr><td>#{x['cut_order']}</td><td>#{esc.call(x['label'])}</td><td>#{fmt.call(x['w'],0)}</td><td>#{fmt.call(x['h'],0)}</td><td>#{rot_txt}</td></tr>"
      end
      body << '</tbody></table></div></div>'
      body << "<div class=\"foot\"><span>Ngjyra e nesting-ut = materiali/ngjyra reale e panelit. Vijat kafe = ABS. * = rotacion manual me fibër të anashkaluar.</span><span>Faqja #{page_no}</span></div></div>"
    end

    dir = File.join(Sketchup.temp_dir, 'AJ_Cabinet_Reports')
    FileUtils.mkdir_p(dir)
    path = File.join(dir, 'AJ_Cabinet_CutList_Nesting_PRO.html')
    html = "<!doctype html><html><head><meta charset=\"utf-8\"><title>AJ Cabinet Cut List + Nesting PRO</title><style>#{page_css}</style></head><body>#{body}<script>window.print()</script></body></html>"
    File.binwrite(path, html.encode('UTF-8'))
    UI.openURL("file:///#{path.tr('\\','/')}")
    path
  rescue => e
    UI.messagebox("Gabim gjatë raportit Cut List + Nesting PRO:\n#{e.message}")
    puts e.full_message
    nil
  end

  def extra_accessories_for(definition)
    parse_json_attribute(definition,'extra_accessories_json',[]).to_a
  end

  def save_extra_accessories(definition, rows)
    definition.set_attribute(DICT,'extra_accessories_json',JSON.generate(rows))
  end

  def remove_extra_geometry(definition, role)
    definition.entities.to_a.each do |e|
      next unless e.respond_to?(:get_attribute)
      e.erase! if e.get_attribute(PART_DICT,'role','').to_s==role.to_s
    end
  end

  def add_worktop_accessory(req)
    inst=find_instance(req['pid'])||selected_cabinet_instance; raise 'Zgjidh një korpus.' unless inst
    model=Sketchup.active_model; model.start_operation('AJ Cabinet - Banaku',true); inst.make_unique if inst.respond_to?(:make_unique); d=inst.definition
    remove_extra_geometry(d,'Worktop')
    w=d.get_attribute(DICT,'width_mm',0).to_f; h=d.get_attribute(DICT,'height_mm',0).to_f; dep=d.get_attribute(DICT,'depth_mm',0).to_f
    th=req['thickness_mm'].to_f; th=38.0 if th<=0; front=req['front_overhang_mm'].to_f; front=20.0 if front<0
    matname=req['material'].to_s.empty? ? 'Compact' : req['material'].to_s; decor=req['decor'].to_s
    mat=material_for(model,"WORKTOP_#{matname}_#{decor}",'#CFC7B8')
    add_poly_box(d.entities,box_vertices_mm(-front,0,h,dep+front,w,th),mat,{'code'=>'WORKTOP-1','name'=>'Banaku','role'=>'Worktop','category'=>'Banaku'})
    rows=extra_accessories_for(d).reject{|a|a['role']=='Worktop'}; nest=!%w[quartz granite dekton].any?{|x|matname.downcase.include?(x)}
    rows<<{'code'=>'WORKTOP-1','name'=>'Banaku','role'=>'Worktop','role_sq'=>'Banaku','length'=>w,'width'=>dep+front,'thickness'=>th,'quantity'=>1,'material'=>matname,'decor'=>decor,'grain'=>'length','edge'=>{'top'=>'None','bottom'=>'None','left'=>'None','right'=>'None','material'=>'','thickness_mm'=>0},'category'=>'Banaku','notes'=>'Banak mbi korpus','ops'=>[],'nestable'=>nest,'sketchup_material'=>mat.display_name.to_s,'sketchup_color'=>material_hex(mat)}; save_extra_accessories(d,rows)
    model.commit_operation; refresh_ui; refresh_quick_editor(inst)
  rescue; model.abort_operation rescue nil; raise; end

  def add_backsplash_accessory(req)
    inst=find_instance(req['pid'])||selected_cabinet_instance; raise 'Zgjidh një korpus.' unless inst
    model=Sketchup.active_model; model.start_operation('AJ Cabinet - Kompakti i murit',true); inst.make_unique if inst.respond_to?(:make_unique); d=inst.definition
    remove_extra_geometry(d,'Backsplash')
    w=d.get_attribute(DICT,'width_mm',0).to_f; h=d.get_attribute(DICT,'height_mm',0).to_f; dep=d.get_attribute(DICT,'depth_mm',0).to_f
    hh=req['height_mm'].to_f; hh=100.0 if hh<=0; th=req['thickness_mm'].to_f; th=10.0 if th<=0; matname=req['material'].to_s.empty? ? 'Compact' : req['material'].to_s; decor=req['decor'].to_s
    mat=material_for(model,"BACKSPLASH_#{matname}_#{decor}",'#D9D2C7'); add_poly_box(d.entities,box_vertices_mm(dep-th,0,h,th,w,hh),mat,{'code'=>'BACKSPLASH-1','name'=>'Paneli i murit','role'=>'Backsplash','category'=>'Panel muri'})
    rows=extra_accessories_for(d).reject{|a|a['role']=='Backsplash'}; nest=!%w[quartz granite dekton xham].any?{|x|matname.downcase.include?(x)}
    rows<<{'code'=>'BACKSPLASH-1','name'=>'Paneli i murit','role'=>'Backsplash','role_sq'=>'Paneli i murit','length'=>w,'width'=>hh,'thickness'=>th,'quantity'=>1,'material'=>matname,'decor'=>decor,'grain'=>'length','edge'=>{},'category'=>'Panel muri','notes'=>'Panel pas banakut','ops'=>[],'nestable'=>nest,'sketchup_material'=>mat.display_name.to_s,'sketchup_color'=>material_hex(mat)}; save_extra_accessories(d,rows)
    model.commit_operation; refresh_ui; refresh_quick_editor(inst)
  rescue; model.abort_operation rescue nil; raise; end

  def add_sink_accessory(req)
    inst=find_instance(req['pid'])||selected_cabinet_instance; raise 'Zgjidh një korpus.' unless inst
    model=Sketchup.active_model; model.start_operation('AJ Cabinet - Lavapjata',true); inst.make_unique if inst.respond_to?(:make_unique); d=inst.definition
    remove_extra_geometry(d,'Sink')
    w=d.get_attribute(DICT,'width_mm',0).to_f; h=d.get_attribute(DICT,'height_mm',0).to_f; dep=d.get_attribute(DICT,'depth_mm',0).to_f
    sw=req['width_mm'].to_f; sw=500.0 if sw<=0; sd=req['depth_mm'].to_f; sd=400.0 if sd<=0; sh=req['bowl_depth_mm'].to_f; sh=180.0 if sh<=0; type=req['sink_type'].to_s.empty? ? 'Mbi banak' : req['sink_type'].to_s
    mat=material_for(model,'SINK_INOX','#9BA4AC'); x=[(dep-sd)/2.0,20.0].max; y=[(w-sw)/2.0,20.0].max; add_poly_box(d.entities,box_vertices_mm(x,y,h-sh,sd,sw,sh),mat,{'code'=>'SINK-1','name'=>"Lavapjata #{type}",'role'=>'Sink','category'=>'Lavapjata'})
    rows=extra_accessories_for(d).reject{|a|a['role']=='Sink'}; rows<<{'code'=>'SINK-1','name'=>"Lavapjata #{type}",'role'=>'Sink','role_sq'=>'Lavapjata','length'=>sw,'width'=>sd,'thickness'=>sh,'quantity'=>1,'material'=>req['material'].to_s.empty? ? 'Inox' : req['material'].to_s,'decor'=>'','grain'=>'','edge'=>{},'category'=>'Hardware','notes'=>'Lavapjata + prerje banaku','ops'=>[{'type'=>'SINK_CUTOUT','width_mm'=>sw,'depth_mm'=>sd,'sink_type'=>type}],'nestable'=>false,'sketchup_material'=>mat.display_name.to_s,'sketchup_color'=>material_hex(mat)}; save_extra_accessories(d,rows)
    model.commit_operation; refresh_ui; refresh_quick_editor(inst)
  rescue; model.abort_operation rescue nil; raise; end

  # ---------------------------------------------------------------------------
  # v5.6.93 — MACHINE MATERIAL DATABASE / MACHINE-SPECIFIC MATERIAL ALIASES
  # ---------------------------------------------------------------------------
  def machine_material_db
    FileUtils.mkdir_p(USER_DATA_DIR)
    data = if File.file?(MACHINE_MATERIAL_DB_FILE)
      JSON.parse(File.binread(MACHINE_MATERIAL_DB_FILE).force_encoding('UTF-8')) rescue {}
    else
      {}
    end
    data = {} unless data.is_a?(Hash)
    data['machines'] = {} unless data['machines'].is_a?(Hash)
    data
  end

  def save_machine_material_db(data)
    FileUtils.mkdir_p(USER_DATA_DIR)
    tmp = MACHINE_MATERIAL_DB_FILE + '.tmp'
    File.binwrite(tmp, JSON.pretty_generate(data).encode('UTF-8'))
    FileUtils.mv(tmp, MACHINE_MATERIAL_DB_FILE, force:true)
    true
  end

  def machine_material_key(material, decor, thickness)
    [material.to_s.strip, decor.to_s.strip, format('%.2f', thickness.to_f)].join('|')
  end

  def machine_material_db_payload(machine_id=nil)
    db=machine_material_db
    mid=machine_id.to_s
    if mid.empty?
      return {'ok'=>true,'machines'=>db['machines'],'profiles'=>MACHINE_EXPORT_PROFILES.map{|p|{'id'=>p['id'],'maker'=>p['maker'],'family'=>p['family'],'models'=>p['models']}}}
    end
    slot=db['machines'][mid] || {'materials'=>[],'aliases'=>{}}
    {'ok'=>true,'machine_id'=>mid,'materials'=>Array(slot['materials']),'aliases'=>slot['aliases'].is_a?(Hash) ? slot['aliases'] : {},'profiles'=>MACHINE_EXPORT_PROFILES.map{|p|{'id'=>p['id'],'maker'=>p['maker'],'family'=>p['family'],'models'=>p['models']}}}
  end

  def machine_text_decode(bytes)
    bom = bytes.start_with?("\xEF\xBB\xBF".b)
    raw = bom ? bytes.byteslice(3..-1) : bytes
    encs=['UTF-8','Windows-1252','ISO-8859-1']
    encs.each do |enc|
      begin
        txt=raw.dup.force_encoding(enc).encode('UTF-8', invalid: :replace, undef: :replace, replace: '')
        return [txt,bom,enc] if txt.valid_encoding?
      rescue
      end
    end
    [raw.to_s.force_encoding('BINARY').encode('UTF-8', invalid: :replace, undef: :replace, replace:''),bom,'BINARY']
  end

  def parse_machine_material_file(path, machine_id)
    bytes=File.binread(path)
    text,bom,encoding=machine_text_decode(bytes)
    ext=File.extname(path).downcase
    stem=File.basename(path,File.extname(path)).to_s.strip
    profile=machine_profile_by_id(machine_id)
    names=[]; sheet_l=nil; sheet_w=nil; thickness=nil; format='GENERIC'
    if ext=='.hhm' || text.lines.first.to_s.include?('HHOS VS')
      format='HOLZHER_HHM'
      oe=text.lines.find{|ln| ln.lstrip.start_with?('OE')}
      if oe
        qs=oe.scan(/"([^"]*)"/).flatten.map(&:strip).reject(&:empty?)
        names.concat(qs)
      end
      m0=text.lines.find{|ln| ln.lstrip.start_with?('M0 ')}
      if m0
        nums=m0.scan(/-?\d+(?:[\.,]\d+)?/).map{|v|v.tr(',','.').to_f}
        # First numeric token is record id 0; next two are board L/W in native HHM.
        if nums.length>=3
          sheet_l=nums[1]; sheet_w=nums[2]
        end
      end
    elsif ext=='.xml' && text =~ /<[^>]+>/
      format='XML'
      names.concat(text.scan(/(?:MatCode|Material|MaterialName|Decor|Name)\s*=\s*['"]([^'"]+)['"]/i).flatten)
    else
      format=ext.empty? ? 'TEXT' : ext.sub('.','').upcase
      names.concat(text.scan(/(?:material|matcode|decor|board)\s*[:=]\s*["']?([^\r\n;,"']+)/i).flatten)
    end
    names.unshift(stem) if names.empty?
    # For HOLZ-HER .HHM the OE material token is authoritative; filename is fallback.
    chosen = names.find{|n| n =~ /(?:MDF|HDF|IVP|MEL|PLLAK|PANEL|18mm|16mm|19mm|22mm)/i } || names.first || stem
    thickness = chosen.to_s[/([0-9]+(?:[\.,][0-9]+)?)\s*mm/i,1]
    thickness = stem[/([0-9]+(?:[\.,][0-9]+)?)\s*mm/i,1] if thickness.to_s.empty?
    thickness = thickness.to_s.tr(',','.').to_f unless thickness.to_s.empty?
    {
      'id'=>Digest::SHA256.hexdigest("#{machine_id}|#{File.basename(path)}|#{bytes.bytesize}|#{Digest::SHA256.hexdigest(bytes)}")[0,20],
      'name'=>chosen.to_s.strip.empty? ? stem : chosen.to_s.strip,
      'machine_id'=>machine_id.to_s,
      'maker'=>profile['maker'].to_s,
      'family'=>profile['family'].to_s,
      'source_file'=>File.basename(path),
      'format'=>format,'extension'=>ext,'encoding'=>encoding,'bom'=>bom,
      'sheet_length_mm'=>sheet_l,'sheet_width_mm'=>sheet_w,'thickness_mm'=>thickness,
      'sha256'=>Digest::SHA256.hexdigest(bytes),'imported_at'=>Time.now.iso8601
    }
  end

  def register_machine_material_file(machine_id, path)
    raise 'Zgjidh makinën.' if machine_id.to_s.strip.empty?
    raise 'Fajlli nuk u gjet.' unless File.file?(path)
    row=parse_machine_material_file(path,machine_id)
    db=machine_material_db
    slot=(db['machines'][machine_id.to_s] ||= {'materials'=>[],'aliases'=>{}})
    slot['materials']=Array(slot['materials'])
    # Deduplicate by native machine name + format. Latest import refreshes metadata.
    idx=slot['materials'].index{|x| x['name'].to_s.casecmp(row['name'].to_s)==0 && x['format'].to_s==row['format'].to_s}
    idx ? slot['materials'][idx]=row : slot['materials'] << row
    slot['materials'].sort_by!{|x| x['name'].to_s.downcase}
    slot['aliases']={} unless slot['aliases'].is_a?(Hash)
    save_machine_material_db(db)
    row
  end

  def import_machine_material_file(machine_id)
    profile=machine_profile_by_id(machine_id)
    path=UI.openpanel("#{profile['maker']} — ngarko fajllin e materialeve nga makina", nil, 'Material files|*.hhm;*.HHM;*.xml;*.XML;*.csv;*.CSV;*.txt;*.TXT;*.dat;*.DAT||')
    return machine_material_db_payload(machine_id).merge('cancelled'=>true) unless path && File.file?(path)
    row=register_machine_material_file(machine_id,path)
    machine_material_db_payload(machine_id).merge('message'=>"U regjistrua materiali i makinës: #{row['name']}")
  end

  def import_machine_material_folder(machine_id)
    profile=machine_profile_by_id(machine_id)
    dir=UI.select_directory(title:"#{profile['maker']} — zgjidh folderin me materialet e makinës")
    return machine_material_db_payload(machine_id).merge('cancelled'=>true) unless dir && File.directory?(dir)
    exts=%w[.hhm .xml .csv .txt .dat]
    files=Dir.glob(File.join(dir,'**','*')).select{|f|File.file?(f)&&exts.include?(File.extname(f).downcase)}
    raise 'Në folder nuk u gjet asnjë HHM/XML/CSV/TXT/DAT.' if files.empty?
    imported=files.map{|f| register_machine_material_file(machine_id,f) rescue nil}.compact
    machine_material_db_payload(machine_id).merge('message'=>"U regjistruan #{imported.length} materiale/fajlla për #{profile['maker']}.")
  end

  # v5.6.99 — AUTOMATIC MATERIAL LINKER
  # Materialet reale të zgjedhura te “Materialet e prodhimit” lidhen vetë me rolet
  # dhe me databazën e makinës. Përdoruesi nuk ka nevojë të bëjë mapping një nga një.
  def auto_link_project_production_materials(profile, machine_id)
    mid = machine_id.to_s.strip
    mid = 'holzher_cut85' if mid.empty?
    prof = normalize_role_material_profile(profile)
    db = machine_material_db
    slot = (db['machines'][mid] ||= {'materials'=>[],'aliases'=>{}})
    slot['materials'] = Array(slot['materials'])
    slot['aliases'] = {} unless slot['aliases'].is_a?(Hash)

    # Regjistro alias për vetë materialin real + për identitetet e vjetra që gjenden
    # në korpuset ekzistuese, në mënyrë që edhe raportet/eksportet e vjetra të përkthehen.
    role_names = {}
    %w[body front back plinth filler worktop].each do |role|
      rv = prof[role] || {}
      real = rv['material'].to_s.strip
      next if real.empty?
      role_names[role] = real
      th = rv['thickness'].to_f
      slot['aliases'][machine_material_key(real, '', th)] = {
        'machine_material'=>real,'material'=>real,'decor'=>'','thickness'=>th,
        'role'=>role,'auto'=>true,'updated_at'=>Time.now.iso8601
      }
      unless slot['materials'].any?{|x| x['name'].to_s.strip.casecmp(real).zero?}
        mp=machine_profile_by_id(mid)
        slot['materials'] << {'id'=>SecureRandom.hex(8),'name'=>real,'machine_id'=>mid,
          'maker'=>mp['maker'],'family'=>mp['family'],'format'=>'AUTO_ROLE',
          'source_file'=>'Materialet e prodhimit','thickness_mm'=>th,'imported_at'=>Time.now.iso8601}
      end
    end

    model_cabinet_instances.each do |inst|
      begin
        dynamic_parts_for(inst).each do |part|
          role = material_role_for(part)
          real = role_names[role].to_s
          next if real.empty?
          old_mat = part['material'].to_s.strip
          old_dec = part['decor'].to_s.strip
          th = (prof.dig(role,'thickness') || part['thickness']).to_f
          unless old_mat.empty?
            slot['aliases'][machine_material_key(old_mat, old_dec, th)] = {
              'machine_material'=>real,'material'=>old_mat,'decor'=>old_dec,'thickness'=>th,
              'role'=>role,'auto'=>true,'updated_at'=>Time.now.iso8601
            }
          end
        end
      rescue
        next
      end
    end
    slot['materials'].sort_by!{|x| x['name'].to_s.downcase}
    save_machine_material_db(db)
    machine_material_db_payload(mid)
  rescue => e
    puts("AJ Cabinet automatic material linker warning: #{e.message}")
    machine_material_db_payload(mid) rescue {'ok'=>false}
  end

  def save_machine_material_alias(req)
    mid=req['machine_id'].to_s
    raise 'Zgjidh makinën.' if mid.empty?
    mat=req['material'].to_s; decor=req['decor'].to_s; th=req['thickness'].to_f
    alias_name=req['machine_material'].to_s.strip
    raise 'Emri i materialit të makinës është bosh.' if alias_name.empty?
    key=machine_material_key(mat,decor,th)
    db=machine_material_db
    slot=(db['machines'][mid] ||= {'materials'=>[],'aliases'=>{}})
    slot['materials']=Array(slot['materials']); slot['aliases']={} unless slot['aliases'].is_a?(Hash)
    slot['aliases'][key]={'machine_material'=>alias_name,'material'=>mat,'decor'=>decor,'thickness'=>th,'updated_at'=>Time.now.iso8601}
    unless slot['materials'].any?{|x|x['name'].to_s.casecmp(alias_name)==0}
      profile=machine_profile_by_id(mid)
      slot['materials'] << {'id'=>SecureRandom.hex(8),'name'=>alias_name,'machine_id'=>mid,'maker'=>profile['maker'],'family'=>profile['family'],'format'=>'MANUAL','source_file'=>'manual','imported_at'=>Time.now.iso8601}
    end
    save_machine_material_db(db)
    machine_material_db_payload(mid).merge('message'=>"#{mat} / #{decor} / #{th} mm → #{alias_name}")
  end

  def machine_material_alias(machine_id, row)
    db=machine_material_db
    slot=db.dig('machines',machine_id.to_s) || {}
    aliases=slot['aliases'].is_a?(Hash) ? slot['aliases'] : {}
    material=(row['source_material'] || row['material']).to_s
    decor=(row['source_decor'] || row['decor']).to_s
    th=row['thickness'].to_f
    key=machine_material_key(material,decor,th)
    x=aliases[key]
    if x.nil?
      # Production-role mapping may have decor 'Nga SketchUp', while the final Cut List
      # carries the actual visual decor. Fall back to same internal material + thickness.
      prefix=material.to_s.strip+'|'
      suffix='|'+format('%.2f',th)
      pair=aliases.find{|k,v| k.to_s.start_with?(prefix) && k.to_s.end_with?(suffix)}
      x=pair && pair[1]
    end
    x.is_a?(Hash) ? x['machine_material'].to_s.strip : x.to_s.strip
  rescue
    ''
  end

  def machine_material_rows_for(rows, machine_id)
    Array(rows).map do |row|
      r=row.dup
      r['source_material']=r['material'].to_s
      r['source_decor']=r['decor'].to_s
      a=machine_material_alias(machine_id,r)
      unless a.empty?
        r['machine_material']=a
        r['material']=a
        # Machine material name is authoritative; decor remains available as metadata but
        # should not be concatenated into native material identifiers by template generators.
      end
      r
    end
  end

  # ---------------------------------------------------------------------------
  # v5.6.95 — PRODUCTION MATERIAL TRUTH BRIDGE
  # Materialet e zgjedhura te “Materialet e prodhimit” janë burimi autoritativ
  # për Cut List / BOM / Nesting / raporte / machine export kur REAL = ON.
  # ---------------------------------------------------------------------------
  def production_material_truth_rows(inst, rows)
    return Array(rows) unless inst && inst.valid?
    d = inst.definition
    project_settings = project_production_material_settings
    # Projekti është burimi autoritativ. Nëse REAL është ON, asnjë korpus i vjetër
    # nuk mund ta mbishkruajë me production_material_mode='basic'.
    mode = project_settings['mode'].to_s
    return Array(rows) unless mode == 'real'

    machine_id = project_settings['machine_id'].to_s.strip
    machine_id = 'holzher_cut85' if machine_id.empty?
    # REAL mode: profili i projektit/global është burimi i vetëm i së vërtetës.
    # Kjo shmang role_materials_json të vjetër brenda definition-it që e kthente
    # Nesting/Cut List te AJ_Iverpllak/AJ_MDF/AJ_HDF edhe pasi përdoruesi ruante materialet reale.
    profile = project_role_material_profile
    db = machine_material_db
    materials = Array(db.dig('machines', machine_id, 'materials'))

    Array(rows).map do |row|
      r = row.dup
      # Mos prek vetëm elementet që REALISHT nuk janë panel: hardware, profile GOLA
      # dhe ApplianceVolume (volumi teknik i pajisjes). ApplianceSupportTop/Bottom
      # janë panele strukturore të brendshme të korpusit dhe DUHET të marrin materialin BODY.
      rr = r['role'].to_s
      next r if r['nestable'] == false || rr =~ /Gola|Profil|Hardware/i || rr == 'ApplianceVolume'

      role = material_role_for(r)
      rv = profile[role] || {}
      real_name = rv['material'].to_s.strip
      next r if real_name.empty?

      rec = materials.find { |m| m['name'].to_s.strip.casecmp(real_name).zero? }
      r['source_material'] = r['material'].to_s unless r.key?('source_material')
      r['source_decor'] = r['decor'].to_s unless r.key?('source_decor')
      r['material'] = real_name
      r['machine_material'] = real_name
      r['production_material_real'] = true
      r['production_machine_id'] = machine_id
      r['production_material_role'] = role
      # Emri real i makinës është identiteti kryesor. Dekori mbetet metadata,
      # por nuk duhet të kthejë grupimin te materialet default të AJ.
      r['decor'] = (rec && !rec['decor'].to_s.strip.empty?) ? rec['decor'].to_s : ''
      r['thickness'] = rv['thickness'].to_f.round(3) if rv['thickness'].to_f > 0
      if rec
        r['machine_material_format'] = rec['format'].to_s
        r['machine_material_source_file'] = rec['source_file'].to_s
        r['machine_sheet_length_mm'] = rec['sheet_length_mm'].to_f if rec['sheet_length_mm'].to_f > 0
        r['machine_sheet_width_mm'] = rec['sheet_width_mm'].to_f if rec['sheet_width_mm'].to_f > 0
        r['machine_material_thickness_mm'] = rec['thickness_mm'].to_f if rec['thickness_mm'].to_f > 0
      end
      r
    end
  rescue => e
    puts("AJ Cabinet production material truth warning: #{e.message}")
    Array(rows)
  end

  # ---------------------------------------------------------------------------
  # v5.6.28 — MACHINE EXPORT CENTER / AUTO CONVERTER / LISTA PËR SHARRË
  # ---------------------------------------------------------------------------
  def machine_export_rows
    cut_list_data['rows'].to_a.select do |r|
      r['nestable'] != false && r['length'].to_f > 0 && r['width'].to_f > 0 &&
        r['role'].to_s !~ /Gola|Profil|Hardware|Appliance/i
    end
  end

  def machine_export_payload
    rows = machine_export_rows
    {
      'version'=>EXTENSION_VERSION,
      'profiles'=>MACHINE_EXPORT_PROFILES.map { |p| p.merge('converter'=>machine_converter_for(p)) },
      'project'=>project_data,
      'summary'=>{
        'lines'=>rows.length,
        'pieces'=>rows.sum { |r| [r['quantity'].to_i,1].max },
        'materials'=>rows.map { |r| [r['material'].to_s,r['decor'].to_s,r['thickness'].to_f.round(2)] }.uniq.length,
        'area_m2'=>(rows.sum { |r| r['length'].to_f*r['width'].to_f*[r['quantity'].to_i,1].max }/1_000_000.0).round(3)
      },
      'preview'=>rows.first(80).map do |r|
        e=normalize_edge(r['edge']||{})
        {'position'=>r['position'],'code'=>r['code'],'name'=>r['name'],'material'=>r['material'],'decor'=>r['decor'],'length'=>r['length'],'width'=>r['width'],'thickness'=>r['thickness'],'qty'=>r['quantity'],'grain'=>r['grain'],'edge'=>e}
      end
    }
  end

  def show_machine_export_center
    @machine_export_dialog ||= UI::HtmlDialog.new(
      dialog_title: 'ARMENDI MACHINE EXPORT — LISTA PËR SHARRË',
      preferences_key: 'AJ_CABINET_MACHINE_EXPORT_V5627',
      scrollable: true, resizable: true,
      width: 1260, height: 790, min_width: 980, min_height: 620,
      style: UI::HtmlDialog::STYLE_DIALOG
    )
    @machine_export_dialog.set_file(MACHINE_EXPORT_UI_FILE)
    @machine_export_dialog.add_action_callback('mx_ready') do |_ctx, _|
      payload=machine_export_payload
      @machine_export_dialog.execute_script("window.MX && MX.load(#{JSON.generate(payload)})")
    end
    @machine_export_dialog.add_action_callback('mx_refresh') do |_ctx, _|
      payload=machine_export_payload
      @machine_export_dialog.execute_script("window.MX && MX.load(#{JSON.generate(payload)})")
    end
    @machine_export_dialog.add_action_callback('mx_generate') do |_ctx, raw|
      begin
        result=generate_machine_export(JSON.parse(raw.to_s))
        @machine_export_dialog.execute_script("window.MX && MX.done(#{JSON.generate(result)})") if @machine_export_dialog
      rescue => e
        msg="Eksporti për sharrë dështoi: #{e.message}"
        @machine_export_dialog.execute_script("window.MX && MX.fail(#{JSON.generate(msg)})") if @machine_export_dialog
      end
    end
    @machine_export_dialog.add_action_callback('mx_convert') do |_ctx, raw|
      begin
        result=generate_machine_converter(JSON.parse(raw.to_s))
        @machine_export_dialog.execute_script("window.MX && MX.converterDone(#{JSON.generate(result)})") if @machine_export_dialog
      rescue => e
        msg="Konvertori i makinës dështoi: #{e.message}"
        @machine_export_dialog.execute_script("window.MX && MX.fail(#{JSON.generate(msg)})") if @machine_export_dialog
      end
    end
    @machine_export_dialog.add_action_callback('mx_learn_sample') do |_ctx, raw|
      begin
        req=JSON.parse(raw.to_s) rescue {}
        result=learn_machine_converter_from_sample(req['machine_id'])
        @machine_export_dialog.execute_script("window.MX && MX.learned(#{JSON.generate(result)})") if @machine_export_dialog
      rescue => e
        msg="Leximi i sample-it dështoi: #{e.message}"
        @machine_export_dialog.execute_script("window.MX && MX.fail(#{JSON.generate(msg)})") if @machine_export_dialog
      end
    end
    @machine_export_dialog.add_action_callback('mx_template_status') do |_ctx, raw|
      begin
        req=JSON.parse(raw.to_s) rescue {}
        result=machine_template_manager_payload(req['machine_id'])
        @machine_export_dialog.execute_script("window.MX && MX.templateStatus(#{JSON.generate(result)})") if @machine_export_dialog
      rescue => e
        @machine_export_dialog.execute_script("window.MX && MX.fail(#{JSON.generate("Template Manager dështoi: #{e.message}")})") if @machine_export_dialog
      end
    end
    @machine_export_dialog.add_action_callback('mx_template_delete') do |_ctx, raw|
      begin
        req=JSON.parse(raw.to_s) rescue {}
        result=machine_template_delete(req['machine_id'],req['key'])
        @machine_export_dialog.execute_script("window.MX && MX.templateStatus(#{JSON.generate(result)})") if @machine_export_dialog
      rescue => e
        @machine_export_dialog.execute_script("window.MX && MX.fail(#{JSON.generate("Fshirja e template-it dështoi: #{e.message}")})") if @machine_export_dialog
      end
    end
    @machine_export_dialog.add_action_callback('mx_template_clear') do |_ctx, raw|
      begin
        req=JSON.parse(raw.to_s) rescue {}
        result=machine_template_clear(req['machine_id'])
        @machine_export_dialog.execute_script("window.MX && MX.templateStatus(#{JSON.generate(result)})") if @machine_export_dialog
      rescue => e
        @machine_export_dialog.execute_script("window.MX && MX.fail(#{JSON.generate("Pastrimi i template-ve dështoi: #{e.message}")})") if @machine_export_dialog
      end
    end
    @machine_export_dialog.add_action_callback('mx_template_relearn') do |_ctx, raw|
      begin
        req=JSON.parse(raw.to_s) rescue {}
        machine_template_rebuild_learning(req['machine_id'])
        result=machine_template_manager_payload(req['machine_id'])
        @machine_export_dialog.execute_script("window.MX && MX.templateStatus(#{JSON.generate(result)})") if @machine_export_dialog
      rescue => e
        @machine_export_dialog.execute_script("window.MX && MX.fail(#{JSON.generate("Template Learning dështoi: #{e.message}")})") if @machine_export_dialog
      end
    end
    @machine_export_dialog.add_action_callback('mx_template_tested') do |_ctx, raw|
      begin
        req=JSON.parse(raw.to_s) rescue {}
        result=machine_template_mark_tested(req['machine_id'], !!req['tested'])
        @machine_export_dialog.execute_script("window.MX && MX.templateStatus(#{JSON.generate(result)})") if @machine_export_dialog
      rescue => e
        @machine_export_dialog.execute_script("window.MX && MX.fail(#{JSON.generate("Statusi i testit dështoi: #{e.message}")})") if @machine_export_dialog
      end
    end
    @machine_export_dialog.set_on_closed { @machine_export_dialog=nil }
    @machine_export_dialog.show
    @machine_export_dialog.bring_to_front
    UI.start_timer(0.15,false) do
      if @machine_export_dialog && @machine_export_dialog.visible?
        @machine_export_dialog.execute_script("window.MX && MX.load(#{JSON.generate(machine_export_payload)})") rescue nil
      end
    end
    true
  rescue => e
    UI.messagebox("Machine Export Center nuk u hap.\n\n#{e.message}")
    false
  end

  def machine_profile_by_id(id)
    MACHINE_EXPORT_PROFILES.find { |p| p['id'].to_s==id.to_s } || MACHINE_EXPORT_PROFILES.first
  end

  def machine_converter_dir
    dir=File.join(USER_DATA_DIR,'Machine_Converters')
    FileUtils.mkdir_p(dir)
    dir
  end

  def machine_converter_default(profile)
    id=profile['id'].to_s
    base={
      'id'=>'generic_csv','label'=>'CSV universal për import','extension'=>'.csv','delimiter'=>'semicolon','encoding'=>'UTF-8',
      'workflow'=>profile['bridge'].to_s,'status'=>'mapping_ready',
      'columns'=>[
        ['PART_CODE','code'],['PART_NAME','name'],['LENGTH','length'],['WIDTH','width'],['THICKNESS','thickness'],['QTY','qty'],
        ['MATERIAL','material'],['DECOR','decor'],['GRAIN','grain'],['ROTATE_ALLOWED','rotate_allowed']
      ]
    }
    if id.start_with?('homag_')
      base.merge('id'=>'homag_cutrite_ptx','label'=>'HOMAG Cut Rite — PTX Parts & Boards V1.16','filename'=>'HOMAG_CUTRITE_PARTS_BOARDS.ptx','extension'=>'.ptx','workflow'=>'Cut Rite: File → Import parts → Parts & Boards ASCII/Unicode CSV (PTX)','status'=>'cutrite_ptx_v116','delimiter'=>'comma',
        'columns'=>[['PART_CODE','code'],['LENGTH','length'],['WIDTH','width'],['QTY','qty'],['MATERIAL','material'],['THICKNESS','thickness'],['GRAIN','grain']])
    elsif id.start_with?('scm_')
      base.merge('id'=>'scm_maestro_csv','label'=>'SCM Maestro Optiwise CSV','filename'=>'SCM_MAESTRO_OPTIWISE.csv','workflow'=>'Maestro optiwise CSV import','status'=>'official_csv_interface_mapping_required',
        'columns'=>[['PART_CODE','code'],['LENGTH','length'],['WIDTH','width'],['QTY','qty'],['MATERIAL','material'],['THICKNESS','thickness'],['GRAIN','grain'],['PART_NAME','name']])
    elsif id.start_with?('biesse_')
      base.merge('id'=>'biesse_osi_cutlist_xml','label'=>'BIESSE SELCO / OSI XML — CutList Bridge','filename'=>'BIESSE_OSI_CUTLIST.xml','extension'=>'.xml','workflow'=>'OptiPlanning / OSI XML Link — import/optimizer input','status'=>'biesse_xml_cutlist_bridge',
        'xml_version'=>'3.0','direct_program'=>false,
        'columns'=>[['PartNo','code'],['IDesc','name'],['L','length'],['W','width'],['Thickness','thickness'],['Q','qty'],['MatCode','material'],['Grain','grain'],['MatEdgeUp','edge_top'],['MatEdgeLo','edge_bottom'],['MatEdgeL','edge_left'],['MatEdgeR','edge_right']])
    elsif id.to_s=='holzher_cut85'
      base.merge('id'=>'holzher_cut85_package','label'=>'HOLZ-HER CUT 85 — 3-File Template Package','filename'=>'HOLZHER_CUT85_PACKAGE','extension'=>'.ncr','workflow'=>profile['bridge'].to_s,'status'=>'package_learning',
        'package_type'=>'holzher_cut85_3file','required_slots'=>['error','hha','ncr'],'ncr_scale'=>10.0,'ncr_format'=>'V100 / M1 / H1 / I / A0 / K0 / E',
        'columns'=>[['PART_CODE','code'],['LENGTH','length'],['WIDTH','width'],['QTY','qty'],['THICKNESS','thickness'],['MATERIAL','material'],['GRAIN','grain']])
    elsif id.start_with?('holzher_')
      base.merge('id'=>'holzher_opti_csv','label'=>'HOLZ-HER OPTI CSV','filename'=>'HOLZHER_OPTI_CUTLIST.csv','workflow'=>profile['bridge'].to_s,'status'=>'official_csv_interface_mapping_required',
        'columns'=>[['ARTICLE','code'],['DESCRIPTION','name'],['LENGTH','length'],['WIDTH','width'],['QTY','qty'],['MATERIAL','material'],['THICKNESS','thickness'],['GRAIN','grain']])
    elsif id.start_with?('format4_')
      base.merge('id'=>'felder_ardis_csv','label'=>'FORMAT4 / FELDER Ardis import CSV','filename'=>'FELDER_ARDIS_CUTLIST.csv','workflow'=>profile['bridge'].to_s,'status'=>'workflow_mapping')
    else
      base.merge('filename'=>"#{dxf_safe_name(profile['maker'])}_CUTLIST.csv")
    end
  end

  def machine_converter_profile_path(machine_id)
    File.join(machine_converter_dir,"#{dxf_safe_name(machine_id.to_s)}.json")
  end

  def load_learned_machine_converter(machine_id)
    path=machine_converter_profile_path(machine_id)
    return nil unless File.file?(path)
    data=JSON.parse(File.binread(path).force_encoding('UTF-8')) rescue nil
    data.is_a?(Hash) ? data : nil
  end

  def holzher_cut85_package_dir
    dir=File.join(machine_converter_dir,'holzher_cut85_package')
    FileUtils.mkdir_p(dir)
    dir
  end

  def holzher_cut85_manifest_path
    File.join(holzher_cut85_package_dir,'manifest.json')
  end


  # v5.6.84 — UNIVERSAL MACHINE TEMPLATE PACKAGE
  # Every machine profile can keep one or many real vendor files exactly as supplied.
  # Files may be imported one-by-one or as a ZIP. Unknown/binary files are preserved
  # byte-for-byte instead of being rejected. Text/XML/NCR/CSV files can still be used
  # by the existing learned-converter logic when they are the active data template.
  def machine_template_package_dir(machine_id)
    dir=File.join(machine_converter_dir,'Template_Packages',dxf_safe_name(machine_id.to_s))
    FileUtils.mkdir_p(dir)
    dir
  end

  def machine_template_manifest_path(machine_id)
    File.join(machine_template_package_dir(machine_id),'manifest.json')
  end

  def machine_template_load_manifest(machine_id)
    path=machine_template_manifest_path(machine_id)
    data=File.file?(path) ? (JSON.parse(File.binread(path).force_encoding('UTF-8')) rescue {}) : {}
    data={} unless data.is_a?(Hash)
    data['machine_id']=machine_id.to_s
    data['files']=[] unless data['files'].is_a?(Array)
    data
  end

  def machine_template_save_manifest(machine_id,data)
    data['machine_id']=machine_id.to_s
    data['updated_at']=Time.now.to_s
    File.binwrite(machine_template_manifest_path(machine_id),JSON.pretty_generate(data).encode('UTF-8'))
    data
  end

  def machine_template_safe_relative_name(name)
    rel=name.to_s.tr('\\','/').split('/').reject{|x| x.empty? || x=='.' || x=='..'}.join('/')
    rel='template.bin' if rel.empty?
    rel.split('/').map{|part| part.gsub(/[\\:*?\"<>|]/,'_')}.join('/')
  end

  # v5.6.89 — DEEP TEMPLATE FINGERPRINT
  # Analyze the real vendor sample before it is used as a generator. The goal is
  # strict replay: preserve encoding/BOM/EOL, wrapper/header/footer and controller
  # constants, and only replace fields that can be mapped confidently to Cut List.
  def machine_template_analyze_bytes(name, bytes)
    ext=File.extname(name.to_s).downcase
    bom = if bytes.start_with?("\xEF\xBB\xBF".b) then 'UTF-8-BOM'
          elsif bytes.start_with?("\xFF\xFE".b) then 'UTF-16LE-BOM'
          elsif bytes.start_with?("\xFE\xFF".b) then 'UTF-16BE-BOM'
          else 'none' end
    text=begin
      if bom=='UTF-16LE-BOM'
        bytes.byteslice(2,bytes.bytesize-2).force_encoding('UTF-16LE').encode('UTF-8')
      elsif bom=='UTF-16BE-BOM'
        bytes.byteslice(2,bytes.bytesize-2).force_encoding('UTF-16BE').encode('UTF-8')
      else
        b=(bom=='UTF-8-BOM' ? bytes.byteslice(3,bytes.bytesize-3) : bytes)
        b.to_s.force_encoding('UTF-8').scrub
      end
    rescue
      ''
    end
    eol=text.include?("\r\n") ? 'CRLF' : (text.include?("\n") ? 'LF' : 'binary/none')
    lines=text.gsub("\r\n","\n").gsub("\r","\n").split("\n")
    info={'extension'=>ext,'size'=>bytes.bytesize,'bom'=>bom,'line_ending'=>eol,'format'=>'unknown','generator'=>'stored only'}
    if holzher_hha_file?(bytes)
      e_lines=lines.select{|l|l =~ /\AE\d+\s/}
      info.merge!('format'=>'HOLZHER_HHA','generator'=>'strict HHA replay','hh_version'=>lines.first.to_s,
        'part_records'=>e_lines.length,'part_token_count'=>e_lines.first ? hha_tokens(e_lines.first).length : 0,
        'material_records'=>lines.count{|l|l.start_with?('M"')},'setup_records'=>lines.count{|l|l.start_with?('SO') || l.start_with?('SM')},
        'edge_masks'=>e_lines.map{|l|hha_edge_mask_from_line(l)}.uniq)
    elsif ncr_file?(text)
      i_lines=lines.select{|l|l =~ /\AI\d+\s/}
      info.merge!('format'=>'HOLZHER_NCR','generator'=>'strict NCR replay','part_records'=>i_lines.length,
        'has_layout'=>lines.any?{|l|l.start_with?('A0 ') || l.start_with?('K0 ')},
        'layout_records'=>lines.count{|l|l.start_with?('A0 ') || l.start_with?('K0 ')},
        'safe_for_changed_cutlist'=>!lines.any?{|l|l.start_with?('A0 ') || l.start_with?('K0 ')})
    elsif text.lstrip.start_with?('<')
      begin
        doc=REXML::Document.new(text)
        root=doc.root
        cand=xml_detect_part_template(doc) rescue nil
        info.merge!('format'=>'XML','generator'=>'XML template replay','root'=>root ? root.expanded_name.to_s : '',
          'record_tag'=>cand ? cand['tag'].to_s : '', 'record_count'=>cand ? cand['repeat_count'].to_i : 0,
          'mapped_fields'=>cand ? cand['mappings'].to_a.map{|m|m['key']}.compact.uniq : [])
      rescue => e
        info.merge!('format'=>'XML_INVALID','generator'=>'stored only','error'=>e.message.to_s[0,160])
      end
    elsif text.include?(';') || text.include?("\t") || text.include?(',')
      first=lines.find{|l|!l.strip.empty?}.to_s
      delim=detect_machine_delimiter(first) rescue 'semicolon'
      sep=machine_delimiter_char(delim) rescue ';'
      headers=(CSV.parse_line(first,col_sep:sep) rescue first.split(sep)).to_a
      keys=headers.map{|h|machine_header_key(h)}.compact
      info.merge!('format'=>'DELIMITED_TEXT','generator'=>'mapped text replay','delimiter'=>delim,'columns'=>headers,'mapped_fields'=>keys)
    elsif !text.empty?
      info.merge!('format'=>'TEXT','generator'=>'stored only','line_count'=>lines.length)
    else
      info.merge!('format'=>'BINARY','generator'=>'stored only')
    end
    info
  end

  # v5.6.90 — GOLDEN MACHINE TEMPLATE LEARNING CORE
  # Learns from every real sample stored for one machine. Nothing unknown is invented.
  # The engine keeps original hashes and classifies differences as STATIC / VARIABLE / UNKNOWN.
  def machine_template_text_bytes(bytes)
    bom = bytes.start_with?("\xEF\xBB\xBF".b) ? 3 : 0
    body = bom>0 ? bytes.byteslice(bom,bytes.bytesize-bom) : bytes
    body.to_s.force_encoding('UTF-8').scrub
  rescue
    ''
  end

  def machine_template_learning_signature(info)
    a=info['analysis'].is_a?(Hash) ? info['analysis'] : {}
    [a['format'].to_s, a['root'].to_s, a['hh_version'].to_s, File.extname(info['relative_name'].to_s).downcase].join('|')
  end

  def machine_template_rebuild_learning(machine_id)
    holz = machine_id.to_s=='holzher_cut85'
    manifest = holz ? holzher_cut85_load_manifest : machine_template_load_manifest(machine_id)
    if holz
      files=(manifest['files']||{}).map do |slot,f|
        next unless f.is_a?(Hash) && File.file?(f['path'].to_s)
        {'relative_name'=>f['name'].to_s,'path'=>f['path'].to_s,'analysis'=>(f['analysis']||{}),'slot'=>slot.to_s}
      end.compact
    else
      files=manifest['files'].to_a.select{|f| f.is_a?(Hash) && File.file?(f['path'].to_s)}
    end
    files.each do |f|
      raw=File.binread(f['path'])
      f['original_sha256']=Digest::SHA256.hexdigest(raw)
      f['original_size']=raw.bytesize
      f['read_only_original']=true
      f['analysis']=machine_template_analyze_bytes(f['relative_name'],raw) unless f['analysis'].is_a?(Hash) && !f['analysis'].empty?
    end
    groups=files.group_by{|f| machine_template_learning_signature(f)}
    learned=[]
    groups.each do |sig,arr|
      fmt=(arr.first.dig('analysis','format')||'unknown').to_s
      item={'signature'=>sig,'format'=>fmt,'samples'=>arr.length,'files'=>arr.map{|x|x['relative_name']},'static'=>[],'variable'=>[],'calculated'=>[],'unknown'=>[]}
      if arr.length>=2 && !%w[BINARY unknown].include?(fmt)
        texts=arr.map{|f| machine_template_text_bytes(File.binread(f['path'])).gsub("\r\n","\n").gsub("\r","\n").split("\n",-1)}
        max=texts.map(&:length).max.to_i
        (0...max).each do |i|
          vals=texts.map{|ls|ls[i]}
          if vals.all?{|v|v==vals.first}
            item['static'] << i+1
          else
            item['variable'] << i+1
          end
        end
        bodies=texts.flatten.join("\n")
        item['calculated'] << 'Chk/checksum' if fmt=='XML' && bodies =~ /\b(?:Chk|Checksum|CRC)\s*=/i
        item['calculated'] << 'A0/K0 optimized layout' if fmt=='HOLZHER_NCR' && arr.any?{|f|f.dig('analysis','has_layout')}
      else
        item['unknown'] << 'Need 2+ real machine samples for STATIC/VARIABLE learning' if arr.length<2
      end
      learned << item
    end
    recognized=files.count{|f| !%w[unknown BINARY TEXT XML_INVALID].include?(f.dig('analysis','format').to_s)}
    current=(manifest['validation_status']||'UNVERIFIED').to_s
    auto_status = if files.empty? then 'UNVERIFIED'
                  elsif files.length>=2 && recognized>0 then 'STRUCTURE_VERIFIED'
                  elsif recognized>0 then 'TEMPLATE_MATCHED'
                  else 'UNVERIFIED' end
    status = current=='MACHINE_TESTED' ? current : auto_status
    manifest['learning']={'generated_at'=>Time.now.to_s,'groups'=>learned,'sample_count'=>files.length,'recognized_count'=>recognized}
    manifest['validation_status']=status
    manifest['template_version']=(manifest['template_version']||1).to_i
    manifest['originals_read_only']=true
    holz ? holzher_cut85_save_manifest(manifest) : machine_template_save_manifest(machine_id,manifest)
    manifest
  end

  def machine_template_mark_tested(machine_id, tested)
    manifest=machine_template_rebuild_learning(machine_id)
    manifest['validation_status']= tested ? 'MACHINE_TESTED' : 'STRUCTURE_VERIFIED'
    manifest['last_tested_at']=Time.now.to_s if tested
    machine_id.to_s=='holzher_cut85' ? holzher_cut85_save_manifest(manifest) : machine_template_save_manifest(machine_id,manifest)
    machine_template_manager_payload(machine_id).merge('message'=> tested ? 'Template u shënua MACHINE TESTED pas verifikimit në makinën reale.' : 'Statusi MACHINE TESTED u hoq.')
  end

  def machine_template_store_file(machine_id,name,bytes,source='file')
    rel=machine_template_safe_relative_name(name)
    root=machine_template_package_dir(machine_id)
    path=File.join(root,rel)
    FileUtils.mkdir_p(File.dirname(path))
    File.binwrite(path,bytes)
    manifest=machine_template_load_manifest(machine_id)
    manifest['files'].reject!{|f| f['relative_name'].to_s.downcase==rel.downcase}
    analysis=machine_template_analyze_bytes(rel,bytes) rescue {'format'=>'unknown','generator'=>'stored only'}
    manifest['files'] << {
      'name'=>File.basename(rel),'relative_name'=>rel,'path'=>path,'extension'=>File.extname(rel).downcase,
      'size'=>bytes.bytesize,'source'=>source.to_s,'saved_at'=>Time.now.to_s,'analysis'=>analysis,
      'original_sha256'=>Digest::SHA256.hexdigest(bytes),'original_size'=>bytes.bytesize,'read_only_original'=>true
    }
    machine_template_save_manifest(machine_id,manifest)
    rel
  end

  def machine_template_import(profile,path)
    machine_id=profile['id'].to_s
    imported=[]
    if File.extname(path).downcase=='.zip'
      machine_zip_entries(path).each do |entry|
        next if entry['name'].to_s.end_with?('/')
        imported << machine_template_store_file(machine_id,entry['name'],entry['data'],'zip')
      end
      raise 'ZIP është bosh ose nuk përmban fajlla.' if imported.empty?
    else
      imported << machine_template_store_file(machine_id,File.basename(path),File.binread(path),'file')
    end
    manifest=machine_template_load_manifest(machine_id)
    manifest['source_archive']=File.basename(path) if File.extname(path).downcase=='.zip'
    manifest['last_imported']=imported
    machine_template_save_manifest(machine_id,manifest)
    manifest=machine_template_rebuild_learning(machine_id)
    manifest
  end

  def machine_template_package_present?(machine_id)
    manifest=machine_template_load_manifest(machine_id)
    manifest['files'].any?{|f| File.file?(f['path'].to_s)}
  rescue
    false
  end

  def machine_template_package_summary(machine_id)
    manifest=machine_template_load_manifest(machine_id)
    files=manifest['files'].select{|f| File.file?(f['path'].to_s)}
    {'count'=>files.length,'names'=>files.map{|f| f['relative_name'].to_s},'manifest'=>manifest}
  end

  # v5.6.87 — MACHINE TEMPLATE MANAGER
  # One clear place where the operator can see the real files learned for each machine.
  # Templates stay internal; production output is generated from the current Cut List.
  def machine_template_manager_payload(machine_id)
    profile=machine_profile_by_id(machine_id)
    files=[]
    if profile['id'].to_s=='holzher_cut85'
      manifest=holzher_cut85_load_manifest
      (manifest['files']||{}).each do |slot,info|
        next unless info.is_a?(Hash) && File.file?(info['path'].to_s)
        files << {
          'key'=>slot.to_s,'slot'=>slot.to_s.upcase,'name'=>File.basename(info['name'].to_s),
          'extension'=>File.extname(info['name'].to_s).downcase,'size'=>File.size(info['path'].to_s),
          'source'=>'machine template','saved_at'=>info['saved_at'].to_s,
          'generator'=>(slot.to_s=='hha' ? 'HHA native' : slot.to_s=='ncr' ? 'NCR native' : 'reference only'),
          'analysis'=>(info['analysis'].is_a?(Hash) ? info['analysis'] : {})
        }
      end
    else
      manifest=machine_template_load_manifest(profile['id'])
      manifest['files'].to_a.each do |info|
        next unless info.is_a?(Hash) && File.file?(info['path'].to_s)
        ext=File.extname(info['relative_name'].to_s).downcase
        gen=case ext
        when '.xml' then 'XML template'
        when '.ncr' then 'NCR template'
        when '.csv','.txt','.tsv' then 'Mapped text/CSV'
        when '.hha' then 'HHA native'
        else 'stored template'
        end
        files << {
          'key'=>info['relative_name'].to_s,'name'=>info['relative_name'].to_s,'extension'=>ext,
          'size'=>info['size'].to_i,'source'=>info['source'].to_s,'saved_at'=>info['saved_at'].to_s,'generator'=>gen,
          'analysis'=>(info['analysis'].is_a?(Hash) ? info['analysis'] : {})
        }
      end
    end
    converter=machine_converter_for(profile)
    {
      'ok'=>true,'machine_id'=>profile['id'],'maker'=>profile['maker'],'family'=>profile['family'],'models'=>profile['models'],
      'files'=>files,'count'=>files.length,'converter'=>converter,
      'validation_status'=>(manifest['validation_status']||'UNVERIFIED'),
      'template_version'=>(manifest['template_version']||1),
      'learning'=>(manifest['learning']||{}),
      'message'=>files.empty? ? 'Nuk ka template të ngarkuar për këtë makinë.' : "#{files.length} template/fajlla janë ruajtur për këtë makinë."
    }
  end

  def machine_template_delete(machine_id,key)
    profile=machine_profile_by_id(machine_id)
    if profile['id'].to_s=='holzher_cut85'
      manifest=holzher_cut85_load_manifest
      info=(manifest['files']||{})[key.to_s]
      File.delete(info['path'].to_s) if info.is_a?(Hash) && File.file?(info['path'].to_s)
      manifest['files'].delete(key.to_s) if manifest['files'].is_a?(Hash)
      holzher_cut85_save_manifest(manifest)
      holzher_cut85_refresh_converter!(profile,manifest)
    else
      rel=machine_template_safe_relative_name(key)
      manifest=machine_template_load_manifest(profile['id'])
      info=manifest['files'].find{|f| f['relative_name'].to_s==rel}
      File.delete(info['path'].to_s) if info && File.file?(info['path'].to_s)
      manifest['files'].reject!{|f| f['relative_name'].to_s==rel}
      machine_template_save_manifest(profile['id'],manifest)
      learned=load_learned_machine_converter(profile['id'])
      if learned && File.basename(learned['source_sample'].to_s).casecmp(File.basename(rel)).zero?
        File.delete(machine_converter_profile_path(profile['id'])) rescue nil
      end
    end
    machine_template_manager_payload(profile['id']).merge('message'=>'Template-i u fshi.')
  end

  def machine_template_clear(machine_id)
    profile=machine_profile_by_id(machine_id)
    if profile['id'].to_s=='holzher_cut85'
      FileUtils.rm_rf(holzher_cut85_package_dir)
      FileUtils.mkdir_p(holzher_cut85_package_dir)
      holzher_cut85_save_manifest({'machine_id'=>'holzher_cut85','files'=>{}})
    else
      root=machine_template_package_dir(profile['id'])
      FileUtils.rm_rf(root)
      FileUtils.mkdir_p(root)
      machine_template_save_manifest(profile['id'],{'machine_id'=>profile['id'],'files'=>[]})
    end
    File.delete(machine_converter_profile_path(profile['id'])) rescue nil
    Dir.glob(File.join(machine_converter_dir,"#{dxf_safe_name(profile['id'])}_learned_template*")).each{|f|File.delete(f) rescue nil}
    machine_template_manager_payload(profile['id']).merge('message'=>'Të gjitha template-at e kësaj makine u pastruan.')
  end

  # v5.6.86 — TEMPLATE-DRIVEN OUTPUT ONLY
  # Templates remain internal recipes. They are NEVER copied into the export folder.
  # Only files that can be regenerated from the current Cut List are emitted.
  def machine_template_write_package(dir,rows,req,profile,converter=nil)
    summary=machine_template_package_summary(profile['id'])
    manifest=summary['manifest']
    files=manifest['files'].select{|f| File.file?(f['path'].to_s)}
    raise 'Kjo makinë nuk ka ende template. Ngarko një ose më shumë fajlla, ose një ZIP.' if files.empty?
    FileUtils.mkdir_p(dir)
    generated=[]
    active_source=(converter||{})['source_sample'].to_s
    files.each do |info|
      rel=machine_template_safe_relative_name(info['relative_name'].to_s)
      src=info['path'].to_s
      ext=File.extname(rel).downcase
      dest=File.join(dir,rel)
      FileUtils.mkdir_p(File.dirname(dest))
      if ext=='.hha' && holzher_hha_file?(File.binread(src))
        write_holzher_hha_template(dest,rows,req,src)
        generated << rel
        next
      end
      use_dynamic=!active_source.empty? && File.basename(rel).casecmp(File.basename(active_source)).zero?
      if use_dynamic && converter.is_a?(Hash) && (%w[ncr xml].include?(converter['template_type'].to_s) || (converter['headers'].is_a?(Array) && converter['mapping'].is_a?(Hash)))
        write_machine_converter_file(dest,rows,req,profile,converter)
        generated << rel
        next
      end

      # ZIP packages may contain their real data template without having been learned
      # one-by-one first. Detect XML/NCR directly from each stored template and build
      # its generator automatically. This keeps ZIP import useful for Biesse and other
      # machines whose package contains more than one file.
      begin
        bytes=File.binread(src)
        text=if bytes.start_with?("\xFF\xFE".b)
          bytes.byteslice(2,bytes.bytesize-2).force_encoding('UTF-16LE').encode('UTF-8')
        elsif bytes.start_with?("\xFE\xFF".b)
          bytes.byteslice(2,bytes.bytesize-2).force_encoding('UTF-16BE').encode('UTF-8')
        else
          bytes.sub(/\A\xEF\xBB\xBF/n,'').force_encoding('UTF-8').scrub
        end
        if ncr_file?(text)
          text="\uFEFF"+text if bytes.start_with?("\xEF\xBB\xBF".b)
          learned=learn_ncr_machine_converter(profile,src,text,ext)
          c=learned['converter']
          write_learned_ncr_template(dest,rows,req,profile,c)
          generated << rel
          next
        elsif text.lstrip.start_with?('<')
          learned=learn_xml_machine_converter(profile,src,text,ext)
          c=learned['converter']
          write_learned_xml_template(dest,rows,req,profile,c)
          generated << rel
          next
        end
      rescue => _template_probe_error
        # Keep the template stored, but never copy an unverified/static machine file
        # into a production folder. The manager will still show it for later mapping.
      end
      # Unknown/binary/static template files are intentionally NOT exported.
    end
    raise 'Template-at u ruajtën, por asnjëri nuk ka format që mund të gjenerohet nga Cut List. Ngarko një HHA/NCR/XML/CSV template të lexueshëm.' if generated.empty?
    generated
  end

  def holzher_cut85_load_manifest
    p=holzher_cut85_manifest_path
    data=File.file?(p) ? (JSON.parse(File.binread(p).force_encoding('UTF-8')) rescue {}) : {}
    data={} unless data.is_a?(Hash)
    data['machine_id']='holzher_cut85'
    data['files']={} unless data['files'].is_a?(Hash)
    data
  end

  def holzher_cut85_save_manifest(data)
    data['machine_id']='holzher_cut85'
    data['updated_at']=Time.now.to_s
    File.binwrite(holzher_cut85_manifest_path,JSON.pretty_generate(data).encode('UTF-8'))
    data
  end

  def holzher_cut85_slot_for(name)
    base=File.basename(name.to_s).downcase
    ext=File.extname(base).downcase
    return 'error' if base=='error.txt'
    return 'hha' if ext=='.hha'
    return 'ncr' if ext=='.ncr'
    nil
  end

  # Minimal ZIP reader (Store/Deflate) so CUT 85 template packages can be
  # imported without depending on an external unzip utility or RubyZip gem.
  def machine_zip_entries(path)
    raw=File.binread(path)
    sig="PK\x05\x06".b
    start=[raw.bytesize-66_000,0].max
    eocd=nil
    i=raw.bytesize-22
    while i>=start
      if raw.byteslice(i,4)==sig
        eocd=i; break
      end
      i-=1
    end
    raise 'ZIP nuk ka End Of Central Directory valid.' unless eocd
    hdr=raw.byteslice(eocd+4,18)
    disk_no,cd_disk,disk_entries,total_entries,cd_size,cd_offset,comment_len=hdr.unpack('vvvvVVv')
    raise 'ZIP multi-disk nuk mbështetet.' unless disk_no==0 && cd_disk==0
    entries=[]
    pos=cd_offset
    total_entries.times do
      raise 'ZIP central directory është i dëmtuar.' unless raw.byteslice(pos,4)=="PK\x01\x02".b
      h=raw.byteslice(pos+4,42)
      vals=h.unpack('vvvvvvVVVvvvvvVV')
      _vmade,_vneed,flag,method,_tm,_dt,crc,csize,usize,nlen,xlen,clen,_disk,_iattr,_eattr,loff=vals
      name=raw.byteslice(pos+46,nlen).to_s.force_encoding('UTF-8').scrub
      pos += 46+nlen+xlen+clen
      next if name.end_with?('/')
      raise "ZIP entry i enkriptuar nuk mbështetet: #{name}" if (flag & 0x1)!=0
      raise "ZIP local header mungon: #{name}" unless raw.byteslice(loff,4)=="PK\x03\x04".b
      lh=raw.byteslice(loff+4,26).unpack('vvvvvVVVvv')
      ln=lh[-2]; lx=lh[-1]
      data_off=loff+30+ln+lx
      comp=raw.byteslice(data_off,csize)
      data=case method
      when 0 then comp
      when 8
        z=Zlib::Inflate.new(-Zlib::MAX_WBITS)
        begin z.inflate(comp)+z.finish ensure z.close end
      else
        raise "ZIP compression method #{method} nuk mbështetet për #{name}."
      end
      raise "ZIP entry size mismatch për #{name}." unless data.bytesize==usize
      entries << {'name'=>name,'data'=>data,'crc'=>crc}
    end
    entries
  end

  def holzher_cut85_refresh_converter!(profile, manifest, learned=nil)
    data=(learned.is_a?(Hash) ? learned.dup : load_learned_machine_converter(profile['id'])) || machine_converter_default(profile)
    files=manifest['files']||{}
    slots=%w[error hha ncr]
    present=slots.select{|k| files[k].is_a?(Hash) && File.file?(files[k]['path'].to_s)}
    data['id']='holzher_cut85_package'
    data['label']='HOLZ-HER CUT 85 — 3-File Template Package'
    data['package_type']='holzher_cut85_3file'
    data['required_slots']=slots
    data['package_files']=files
    data['package_present']=present
    data['package_complete']=(present.sort==slots.sort)
    data['status']=data['package_complete'] ? 'holzher_cut85_package_ready' : 'holzher_cut85_package_partial'
    data['workflow']='HHA/NCR real si template — dalja gjenerohet vetëm nga Cut List'
    data['source_sample']=present.map{|k|File.basename(files[k]['name'].to_s)}.join(' + ')
    data['filename']='HOLZHER_CUT85_PACKAGE'
    File.binwrite(machine_converter_profile_path(profile['id']),JSON.pretty_generate(data).encode('UTF-8'))
    data
  end

  def holzher_cut85_store_file(profile, name, bytes)
    slot=holzher_cut85_slot_for(name)
    raise "CUT 85 njeh vetëm 3 llojet e paketës: Error.txt, .HHA dhe .NCR. Nuk njihet: #{File.basename(name.to_s)}" unless slot
    dir=holzher_cut85_package_dir
    safe=File.basename(name.to_s).gsub(/[\\\/:*?\"<>|]/,'_')
    path=File.join(dir,safe)
    File.binwrite(path,bytes)
    manifest=holzher_cut85_load_manifest
    manifest['files'][slot]={'name'=>File.basename(name.to_s),'path'=>path,'size'=>bytes.bytesize,'saved_at'=>Time.now.to_s,
      'analysis'=>(machine_template_analyze_bytes(name,bytes) rescue {'format'=>slot.to_s.upcase})}
    holzher_cut85_save_manifest(manifest)
    learned=nil
    if slot=='ncr'
      raw=begin
        b=bytes
        if b.start_with?("\xFF\xFE".b)
          b.byteslice(2,b.bytesize-2).force_encoding('UTF-16LE').encode('UTF-8')
        elsif b.start_with?("\xFE\xFF".b)
          b.byteslice(2,b.bytesize-2).force_encoding('UTF-16BE').encode('UTF-8')
        else
          b.sub(/\A\xEF\xBB\xBF/n,'').force_encoding('UTF-8').scrub
        end
      end
      raw="\uFEFF"+raw if bytes.start_with?("\xEF\xBB\xBF".b)
      result=learn_ncr_machine_converter(profile,path,raw,File.extname(path).downcase)
      learned=result['converter'] if result.is_a?(Hash)
    end
    holzher_cut85_refresh_converter!(profile,holzher_cut85_load_manifest,learned)
  end

  def learn_holzher_cut85_package(profile)
    path=UI.openpanel("CUT 85 — zgjidh ZIP ose një nga 3 fajllat: Error.txt / HHA / NCR")
    return {'ok'=>false,'cancelled'=>true,'message'=>'Ngarkimi i template-it u anulua.'} unless path
    imported=[]
    if File.extname(path).downcase=='.zip'
      entries=machine_zip_entries(path)
      entries.each do |e|
        next unless holzher_cut85_slot_for(e['name'])
        holzher_cut85_store_file(profile,e['name'],e['data'])
        imported << File.basename(e['name'])
      end
      raise 'ZIP nuk përmban Error.txt, .HHA ose .NCR të CUT 85.' if imported.empty?
    else
      bytes=File.binread(path)
      holzher_cut85_store_file(profile,File.basename(path),bytes)
      imported << File.basename(path)
    end
    manifest=holzher_cut85_load_manifest
    manifest=machine_template_rebuild_learning(profile['id'])
    converter=holzher_cut85_refresh_converter!(profile,manifest)
    files=converter['package_present'].to_a
    missing=%w[error hha ncr]-files
    msg="CUT 85: u njoh #{imported.join(', ')}. Të ruajtura: #{files.join(', ')}."
    msg += files.any?{|x| %w[hha ncr].include?(x)} ? ' TEMPLATE DINAMIK GATI — do të gjenerohen vetëm fajllat HHA/NCR që mund të ndërtohen nga Cut List.' : ' Ngarko së paku HHA ose NCR real nga makina.'
    {'ok'=>true,'message'=>msg,'converter'=>converter,'unknown'=>missing}
  end

  def write_holzher_cut85_package(dir, rows, req, profile, converter)
    files=converter['package_files']||{}
    FileUtils.mkdir_p(dir)
    generated=[]

    # HHA is generated directly from the exact HHOS template and current Cut List.
    # The operator may name the job/client; the template itself stays internal.
    job_label=sanitized_name(hha_job_name(req))
    job_label='CUT85_JOB' if job_label.to_s.empty?
    hha_info=files['hha']||{}
    hha_src=hha_info['path'].to_s
    if File.file?(hha_src)
      hha_name="#{job_label}.HHA"
      write_holzher_hha_template(File.join(dir,hha_name),rows,req,hha_src)
      generated << hha_name
    end

    # Native CUT 85 jobs are a 3-file package: HHA + NCR + Error.txt.
    # Error.txt is not production geometry; it is a controller companion file. Preserve it
    # byte-for-byte from the Golden Machine Template when supplied. The factory sample we
    # analyzed is only the UTF-8 BOM, therefore we use that exact 3-byte fallback only when
    # the template package has no Error.txt yet.
    error_info=files['error']||{}
    error_src=error_info['path'].to_s
    error_name='Error.txt'
    if File.file?(error_src)
      File.binwrite(File.join(dir,error_name),File.binread(error_src))
    else
      File.binwrite(File.join(dir,error_name),"\xEF\xBB\xBF".b)
    end
    generated << error_name

    # NCR is a separate native file and must be generated only from a learned NCR sample.
    # We never substitute a warning TXT for the real third file: package status reports NCR
    # separately, while Error.txt remains the native companion file expected by CUT 85 jobs.
    ncr_info=files['ncr']||{}
    ncr_src=ncr_info['path'].to_s
    ncr_error=nil
    if File.file?(ncr_src) && converter['template_type'].to_s=='ncr'
      material_label=rows.to_a.map{|r| hha_row_material(r)}.reject(&:empty?).first.to_s
      material_label=File.basename(ncr_info['name'].to_s,File.extname(ncr_info['name'].to_s)) if material_label.empty?
      material_label='CUT85_MATERIAL' if material_label.empty?
      ncr_name="#{sanitized_name(material_label)}.ncr"
      begin
        write_learned_ncr_template(File.join(dir,ncr_name),rows,req,profile,converter)
        generated << ncr_name
      rescue => e
        ncr_error=e.message.to_s
      end
    end

    raise 'CUT 85: mungon HHA real në Golden Template. Ngarko paketën reale HHA + NCR + Error.txt.' unless generated.any?{|x| File.extname(x).downcase=='.hha'}
    if ncr_error
      converter['last_ncr_status']='NEEDS_HHOS_OPTIMIZER'
      converter['last_ncr_error']=ncr_error
      converter['last_package_generated']=generated
      File.binwrite(machine_converter_profile_path(profile['id']),JSON.pretty_generate(converter).encode('UTF-8')) rescue nil
    else
      converter['last_ncr_status']=generated.any?{|x| File.extname(x).downcase=='.ncr'} ? 'GENERATED' : 'NO_NCR_TEMPLATE'
      converter['last_package_generated']=generated
      File.binwrite(machine_converter_profile_path(profile['id']),JSON.pretty_generate(converter).encode('UTF-8')) rescue nil
    end
    generated
  end

  # v5.6.85 — HOLZ-HER HHOS/HHA TEMPLATE GENERATOR
  # The HHA sample supplied by the user is UTF-8 BOM + CRLF and starts with
  # "HHOS VS2.0.0.8". We keep all controller/setup records from the machine
  # template and regenerate only the E* part records + M material records.
  def holzher_hha_file?(raw)
    s=raw.to_s.dup
    s=s.byteslice(3..-1) if s.bytes[0,3]==[0xEF,0xBB,0xBF]
    first=s.split(/\r?\n/,2).first.to_s.strip
    first =~ /\A"HHOS\s+VS[^\"]+"\s+\d+/i ? true : false
  end

  # Format a numeric value exactly like the token from the real machine template.
  # HOLZ-HER/HHOS installations can use either decimal comma or decimal dot
  # (we have real accepted samples of both), so never force one locale globally.
  def hha_num_like(sample,v)
    src=sample.to_s
    sep=src.include?(',') ? ',' : '.'
    frac=(src[/[\.,](\d+)\z/,1] || '0').length
    out=format("%.#{frac}f",v.to_f)
    sep==',' ? out.tr('.',',') : out
  end

  def hha_num(v)
    format('%.1f',v.to_f)
  end

  def hha_q(v)
    '"'+v.to_s.gsub('"','\"')+'"'
  end

  def hha_tokens(line)
    line.to_s.scan(/"[^"]*"|\S+/)
  end

  def hha_job_name(req)
    p=project_data rescue {}
    n=(req['job_name'] rescue nil).to_s.strip
    n=p['name'].to_s.strip if n.empty? && p.is_a?(Hash)
    n=p['project_name'].to_s.strip if n.empty? && p.is_a?(Hash)
    n='AJ Cabinet Job' if n.empty?
    n
  end

  def hha_row_material(row)
    m=row['material'].to_s.strip
    d=row['decor'].to_s.strip
    m=d if m.empty? && !d.empty?
    m='Material' if m.empty?
    m
  end

  def hha_edge_present?(v)
    return false if v.nil?
    return v.to_f>0 if v.is_a?(Numeric)
    s=v.to_s.strip
    !s.empty? && s !~ /\A(?:0|none|pa|no|-+)\z/i
  end

  def hha_edge_mask_from_line(line)
    %w[v h l r].map{|k| line.to_s =~ /#{k}"([^"]*)"/ && !$1.to_s.empty? ? '1' : '0'}.join
  end

  def hha_row_edge_mask(row)
    e=normalize_edge(row['edge']||{}) rescue (row['edge']||{})
    vals=[e['t']||e['top']||e[:t],e['b']||e['bottom']||e[:b],e['l']||e['left']||e[:l],e['r']||e['right']||e[:r]]
    vals.map{|v| hha_edge_present?(v) ? '1' : '0'}.join
  end

  # Replace token values while preserving the template's exact whitespace.
  # This avoids rebuilding HHOS lines with normalized spaces.
  def hha_replace_token(line, token_index, replacement)
    spans=[]
    line.to_enum(:scan,/"[^"]*"|\S+/).each { spans << [Regexp.last_match.begin(0),Regexp.last_match.end(0)] }
    return line if token_index<0 || token_index>=spans.length
    a,b=spans[token_index]
    line[0...a].to_s + replacement.to_s + line[b..-1].to_s
  end

  def hha_build_part_line(template,row,index,job_name)
    qty=[row['quantity'].to_i,1].max
    len=(row['cut_length']||row['cut_length_mm']||row['length']).to_f
    wid=(row['cut_width']||row['cut_width_mm']||row['width']).to_f
    mat=hha_row_material(row)
    code=row['code'].to_s.strip
    code=index.to_s if code.empty?
    toks=hha_tokens(template)
    out=template.dup

    # Only touch fields proven dynamic by the real E-record grammar. Numeric values
    # keep the exact decimal separator/precision of the selected machine template.
    replacements={}
    replacements[41]=hha_q(job_name) if toks.length>41
    replacements[11]=hha_num_like(toks[11],wid) if toks.length>11
    replacements[10]=hha_num_like(toks[10],len) if toks.length>10
    replacements[8]=hha_num_like(toks[8],wid) if toks.length>8
    replacements[7]=hha_num_like(toks[7],len) if toks.length>7
    replacements[6]=qty.to_s if toks.length>6
    replacements[5]=hha_q(mat) if toks.length>5
    replacements[2]=hha_q(code) if toks.length>2

    # Some HHOS variants mirror quantity in token 23 (e.g. accepted test111.HHA),
    # while other accepted variants keep token 23 permanently at 0. Learn this
    # from the actual prototype instead of forcing quantity into the field.
    if toks.length>23 && toks.length>6 && toks[23].to_s =~ /\A-?\d+\z/ && toks[6].to_s =~ /\A-?\d+\z/ && toks[23].to_i==toks[6].to_i
      replacements[23]=qty.to_s
    end

    replacements.keys.sort.reverse.each{|idx| out=hha_replace_token(out,idx,replacements[idx])}
    out=out.sub(/\AE[^\s]*/, "E#{index}")
    out
  end

  def hha_material_line(template, material)
    return "M#{hha_q(material)} 0 -1 0 0" if template.to_s.empty?
    # Real format: M"Material" ... ; preserve every controller value after name.
    template.sub(/\AM"[^"]*"/, 'M'+hha_q(material))
  end

  def write_holzher_hha_template(path,rows,req,template_path)
    raw=File.binread(template_path)
    raise 'HHA sample nuk është HHOS i njohur.' unless holzher_hha_file?(raw)
    had_bom=raw.bytes[0,3]==[0xEF,0xBB,0xBF]
    body=had_bom ? raw.byteslice(3,raw.bytesize-3) : raw
    txt=body.force_encoding('UTF-8').scrub
    eol=txt.include?("\r\n") ? "\r\n" : "\n"
    trailing=txt.end_with?("\r\n") || txt.end_with?("\n")
    lines=txt.split(/\r\n|\n/,-1)
    lines.pop if trailing && lines.last==''
    e_templates=lines.select{|l| l =~ /\AE[^\s]*\s/}
    raise 'HHA template nuk përmban E-record për pjesët.' if e_templates.empty?
    first_e=lines.index{|l| l =~ /\AE[^\s]*\s/} || 0
    last_e=lines.rindex{|l| l =~ /\AE[^\s]*\s/} || first_e
    m_templates=lines.select{|l| l =~ /\AM"/}
    before=lines[0...first_e]
    after=lines[(last_e+1)..-1].to_a.reject{|l| l =~ /\AM"/}
    setup_idx=after.index{|l| l =~ /\ASO/} || after.length
    pre_setup=after[0...setup_idx]
    setup=after[setup_idx..-1].to_a

    # Learn the E-record variants from the machine sample by their exact edge mask.
    by_mask={}
    e_templates.each{|tpl| by_mask[hha_edge_mask_from_line(tpl)] ||= tpl}
    job=hha_job_name(req)
    parts=[]
    rows.to_a.each_with_index do |row,i|
      mask=hha_row_edge_mask(row)
      tpl=by_mask[mask]
      unless tpl
        # Pick the nearest existing real template variant rather than inventing a new
        # E-code/controller state. This keeps the HHA structurally valid for CUT 85.
        tpl=e_templates.min_by do |candidate|
          cm=hha_edge_mask_from_line(candidate)
          (0...4).count{|j| cm[j]!=mask[j]}
        end
      end
      parts << hha_build_part_line(tpl,row,i+1,job)
    end
    mats=rows.to_a.map{|r| hha_row_material(r)}.reject(&:empty?).uniq
    # Preserve the template grammar exactly: if the real machine sample has no
    # M-records, do NOT invent them. If it has M-records, clone their native suffix.
    material_lines=[]
    unless m_templates.empty?
      mtpl=m_templates.first.to_s
      material_lines=mats.map{|m| hha_material_line(mtpl,m)}
    end

    out=(before+parts+pre_setup+material_lines+setup).join(eol)
    out += eol if trailing
    # STRICT VALIDATION before saving: same HHOS wrapper, same E-record token schema,
    # sequential E ids, same BOM and EOL convention. If replay does not preserve the
    # learned grammar, do not emit a file that the saw may reject.
    out_lines=out.split(/\r\n|\n/,-1).reject{|x|x.empty?}
    out_e=out_lines.select{|l|l =~ /\AE\d+\s/}
    proto_counts=e_templates.map{|l|hha_tokens(l).length}.uniq
    raise 'HHA replay: numri i E-records nuk përputhet me Cut List.' unless out_e.length==rows.to_a.length
    raise 'HHA replay: struktura/token-count e E-record nuk përputhet me template-in real.' unless out_e.all?{|l|proto_counts.include?(hha_tokens(l).length)}
    out_e.each_with_index{|l,i| raise 'HHA replay: E-ID jo sekuencial.' unless l.start_with?("E#{i+1} ")}
    raise 'HHA replay: HHOS header u ndryshua.' unless out_lines.first.to_s==before.first.to_s
    bytes=out.encode('UTF-8').b
    bytes="\xEF\xBB\xBF".b+bytes if had_bom
    File.binwrite(path,bytes)
    path
  end

  # v5.6.81 — HOLZ-HER CUT 85 / NCR TEMPLATE LEARNING
  # NCR samples are text-based controller files (V100/M1/H1/I/A0/K0/E). We learn
  # the vendor's exact line skeleton and generate the part list using the same
  # fixed-width fields. Dimensions are stored in the sample's native unit scale;
  # the common CUT 85 samples supplied by the user use 0.1 mm (scale 10).
  def ncr_file?(raw)
    s=raw.to_s.sub(/\A\uFEFF/,'').lstrip
    lines=s.lines.map(&:strip).reject(&:empty?)
    return false if lines.empty?
    first=lines.first
    first.start_with?('V100 ') && lines.any?{|l| l.start_with?('M1 ')} && lines.any?{|l| l =~ /\AI\d*\s/} && lines.any?{|l| l.start_with?('E')}
  end

  def ncr_native_number(value, scale=10.0, width=nil)
    n=(value.to_f*scale.to_f).round
    max=(width ? (10**width)-1 : 999999999)
    raise "NCR dimension jashtë kufirit: #{value}" if n < 0 || n > max
    width ? format("%0#{width}d",n) : n.to_s
  end

  def ncr_replace_numeric(line, field, value, pad_width=nil)
    re=/(\b#{Regexp.escape(field)})(-?\d+)/
    return line unless line.match?(re)
    num=value.to_i
    replacement=pad_width ? format("%0#{pad_width}d",num) : num.to_s
    line.sub(re,"#{field}#{replacement}")
  end

  def ncr_extract_field(line, field)
    m=line.match(/(?:\A|\s)#{Regexp.escape(field)}(-?\d+)/)
    m ? m[1].to_i : nil
  end

  def ncr_extract_quoted(line, field)
    m=line.match(/(?:\A|\s)#{Regexp.escape(field)}\"([^\"]*)\"/)
    m ? m[1] : nil
  end

  def learn_ncr_machine_converter(profile, path, raw, ext)
    bom=raw.to_s.start_with?("\uFEFF")
    text=raw.to_s.sub(/\A\uFEFF/,'').gsub("\r\n","\n").gsub("\r","\n")
    lines=text.split("\n",-1)
    lines.pop while lines.last.to_s.empty?
    raise 'NCR sample është bosh.' if lines.empty?
    raise 'NCR sample nuk ka formatin V100/M1/I/E.' unless ncr_file?(text)
    i_lines=lines.select{|l| l =~ /\AI\d*\s/}
    raise 'NCR sample nuk ka asnjë rekord I (pjesë).' if i_lines.empty?
    first_i=i_lines.first
    scale=10.0
    sheet_l=ncr_extract_field(lines.find{|l|l.start_with?('M1 ')},'L')
    sheet_b=ncr_extract_field(lines.find{|l|l.start_with?('M1 ')},'B')
    if sheet_l && sheet_l>0
      scale=10.0 if sheet_l >= 10000
      scale=1.0 if sheet_l < 10000
    end
    proto={
      'line'=>first_i,
      'fields'=>{
        'qty_s'=>!!first_i.match(/\bS\d+/),'qty_o'=>!!first_i.match(/\bo\d+/),
        'id_z'=>!!first_i.match(/\bZ\"[^\"]*\"/),'length_l'=>!!first_i.match(/\bL\d+/),
        'width_b'=>!!first_i.match(/\bB\d+/),'length_h'=>!!first_i.match(/\bH\d+/),
        'width_w'=>!!first_i.match(/\bW\d+/),'index_x'=>!!first_i.match(/\bX\d+/)
      },
      'sample_length'=>ncr_extract_field(first_i,'L'),'sample_width'=>ncr_extract_field(first_i,'B'),
      'sample_h'=>ncr_extract_field(first_i,'H'),'sample_w'=>ncr_extract_field(first_i,'W'),
      'sample_qty'=>ncr_extract_field(first_i,'S'),'sample_index'=>ncr_extract_field(first_i,'X')
    }
    max_x=i_lines.map{|l|ncr_extract_field(l,'X').to_i}.max.to_i
    upper_s_values=i_lines.map{|l|ncr_extract_field(l,'S')}.compact
    lower_s_values=i_lines.map{|l|ncr_extract_field(l,'s')}.compact
    o_values=i_lines.map{|l|ncr_extract_field(l,'o')}.compact
    # In real CUT 85 NCR files uppercase S is not universally the quantity field.
    # Some native files keep S00000 and carry quantity in lowercase s/o/C. Learn that behavior.
    upper_s_dynamic=upper_s_values.each_with_index.any?{|v,i| v.to_i>0 && (lower_s_values[i].to_i==v.to_i || o_values[i].to_i==v.to_i)}
    sample_parts=i_lines.map do |l|
      {
        'index'=>l[/\AI(\d+)/,1].to_i,
        'qty_s'=>ncr_extract_field(l,'S'),
        'qty_lower_s'=>ncr_extract_field(l,'s'),
        'qty_o'=>ncr_extract_field(l,'o'),
        'length'=>ncr_extract_field(l,'L'),
        'width'=>ncr_extract_field(l,'B'),
        'cut_length'=>ncr_extract_field(l,'H'),
        'cut_width'=>ncr_extract_field(l,'W'),
        'z'=>ncr_extract_quoted(l,'Z'),
        'x'=>ncr_extract_field(l,'X')
      }
    end
    data={
      'id'=>"learned_ncr_#{profile['id']}",'label'=>"#{profile['maker']} #{profile['models']} — NCR template nga makina",
      'filename'=>File.basename(path),'extension'=>'.ncr','template_type'=>'ncr','status'=>'learned_ncr_template',
      'template_path'=>File.join(machine_converter_dir,"#{dxf_safe_name(profile['id'])}_learned_template.ncr"),
      'source_sample'=>File.basename(path),'learned_at'=>Time.now.to_s,'line_ending'=>'CRLF','encoding'=>'UTF-8',
      'bom'=>bom,
      'ncr_scale'=>scale,'sheet_length_native'=>sheet_l,'sheet_width_native'=>sheet_b,
      'i_count'=>i_lines.length,'i_prototype'=>proto,'i_first_line'=>lines.index(first_i),
      'max_sample_index'=>max_x,
      'upper_s_dynamic'=>upper_s_dynamic,
      'sample_parts'=>sample_parts,
      'header_lines'=>lines.take_while{|l| !(l =~ /\AI\d*\s/)},
      'has_layout'=>lines.any?{|l|l.start_with?('A0 ') || l.start_with?('K0 ')},
      'layout_lines'=>lines.select{|l|l.start_with?('A0 ') || l.start_with?('K0 ')},
      'footer_lines'=>lines.drop_while{|l| !(l.start_with?('E') || l=='e')}.reject{|l|l.start_with?('A0 ') || l.start_with?('K0 ')},
      'recognized'=>['S/QTY','Z/ID','L/LENGTH','B/WIDTH','H/LENGTH_CUT','W/WIDTH_CUT','X/INDEX']
    }
    File.binwrite(data['template_path'],text.encode('UTF-8'))
    File.binwrite(machine_converter_profile_path(profile['id']),JSON.pretty_generate(data).encode('UTF-8'))
    {'ok'=>true,'message'=>"NCR template u ruajt për #{profile['maker']} #{profile['models']}. U njohën L/B/H/W, S/QTY dhe X/ID. Scale native: #{scale} (p.sh. 28000 = 2800 mm).",'converter'=>machine_converter_for(profile),'unknown'=>[]}
  end

  def ncr_replace_field(line, field, value, quoted=false)
    if quoted
      return line.sub(/\b#{Regexp.escape(field)}\"[^\"]*\"/, "#{field}\"#{value.to_s.gsub('"','')}\"")
    end
    if line.match?(/\b#{Regexp.escape(field)}-?\d+/)
      line.sub(/\b#{Regexp.escape(field)}-?\d+/, "#{field}#{value}")
    else
      line
    end
  end

  def write_learned_ncr_template(path, rows, req, profile, converter)
    tp=converter['template_path'].to_s
    raise 'NCR template i mësuar nuk u gjet. Përdor MËSO NGA SAMPLE përsëri.' unless File.file?(tp)
    raw=File.binread(tp).force_encoding('UTF-8').scrub
    bom=raw.start_with?("\uFEFF") || !!converter['bom']
    raw=raw.sub(/\A\uFEFF/,'')
    lines=raw.gsub("\r\n","\n").gsub("\r","\n").split("\n",-1)
    lines.pop while lines.last.to_s.empty?
    first_i=lines.index{|l|l =~ /\AI\d*\s/}
    raise 'NCR template nuk ka rekord I.' unless first_i
    first_layout=lines.index{|l|l.start_with?('A0 ') || l.start_with?('K0 ')}
    footer_idx=lines.rindex{|l|l=='E' || l=='e'} || lines.length
    header=lines[0...first_i]
    footer=lines[footer_idx..].to_a
    footer=['e','E'] if footer.empty? || footer.none?{|l|l=='E'}
    proto=lines[first_i]
    scale=converter['ncr_scale'].to_f
    scale=10.0 if scale<=0
    # Native replay rule: preserve controller/material header syntax from the accepted
    # machine template. Only the real job name in SA, the date, and explicitly supplied
    # board dimensions are changed. M1/H1 N/B names are NOT rewritten to the client name.
    job_name=hha_job_name(req).to_s[0,80]
    date=Time.now.strftime('%d-%m-%Y')
    header=header.map do |l|
      l=l.gsub(/(o\")([^\"]*)(\")/){|m| $1+date+$3} if l.start_with?('V100 ')
      l=l.sub(/\ASA"[^"]*"/, 'SA'+hha_q(job_name)) if l.start_with?('SA"')
      if l.start_with?('M1 ')
        sl=req['sheet_length'].to_f > 0 ? req['sheet_length'].to_f : converter['sheet_length_native'].to_f/scale
        sw=req['sheet_width'].to_f > 0 ? req['sheet_width'].to_f : converter['sheet_width_native'].to_f/scale
        l=ncr_replace_field(l,'L',ncr_native_number(sl,scale))
        l=ncr_replace_field(l,'B',ncr_native_number(sw,scale))
      end
      l
    end
    out=header.dup
    seq=0
    # Keep all native I prototypes so technology/edge tokens can be reused in the same order.
    native_i_lines=lines.select{|l|l =~ /\AI\d*\s/}
    rows.each do |r|
      qty=[r['quantity'].to_i,1].max
      seq+=1
      line=(native_i_lines[(seq-1) % native_i_lines.length] || proto).dup
      # Native CUT 85 uses I1, I2, I3... as unique part-record ids.
      line=line.sub(/\AI\d+/, "I#{seq}")
      # Z/X are job-local references and restart at 1 in real exported files.
      line=ncr_replace_field(line,'Z',seq,true)
      line=ncr_replace_numeric(line,'X',seq)
      # Quantity behavior is learned from the real sample. Uppercase S may be a controller flag
      # (often S00000); lowercase s/o and C carry the actual quantity in native CUT 85 files.
      line=ncr_replace_numeric(line,'S',qty,5) if converter['upper_s_dynamic']
      line=ncr_replace_numeric(line,'s',qty)
      line=ncr_replace_numeric(line,'o',qty)
      line=ncr_replace_numeric(line,'C',qty)
      l=ncr_native_number((r['cut_length']||r['cut_length_mm']||r['length']),scale)
      w=ncr_native_number((r['cut_width']||r['cut_width_mm']||r['width']),scale)
      line=ncr_replace_field(line,'L',l)
      line=ncr_replace_field(line,'B',w)
      line=ncr_replace_field(line,'H',l)
      line=ncr_replace_field(line,'W',w)
      out << line
    end

    # Preserve A0/K0 only when the new Cut List is byte-semantically compatible with the learned
    # native layout (same part count, quantity and dimensions). This makes template replay exact for
    # machine-test jobs, while never attaching stale coordinates to a different production job.
    sample_parts=Array(converter['sample_parts'])
    layout_lines=lines.select{|l|l.start_with?('A0 ') || l.start_with?('K0 ') || l=='e'}
    same_layout = converter['has_layout'] && sample_parts.length==rows.length && rows.each_with_index.all? do |r,i|
      sp=sample_parts[i]||{}
      qty=[r['quantity'].to_i,1].max
      l=ncr_native_number((r['cut_length']||r['cut_length_mm']||r['length']),scale).to_i
      w=ncr_native_number((r['cut_width']||r['cut_width_mm']||r['width']),scale).to_i
      sq=(sp['qty_lower_s']||sp['qty_o']||0).to_i
      sq=qty if sq<=0 && (sp['qty_s']||0).to_i==qty
      sp['length'].to_i==l && sp['width'].to_i==w && (sq<=0 || sq==qty)
    end
    if same_layout
      layout_start=lines.index{|l|l.start_with?('A0 ') || l.start_with?('K0 ')}
      layout_end=footer_idx
      out.concat(lines[layout_start...layout_end]) if layout_start
    elsif converter['has_layout']
      # A0/K0 are optimized saw coordinates, not simple Cut List fields. Replaying them
      # from another job creates an NCR that looks valid but is rejected/unsafe. For a
      # changed Cut List, stop here and require HHOS to optimize the newly generated HHA.
      raise 'NCR template ka A0/K0 layout të optimizuar. Ky layout vlen vetëm për Cut List-in origjinal. Gjenero HHA nga template-i dhe hape në HHOS/CUT85 që makina të krijojë NCR-në e re.'
    end
    # For a different Cut List, A0/K0 cannot be safely invented without running the native HHOS
    # optimizer. In that case this NCR remains an optimizer-input list; HHA is the preferred native
    # CUT 85 import. For an identical template-test Cut List, the exact learned A0/K0 block is retained.
    out.concat(footer.empty? ? ['E'] : footer)
    payload=out.join("\r\n").encode('UTF-8')
    payload="\uFEFF".encode('UTF-8')+payload if bom
    File.binwrite(path,payload)
    rows.length
  end

  def machine_converter_for(profile)
    learned=load_learned_machine_converter(profile['id'])
    if profile['id'].to_s.start_with?('biesse_')
      # v5.6.80: a real XML/text-XML sample learned from the user's Biesse
      # installation has priority over the generic OSI bridge. This preserves the
      # machine's own wrapper/tags/attributes instead of silently regenerating AJ XML.
      if learned && learned['template_type'].to_s=='xml'
        return machine_converter_default(profile).merge(learned).merge('learned'=>true)
      end
      if learned && learned['extension'].to_s.downcase=='.xml'
        return machine_converter_default(profile).merge(learned).merge('learned'=>true)
      end
      return machine_converter_default(profile).merge('learned'=>false)
    end
    return machine_converter_default(profile).merge(learned).merge('learned'=>true) if learned
    machine_converter_default(profile).merge('learned'=>false)
  end

  def machine_delimiter_char(name)
    case name.to_s
    when 'tab' then "\t"
    when 'comma' then ','
    when 'pipe' then '|'
    else ';'
    end
  end

  def detect_machine_delimiter(line)
    candidates={'tab'=>"\t",'semicolon'=>';','comma'=>',','pipe'=>'|'}
    candidates.max_by { |_k,ch| line.to_s.count(ch) }&.first || 'semicolon'
  end

  def machine_header_key(header)
    s=header.to_s.downcase.strip
    s=s.tr('ëäöüéèàáíóúç','eaaueeaa iouc'.delete(' ')) rescue s
    s=s.gsub(/[^a-z0-9]+/,'_').gsub(/^_|_$/,'')
    aliases={
      'code'=>%w[code part_code partno part_no article artikull artikel artikelnr item item_code piece_code piece],
      'name'=>%w[name part_name description desc idesc partdesc part_desc pershkrim bezeichnung designation],
      'length'=>%w[length len l gjatesia gjatesi laenge lange lange_mm longueur lunghezza],
      'width'=>%w[width wid w gjeresia gjeresi breite largeur larghezza],
      'thickness'=>%w[thickness thick t trashesia trashesia_mm staerke starke spessore epaisseur],
      'qty'=>%w[qty quantity q minq minimum_qty sasia menge quantita nombre pieces pcs],
      'material'=>%w[material mat material_code materialcode matcode mat_code board panel boardcode board_code],
      'decor'=>%w[decor color colour ngjyra finish matdesc mat_desc material_desc material_description],
      'grain'=>%w[grain grain_direction fiber fibre fibra maserung venatura],
      'rotate_allowed'=>%w[rotate rotate_allowed rotation rotatable],
      'cabinet'=>%w[cabinet carcass korpus furniture],
      'position'=>%w[position pos poz],
      'barcode_id'=>%w[barcode barcode_id bar_code part_barcode piece_barcode etiketa_barkod barkod id_barcode],
      'edge_top'=>%w[edge_top top_edge abs_top matedgeup mat_edge_up edgingup edging_up], 'edge_bottom'=>%w[edge_bottom bottom_edge abs_bottom matedgelo mat_edge_lo edginglo edging_lo],
      'edge_left'=>%w[edge_left left_edge abs_left matedgel mat_edge_l edgingleft edging_left], 'edge_right'=>%w[edge_right right_edge abs_right matedger mat_edge_r edgingright edging_right]
    }
    aliases.each { |key,list| return key if list.include?(s) }
    return 'length' if s =~ /(^|_)len(gth)?($|_)/
    return 'width' if s =~ /(^|_)wid(th)?($|_)/
    return 'qty' if s =~ /qty|quant|menge|sasia|qmin|qmax|quantity|count|rep/
    return 'thickness' if s =~ /thick|stark|staerk|spess|epais|trash/
    return 'material' if s.include?('material')
    return 'code' if s.include?('code') || s.include?('article')
    return 'name' if s.include?('name') || s.include?('desc')
    nil
  end

  # v5.6.80 — MACHINE TEMPLATE LEARNING (XML / text-XML / SK4 wrapper)
  # Learns the actual structure produced/accepted by the user's saw software.
  # Only fields confidently mapped to Cut List data are replaced; all unknown
  # attributes/elements are preserved from the sample as constants.
  def xml_element_children(element)
    element.elements.to_a
  end

  def xml_walk_elements(element, path=[], out=[])
    out << [element,path]
    xml_element_children(element).each_with_index do |child,i|
      xml_walk_elements(child,path+[i],out)
    end
    out
  end

  def xml_element_at_path(root, path)
    el=root
    Array(path).each do |idx|
      el=xml_element_children(el)[idx.to_i]
      return nil unless el
    end
    el
  end

  def xml_record_mappings(element, path=[], depth=0, out=[])
    return out if depth>4
    element.attributes.each_attribute do |a|
      key=machine_header_key(a.expanded_name || a.name)
      out << {'kind'=>'attr','path'=>path,'name'=>(a.expanded_name || a.name).to_s,'key'=>key} if key
    end
    xml_element_children(element).each_with_index do |child,i|
      child_path=path+[i]
      if child.has_elements?
        xml_record_mappings(child,child_path,depth+1,out)
      else
        key=machine_header_key(child.expanded_name || child.name)
        out << {'kind'=>'text','path'=>child_path,'key'=>key} if key
      end
    end
    out
  end

  def xml_detect_part_template(doc)
    root=doc.root
    raise 'XML nuk ka root element.' unless root
    candidates=[]
    xml_walk_elements(root).each do |element,path|
      next if path.empty?
      maps=xml_record_mappings(element)
      keys=maps.map{|m|m['key']}.compact.uniq
      next unless keys.include?('length') && keys.include?('width')
      parent=element.parent
      next unless parent.is_a?(REXML::Element)
      siblings=xml_element_children(parent).select{|c|c.expanded_name.to_s==element.expanded_name.to_s}
      tag_name=element.expanded_name.to_s.downcase
      parent_tag=parent.expanded_name.to_s.downcase
      score=keys.length*20 + siblings.length*8
      score += 60 if siblings.length>1
      # Prefer actual part/piece records over stock-board records when both
      # contain L/W. This is important for WorkList formats such as the supplied
      # Biesse sample, where <Board> and <Part> both have dimensions.
      score += 140 if tag_name =~ /(^|:)(piece|part|panel|item|article)($|:)/
      score += 45 if tag_name =~ /cut/
      score += 55 if parent_tag =~ /worklist|job|parts|pieces|cutlist/
      score -= 45 if tag_name =~ /board|sheet|stock|rawpanel/
      score += 30 if maps.any?{|m| %w[qty code name material thickness grain].include?(m['key'])}
      candidates << {'element'=>element,'path'=>path,'parent_path'=>path[0...-1],'tag'=>element.expanded_name.to_s,'mappings'=>maps,'score'=>score,'repeat_count'=>siblings.length}
    end
    candidates.max_by{|c|c['score'].to_i}
  end

  def xml_context_mappings(doc, part_path)
    root=doc.root
    out=[]
    xml_walk_elements(root).each do |element,path|
      next if path==part_path || (path.length>=part_path.length && path[0,part_path.length]==part_path)
      tag=element.expanded_name.to_s.downcase
      context = tag =~ /board|sheet|stock|rawpanel|material/ ? 'board' : nil
      next unless context
      allowed=%w[sheet_length sheet_width thickness material decor grain]
      element.attributes.each_attribute do |a|
        key=machine_header_key(a.expanded_name || a.name)
        next unless key
        key='sheet_length' if key=='length'
        key='sheet_width' if key=='width'
        next unless allowed.include?(key)
        out << {'kind'=>'attr','path'=>path,'name'=>(a.expanded_name || a.name).to_s,'key'=>key,'context'=>context}
      end
      xml_element_children(element).each_with_index do |child,i|
        next if child.has_elements?
        key=machine_header_key(child.expanded_name || child.name)
        next unless key
        key='sheet_length' if key=='length'
        key='sheet_width' if key=='width'
        next unless allowed.include?(key)
        out << {'kind'=>'text','path'=>path+[i],'key'=>key,'context'=>context}
      end
    end
    out.uniq{|m|[m['kind'],m['path'],m['name'],m['key']]}
  end

  def xml_apply_mapping!(base_element, mapping, value)
    target=xml_element_at_path(base_element, mapping['path'])
    return unless target
    if mapping['kind'].to_s=='attr'
      target.attributes[mapping['name'].to_s]=value.to_s
    else
      target.text=value.to_s
    end
  end

  def xml_template_value(key, row, req)
    case key.to_s
    when 'sheet_length' then machine_export_number(req['sheet_length'],req['units']||'mm',2,!!req['decimal_comma'])
    when 'sheet_width' then machine_export_number(req['sheet_width'],req['units']||'mm',2,!!req['decimal_comma'])
    when 'kerf' then machine_export_number(req['kerf'],req['units']||'mm',2,!!req['decimal_comma'])
    when 'trim' then machine_export_number(req['trim'],req['units']||'mm',2,!!req['decimal_comma'])
    else machine_export_value(row,key,req)
    end
  end

  def learn_xml_machine_converter(profile, path, raw, ext)
    doc=REXML::Document.new(raw)
    # A vendor XML may contain checksum fields on nested/static records. Their
    # presence must NOT prevent importing/saving the template. We preserve those
    # fields exactly as sampled; if the machine requires a recalculated checksum,
    # the template profile records that a checksum was present for operator review.
    checksum_present=xml_walk_elements(doc.root).any? do |element,_path|
      element.expanded_name.to_s.downcase=='chk' || element.attributes.to_a.any?{|a| (a.expanded_name || a.name).to_s.downcase=='chk'}
    end
    checksum_locked=false
    candidate=xml_detect_part_template(doc)
    raise 'XML u lexua, por nuk gjeta një element të pjesës që përmban LENGTH dhe WIDTH. Dërgo një sample real me së paku një pjesë të prerjes.' unless candidate
    keys=candidate['mappings'].map{|m|m['key']}.uniq
    template_ext=ext.to_s.empty? ? '.xml' : ext.to_s
    template_ext='.xml' if template_ext=='.txt'
    template_ext='.xml' if template_ext=='.sk4' || template_ext=='.bpp'
    template_path=File.join(machine_converter_dir,"#{dxf_safe_name(profile['id'])}_learned_template#{template_ext}")
    File.binwrite(template_path,raw)
    context=xml_context_mappings(doc,candidate['path'])
    data={
      'id'=>"learned_xml_#{profile['id']}",
      'label'=>"#{profile['maker']} — XML template nga makina",
      'filename'=>File.basename(path),
      'extension'=>template_ext,
      'encoding'=>'UTF-8',
      'workflow'=>'Template real i mësuar nga fajlli i makinës',
      'status'=>(checksum_locked ? 'learned_xml_template_checksum_locked' : 'learned_xml_template'),
      'template_type'=>'xml',
      'checksum_locked'=>checksum_locked,
      'checksum_present'=>checksum_present,
      'template_path'=>template_path,
      'xml_parent_path'=>candidate['parent_path'],
      'xml_record_tag'=>candidate['tag'],
      'xml_mappings'=>candidate['mappings'],
      'xml_context_mappings'=>context,
      'source_sample'=>File.basename(path),
      'learned_at'=>Time.now.to_s,
      'recognized_keys'=>keys,
      'repeat_count'=>candidate['repeat_count']
    }
    File.binwrite(machine_converter_profile_path(profile['id']),JSON.pretty_generate(data).encode('UTF-8'))
    msg="XML template u ruajt për #{profile['maker']} #{profile['models']}. U njohën: #{keys.join(', ')}."
    msg += checksum_present ? ' U gjetën fusha Chk/checksum në sample; ato ruhen siç janë dhe shënohen në template.' : ' Nuk u gjet checksum vendor.'
    msg += ' AUTO KONVERTO tash përdor strukturën e këtij sample-i.'
    {'ok'=>true,'message'=>msg,'converter'=>machine_converter_for(profile),'unknown'=>[]}
  rescue REXML::ParseException => e
    raise "XML nuk është valid: #{e.message}"
  end

  def write_learned_xml_template(path, rows, req, profile, converter)
    template_path=converter['template_path'].to_s
    raise 'Template XML i mësuar nuk u gjet. Përdor MËSO NGA SAMPLE përsëri.' unless File.file?(template_path)
    raw=File.binread(template_path).force_encoding('UTF-8').scrub
    doc=REXML::Document.new(raw)
    root=doc.root
    parent=xml_element_at_path(root,converter['xml_parent_path'])
    raise 'Struktura e template XML nuk përputhet më me profilin e ruajtur.' unless parent
    tag=converter['xml_record_tag'].to_s
    record_nodes=xml_element_children(parent).select{|c|c.expanded_name.to_s==tag}
    raise "Template XML nuk ka më elementin #{tag}." if record_nodes.empty?
    prototype=record_nodes.first
    record_nodes[1..].to_a.each{|n|parent.delete_element(n)}
    mappings=Array(converter['xml_mappings'])
    raise 'Template XML nuk ka mapping të LENGTH/WIDTH.' unless mappings.any?{|m|m['key']=='length'} && mappings.any?{|m|m['key']=='width'}
    first_row=rows.first
    last=prototype
    rows.each_with_index do |row,idx|
      node = idx==0 ? prototype : prototype.deep_clone
      mappings.each do |m|
        xml_apply_mapping!(node,m,xml_template_value(m['key'],row,req))
      end
      if idx>0
        parent.insert_after(last,node)
        last=node
      end
    end
    # Update board/material context outside the repeated part element using the
    # first row. Static vendor-specific fields remain untouched.
    Array(converter['xml_context_mappings']).each do |m|
      target=xml_element_at_path(root,m['path'])
      next unless target
      val=xml_template_value(m['key'],first_row,req)
      if m['kind'].to_s=='attr'
        target.attributes[m['name'].to_s]=val.to_s
      else
        target.text=val.to_s
      end
    end
    output=''
    formatter=REXML::Formatters::Default.new
    formatter.write(doc,output)
    # Keep a normal XML declaration for machine importers that expect it.
    output="<?xml version='1.0' encoding='UTF-8'?>\n" + output unless output.lstrip.start_with?('<?xml')
    File.binwrite(path,output.encode('UTF-8'))
    rows.length
  rescue REXML::ParseException => e
    raise "Template XML nuk mund të gjenerohet: #{e.message}"
  end

  def learn_machine_converter_from_sample(machine_id)
    profile=machine_profile_by_id(machine_id)
    return learn_holzher_cut85_package(profile) if profile['id'].to_s=='holzher_cut85'
    path=UI.openpanel("Zgjidh TEMPLATE / ZIP / FAJLL për #{profile['maker']} #{profile['models']}")
    return {'ok'=>false,'cancelled'=>true,'message'=>'Ngarkimi i template-it u anulua.'} unless path

    # Always preserve the real machine file(s) exactly as supplied. This makes
    # every profile accept arbitrary extensions and ZIP packages without losing bytes.
    manifest=machine_template_import(profile,path)
    ext=File.extname(path).downcase
    if ext=='.zip'
      names=manifest['last_imported'].to_a
      return {'ok'=>true,'message'=>"#{profile['maker']}: ZIP u ruajt si TEMPLATE PACKAGE me #{names.length} fajlla. Fajllat ruhen siç janë dhe gjenerohen së bashku për këtë makinë.",'converter'=>machine_converter_for(profile),'package'=>machine_template_package_summary(profile['id'])}
    end

    bytes=File.binread(path)
    # UTF-8/UTF-16 BOM-aware text detection. XML is accepted even when the vendor
    # uses a non-.xml extension (for example a machine-specific wrapper extension).
    raw=begin
      if bytes.start_with?("\xFF\xFE".b)
        bytes[2..].force_encoding('UTF-16LE').encode('UTF-8')
      elsif bytes.start_with?("\xFE\xFF".b)
        bytes[2..].force_encoding('UTF-16BE').encode('UTF-8')
      else
        bytes.sub(/\A\xEF\xBB\xBF/n,'').force_encoding('UTF-8').scrub
      end
    end
    probe=raw.lstrip
    if ncr_file?(raw)
      raw="\uFEFF"+raw if bytes.start_with?("\xEF\xBB\xBF".b)
      return learn_ncr_machine_converter(profile,path,raw,ext)
    end
    return learn_xml_machine_converter(profile,path,raw,ext) if probe.start_with?('<')
    if bytes.include?("\x00".b)
      return {'ok'=>true,'message'=>"#{profile['maker']}: fajlli binar/proprietary u ruajt BYTE-FOR-BYTE si template. Nuk modifikohet; do të kopjohet identik në paketën e gjeneruar.",'converter'=>machine_converter_for(profile),'package'=>machine_template_package_summary(profile['id'])}
    end
    unless %w[.csv .txt .tsv].include?(ext)
      return {'ok'=>true,'message'=>"#{profile['maker']}: #{File.basename(path)} u ruajt si template real. Formati nuk u interpretua, prandaj do të ruhet/gjenerohet identik.",'converter'=>machine_converter_for(profile),'package'=>machine_template_package_summary(profile['id'])}
    end
    lines=raw.lines.reject { |l| l.strip.empty? }
    first=lines.first.to_s.chomp
    raise 'Sample është bosh.' if first.empty?
    delimiter= ext=='.tsv' ? 'tab' : detect_machine_delimiter(first)
    sep=machine_delimiter_char(delimiter)
    headers=CSV.parse_line(first,col_sep:sep) rescue first.split(sep)
    headers=Array(headers).map { |h| h.to_s.strip }
    raise 'Sample duhet të ketë së paku 2 kolona.' if headers.length < 2
    mapping=headers.map { |h| [h,machine_header_key(h)] }
    known=mapping.count { |_h,k| !k.nil? }
    raise 'Nuk arrita të njoh kolonat LENGTH/WIDTH. Përdor një sample me header të qartë.' unless mapping.any?{|_h,k|k=='length'} && mapping.any?{|_h,k|k=='width'}
    sample_rows=lines[1,8].to_a.map do |line|
      vals=CSV.parse_line(line.chomp,col_sep:sep) rescue line.chomp.split(sep)
      Array(vals).map(&:to_s)
    end
    constants={}
    dynamic_unknown=[]
    mapping.each_with_index do |(header,key),idx|
      next if key
      vals=sample_rows.map { |r| r[idx].to_s.strip }.reject(&:empty?).uniq
      if vals.length==1
        constants[header]=vals.first
      else
        dynamic_unknown << header
      end
    end
    status=dynamic_unknown.empty? ? 'learned_exact_mapping' : 'learned_template_mapping'
    data={
      'id'=>"learned_#{profile['id']}",'label'=>"#{profile['maker']} — mapping nga sample",'filename'=>File.basename(path),
      'extension'=>(ext=='.tsv' ? '.tsv' : ext),'delimiter'=>delimiter,'encoding'=>'UTF-8','workflow'=>'Sample i përdoruesit',
      'headers'=>headers,'mapping'=>mapping.to_h,'constants'=>constants,'status'=>status,'source_sample'=>File.basename(path),'learned_at'=>Time.now.to_s
    }
    File.binwrite(machine_converter_profile_path(profile['id']),JSON.pretty_generate(data).encode('UTF-8'))
    {'ok'=>true,'message'=>"Mapping u ruajt për #{profile['maker']}. U njohën #{known}/#{headers.length} kolona; #{constants.length} kolona fikse u morën nga sample.",'converter'=>machine_converter_for(profile),'unknown'=>dynamic_unknown}
  end

  def machine_export_value(row, key, req)
    units=req['units'].to_s=='inch' ? 'inch' : 'mm'
    comma=!!req['decimal_comma']
    e=normalize_edge(row['edge']||{})
    case key.to_s
    when 'position' then row['position']
    when 'cabinet' then row['cabinet']
    when 'barcode_id' then panel_barcode_id(row, nil, project_data)
    when 'code' then row['code']
    when 'name' then row['name']
    when 'material' then row['material']
    when 'decor' then row['decor']
    when 'length' then machine_export_number(row['length'],units,2,comma)
    when 'width' then machine_export_number(row['width'],units,2,comma)
    when 'thickness' then machine_export_number(row['thickness'],units,2,comma)
    when 'qty' then [row['quantity'].to_i,1].max
    when 'grain' then row['grain']
    when 'rotate_allowed' then row['grain'].to_s.downcase.include?('locked') ? 'NO' : 'YES'
    when 'edge_top' then e['top']
    when 'edge_bottom' then e['bottom']
    when 'edge_left' then e['left']
    when 'edge_right' then e['right']
    else ''
    end
  end

  # v5.6.58 — BIESSE SELCO / OSI XML CUTLIST BRIDGE
  # This is intentionally a CUT-LIST / optimizer-input bridge. It does not invent
  # the proprietary Chk value used by executable OSI <Program><Cut .../> XML.
  def biesse_xml_attr(value)
    CGI.escapeHTML(value.to_s).gsub("'", '&apos;')
  end

  def biesse_xml_number(value, decimals=2)
    format("%.#{decimals.to_i}f", value.to_f)
  end

  def biesse_xml_grain(value)
    s=value.to_s.downcase
    return '2' if s.include?('width') || s.include?('gjerë') || s.include?('gjer')
    return '1' if s.include?('length') || s.include?('gjatë') || s.include?('gjat') || s.include?('locked')
    '0'
  end

  def biesse_xml_edging_code(edge)
    e=normalize_edge(edge||{})
    code=''
    code << '1' unless e['top'].to_s.strip.empty?
    code << '2' unless e['bottom'].to_s.strip.empty?
    code << '3' unless e['left'].to_s.strip.empty?
    code << '4' unless e['right'].to_s.strip.empty?
    code
  end

  def write_biesse_osi_cutlist_xml(path, rows, req, profile)
    p=project_data
    generated=Time.now.strftime('%Y-%m-%d %H:%M:%S')
    sheet_l=req['sheet_length'].to_f; sheet_l=2800.0 if sheet_l<=0
    sheet_w=req['sheet_width'].to_f; sheet_w=2070.0 if sheet_w<=0
    kerf=req['kerf'].to_f
    trim=req['trim'].to_f
    groups=rows.group_by { |r| machine_export_group_key(r) }
    mat_ids={}; groups.keys.each_with_index { |k,i| mat_ids[k]=i+1 }
    lines=[]
    lines << "<?xml version='1.0' encoding='UTF-8'?>"
    lines << "<!-- ARMENDI CABINET STUDIO PRO #{biesse_xml_attr(EXTENSION_VERSION)} -->"
    lines << "<!-- BIESSE SELCO / OSI CUTLIST BRIDGE. Intended for OptiPlanning/OSI XML import/optimizer workflow. -->"
    lines << "<!-- This is NOT a direct executable PROGRAM XML: OSI PROGRAM files require a vendor Chk on the final Cut. -->"
    lines << "<BiesseCutList Version='3.0' Interface='OSI' Mode='CUTLIST' Units='mm' Generated='#{biesse_xml_attr(generated)}'>"
    lines << "  <Project Code='#{biesse_xml_attr(p['order_no'] || p['order'] || p['name'])}' Description='#{biesse_xml_attr(p['name'])}' Client='#{biesse_xml_attr(p['client'])}' Machine='#{biesse_xml_attr(profile['models'])}'/>"
    lines << "  <Parameters Kerf='#{biesse_xml_number(kerf)}' Trim='#{biesse_xml_number(trim)}'/>"
    lines << "  <Boards>"
    groups.each do |key,_list|
      mid=mat_ids[key]
      mat=key[0].to_s; decor=key[1].to_s; th=key[2].to_f
      mcode=[mat,decor,biesse_xml_number(th)].reject(&:empty?).join('_')
      lines << "    <Board id='#{mid}' Code='#{biesse_xml_attr(mcode)}' L='#{biesse_xml_number(sheet_l)}' W='#{biesse_xml_number(sheet_w)}' Thickness='#{biesse_xml_number(th)}' MatNo='#{mid}' MatCode='#{biesse_xml_attr(mat)}' MatDesc='#{biesse_xml_attr(decor)}' Grain='0'/>"
    end
    lines << "  </Boards>"
    lines << "  <Pieces>"
    n=0
    rows.each do |r|
      n+=1
      key=machine_export_group_key(r); mid=mat_ids[key] || 1
      e=normalize_edge(r['edge']||{})
      qty=[r['quantity'].to_i,1].max
      attrs={
        'N'=>n, 'id'=>n, 'PartNo'=>r['code'], 'IDesc'=>r['name'],
        'L'=>biesse_xml_number(r['length']), 'W'=>biesse_xml_number(r['width']),
        'Thickness'=>biesse_xml_number(r['thickness']), 'Q'=>qty, 'MinQ'=>qty,
        'MatNo'=>mid, 'MatCode'=>r['material'], 'MatDesc'=>r['decor'],
        'Grain'=>biesse_xml_grain(r['grain']), 'CabCode'=>r['cabinet'],
        'Desc1'=>p['client'], 'Desc2'=>p['name'], 'DrillCode'=>r['code'],
        'EdgingCode'=>biesse_xml_edging_code(e),
        'MatEdgeUp'=>e['top'], 'MatEdgeLo'=>e['bottom'], 'MatEdgeL'=>e['left'], 'MatEdgeR'=>e['right'],
        'TypEdgeUp'=>e['top'], 'TypEdgeLo'=>e['bottom'], 'TypEdgeL'=>e['left'], 'TypEdgeR'=>e['right']
      }
      xml_attrs=attrs.map { |k,v| "#{k}='#{biesse_xml_attr(v)}'" }.join(' ')
      lines << "    <Piece #{xml_attrs}/>"
    end
    lines << "  </Pieces>"
    lines << "</BiesseCutList>"
    File.binwrite(path, lines.join("\r\n").encode('UTF-8'))
    rows.length
  end

  def write_biesse_xml_readme(path, profile)
    lines=[]
    lines << 'ARMENDI CABINET STUDIO PRO — BIESSE SELCO / OSI XML'
    lines << "Plugin version: #{EXTENSION_VERSION}"
    lines << "Profile: #{profile['maker']} #{profile['family']} #{profile['models']}"
    lines << ''
    lines << 'Ky eksport është XML CUTLIST / optimizer-input bridge.'
    lines << 'Në OSI duhet të jetë aktiv opsioni XML import / XML Link.'
    lines << 'OptiPlanning/OSI mund të përdorë XML në workflow-in e listave të prerjes.'
    lines << ''
    lines << 'E RËNDËSISHME:'
    lines << '- Mos e trajto këtë si PROGRAM XML direkt për start të sharrës pa test në OSI.'
    lines << '- PROGRAM XML i OSI përmban <Program>/<Cut> dhe në prerjen finale kërkon atributin Chk vendor.'
    lines << '- Armendi Cabinet nuk fabrikon Chk të panjohur. Për profil 1:1 të instalimit tënd, importo një XML real të gjeneruar nga SK4/OSI/OptiPlanning.'
    lines << '- Provo fillimisht një job test me material të mbetur dhe verifiko dimensionet, fibrën, kantimin dhe sasinë.'
    File.binwrite(path,lines.join("\r\n").encode('UTF-8'))
  end

  # v5.6.63 — HOMAG CUT RITE / MAGI-CUT PTX PARTS & BOARDS
  # Pattern Exchange ASCII/Unicode CSV. The file carries the required parts,
  # board sizes and material definitions into Cut Rite; Cut Rite then optimises
  # and creates the controller-specific saw output through the installed HOMAG workflow.
  def cutrite_ptx_text(value, max_len=50)
    value.to_s.encode('UTF-8', invalid: :replace, undef: :replace, replace: '').gsub(/[\r\n\t]+/,' ').strip[0,max_len]
  end

  def cutrite_ptx_code(value, fallback='X', max_len=50)
    raw=cutrite_ptx_text(value,max_len*2)
    ascii=begin
      raw.unicode_normalize(:nfkd).encode('ASCII', invalid: :replace, undef: :replace, replace: '')
    rescue
      raw
    end
    code=ascii.upcase.gsub(/\s+/,'_').gsub(/[^A-Z0-9_\-\.]/,'_').gsub(/_+/,'_').gsub(/^_+|_+$/,'')
    code=fallback if code.empty?
    code[0,max_len]
  end

  def cutrite_ptx_num(value, decimals=1)
    v=value.to_f
    raise "PTX dimension jashtë kufirit: #{value}" if v.nan? || v.infinite? || v < 0 || v > 99999.9
    format("%.#{decimals.to_i}f",v)
  end

  def cutrite_ptx_grain(row)
    g=row['grain'].to_s.downcase
    return 2 if g.include?('width') || g.include?('cross') || g.include?('gjer') || g=='2'
    return 1 if g.include?('lock') || g.include?('length') || g.include?('fiber') || g.include?('fibr') || g.include?('grain') || g=='1'
    0
  end

  def cutrite_ptx_line(fields)
    CSV.generate_line(fields, col_sep:',', row_sep:"\r\n", force_quotes:false).sub(/\r?\n\z/,'')
  end

  def write_cutrite_ptx(path, rows, req, profile)
    raise 'PTX: nuk ka pjesë.' if rows.nil? || rows.empty?
    sheet_l=req['sheet_length'].to_f
    sheet_w=req['sheet_width'].to_f
    kerf=req['kerf'].to_f
    trim=req['trim'].to_f
    raise 'PTX: dimensionet e pllakës nuk janë valide.' unless sheet_l > 0 && sheet_w > 0
    raise 'PTX: kerf/trim nuk janë valide.' if kerf < 0 || trim < 0

    groups=rows.group_by { |r| machine_export_group_key(r) }
    mat_ids={}
    material_codes={}
    groups.keys.each_with_index do |key,idx|
      mat_ids[key]=idx+1
      base=[key[0],key[1],format('T%g',key[2].to_f)].reject{|x|x.to_s.empty?}.join('_')
      material_codes[key]=cutrite_ptx_code(base,"MAT#{idx+1}",44)+format('_%02d',idx+1)
    end

    pdata=project_data
    project_name=pdata['name'].to_s.empty? ? 'AJ_CABINET_JOB' : pdata['name'].to_s
    job_name=cutrite_ptx_code(pdata['order_no'] || pdata['order'] || project_name,'AJJOB',50)
    title=cutrite_ptx_text("AJ Cabinet #{EXTENSION_VERSION}",25)
    desc=cutrite_ptx_text(project_name,50)
    customer=cutrite_ptx_text(pdata['client'],100)
    today=Time.now.strftime('%d/%m/%Y')
    lines=[]
    # HEADER VERSION is 1.06 in the documented PTX V1.16 structure; units 0 = millimetres.
    lines << cutrite_ptx_line(['HEADER','1.06',title,0,0,1])
    lines << cutrite_ptx_line(['JOBS',1,job_name,desc,today,today,customer,0,'','',0,'0.0'])

    rows.each_with_index do |r,idx|
      key=machine_export_group_key(r)
      mat_index=mat_ids[key]
      qty=[[r['quantity'].to_i,1].max,99999].min
      code=cutrite_ptx_code(r['code'],format('P%04d',idx+1),50)
      length=r['length'].to_f; width=r['width'].to_f
      raise "PTX: dimension jo valid për #{code}." unless length > 0 && width > 0 && length <= 9999.9 && width <= 9999.9
      grain=cutrite_ptx_grain(r)
      lines << cutrite_ptx_line(['PARTS_REQ',1,idx+1,code,mat_index,cutrite_ptx_num(length),cutrite_ptx_num(width),qty,0,0,grain,qty,0,0,0])
    end

    groups.each_with_index do |(key,list),idx|
      mi=mat_ids[key]
      mcode=material_codes[key]
      grain=list.map{|r|cutrite_ptx_grain(r)}.find{|g|g!=0} || 0
      board_code=cutrite_ptx_code("#{mcode}_#{sheet_l.to_i}X#{sheet_w.to_i}","BOARD#{idx+1}",50)
      lines << cutrite_ptx_line(['BOARDS',1,idx+1,board_code,mi,cutrite_ptx_num(sheet_l),cutrite_ptx_num(sheet_w),99999,0,'0.0',0,'AJ CABINET','',grain,0,'',''])
    end

    groups.each_with_index do |(key,list),idx|
      mi=mat_ids[key]
      mcode=material_codes[key]
      material=key[0].to_s; decor=key[1].to_s; th=key[2].to_f
      mdesc=cutrite_ptx_text([material,decor].reject(&:empty?).join(' - '),50)
      grain=list.map{|r|cutrite_ptx_grain(r)}.find{|g|g!=0} || 0
      # 23 documented MATERIALS fields: job/material IDs, physical material,
      # kerf/trims, optimisation rules, parameter name, grain, picture, density.
      lines << cutrite_ptx_line(['MATERIALS',1,mi,mcode,mdesc,cutrite_ptx_num(th),1,
        cutrite_ptx_num(kerf),cutrite_ptx_num(kerf),cutrite_ptx_num(trim),cutrite_ptx_num(0),
        cutrite_ptx_num(trim),cutrite_ptx_num(0),cutrite_ptx_num(0),cutrite_ptx_num(trim),cutrite_ptx_num(0),
        4,1,1,0,'',grain,'','0.0'])
    end

    File.binwrite(path,(lines.join("\r\n")+"\r\n").encode('UTF-8'))
    rows.length
  end

  def write_cutrite_ptx_readme(path, profile)
    lines=[]
    lines << 'ARMENDI CABINET STUDIO PRO — HOMAG CUT RITE PTX'
    lines << "Plugin version: #{EXTENSION_VERSION}"
    lines << "Profile: #{profile['maker']} / #{profile['family']} / #{profile['models']}"
    lines << ''
    lines << 'IMPORT NË CUT RITE:'
    lines << '1. File → Import parts (boards) → File Parameters.'
    lines << '2. Zgjidh: Parts & Boards - ASCII/Unicode CSV (PTX).'
    lines << '3. Importo fajllin HOMAG_CUTRITE_PARTS_BOARDS.ptx.'
    lines << '4. Verifiko materialet, trashësitë, sasitë dhe grain para Optimize.'
    lines << ''
    lines << 'PTX përmban HEADER, JOBS, PARTS_REQ, BOARDS dhe MATERIALS sipas Pattern Exchange.'
    lines << 'PTX është input për optimizer-in. Programi .SAW/CADmatic gjenerohet nga workflow-i HOMAG i instaluar; ky plugin nuk fabrikon .SAW proprietary.'
    lines << 'CSV mbetet alternativë vetëm kur Cut Rite-i yt ka një import mapping të konfiguruar ose kur përdor MËSO NGA SAMPLE.'
    File.binwrite(path,lines.join("\r\n").encode('UTF-8'))
  end

  def write_machine_converter_file(path, rows, req, profile, converter)
    if converter['template_type'].to_s=='ncr'
      return write_learned_ncr_template(path,rows,req,profile,converter)
    end
    if converter['template_type'].to_s=='xml'
      return write_learned_xml_template(path,rows,req,profile,converter)
    end
    if converter['id'].to_s=='homag_cutrite_ptx' || converter['extension'].to_s.downcase=='.ptx'
      return write_cutrite_ptx(path,rows,req,profile)
    end
    if converter['id'].to_s=='biesse_osi_cutlist_xml' || converter['extension'].to_s.downcase=='.xml'
      return write_biesse_osi_cutlist_xml(path,rows,req,profile)
    end
    delimiter=converter['delimiter'] || 'semicolon'
    if converter['headers'].is_a?(Array) && converter['mapping'].is_a?(Hash)
      headers=converter['headers']
      mapping=converter['mapping']
      constants=converter['constants'].is_a?(Hash) ? converter['constants'] : {}
      table=[headers]
      rows.each do |r|
        table << headers.map do |h|
          key=mapping[h]
          key ? machine_export_value(r,key,req) : constants.fetch(h,'')
        end
      end
    else
      columns=Array(converter['columns'])
      table=[columns.map { |c| c[0] }]
      rows.each { |r| table << columns.map { |c| machine_export_value(r,c[1],req) } }
    end
    write_machine_csv(path,table,delimiter)
    table.length-1
  end

  def generate_machine_converter(req)
    rows=machine_material_rows_for(machine_export_rows,req['machine_id'])
    rows=machine_export_sort_rows(rows,req['sort'] || 'material')
    raise 'Cut List nuk ka panele të vlefshme për konvertim.' if rows.empty?
    profile=machine_profile_by_id(req['machine_id'])
    converter=machine_converter_for(profile)
    if profile['id'].to_s=='holzher_cut85' && converter['package_type'].to_s=='holzher_cut85_3file'
      base=UI.select_directory(title:'HOLZ-HER CUT 85 — zgjidh folderin për fajllat e gjeneruar')
      return {'ok'=>false,'cancelled'=>true,'message'=>'Konvertimi u anulua.'} unless base
      project=sanitized_name(project_data['name'].to_s.empty? ? 'CUT85_JOB' : project_data['name'].to_s)
      dir=File.join(base,"HOLZHER_CUT85_#{project}_#{Time.now.strftime('%Y%m%d_%H%M%S')}")
      generated=write_holzher_cut85_package(dir,rows,req,profile,converter)
      return {'ok'=>true,'message'=>"HOLZ-HER CUT 85: u gjeneruan #{generated.length} fajlla nga Cut List — #{generated.join(', ')}.",'path'=>dir,'machine'=>profile,'converter'=>converter,'exact_mapping'=>true,'status'=>'CUT85 TEMPLATE-NATIVE READY'}
    end
    if machine_template_package_present?(profile['id'])
      base=UI.select_directory(title:"#{profile['maker']} — zgjidh folderin për TEMPLATE PACKAGE")
      return {'ok'=>false,'cancelled'=>true,'message'=>'Konvertimi u anulua.'} unless base
      project=sanitized_name(project_data['name'].to_s.empty? ? 'PROJECT' : project_data['name'].to_s)
      dir=File.join(base,"#{dxf_safe_name(profile['maker'])}_#{dxf_safe_name(profile['family'])}_#{project}_#{Time.now.strftime('%Y%m%d_%H%M%S')}")
      generated=machine_template_write_package(dir,rows,req,profile,converter)
      return {'ok'=>true,'message'=>"#{profile['maker']}: u gjenerua TEMPLATE PACKAGE me #{generated.length} fajlla — #{generated.join(', ')}.",'path'=>dir,'machine'=>profile,'converter'=>converter,'exact_mapping'=>false,'status'=>'UNIVERSAL TEMPLATE PACKAGE READY'}
    end
    ext=converter['extension'].to_s
    ext='.csv' if ext.empty?
    default_name=converter['filename'].to_s
    default_name="#{dxf_safe_name(profile['maker'])}_#{dxf_safe_name(profile['family'])}_CUTLIST#{ext}" if default_name.empty?
    default_name=File.basename(default_name,File.extname(default_name))+ext unless File.extname(default_name).downcase==ext.downcase
    path=UI.savepanel("Ruaj fajllin për #{profile['maker']} — #{profile['models']}",nil,default_name)
    return {'ok'=>false,'cancelled'=>true,'message'=>'Konvertimi u anulua.'} unless path
    path += ext unless File.extname(path).downcase==ext.downcase
    count=write_machine_converter_file(path,rows,req,profile,converter)
    exact=converter['status'].to_s=='learned_exact_mapping' || converter['status'].to_s=='learned_ncr_template'
    status= exact ? 'MAPPING I MËSUAR NGA SAMPLE' : converter['status'].to_s
    {'ok'=>true,'message'=>"U ruajt #{count} rreshta për #{profile['maker']} — #{profile['models']}.",'path'=>path,'machine'=>profile,'converter'=>converter,'exact_mapping'=>exact,'status'=>status}
  end

  def machine_export_number(value, units='mm', decimals=2, decimal_comma=false)
    v=value.to_f
    v/=25.4 if units.to_s=='inch'
    s=format("%.#{decimals.to_i}f",v)
    s.sub!('.',',') if decimal_comma
    s
  end

  def machine_export_sort_rows(rows, mode)
    case mode.to_s
    when 'material' then rows.sort_by { |r| [r['material'].to_s,r['decor'].to_s,r['thickness'].to_f,-r['length'].to_f,-r['width'].to_f] }
    when 'width' then rows.sort_by { |r| [-r['width'].to_f,-r['length'].to_f,r['code'].to_s] }
    when 'length' then rows.sort_by { |r| [-r['length'].to_f,-r['width'].to_f,r['code'].to_s] }
    when 'cabinet' then rows.sort_by { |r| [r['position'].to_i,r['cabinet'].to_s,r['code'].to_s] }
    else rows
    end
  end

  def machine_export_csv_rows(rows, req, profile)
    units=req['units'].to_s=='inch' ? 'inch' : 'mm'
    comma=!!req['decimal_comma']
    include_edges=req['include_edges'] != false
    include_grain=req['include_grain'] != false
    sheet_l=req['sheet_length'].to_f
    sheet_w=req['sheet_width'].to_f
    kerf=req['kerf'].to_f
    trim=req['trim'].to_f
    headers=['POSITION','CABINET','BARCODE_PREFIX','PART_CODE','PART_NAME','MATERIAL','DECOR','LENGTH','WIDTH','THICKNESS','QTY']
    headers += ['GRAIN','ROTATE_ALLOWED'] if include_grain
    headers += ['EDGE_TOP','EDGE_BOTTOM','EDGE_LEFT','EDGE_RIGHT','EDGE_MATERIAL','EDGE_THICKNESS'] if include_edges
    headers += ['SHEET_LENGTH','SHEET_WIDTH','KERF','TRIM','UNITS','MACHINE_PROFILE']
    out=[headers]
    rows.each do |r|
      e=normalize_edge(r['edge']||{})
      grain=r['grain'].to_s
      rotate=grain.downcase.include?('locked') ? 'NO' : 'YES'
      vals=[r['position'],r['cabinet'],panel_barcode_id(r,nil,project_data),r['code'],r['name'],r['material'],r['decor'],machine_export_number(r['length'],units,2,comma),machine_export_number(r['width'],units,2,comma),machine_export_number(r['thickness'],units,2,comma),[r['quantity'].to_i,1].max]
      vals += [grain,rotate] if include_grain
      vals += [e['top'],e['bottom'],e['left'],e['right'],e['material'],machine_export_number(e['thickness_mm'],units,2,comma)] if include_edges
      vals += [machine_export_number(sheet_l,units,2,comma),machine_export_number(sheet_w,units,2,comma),machine_export_number(kerf,units,2,comma),machine_export_number(trim,units,2,comma),units,profile['id']]
      out << vals
    end
    out
  end

  def write_machine_csv(path, table, delimiter)
    sep = delimiter.to_s=='tab' ? "\t" : (delimiter.to_s=='comma' ? ',' : ';')
    CSV.open(path,'wb',col_sep:sep,row_sep:"\r\n",force_quotes:false) { |csv| table.each { |row| csv << row } }
  end

  def machine_export_group_key(r)
    [r['material'].to_s,r['decor'].to_s,r['thickness'].to_f.round(2)]
  end

  def write_machine_dxf_parts(dir, rows, units='mm', explode_qty=true)
    FileUtils.mkdir_p(dir)
    count=0
    scale=units.to_s=='inch' ? (1.0/25.4) : 1.0
    rows.each_with_index do |r,idx|
      qty=explode_qty ? [r['quantity'].to_i,1].max : 1
      qty.times do |copy|
        w=r['length'].to_f*scale; h=r['width'].to_f*scale
        next if w<=0 || h<=0
        label="#{r['code']} #{format('%.2f',w)}x#{format('%.2f',h)} Q#{explode_qty ? 1 : [r['quantity'].to_i,1].max}"
        lines=['0','SECTION','2','HEADER','9','$INSUNITS','70',(units.to_s=='inch' ? '1' : '4'),'0','ENDSEC','0','SECTION','2','ENTITIES','0','LWPOLYLINE','8','PANEL','90','4','70','1','10','0','20','0','10',w.to_s,'20','0','10',w.to_s,'20',h.to_s,'10','0','20',h.to_s,'0','TEXT','8','INFO','10',(w*0.03).to_s,'20',(h*0.03).to_s,'40',([w,h].min*0.025).clamp(2.5,12.0).to_s,'1',label,'0','ENDSEC','0','EOF']
        suffix=explode_qty ? format('_%02d',copy+1) : ''
        name=format('%04d_%s%s.dxf',idx+1,dxf_safe_name(r['code']),suffix)
        File.binwrite(File.join(dir,name),lines.join("\r\n"))
        count+=1
      end
    end
    count
  end

  def write_machine_operator_txt(path, rows, req, profile)
    units=req['units'].to_s=='inch' ? 'inch' : 'mm'
    p=project_data
    lines=[]
    lines << 'ARMENDI CABINET STUDIO PRO — LISTA PËR SHARRË'
    lines << "Version: #{EXTENSION_VERSION}"
    lines << "Projekti: #{p['name']} | Klienti: #{p['client']} | Porosia: #{p['order_no'] || p['order']}"
    lines << "Makina: #{profile['maker']} — #{profile['family']} — #{profile['models']}"
    lines << "Pllaka: #{req['sheet_length']} x #{req['sheet_width']} mm | Kerf: #{req['kerf']} mm | Trim: #{req['trim']} mm"
    lines << '-'*110
    machine_export_sort_rows(rows,'material').group_by { |r| machine_export_group_key(r) }.each do |key,list|
      lines << "\nMATERIAL: #{key[0]} / #{key[1]} / #{key[2]} mm"
      list.each_with_index do |r,i|
        e=normalize_edge(r['edge']||{})
        lines << format('%3d  %-18s  %10s x %-10s  Q=%-3d  %-22s  ABS T:%s B:%s L:%s R:%s',i+1,r['code'].to_s[0,18],machine_export_number(r['length'],units,2,false),machine_export_number(r['width'],units,2,false),[r['quantity'].to_i,1].max,r['name'].to_s[0,22],e['top'],e['bottom'],e['left'],e['right'])
      end
    end
    File.binwrite(path,lines.join("\r\n").encode('UTF-8'))
  end

  def machine_export_print_html(path, rows, req, profile)
    esc=->(v){CGI.escapeHTML(v.to_s)}
    p=project_data
    body=[]
    body << "<h1>LISTA E PRERJES PËR SHARRË</h1><div class='meta'><b>Projekt:</b> #{esc.call(p['name'])} &nbsp; <b>Klient:</b> #{esc.call(p['client'])}<br><b>Makina:</b> #{esc.call(profile['maker'])} — #{esc.call(profile['family'])} — #{esc.call(profile['models'])}<br><b>Format:</b> #{req['sheet_length']} × #{req['sheet_width']} mm &nbsp; <b>Kerf:</b> #{req['kerf']} mm &nbsp; <b>Trim:</b> #{req['trim']} mm</div>"
    machine_export_sort_rows(rows,'material').group_by { |r| machine_export_group_key(r) }.each do |key,list|
      body << "<h2>#{esc.call(key[0])} / #{esc.call(key[1])} / #{key[2]} mm</h2><table><thead><tr><th>#</th><th>Poz</th><th>Kodi</th><th>Pjesa</th><th>Gjat.</th><th>Gjer.</th><th>Trash.</th><th>Qty</th><th>Fibra</th><th>ABS T/B/L/R</th></tr></thead><tbody>"
      list.each_with_index do |r,i|
        e=normalize_edge(r['edge']||{})
        body << "<tr><td>#{i+1}</td><td>#{esc.call(r['position'])}</td><td>#{esc.call(r['code'])}</td><td>#{esc.call(r['name'])}</td><td>#{r['length']}</td><td>#{r['width']}</td><td>#{r['thickness']}</td><td>#{[r['quantity'].to_i,1].max}</td><td>#{esc.call(r['grain'])}</td><td>#{esc.call([e['top'],e['bottom'],e['left'],e['right']].join(' / '))}</td></tr>"
      end
      body << '</tbody></table>'
    end
    css='@page{size:A4 landscape;margin:8mm}body{font-family:Arial,sans-serif;color:#162638}h1{font-size:18pt;color:#15355a;margin:0 0 4mm}h2{font-size:11pt;color:#15355a;margin:5mm 0 2mm}.meta{border:1px solid #aab5c2;background:#f3f6f9;padding:3mm;margin-bottom:4mm;font-size:9pt}table{width:100%;border-collapse:collapse;font-size:8pt;margin-bottom:4mm}th,td{border:1px solid #7f8d9b;padding:1.4mm}th{background:#e5ebf1;text-align:left}'
    html="<!doctype html><html><head><meta charset='utf-8'><title>Lista për Sharrë</title><style>#{css}</style></head><body>#{body.join}<script>window.print()</script></body></html>"
    File.binwrite(path,html.encode('UTF-8'))
  end

  def write_machine_notes(path, profile, req, generated)
    notes=[]
    notes << 'ARMENDI CABINET STUDIO PRO — MACHINE EXPORT'
    notes << "Plugin version: #{EXTENSION_VERSION}"
    notes << "Machine profile: #{profile['maker']} / #{profile['family']} / #{profile['models']}"
    notes << "Compatibility: #{profile['compat']}"
    notes << "Bridge/software: #{profile['bridge']}"
    notes << "Profile note: #{profile['note']}"
    notes << ''
    notes << 'IMPORTANT:'
    notes << '- HOMAG Cut Rite: përdor PTX Parts & Boards V1.16 si default. CSV funksionon vetëm kur instalimi ka mapping të konfiguruar.'
    notes << '- CSV/DXF/TXT/JSON janë neutral/mapping-ready për profilet pa skemë publike ose pa sample real.'
    notes << '- BIESSE XML është CutList/optimizer-input bridge; XML import/XML Link duhet të jetë aktiv në instalimin Biesse.'
    notes << '- Direct BIESSE OSI PROGRAM XML nuk fabrikohet: Program/Cut XML kërkon Chk vendor. HOMAG .SAW, Giben AC/AD, Schelling PRV/HPO dhe controller formats tjera mbeten vendor-generated pa spec/sample ekzakt.'
    notes << '- Always simulate/verify the first job at the saw before production.'
    notes << ''
    notes << "Generated: #{generated.join(', ')}"
    notes << "Options: #{JSON.generate(req)}"
    File.binwrite(path,notes.join("\r\n").encode('UTF-8'))
  end

  def generate_machine_export(req)
    rows=machine_material_rows_for(machine_export_rows,req['machine_id'])
    rows=machine_export_sort_rows(rows,req['sort'])
    raise 'Cut List nuk ka panele të vlefshme për sharrë.' if rows.empty?
    profile=machine_profile_by_id(req['machine_id'])
    formats=Array(req['formats']).map(&:to_s).uniq
    raise 'Zgjidh së paku një format eksporti.' if formats.empty?
    base=UI.select_directory(title:'Zgjidh folderin ku do të ruhet paketa për sharrë')
    return {'ok'=>false,'cancelled'=>true,'message'=>'Eksporti u anulua.'} unless base
    requested_job=req['job_name'].to_s.strip
    project_name=requested_job.empty? ? project_data['name'].to_s : requested_job
    project=sanitized_name(project_name.empty? ? 'PROJECT' : project_name)
    req['job_name']=project_name unless project_name.empty?
    job=File.join(base,"AJ_SAW_#{project}_#{Time.now.strftime('%Y%m%d_%H%M%S')}")
    FileUtils.mkdir_p(job)
    generated=[]
    holzher_package_generated=false
    universal_template_package_generated=false
    if profile['id'].to_s!='holzher_cut85' && machine_template_package_present?(profile['id'])
      converter=machine_converter_for(profile)
      pkg_files=machine_template_write_package(job,rows,req,profile,converter)
      generated.concat(pkg_files)
      universal_template_package_generated=true
      return {'ok'=>true,'message'=>"#{profile['maker']}: u gjeneruan vetëm fajllat e prodhimit sipas template-it dhe Cut List. Template-at nuk u kopjuan.",'folder'=>job,'generated'=>generated,'machine'=>"#{profile['maker']} #{profile['models']}"}
    end
    if profile['id'].to_s=='holzher_cut85'
      converter=machine_converter_for(profile)
      if converter['package_type'].to_s=='holzher_cut85_3file' && converter['package_present'].to_a.any?{|x| %w[hha ncr].include?(x)}
        generated.concat(write_holzher_cut85_package(job,rows,req,profile,converter))
        holzher_package_generated=true
        return {'ok'=>true,'message'=>"HOLZ-HER CUT 85: u gjenerua HHA me STRICT TEMPLATE REPLAY. NCR me A0/K0 gjenerohet vetëm kur Cut List-i është identik me layout-in e template-it; për punë të re optimizimi bëhet në HHOS/CUT85.",'folder'=>job,'generated'=>generated,'machine'=>"#{profile['maker']} #{profile['models']}"}
      else
        raise 'HOLZ-HER CUT 85: ngarko së paku një HHA real ose NCR real si template. Template-i ruhet vetëm intern; në folder dalin vetëm fajllat e gjeneruar nga Cut List.'
      end
    end
    export_sets = if req['split_material']
      rows.group_by { |r| machine_export_group_key(r) }
    else
      {['ALL','','']=>rows}
    end
    if formats.include?('csv')
      export_sets.each_with_index do |(key,list),i|
        suffix=req['split_material'] ? "_#{dxf_safe_name([key[0],key[1],key[2]].join('_'))}" : ''
        path=File.join(job,"CUTLIST#{suffix}.csv")
        write_machine_csv(path,machine_export_csv_rows(list,req,profile),req['delimiter'])
        generated << File.basename(path)
      end
    end
    if formats.include?('ptx')
      if profile['id'].to_s.start_with?('homag_') || profile['id'].to_s=='generic_beam'
        # PTX carries its own material + board records, so keep the complete job in one file.
        path=File.join(job,'HOMAG_CUTRITE_PARTS_BOARDS.ptx')
        write_cutrite_ptx(path,rows,req,profile)
        generated << File.basename(path)
        ptx_info=File.join(job,'README_CUTRITE_PTX.txt')
        write_cutrite_ptx_readme(ptx_info,profile)
        generated << File.basename(ptx_info)
      else
        generated << 'PTX_SKIPPED_PROFILE_NOT_CONFIGURED'
      end
    end
    if formats.include?('ncr') && !holzher_package_generated
      converter=machine_converter_for(profile)
      if converter['template_type'].to_s=='ncr'
        ext='.ncr'
        stem=File.basename(converter['filename'].to_s.empty? ? 'HOLZHER_CUT85_JOB.ncr' : converter['filename'].to_s,File.extname(converter['filename'].to_s))
        path=File.join(job,"#{dxf_safe_name(stem)}.ncr")
        write_learned_ncr_template(path,rows,req,profile,converter)
        generated << File.basename(path)
        info=File.join(job,'README_NCR_TEMPLATE.txt')
        File.binwrite(info,[
          'ARMENDI CABINET STUDIO PRO — NCR TEMPLATE EXPORT',
          "Machine: #{profile['maker']} / #{profile['family']} / #{profile['models']}",
          "Template: #{converter['source_sample']}",
          'The NCR header and I-record syntax are copied from the learned machine sample.',
          'A0/K0 optimizer layout from the sample is not copied because its coordinates and I references belong to the old job.',
          'Import this NCR through the same CUT 85 / optimizer workflow used for the sample and verify the first job.'
        ].join("\r\n").encode('UTF-8'))
        generated << File.basename(info)
      else
        generated << 'NCR_SKIPPED_NO_LEARNED_TEMPLATE'
      end
    end
    if formats.include?('xml')
      if profile['id'].to_s.start_with?('biesse_')
        converter=machine_converter_for(profile)
        learned_xml=converter['template_type'].to_s=='xml'
        export_sets.each_with_index do |(key,list),i|
          suffix=req['split_material'] ? "_#{dxf_safe_name([key[0],key[1],key[2]].join('_'))}" : ''
          if learned_xml
            ext=converter['extension'].to_s; ext='.xml' if ext.empty?
            stem=File.basename(converter['filename'].to_s.empty? ? 'BIESSE_LEARNED_TEMPLATE' : converter['filename'].to_s,File.extname(converter['filename'].to_s))
            path=File.join(job,"#{dxf_safe_name(stem)}#{suffix}#{ext}")
            write_learned_xml_template(path,list,req,profile,converter)
          else
            path=File.join(job,"BIESSE_OSI_CUTLIST#{suffix}.xml")
            write_biesse_osi_cutlist_xml(path,list,req,profile)
          end
          generated << File.basename(path)
        end
        xml_info=File.join(job,'README_BIESSE_OSI_XML.txt')
        write_biesse_xml_readme(xml_info,profile)
        generated << File.basename(xml_info)
      else
        generated << 'XML_SKIPPED_NOT_BIESSE_PROFILE'
      end
    end
    if formats.include?('dxf')
      count=write_machine_dxf_parts(File.join(job,'DXF_PARTS'),rows,req['units'],req['explode_qty'] != false)
      generated << "DXF_PARTS (#{count})"
    end
    if formats.include?('txt')
      path=File.join(job,'SAW_OPERATOR_LIST.txt'); write_machine_operator_txt(path,rows,req,profile); generated << File.basename(path)
    end
    if formats.include?('json')
      path=File.join(job,'MACHINE_JOB.json')
      payload={'format'=>'AJ_MACHINE_JOB_V1','plugin_version'=>EXTENSION_VERSION,'generated_at'=>Time.now.to_s,'machine'=>profile,'options'=>req,'project'=>project_data,'parts'=>rows}
      File.binwrite(path,JSON.pretty_generate(payload).encode('UTF-8')); generated << File.basename(path)
    end
    if formats.include?('print')
      path=File.join(job,'SAW_CUT_LIST_PRINT.html'); machine_export_print_html(path,rows,req,profile); generated << File.basename(path)
      UI.openURL("file:///#{path.tr('\\','/')}") if req['open_print'] != false
    end
    # Board/material manifest always accompanies a machine package.
    board_path=File.join(job,'MATERIALS_BOARDS.csv')
    board_rows=[['MATERIAL','DECOR','THICKNESS','SHEET_LENGTH','SHEET_WIDTH','KERF','TRIM','PIECES','NET_AREA_M2']]
    rows.group_by { |r| machine_export_group_key(r) }.each do |key,list|
      board_rows << [key[0],key[1],key[2],req['sheet_length'],req['sheet_width'],req['kerf'],req['trim'],list.sum{|r|[r['quantity'].to_i,1].max},(list.sum{|r|r['length'].to_f*r['width'].to_f*[r['quantity'].to_i,1].max}/1_000_000.0).round(3)]
    end
    write_machine_csv(board_path,board_rows,req['delimiter']); generated << File.basename(board_path)
    # v5.6.65 — BARCODE MAP: një rresht për çdo pjesë fizike / kopje.
    barcode_path=File.join(job,'BARCODE_MAP.csv')
    barcode_rows=[['BARCODE_ID','BARCODE_PREFIX','POSITION','CABINET','PART_CODE','PART_NAME','COPY','QTY','MATERIAL','DECOR','LENGTH_MM','WIDTH_MM','THICKNESS_MM']]
    rows.each do |r|
      qty=[r['quantity'].to_i,1].max
      1.upto(qty) do |copy|
        barcode_rows << [panel_barcode_id(r,copy,project_data),panel_barcode_id(r,nil,project_data),r['position'],r['cabinet'],r['code'],r['name'],copy,qty,r['material'],r['decor'],r['length'],r['width'],r['thickness']]
      end
    end
    write_machine_csv(barcode_path,barcode_rows,'semicolon'); generated << File.basename(barcode_path)
    notes_path=File.join(job,'README_MACHINE_MAPPING.txt'); write_machine_notes(notes_path,profile,req,generated); generated << File.basename(notes_path)
    {'ok'=>true,'message'=>"Paketa për sharrë u gjenerua: #{generated.length} dalje.",'folder'=>job,'generated'=>generated,'machine'=>"#{profile['maker']} #{profile['models']}"}
  end

  def save_panel(title, default_name, ext, filters)
    path = UI.savepanel(title, nil, default_name)
    return nil unless path
    path += ext unless File.extname(path).downcase == ext.downcase
    path
  end

  def export_cutlist_csv
    data = cut_list_data
    path = save_panel('Ruaj Cut List CSV', 'AJ_Cabinet_Cut_List.csv', '.csv', nil)
    return unless path
    headers = ['Poz','Korpusi','BarkodPrefix','Kodi','Pjesa','Roli','Gjatësia','Gjerësia','Trashësia','Sasia','Materiali','Dekori','MaterialiSketchUp','NgjyraSketchUp','KantSipër','KantPoshtë','KantMajtas','KantDjathtas','MaterialKanti','TrashësiKanti','MetraKant','Fibra','Ndryshuar']
    CSV.open(path, 'wb', write_headers: true, headers: headers) do |csv|
      data['rows'].each do |r|
        e=normalize_edge(r['edge'])
        csv << [r['position'],r['cabinet'],panel_barcode_id(r,nil,project_data),r['code'],r['name'],r['role_sq'] || part_role_sq(r['role']),r['length'],r['width'],r['thickness'],r['quantity'],r['material'],r['decor'],r['sketchup_material'],r['sketchup_color'],e['top'],e['bottom'],e['left'],e['right'],e['material'],e['thickness_mm'],r['edge_m'],r['grain'],r['overridden']]
      end
    end
    UI.messagebox("Cut List u ruajt:
#{path}")
  end

  def export_bom_csv
    data = cut_list_data
    grouped = {}
    data['rows'].each do |r|
      if r['role'] == 'GolaProfile'
        key = ['PROFILE', r['material'], r['decor'], r['sketchup_material'], r['sketchup_color'], r['thickness']]
        grouped[key] ||= {'qty'=>0,'area'=>0.0,'length_m'=>0.0,'edge_m'=>0.0}
        grouped[key]['qty'] += r['quantity'].to_i
        grouped[key]['length_m'] += r['length'].to_f*r['quantity'].to_i/1000.0
      else
        key = ['PANEL', r['material'], r['decor'], r['sketchup_material'], r['sketchup_color'], r['thickness']]
        grouped[key] ||= {'qty'=>0,'area'=>0.0,'length_m'=>0.0,'edge_m'=>0.0}
        grouped[key]['qty'] += r['quantity'].to_i
        grouped[key]['area'] += r['length'].to_f*r['width'].to_f*r['quantity'].to_i/1_000_000.0
        grouped[key]['edge_m'] += r['edge_m'].to_f
      end
    end
    path = save_panel('Ruaj BOM CSV', 'AJ_Cabinet_BOM.csv', '.csv', nil)
    return unless path
    CSV.open(path, 'wb') do |csv|
      csv << ['Tipi','Materiali','Dekori','SketchUp Material','SketchUp Color','Trashësia mm','Pjesë','Sipërfaqe m2','Gjatësi profili m','Kantim m']
      grouped.each { |k,v| csv << [k[0],k[1],k[2],k[3],k[4],k[5],v['qty'],v['area'].round(3),v['length_m'].round(3),v['edge_m'].round(3)] }
    end
    UI.messagebox("BOM u ruajt:
#{path}")
  end

  def export_cnc_json
    rows = cut_list_data['rows'].map do |r|
      qty=[r['quantity'].to_i,1].max
      {'position'=>r['position'],'cabinet'=>r['cabinet'],'barcode_prefix'=>panel_barcode_id(r,nil,project_data),'piece_barcodes'=>(1..qty).map{|copy|panel_barcode_id(r,copy,project_data)},'part_code'=>r['code'],'dimensions_mm'=>[r['length'],r['width'],r['thickness']], 'material'=>r['material'],'decor'=>r['decor'],'sketchup_material'=>r['sketchup_material'],'sketchup_color'=>r['sketchup_color'],'edge'=>r['edge'],'grain'=>r['grain'],'operations'=>r['ops']}
    end
    path = save_panel('Ruaj CNC JSON', 'AJ_Cabinet_CNC.json', '.json', nil)
    return unless path
    File.binwrite(path, JSON.pretty_generate({'format'=>'AJ_CABINET_CNC_V2','generated_at'=>Time.now.to_s,'parts'=>rows}))
    UI.messagebox("CNC JSON u ruajt:\n#{path}")
  end

  def project_export_payload
    {
      'format'=>'AJ_CABINET_SKETCHUP_PROJECT_V5','plugin_version'=>EXTENSION_VERSION,'project'=>project_data,
      'cabinets'=>model_cabinet_instances.map do |inst|
        d=inst.definition; tr=inst.transformation.to_a
        {'code'=>d.get_attribute(DICT,'code',''),'source'=>d.get_attribute(DICT,'source','catalog'),'width'=>d.get_attribute(DICT,'width_mm',0),
         'height'=>d.get_attribute(DICT,'height_mm',0),'depth'=>d.get_attribute(DICT,'depth_mm',0),'material'=>d.get_attribute(DICT,'material',''),
         'decor'=>d.get_attribute(DICT,'decor',''),'system'=>d.get_attribute(DICT,'system',''),'series'=>d.get_attribute(DICT,'series',''),
         'handle_enabled'=>d.get_attribute(DICT,'handle_enabled',false),'handle_model_code'=>d.get_attribute(DICT,'handle_model_code','H03'),
         'handle_finish_code'=>d.get_attribute(DICT,'handle_finish_code','INOX'),'handle_position'=>d.get_attribute(DICT,'handle_position','auto'),'handle_side'=>d.get_attribute(DICT,'handle_side','auto'),
         'handle_offset_mm'=>d.get_attribute(DICT,'handle_offset_mm',45),'handle_top_offset_mm'=>d.get_attribute(DICT,'handle_top_offset_mm',d.get_attribute(DICT,'handle_offset_mm',45)),'handle_side_offset_mm'=>d.get_attribute(DICT,'handle_side_offset_mm',d.get_attribute(DICT,'handle_offset_mm',45)),'handle_custom_length_mm'=>d.get_attribute(DICT,'handle_custom_length_mm',0),'handle_rotation_deg'=>d.get_attribute(DICT,'handle_rotation_deg',0),
         'profile_finish'=>d.get_attribute(DICT,'profile_finish',''),'profile_finish_code'=>d.get_attribute(DICT,'profile_finish_code',''),
         'gola_orientation'=>d.get_attribute(DICT,'gola_orientation',''),'gola_placement'=>d.get_attribute(DICT,'gola_placement',''),
         'gola_profile_system'=>d.get_attribute(DICT,'gola_profile_system',''),'gola_upper_gap_mm'=>d.get_attribute(DICT,'gola_upper_gap_mm',0),
         'gola_central_gap_mm'=>d.get_attribute(DICT,'gola_central_gap_mm',0),'gola_vertical_spacer_mm'=>d.get_attribute(DICT,'gola_vertical_spacer_mm',0),
         'gola_side'=>d.get_attribute(DICT,'gola_side',''),'gola_enabled'=>d.get_attribute(DICT,'gola_enabled',d.get_attribute(DICT,'source','catalog')=='gola'),
         'gola_front_extension_mm'=>d.get_attribute(DICT,'gola_front_extension_mm',d.get_attribute(DICT,'source','catalog')=='gola' ? 15 : 0),
         'gola_vertical_side_recess_enabled'=>d.get_attribute(DICT,'gola_vertical_side_recess_enabled',false),
         'gola_side_front_recess_mm'=>d.get_attribute(DICT,'gola_side_front_recess_mm',18),'gola_vertical_profile_inset_mm'=>d.get_attribute(DICT,'gola_vertical_profile_inset_mm',18),
         'gola_vertical_profile_width_mm'=>d.get_attribute(DICT,'gola_vertical_profile_width_mm',0),'gola_vertical_lateral_inset_mm'=>d.get_attribute(DICT,'gola_vertical_lateral_inset_mm',0),
         'gola_vertical_front_auto_width'=>d.get_attribute(DICT,'gola_vertical_front_auto_width',false),'gola_vertical_front_left_reveal_mm'=>d.get_attribute(DICT,'gola_vertical_front_left_reveal_mm',2),
         'gola_vertical_front_right_reveal_mm'=>d.get_attribute(DICT,'gola_vertical_front_right_reveal_mm',2),'gola_vertical_front_manual_width_mm'=>d.get_attribute(DICT,'gola_vertical_front_manual_width_mm',0),
         'gola_visual_material'=>d.get_attribute(DICT,'gola_visual_material',''),'plinth_visual_material'=>d.get_attribute(DICT,'plinth_visual_material',''),'filler_visual_material'=>d.get_attribute(DICT,'filler_visual_material',''),
         'role_texture_materials_json'=>d.get_attribute(DICT,'role_texture_materials_json','{}'),
         'hardware_config_json'=>d.get_attribute(DICT,'hardware_config_json','{}'),'leg_height_mm'=>d.get_attribute(DICT,'leg_height_mm',0),'leg_count'=>d.get_attribute(DICT,'leg_count',0),
         'plinth_enabled'=>d.get_attribute(DICT,'plinth_enabled',false),'plinth_height_mm'=>d.get_attribute(DICT,'plinth_height_mm',0),'plinth_setback_mm'=>d.get_attribute(DICT,'plinth_setback_mm',60),'plinth_material'=>d.get_attribute(DICT,'plinth_material',INDUSTRIAL_DEFAULTS['plinth_material']),
         'filler_side'=>d.get_attribute(DICT,'filler_side','none'),'filler_thickness_mm'=>d.get_attribute(DICT,'filler_thickness_mm',18),'filler_depth_mm'=>d.get_attribute(DICT,'filler_depth_mm',0),'filler_to_floor'=>d.get_attribute(DICT,'filler_to_floor',false),
         'filler_material'=>d.get_attribute(DICT,'filler_material',''),'filler_decor'=>d.get_attribute(DICT,'filler_decor',''),
         'part_overrides_json'=>d.get_attribute(DICT,'part_overrides_json','{}'),'role_materials_json'=>d.get_attribute(DICT,'role_materials_json','{}'),'transformation'=>tr}
      end,
      'offers'=>offers_data
    }
  end

  def export_project_json
    path = save_panel('Eksporto projektin AJ Cabinet', 'AJ_Cabinet_Project.json', '.json', nil)
    return unless path
    File.binwrite(path, JSON.pretty_generate(project_export_payload))
    UI.messagebox("Projekti u eksportua:\n#{path}")
  end

  def import_project_json
    path = UI.openpanel('Importo projektin AJ Cabinet', nil, 'JSON|*.json||')
    return unless path
    data = JSON.parse(File.binread(path).force_encoding('UTF-8'))
    raise 'Format projekti jo i vlefshëm.' unless data['format'].to_s.start_with?('AJ_CABINET_')
    model = Sketchup.active_model
    model.start_operation('Importo projekt AJ Cabinet', true)
    data['cabinets'].to_a.each do |c|
      payload = load_template(c['code'], c['source'] || 'catalog')
      dims=[c['width'].to_f,c['height'].to_f,c['depth'].to_f]
      defn = c['source']=='gola' ? build_gola_definition(payload,dims,c) : build_parametric_definition(payload,dims,c)
      tr = c['transformation'].is_a?(Array) && c['transformation'].length==16 ? Geom::Transformation.new(c['transformation']) : IDENTITY
      model.active_entities.add_instance(defn,tr)
    end
    model.set_attribute(MODEL_DICT,'project_json',JSON.generate(data['project'])) if data['project']
    model.set_attribute(MODEL_DICT,'offers_json',JSON.generate(data['offers'] || []))
    model.commit_operation
    model.active_view.zoom_extents
    refresh_ui
  rescue => e
    model.abort_operation rescue nil
    UI.messagebox("Importi dështoi: #{e.message}")
  end

  def save_component_skp(pid)
    inst = find_instance(pid)
    raise 'Zgjidh një korpus.' unless inst
    name = sanitized_name(inst.definition.get_attribute(DICT,'name',inst.definition.name))
    path = UI.savepanel('Ruaj komponentin SketchUp', nil, "#{name}.skp")
    return unless path
    path += '.skp' unless File.extname(path).downcase == '.skp'
    ok = inst.definition.respond_to?(:save_copy) ? inst.definition.save_copy(path) : inst.definition.save_as(path)
    raise 'SketchUp nuk e ruajti komponentin.' unless ok
    UI.messagebox("Komponenti .SKP u ruajt:\n#{path}")
  end

  def offer_project_bundle
    data = cut_list_data
    rows = data['rows']
    items = []
    model_cabinets.each do |c|
      items << {'kind'=>'cabinet','code'=>c['code'],'name'=>"#{c['name']} — #{c['width']}×#{c['height']}×#{c['depth']} mm",'qty'=>1,'unit'=>'copë','price'=>0.0}
    end

    material_groups = rows.select { |r| r['nestable'] != false }.group_by { |r| physical_panel_group_key(r) }
    material_groups.each do |_key, list|
      rep=list.first || {}
      area = list.sum { |r| r['length'].to_f * r['width'].to_f * [r['quantity'].to_i,1].max / 1_000_000.0 }
      items << {'kind'=>'material','code'=>'MAT','name'=>"Material #{rep['material']} / #{rep['decor']} • SketchUp #{rep['sketchup_material']} • #{rep['thickness'].to_f.round(2)} mm",'qty'=>area.round(3),'unit'=>'m²','price'=>0.0,'color'=>rep['sketchup_color']}
    end

    data['edge_summary'].to_a.each do |e|
      items << {'kind'=>'edge','code'=>'EDGE','name'=>"Kant #{e['edge']} #{e['material']} #{e['thickness_mm']} mm",'qty'=>e['meters'].to_f,'unit'=>'m','price'=>0.0}
    end

    rows.select { |r| r['role'].to_s == 'GolaProfile' }.group_by { |r| [r['profile_type'].to_s,r['decor'].to_s] }.each do |key,list|
      meters = list.sum { |r| r['length'].to_f * [r['quantity'].to_i,1].max / 1000.0 }
      items << {'kind'=>'gola','code'=>'GOLA','name'=>"Profil GOLA #{key[0]} — #{key[1]}",'qty'=>meters.round(3),'unit'=>'m','price'=>0.0}
    end

    rows.select { |r| r['role'].to_s.start_with?('Hardware') }.group_by { |r| [r['code'].to_s,r['name'].to_s] }.each do |key,list|
      qty = list.sum { |r| [r['quantity'].to_i,1].max }
      items << {'kind'=>'hardware','code'=>key[0],'name'=>key[1],'qty'=>qty,'unit'=>'copë/set','price'=>0.0}
    end

    plinth_rows = rows.select { |r| r['role'].to_s == 'Plinth' }
    unless plinth_rows.empty?
      meters = plinth_rows.sum { |r| r['length'].to_f * [r['quantity'].to_i,1].max / 1000.0 }
      items << {'kind'=>'plinth','code'=>'PLINTH','name'=>'Cokëll / plinth i projektit','qty'=>meters.round(3),'unit'=>'m','price'=>0.0}
    end

    filler_rows = rows.select { |r| r['role'].to_s == 'FillerPanel' }
    unless filler_rows.empty?
      area = filler_rows.sum { |r| r['length'].to_f * r['width'].to_f * [r['quantity'].to_i,1].max / 1_000_000.0 }
      items << {'kind'=>'filler','code'=>'FILLER','name'=>'Panele anësore / veshje','qty'=>area.round(3),'unit'=>'m²','price'=>0.0}
    end

    {'project'=>project_data,'items'=>items,'totals'=>data['totals']}
  end

  def export_nesting_csv(data)
    path = save_panel('Eksporto nesting industrial', 'AJ_Cabinet_Nesting.csv', '.csv', nil)
    return unless path
    rows = data['placements'].to_a
    CSV.open(path,'wb') do |csv|
      csv << ['Project ID','Cabinet / Poz.','Cabinet PID','Grupi','Pllaka','Rendi prerjes','Pjesa','Kopja','X mm','Y mm','Gjatësi mm','Gjerësi mm','Rrotulluar','Rotacion deg','Override manual fibre','Material','Dekor','SketchUp material','Ngjyra','Trashësi','Edge Top','Edge Bottom','Edge Left','Edge Right','Algoritmi','Strategjia','Renditja','Pllaka G mm','Pllaka Gj mm','Burimi stokut','Kerf mm','Trim majtas','Trim djathtas','Trim lart','Trim poshtë','Niveli optimizimit','Objektivi','Drejtimi preferuar']
      rows.each do |r|
        e = normalize_edge(r['edge'] || {})
        csv << [r['project_id']||project_data['id'],r['cabinet'],r['pid'],r['group'],r['sheet'],r['cut_order'],r['label'],r['copy'],r['x'],r['y'],r['w'],r['h'],r['rot'] ? 'PO' : 'JO',r['rotation_deg'] || (r['rot'] ? 90 : 0),r['grain_override'] ? 'PO' : 'JO',r['mat'],r['decor'],r['suMat'],r['color'],r['thickness'],e['top'],e['bottom'],e['left'],e['right'],r['algorithm'],r['strategy'],r['order'],r['sheetW'],r['sheetH'],r['stock_source']||r['stockSource'],r['kerf'],r['trim_left'],r['trim_right'],r['trim_top'],r['trim_bottom'],r['optimization_level'],r['objective'],r['preferred_direction']]
      end
    end
    UI.messagebox("Nesting CSV u ruajt:\n#{path}")
  end

  def export_nesting_dxf(data)
    path = save_panel('Eksporto nesting DXF', 'AJ_Cabinet_Nesting_Layout.dxf', '.dxf', nil)
    return unless path

    rows = data['placements'].to_a
    if rows.empty?
      UI.messagebox('Gjenero Nesting-un para eksportit DXF.')
      return
    end

    # DXF universal 2D: çdo pllakë vendoset horizontalisht me një hapësirë.
    # Është layout për CAD/CAM transfer, jo program makine specifik.
    groups = rows.group_by { |r| [r['group'].to_s, r['sheet'].to_i] }
    gap = 250.0
    cursor_x = 0.0
    entities = []

    add_line = lambda do |x1, y1, x2, y2, layer|
      entities << "0\nLINE\n8\n#{layer}\n10\n#{format('%.3f', x1)}\n20\n#{format('%.3f', y1)}\n30\n0\n11\n#{format('%.3f', x2)}\n21\n#{format('%.3f', y2)}\n31\n0\n"
    end
    add_rect = lambda do |x, y, w, h, layer|
      add_line.call(x, y, x + w, y, layer)
      add_line.call(x + w, y, x + w, y + h, layer)
      add_line.call(x + w, y + h, x, y + h, layer)
      add_line.call(x, y + h, x, y, layer)
    end
    add_text = lambda do |x, y, h, text, layer|
      safe = text.to_s.encode('ASCII', invalid: :replace, undef: :replace, replace: '?').gsub(/[\r\n]/, ' ')
      entities << "0\nTEXT\n8\n#{layer}\n10\n#{format('%.3f', x)}\n20\n#{format('%.3f', y)}\n30\n0\n40\n#{format('%.3f', h)}\n1\n#{safe}\n"
    end

    groups.sort_by { |(key, _)| [key[0], key[1]] }.each do |(group_key, sheet_no), list|
      first = list.first || {}
      sheet_w = (first['sheetW'] || data.dig('settings', 'sheetW') || 2800).to_f
      sheet_h = (first['sheetH'] || data.dig('settings', 'sheetH') || 2070).to_f
      source_raw = first['stock_source'] || first['stockSource']
      source = source_raw.to_s.empty? ? 'STANDARD' : source_raw.to_s

      add_rect.call(cursor_x, 0.0, sheet_w, sheet_h, 'SHEET')
      add_text.call(cursor_x, sheet_h + 35.0, 24.0, "#{group_key} | Pllaka #{sheet_no} | #{sheet_w.round(1)}x#{sheet_h.round(1)} | #{source}", 'INFO')

      list.sort_by { |r| [r['cut_order'].to_i, r['y'].to_f, r['x'].to_f] }.each do |r|
        x = cursor_x + r['x'].to_f
        y = r['y'].to_f
        w = r['w'].to_f
        h = r['h'].to_f
        add_rect.call(x, y, w, h, 'PART')
        label = "#{r['cut_order']} #{r['label']} #{w.round(1)}x#{h.round(1)}"
        add_text.call(x + 8.0, y + [h * 0.45, 18.0].max, [[h * 0.08, 18.0].max, 38.0].min, label, 'INFO')
      end

      cursor_x += sheet_w + gap
    end

    header = "0\nSECTION\n2\nHEADER\n0\nENDSEC\n0\nSECTION\n2\nENTITIES\n"
    footer = "0\nENDSEC\n0\nEOF\n"
    File.binwrite(path, (header + entities.join + footer).encode('UTF-8'))
    UI.messagebox("Nesting DXF u ruajt:\n#{path}\n\nLayer-at: SHEET, PART, INFO. DXF është layout universal 2D.")
  rescue => e
    UI.messagebox("Gabim gjatë eksportit DXF:\n#{e.message}")
  end

  def offers_data
    raw = Sketchup.active_model.get_attribute(MODEL_DICT,'offers_json','[]')
    JSON.parse(raw)
  rescue
    []
  end

  def save_offers(items)
    Sketchup.active_model.set_attribute(MODEL_DICT,'offers_json',JSON.generate(items))
  end

  def save_offer(data)
    items=offers_data
    data['id'] = data['id'].to_s.empty? ? "OFF-#{SecureRandom.hex(5).upcase}" : data['id']
    data['number'] = data['number'].to_s.empty? ? format('OF-%04d', items.length+1) : data['number']
    data['updated_at']=Time.now.strftime('%Y-%m-%d %H:%M')
    idx=items.index{|x|x['id']==data['id']}
    idx ? items[idx]=data : items << data
    save_offers(items)
    refresh_ui
    execute_js('window.AJ.status', "Oferta #{data['number']} u ruajt.")
  end

  def delete_offer(id)
    items=offers_data.reject{|x|x['id']==id}
    save_offers(items); refresh_ui
  end

  def money(v)
    format('%.2f', v.to_f)
  end

  def print_offer(data)
    project=project_data
    rows = data['items'].to_a
    subtotal = rows.sum{|r| r['qty'].to_f*r['price'].to_f}
    discount = subtotal * data['discount'].to_f / 100.0
    base = subtotal-discount+data['transport'].to_f+data['installation'].to_f
    vat=base*data['vat'].to_f/100.0
    total=base+vat
    html = <<~HTML
      <!doctype html><meta charset="utf-8"><title>Oferta #{CGI.escapeHTML(data['number'].to_s)}</title>
      <style>body{font-family:Arial;margin:40px;color:#17243a}h1{color:#173c68}.head{display:flex;justify-content:space-between}.box{border:1px solid #ccd5df;padding:14px;margin:16px 0}table{width:100%;border-collapse:collapse}th{background:#173c68;color:white}th,td{padding:9px;border:1px solid #d6dde6;text-align:left}.tot{width:360px;margin-left:auto}.sig{display:flex;justify-content:space-between;margin-top:60px}.muted{color:#66788d}</style>
      <div class="head"><div><h1>AJ CABINET</h1><div>PRODUCTION SYSTEM</div></div><div><b>OFERTA #{CGI.escapeHTML(data['number'].to_s)}</b><br>#{Time.now.strftime('%d.%m.%Y')}</div></div>
      <div class="box"><b>Klienti:</b> #{CGI.escapeHTML(data['client'].to_s)}<br><b>Projekti:</b> #{CGI.escapeHTML(project['name'].to_s)}<br><b>Shënime:</b> #{CGI.escapeHTML(data['notes'].to_s)}</div>
      <table><thead><tr><th>Poz.</th><th>Përshkrimi</th><th>Njësia</th><th>Sasia</th><th>Çmimi</th><th>Vlera</th></tr></thead><tbody>
      #{rows.each_with_index.map{|r,i| "<tr><td>#{i+1}</td><td>#{CGI.escapeHTML(r['name'].to_s)}</td><td>#{CGI.escapeHTML((r['unit'] || 'copë').to_s)}</td><td>#{r['qty']}</td><td>€ #{money(r['price'])}</td><td>€ #{money(r['qty'].to_f*r['price'].to_f)}</td></tr>"}.join}
      </tbody></table>
      <table class="tot"><tr><td>Nëntotali</td><td>€ #{money(subtotal)}</td></tr><tr><td>Zbritja #{data['discount']}%</td><td>- € #{money(discount)}</td></tr><tr><td>Transporti</td><td>€ #{money(data['transport'])}</td></tr><tr><td>Montimi</td><td>€ #{money(data['installation'])}</td></tr><tr><td>TVSH #{data['vat']}%</td><td>€ #{money(vat)}</td></tr><tr><th>TOTALI</th><th>€ #{money(total)}</th></tr></table>
      <div class="sig"><div>Blerësi: __________________</div><div>Shitësi: __________________</div><div>Vendi i vulës: __________________</div></div>
      <script>window.print()</script>
    HTML
    dir = File.join(Sketchup.temp_dir,'AJ_Cabinet_Reports'); FileUtils.mkdir_p(dir)
    path=File.join(dir,"Oferta_#{sanitized_name(data['number'])}.html")
    File.binwrite(path,html.encode('UTF-8'))
    UI.openURL("file:///#{path.tr('\\','/')}")
  end

  def open_data_folder
    dir = File.join(ENV['LOCALAPPDATA'] || Sketchup.temp_dir,'AJ_Cabinet_Production_System')
    FileUtils.mkdir_p(dir)
    UI.openURL("file:///#{dir.tr('\\','/')}")
  end


  # ---------------------------------------------------------------------------
  # AJ Cabinet v3 — LayOut Production Suite
  # Uses the LayOut Ruby API shipped with SketchUp Pro. All page-space values
  # are inches, as required by the official LayOut API.
  # ---------------------------------------------------------------------------
  def layout_api_available?
    defined?(Layout::Document) && defined?(Layout::SketchUpModel)
  rescue
    false
  end

  def layout_output_root
    File.join(USER_DATA_DIR, 'LayOut_Production_Sets')
  end

  def layout_safe_name(value)
    value.to_s.gsub(/[\\\/:*?\"<>|]+/, '_').gsub(/\s+/, '_')[0,80]
  end

  def layout_text_style(size: 10.0, bold: false, color: Sketchup::Color.new(28,45,66), align: nil)
    st = Layout::Style.new
    st.font_family = 'Arial'
    st.font_size = size.to_f
    st.text_bold = !!bold
    st.text_color = color
    st.text_alignment = align if align
    st
  end

  def layout_add_text(doc, layer, page, text, x, y, w, h, size: 10.0, bold: false, color: Sketchup::Color.new(28,45,66), align: nil)
    entity = Layout::FormattedText.new(text.to_s.empty? ? ' ' : text.to_s, Geom::Bounds2d.new(x.to_f, y.to_f, w.to_f, h.to_f))
    entity.style = layout_text_style(size: size, bold: bold, color: color, align: align)
    doc.add_entity(entity, layer, page)
    entity
  end

  def layout_add_header(doc, layer, page, title, subtitle='')
    navy = Sketchup::Color.new(22,55,91)
    layout_add_text(doc, layer, page, title, 0.45, 0.30, 11.0, 0.45, size: 18, bold: true, color: navy)
    layout_add_text(doc, layer, page, subtitle, 0.45, 0.76, 14.9, 0.35, size: 8.5, color: Sketchup::Color.new(80,96,113)) unless subtitle.to_s.empty?
    layout_add_text(doc, layer, page, "AJ CABINET • #{project_data['id']} • #{Time.now.strftime('%d.%m.%Y %H:%M')}", 11.0, 0.32, 5.0, 0.28, size: 7.5, bold: true, color: navy, align: Layout::Style::ALIGN_RIGHT)
  end

  def layout_add_footer(doc, layer, page, page_no, label='PRODUCTION SET')
    layout_add_text(doc, layer, page, "#{label}  •  Faqe #{page_no}", 0.45, 11.15, 15.6, 0.25, size: 7.0, color: Sketchup::Color.new(95,108,121), align: Layout::Style::ALIGN_RIGHT)
  end

  def layout_add_viewport(doc, layer, page, skp_path, bounds, view, caption)
    vp = Layout::SketchUpModel.new(skp_path, bounds)
    vp.view = view
    vp.render_mode = Layout::SketchUpModel::HYBRID_RENDER
    vp.preserve_scale_on_resize = false if vp.respond_to?(:preserve_scale_on_resize=)
    doc.add_entity(vp, layer, page)
    vp.render if vp.respond_to?(:render_needed?) && vp.render_needed?
    layout_add_text(doc, layer, page, caption, bounds.upper_left.x, bounds.upper_left.y + bounds.height + 0.05, bounds.width, 0.25, size: 8, bold: true, align: Layout::Style::ALIGN_CENTER)
    vp
  end

  def layout_table(doc, layer, page, rows, headers, x, y, w, h, max_rows: 30)
    data = Array(rows).first(max_rows)
    return if headers.empty?
    table = Layout::Table.new(Geom::Bounds2d.new(x, y, w, h), [data.length + 1, 2].max, headers.length)
    headers.each_with_index do |head, c|
      ft = Layout::FormattedText.new(head.to_s, Geom::Point2d.new(0,0), Layout::FormattedText::ANCHOR_TYPE_TOP_LEFT)
      ft.style = layout_text_style(size: 7.0, bold: true, color: Sketchup::Color.new(22,55,91))
      table[0,c].data = ft
    end
    data.each_with_index do |row, r|
      headers.each_with_index do |(_head,key), c|
        value = row.is_a?(Hash) ? row[key].to_s : Array(row)[c].to_s
        ft = Layout::FormattedText.new(value.empty? ? '-' : value, Geom::Point2d.new(0,0), Layout::FormattedText::ANCHOR_TYPE_TOP_LEFT)
        ft.style = layout_text_style(size: 6.5, color: Sketchup::Color.new(35,48,61))
        table[r+1,c].data = ft
      end
    end
    doc.add_entity(table, layer, page)
    table
  end

  def layout_bom_rows
    rows = cut_list_data['rows'].select { |r| r['nestable'] != false }
    grouped = rows.group_by { |r| physical_panel_group_key(r) }
    grouped.map do |_key, items|
      rep=items.first || {}
      {
        'material'=>rep['material'].to_s, 'decor'=>rep['decor'].to_s, 'sketchup'=>rep['sketchup_material'].to_s, 'thickness'=>rep['thickness'].to_f.round(2),
        'pieces'=>items.sum{|r| r['quantity'].to_i},
        'area'=>items.sum{|r| r['length'].to_f*r['width'].to_f*r['quantity'].to_i/1_000_000.0}.round(3)
      }
    end.sort_by{|r| [r['material'],r['decor'],r['thickness']]}
  end

  def layout_hardware_rows
    model_cabinet_instances.flat_map do |inst|
      hardware_rows_for(inst).map do |r|
        {
          'cabinet'=>inst.definition.get_attribute(DICT,'name',inst.definition.name).to_s,
          'type'=>r['type'].to_s,
          'code'=>r['preset_code'].to_s,
          'name'=>r['preset_name'].to_s,
          'qty'=>r['quantity'].to_i
        }
      end
    end
  rescue
    []
  end

  def layout_add_cover_page(doc, layer, page, skp_path, page_no)
    page.name = '01 - Ballina / Izometri' if page.respond_to?(:name=)
    layout_add_header(doc, layer, page, 'AJ CABINET — PRODUCTION SET', "Projekt: #{project_data['name']}  |  Klient: #{project_data['client']}")
    layout_add_viewport(doc, layer, page, skp_path, Geom::Bounds2d.new(0.65, 1.35, 10.4, 8.8), Layout::SketchUpModel::ISO_VIEW, 'Pamje izometrike e projektit')
    totals=cut_list_data['totals']
    info = [
      "ID Projekti: #{project_data['id']}",
      "Emri: #{project_data['name']}",
      "Klienti: #{project_data['client']}",
      "Korpuse: #{totals['cabinets']}",
      "Pjesë: #{totals['pieces']}",
      "Sipërfaqe panelesh: #{totals['area_m2']} m²",
      "ABS/Kant: #{totals['edge_m']} m",
      "GOLA: #{totals['gola_profile_m']} m"
    ].join("\n")
    layout_add_text(doc, layer, page, info, 11.35, 1.55, 4.4, 4.7, size: 11, bold: false)
    layout_add_text(doc, layer, page, 'DESIGN • ENGINEERING • PRODUCTION • CNC • LAYOUT', 11.35, 6.9, 4.4, 1.0, size: 11, bold: true, color: Sketchup::Color.new(15,138,124))
    layout_add_footer(doc, layer, page, page_no)
  end

  def layout_add_views_page(doc, layer, page, skp_path, page_no)
    page.name = '02 - Pamjet teknike' if page.respond_to?(:name=)
    layout_add_header(doc, layer, page, 'PAMJET TEKNIKE', 'Pamje standarde të lidhura me modelin SketchUp')
    layout_add_viewport(doc, layer, page, skp_path, Geom::Bounds2d.new(0.55,1.35,7.3,4.0), Layout::SketchUpModel::FRONT_VIEW, 'Pamja ballore')
    layout_add_viewport(doc, layer, page, skp_path, Geom::Bounds2d.new(8.15,1.35,7.3,4.0), Layout::SketchUpModel::RIGHT_VIEW, 'Pamja anësore')
    layout_add_viewport(doc, layer, page, skp_path, Geom::Bounds2d.new(0.55,6.05,7.3,4.0), Layout::SketchUpModel::TOP_VIEW, 'Pamja nga lart')
    layout_add_viewport(doc, layer, page, skp_path, Geom::Bounds2d.new(8.15,6.05,7.3,4.0), Layout::SketchUpModel::ISO_VIEW, 'Izometri')
    layout_add_footer(doc, layer, page, page_no)
  end

  def layout_add_cutlist_pages(doc, layer, start_page_no)
    rows=cut_list_data['rows']
    chunks=rows.each_slice(28).to_a
    chunks=[[]] if chunks.empty?
    chunks.each_with_index do |chunk,idx|
      page = idx==0 ? doc.pages.add('03 - Lista e prerjeve') : doc.pages.add("Lista e prerjeve #{idx+1}")
      page_no=start_page_no+idx
      layout_add_header(doc,layer,page,'LISTA E PRERJEVE / CUT LIST',"Pjesët reale nga modeli • #{rows.length} rreshta")
      normalized=chunk.map{|r|{
        'pos'=>r['position'],'code'=>r['code'],'name'=>r['name'],'qty'=>r['quantity'],
        'l'=>r['length'].to_f.round(1),'w'=>r['width'].to_f.round(1),'t'=>r['thickness'].to_f.round(1),
        'mat'=>r['material'],'decor'=>r['decor']
      }}
      headers=[['Poz','pos'],['Kodi','code'],['Pjesa','name'],['Sasi','qty'],['Gjat.','l'],['Gjer.','w'],['T','t'],['Material','mat'],['Dekor','decor']]
      layout_table(doc,layer,page,normalized,headers,0.45,1.35,15.6,9.45,max_rows:28)
      layout_add_footer(doc,layer,page,page_no)
    end
    chunks.length
  end

  def layout_add_bom_page(doc, layer, page_no)
    page=doc.pages.add('BOM / Materialet')
    layout_add_header(doc,layer,page,'BOM / MATERIALET','Grupim sipas substratit, dekorit/ngjyrës dhe trashësisë')
    rows=layout_bom_rows
    headers=[['Material','material'],['Dekor','decor'],['SketchUp','sketchup'],['T mm','thickness'],['Copë','pieces'],['m²','area']]
    layout_table(doc,layer,page,rows,headers,0.55,1.4,15.3,8.9,max_rows:35)
    layout_add_footer(doc,layer,page,page_no)
  end

  def layout_add_hardware_page(doc, layer, page_no)
    page=doc.pages.add('Hardware / Mekanizma')
    layout_add_header(doc,layer,page,'HARDWARE / MEKANIZMA','Mentesha, sirtarë, mekanizma dhe pajisje të aplikuara në projekt')
    rows=layout_hardware_rows
    headers=[['Korpusi','cabinet'],['Tipi','type'],['Kodi','code'],['Sistemi','name'],['Sasi','qty']]
    layout_table(doc,layer,page,rows,headers,0.55,1.4,15.3,8.9,max_rows:35)
    layout_add_footer(doc,layer,page,page_no)
  end

  def layout_add_production_page(doc, layer, page_no)
    page=doc.pages.add('Montim / Paketim / CNC')
    layout_add_header(doc,layer,page,'PRODHIM • MONTIM • PAKETIM','Përmbledhje industriale për fabrikë dhe montim')
    totals=cut_list_data['totals']
    edges=cut_list_data['edge_summary']
    body = [
      "KORPUSE: #{totals['cabinets']}",
      "PIESË TOTALE: #{totals['pieces']}",
      "PANEL: #{totals['area_m2']} m²",
      "ABS/KANT: #{totals['edge_m']} m",
      "GOLA LINEAR: #{totals['gola_profile_m']} m",
      '',
      'SEKUENCA E MONTIMIT:',
      '1. Kontrolli i paneleve dhe kantimit',
      '2. Fundi + anësoret + ndarëset',
      '3. Tavani / traversat / shpina',
      '4. Këmbët, coklla dhe panelet anësore',
      '5. Sirtarët, menteshat dhe mekanizmat',
      '6. Frontet, GOLA/dorezat dhe kontrolli final',
      '',
      'KANTIMI:',
      *edges.first(14).map{|e| "#{e['edge']} • #{e['material']} #{e['thickness_mm']} mm = #{e['meters']} m"}
    ].join("\n")
    layout_add_text(doc,layer,page,body,0.7,1.4,7.1,8.8,size:9)
    pack = model_cabinet_instances.each_with_index.map{|inst,i| "PKG-#{project_data['id']}-#{i+1}: #{inst.definition.get_attribute(DICT,'name',inst.definition.name)}"}.join("\n")
    layout_add_text(doc,layer,page,"PAKETIMI SIPAS KORPUSIT\n\n#{pack}",8.4,1.4,7.2,8.8,size:9)
    layout_add_footer(doc,layer,page,page_no)
  end

  LAYOUT_PREF_SECTION = 'AJ_CABINET_LAYOUT'.freeze unless const_defined?(:LAYOUT_PREF_SECTION)

  def layout_page_dimensions(format='A3', orientation='landscape')
    sizes = {
      'A4'=>[8.2677,11.6929], 'A3'=>[11.6929,16.5354],
      'A2'=>[16.5354,23.3858], 'A1'=>[23.3858,33.1102]
    }
    short,long = sizes[format.to_s.upcase] || sizes['A3']
    orientation.to_s.downcase == 'portrait' ? [short,long] : [long,short]
  end

  def prepare_layout_model_copy(model, skp_path)
    FileUtils.mkdir_p(File.dirname(skp_path))
    # SketchUp në disa versione ngre ArgumentError kur save_copy thirret mbi
    # një model që nuk është ruajtur kurrë. Në atë rast ruajmë projektin direkt
    # te kopja e Production Set dhe pastaj LayOut lidhet me atë SKP real.
    if model.path.to_s.empty?
      ok = model.save(skp_path)
      raise 'Modeli i ri nuk mundi të ruhej para krijimit të LayOut.' unless ok && File.file?(skp_path)
      return {'path'=>skp_path,'mode'=>'SAVE_UNSAVED_MODEL'}
    end
    begin
      ok = model.save_copy(skp_path)
      raise 'save_copy ktheu false.' unless ok && File.file?(skp_path)
      return {'path'=>skp_path,'mode'=>'SAVE_COPY'}
    rescue ArgumentError => e
      # Fallback i sigurt: ruaj modelin e punës në path-in e tij aktual dhe kopjo
      # skedarin e ruajtur. Kjo shmang "Model must be saved before copying".
      ok = model.save
      raise "Modeli nuk mundi të ruhej: #{e.message}" unless ok && File.file?(model.path.to_s)
      FileUtils.cp(model.path.to_s, skp_path)
      raise 'Kopja SKP e Production Set nuk u krijua.' unless File.file?(skp_path)
      {'path'=>skp_path,'mode'=>'SAVE_THEN_FILE_COPY'}
    end
  end

  def remember_last_layout_set(layout_path, pdf_path=nil, skp_path=nil)
    Sketchup.active_model.set_attribute(MODEL_DICT,'last_layout_set',layout_path.to_s)
    Sketchup.active_model.set_attribute(MODEL_DICT,'last_layout_pdf',pdf_path.to_s)
    Sketchup.active_model.set_attribute(MODEL_DICT,'last_layout_skp',skp_path.to_s)
    Sketchup.write_default(LAYOUT_PREF_SECTION,'last_layout_set',layout_path.to_s)
    Sketchup.write_default(LAYOUT_PREF_SECTION,'last_layout_pdf',pdf_path.to_s)
    Sketchup.write_default(LAYOUT_PREF_SECTION,'last_layout_skp',skp_path.to_s)
    Sketchup.write_default(LAYOUT_PREF_SECTION,'last_layout_folder',File.dirname(layout_path.to_s)) unless layout_path.to_s.empty?
    true
  rescue
    false
  end

  def find_last_layout_set
    candidates=[]
    candidates << Sketchup.active_model.get_attribute(MODEL_DICT,'last_layout_set','').to_s
    candidates << Sketchup.read_default(LAYOUT_PREF_SECTION,'last_layout_set','').to_s
    candidates.compact.each { |p| return p if !p.empty? && File.file?(p) }
    files=Dir.glob(File.join(layout_output_root,'**','*.layout'))
    files.max_by { |p| File.mtime(p) rescue Time.at(0) }
  rescue
    nil
  end

  def open_layout_output_folder
    p = find_last_layout_set
    dir = p && File.file?(p) ? File.dirname(p) : layout_output_root
    FileUtils.mkdir_p(dir)
    UI.openURL("file:///#{dir.tr('\\','/')}")
  end

  def layout_add_edges_page(doc, layer, page_no)
    page=doc.pages.add('ABS / Kantimi')
    layout_add_header(doc,layer,page,'ABS / KANTIMI','Përmbledhje e kantimit T/B/L/R për prodhim')
    rows=cut_list_data['edge_summary'].map{|e| {'edge'=>e['edge'],'material'=>e['material'],'t'=>e['thickness_mm'],'m'=>e['meters']} }
    headers=[['Tipi','edge'],['Materiali','material'],['Trash. mm','t'],['Metra','m']]
    layout_table(doc,layer,page,rows,headers,0.55,1.4,15.3,8.9,max_rows:38)
    layout_add_footer(doc,layer,page,page_no,'ABS / KANTIMI')
  end

  def layout_add_project_index_page(doc, layer, page_no)
    page=doc.pages.add('Indeksi i korpuseve')
    layout_add_header(doc,layer,page,'INDEKSI I KORPUSEVE','Pozicionet reale të projektit SketchUp')
    rows=model_cabinet_instances.each_with_index.map{|inst,i| d=inst.definition; {'pos'=>i+1,'code'=>d.get_attribute(DICT,'code',''),'name'=>d.get_attribute(DICT,'name',d.name),'w'=>d.get_attribute(DICT,'width_mm',0),'h'=>d.get_attribute(DICT,'height_mm',0),'d'=>d.get_attribute(DICT,'depth_mm',0),'sys'=>d.get_attribute(DICT,'system',''),'series'=>d.get_attribute(DICT,'series','')} }
    headers=[['Poz','pos'],['Kodi','code'],['Korpusi','name'],['Gjer','w'],['Lart','h'],['Thell','d'],['Sistemi','sys'],['Seria','series']]
    layout_table(doc,layer,page,rows,headers,0.45,1.35,15.6,9.45,max_rows:34)
    layout_add_footer(doc,layer,page,page_no,'INDEKSI')
  end

  def generate_layout_production_set(options={})
    unless layout_api_available?
      UI.messagebox('LayOut Ruby API nuk është e disponueshme. Kërkohet SketchUp Pro me LayOut.')
      return
    end
    if model_cabinet_instances.empty?
      UI.messagebox('Projekti nuk ka korpuse AJ Cabinet për dokumentim.')
      return
    end
    FileUtils.mkdir_p(layout_output_root)
    default_dir=Sketchup.read_default(LAYOUT_PREF_SECTION,'last_layout_folder',layout_output_root).to_s
    default_dir=layout_output_root unless File.directory?(default_dir)
    root=UI.select_directory(title:'Zgjidh folderin për AJ Cabinet LayOut Production Set',directory:default_dir)
    return unless root
    FileUtils.mkdir_p(root)
    stamp=Time.now.strftime('%Y%m%d_%H%M%S')
    base="AJ_Production_Set_#{layout_safe_name(project_data['id'])}_#{stamp}"
    skp_path=File.join(root,"#{base}.skp")
    layout_path=File.join(root,"#{base}.layout")
    pdf_path=File.join(root,"#{base}.pdf")
    model=Sketchup.active_model
    copy_info=prepare_layout_model_copy(model,skp_path)

    format=(options['format'] || 'A3').to_s.upcase
    orientation=(options['orientation'] || 'landscape').to_s.downcase
    page_w,page_h=layout_page_dimensions(format,orientation)
    doc=Layout::Document.new
    pi=doc.page_info
    pi.width=page_w
    pi.height=page_h
    pi.left_margin=pi.right_margin=pi.top_margin=pi.bottom_margin=0.35
    pi.output_resolution=Layout::PageInfo::RESOLUTION_HIGH if defined?(Layout::PageInfo::RESOLUTION_HIGH)
    layer=doc.layers.first
    page=doc.pages.first
    page_no=1
    layout_add_cover_page(doc,layer,page,skp_path,page_no); page_no+=1
    views=doc.pages.add('02 - Pamjet teknike')
    layout_add_views_page(doc,layer,views,skp_path,page_no); page_no+=1
    layout_add_project_index_page(doc,layer,page_no); page_no+=1
    used=layout_add_cutlist_pages(doc,layer,page_no); page_no+=used
    layout_add_bom_page(doc,layer,page_no); page_no+=1
    layout_add_edges_page(doc,layer,page_no); page_no+=1
    layout_add_hardware_page(doc,layer,page_no); page_no+=1
    layout_add_production_page(doc,layer,page_no); page_no+=1
    doc.set_attribute('AJ_CABINET','project_id',project_data['id'].to_s) if doc.respond_to?(:set_attribute)
    doc.set_attribute('AJ_CABINET','version',EXTENSION_VERSION) if doc.respond_to?(:set_attribute)
    doc.set_attribute('AJ_CABINET','source_save_mode',copy_info['mode'].to_s) if doc.respond_to?(:set_attribute)
    doc.save(layout_path)
    raise 'LayOut Document.save nuk krijoi skedarin .layout.' unless File.file?(layout_path)
    exported_pdf=nil
    if options.fetch('pdf',true)
      begin
        doc.export(pdf_path)
        exported_pdf=pdf_path if File.file?(pdf_path)
      rescue => e
        puts "AJ Cabinet LayOut PDF export: #{e.class}: #{e.message}"
      end
    end
    remember_last_layout_set(layout_path,exported_pdf,skp_path)
    msg="LayOut Production Set u krijua me sukses.

LAYOUT:
#{layout_path}

SKP i lidhur:
#{skp_path}"
    msg += "

PDF:
#{exported_pdf}" if exported_pdf
    msg += "

Modeli ishte i paruajtur dhe u ruajt automatikisht para gjenerimit." if copy_info['mode']=='SAVE_UNSAVED_MODEL'
    open_now = UI.messagebox(msg+"

Ta hap në LayOut tani?", MB_YESNO)
    unless open_now == IDYES && Sketchup.send_to_layout(layout_path)
      UI.messagebox('Production Set u ruajt. Mund ta hapësh më vonë nga AJ Cabinet → Hap LayOut Production Set të fundit.') if open_now == IDYES
    end
  rescue => e
    UI.messagebox("Gabim gjatë gjenerimit LayOut:
#{e.class}: #{e.message}

Versioni v3.1.1 ruan automatikisht modelet e paruajtura para kopjimit.")
    puts e.backtrace.join("
")
  end

  def open_last_layout_set
    path=find_last_layout_set
    if path.to_s.empty? || !File.file?(path)
      UI.messagebox('Nuk u gjet Production Set. Gjenero një set të ri; v3.1.1 e ruan path-in edhe globalisht, jo vetëm brenda modelit.')
      return
    end
    remember_last_layout_set(path)
    unless Sketchup.send_to_layout(path)
      UI.messagebox("LayOut nuk mundi ta hapë skedarin:
#{path}

Skedari ekziston; provo ta hapësh direkt nga LayOut.")
    end
  end

  def build_menu
    menu=UI.menu('Extensions').add_submenu('AJ Cabinet Production System')
    menu.add_item('Hap sistemin') { show_dialog }
    menu.add_separator
    menu.add_item('Katalogu 3486+') { show_dialog('catalog') }
    menu.add_item('Korpuset / Editor') { show_dialog('builder') }
    menu.add_item('Dizajni 3D') { show_dialog('design') }
    menu.add_item('Materialet') { show_dialog('materials') }
    menu.add_item('Pajisjet industriale') { show_dialog('hardware') }
    menu.add_item('Cut List / BOM') { show_dialog('cutlist') }
    menu.add_item('Nesting') { show_dialog('nesting') }
    menu.add_item('Ofertat') { show_dialog('offers') }
    menu.add_separator
    menu.add_item('LayOut Production Set (.layout + PDF)') { generate_layout_production_set({}) }
    menu.add_item('Hap LayOut Production Set të fundit') { open_last_layout_set }
    menu.add_item('Hap folderin e LayOut Production Sets') { open_layout_output_folder }
    menu.add_item('Raportet / CNC') { show_dialog('reports') }
  end

  def icon_path(base, size = 24)
    File.join(ICON_DIR, "#{base}_#{size}.png")
  end

  def toolbar_command(label, tab, icon_base, tooltip)
    cmd = UI::Command.new(label) { show_dialog(tab) }
    cmd.tooltip = tooltip
    cmd.status_bar_text = tooltip
    small = icon_path(icon_base, 24)
    large = icon_path(icon_base, 32)
    cmd.small_icon = small if File.file?(small)
    cmd.large_icon = large if File.file?(large)
    cmd
  end

  def build_toolbar
    tb = ::AJStudioPro.module_toolbar('AJ Cabinet Production System')
    tb.add_item(toolbar_command('AJ Cabinet', nil, 'aj_main', 'Hap AJ Cabinet Production System'))
    tb.add_separator
    tb.add_item(toolbar_command('Katalogu', 'catalog', 'aj_catalog', 'Katalogu 3,486 + 4,500 GOLA'))
    tb.add_item(toolbar_command('Redakto', 'builder', 'aj_editor', 'Redakto korpusin e zgjedhur'))
    tb.add_item(toolbar_command('Materialet', 'materials', 'aj_materials', 'Materialet dhe dekoret'))
    tb.add_item(toolbar_command('Hardware', 'hardware', 'aj_editor', 'Mentesha, sirtarë dhe mekanizma'))
    tb.add_separator
    tb.add_item(toolbar_command('Cut List / BOM', 'cutlist', 'aj_cutlist', 'Gjenero Cut List / BOM nga modeli'))
    tb.add_item(toolbar_command('Nesting', 'nesting', 'aj_nesting', 'Optimizo pllakat e projektit'))
    tb.add_item(toolbar_command('Ofertat', 'offers', 'aj_offers', 'Oferta profesionale dhe PDF'))
    tb.add_item(toolbar_command('Raportet / CNC', 'reports', 'aj_cutlist', 'Raportet, CNC, etiketa dhe GOLA'))
    cmd_layout = UI::Command.new('LayOut') { generate_layout_production_set({}) }
    cmd_layout.tooltip = 'Gjenero LayOut Production Set + PDF'
    cmd_layout.status_bar_text = 'Krijo dokumentacionin industrial AJ Cabinet në LayOut'
    icon = File.join(ICON_DIR, 'aj_offers_24.png'); cmd_layout.small_icon = icon if File.exist?(icon)
    icon2 = File.join(ICON_DIR, 'aj_offers_32.png'); cmd_layout.large_icon = icon2 if File.exist?(icon2)
    tb.add_item(cmd_layout)
    tb.show
    @toolbar = tb
  end

  unless file_loaded?(__FILE__)
    embedded = const_defined?(:EMBEDDED_MODE) && EMBEDDED_MODE
    unless embedded
      build_menu
      build_toolbar
      install_context_menu
    end
    # Observers are functional infrastructure and stay active in embedded mode.
    install_selection_observer
    @app_observer = AJAppObserver.new
    Sketchup.add_observer(@app_observer)
    file_loaded(__FILE__)
  end
end
