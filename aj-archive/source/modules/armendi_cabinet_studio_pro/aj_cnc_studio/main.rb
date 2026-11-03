# encoding: UTF-8
# AJ CNC MACHINING STUDIO PRO — linked machining editor / barcode resolver / simulator
# Non-destructive: machining is stored as AJ-CNC-IR metadata on the real SketchUp part.

require 'json'
require 'csv'
require 'digest'
require 'securerandom'
require 'fileutils'
require 'time'
require 'base64'

module AJCabinetProductionSystem
  CNC_IR_DICT = 'AJ_CNC_IR'.freeze unless const_defined?(:CNC_IR_DICT)
  CNC_IR_SCHEMA = 'AJ-CNC-IR/1.0'.freeze unless const_defined?(:CNC_IR_SCHEMA)
  CNC_STUDIO_UI_FILE = File.join(__dir__, 'ui', 'index.html').freeze unless const_defined?(:CNC_STUDIO_UI_FILE)

  # AJ CNC Studio build 1.8.1 — Industrial Feature Engine + guaranteed CNC toolbar icon integration.
  CNC_STUDIO_BUILD = '1.8.2'.freeze

  remove_const(:CNC_MACHINE_PROFILES) if const_defined?(:CNC_MACHINE_PROFILES, false)
  CNC_MACHINE_PROFILES = JSON.parse(%q![{"id":"universal_p2p","maker":"UNIVERSAL","family":"P2P / Machining Center","controller":"Custom / CAM bridge","type":"P2P","verification":"draft","bridge":"AJ-CNC-IR","formats":["AJIR","DXF","CSV","ISO_GCODE"],"default_format":"AJIR","faces":["TOP","BOTTOM","LEFT","RIGHT","FRONT","BACK"]},{"id":"universal_nesting","maker":"UNIVERSAL","family":"Nesting Router","controller":"Custom / CAM bridge","type":"Nesting","verification":"draft","bridge":"AJ-CNC-IR","formats":["AJIR","DXF","CSV","ISO_GCODE"],"default_format":"DXF","faces":["TOP","BOTTOM"]},{"id":"biesse","maker":"BIESSE","family":"Rover / Brema / Skipper / Klever / Rover Plast","controller":"bSolid / BiesseWorks","type":"P2P / Nesting / Vertical","verification":"bridge","bridge":"bSolid / BiesseWorks","formats":["AJIR","DXF","CSV","CIX","BPP"],"default_format":"DXF","native_formats":["CIX","BPP"],"faces":["TOP","BOTTOM","LEFT","RIGHT","FRONT","BACK"]},{"id":"homag_weeke","maker":"HOMAG / WEEKE","family":"CENTATEQ / DRILLTEQ / VENTURE / BMG / BHX","controller":"woodWOP","type":"P2P / Nesting / Vertical","verification":"bridge","bridge":"woodWOP","formats":["AJIR","DXF","CSV","MPR","MPRXE"],"default_format":"DXF","native_formats":["MPR","MPRXE"],"faces":["TOP","BOTTOM","LEFT","RIGHT","FRONT","BACK"]},{"id":"scm_morbidelli","maker":"SCM / MORBIDELLI","family":"Morbidelli / Accord / Startech / Nesting","controller":"Maestro / Xilog","type":"P2P / Nesting / Vertical","verification":"bridge","bridge":"Maestro / Xilog","formats":["AJIR","DXF","CSV","SCM_NATIVE","PGM"],"default_format":"DXF","native_formats":["SCM_NATIVE","PGM"],"faces":["TOP","BOTTOM","LEFT","RIGHT","FRONT","BACK"]},{"id":"holzher","maker":"HOLZ-HER","family":"PRO-MASTER / DYNESTIC / EVOLUTION / EPICON","controller":"CAMPUS / NC-HOPS","type":"P2P / Nesting / Vertical / 5-axis","verification":"bridge","bridge":"CAMPUS / NC-HOPS","formats":["AJIR","DXF","CSV","HOP"],"default_format":"DXF","native_formats":["HOP"],"faces":["TOP","BOTTOM","LEFT","RIGHT","FRONT","BACK"]},{"id":"format4_felder","maker":"FORMAT4 / FELDER","family":"profit H / profit H08 / profit H200 / Creator","controller":"F4Integrate / machine CAM","type":"P2P / Nesting","verification":"bridge","bridge":"F4Integrate","formats":["AJIR","DXF","CSV","FORMAT4_NATIVE"],"default_format":"DXF","native_formats":["FORMAT4_NATIVE"],"faces":["TOP","BOTTOM","LEFT","RIGHT","FRONT","BACK"]},{"id":"masterwood","maker":"MASTERWOOD","family":"Project / Winner / MW / nesting","controller":"Masterwork / Master AT","type":"P2P / Nesting / 5-axis","verification":"bridge","bridge":"Masterwork","formats":["AJIR","DXF","CSV","MASTERWOOD_NATIVE"],"default_format":"DXF","native_formats":["MASTERWOOD_NATIVE"],"faces":["TOP","BOTTOM","LEFT","RIGHT","FRONT","BACK"]},{"id":"ima_schelling","maker":"IMA SCHELLING","family":"BIMA / Performance / IMAGIC","controller":"IMA CAM / controller profile","type":"P2P / 5-axis","verification":"bridge","bridge":"IMA CAM","formats":["AJIR","DXF","CSV","IMA_NATIVE"],"default_format":"DXF","native_formats":["IMA_NATIVE"],"faces":["TOP","BOTTOM","LEFT","RIGHT","FRONT","BACK"]},{"id":"aes","maker":"AES","family":"VEGA / RAPTOR / SIRIUS / SUPER NOVA","controller":"AES CAM / controller profile","type":"P2P / Nesting","verification":"bridge","bridge":"AES CAM","formats":["AJIR","DXF","CSV","ISO_GCODE","AES_NATIVE"],"default_format":"DXF","native_formats":["AES_NATIVE"],"faces":["TOP","BOTTOM","LEFT","RIGHT","FRONT","BACK"]},{"id":"kdt","maker":"KDT","family":"KN / KD / CNC drilling & nesting centers","controller":"KDT controller / CAM","type":"P2P / Nesting / Six-sided drilling","verification":"bridge","bridge":"KDT CAM","formats":["AJIR","DXF","CSV","KDT_NATIVE"],"default_format":"DXF","native_formats":["KDT_NATIVE"],"faces":["TOP","BOTTOM","LEFT","RIGHT","FRONT","BACK"]},{"id":"nanxing","maker":"NANXING","family":"NC / NCG / NCB / six-sided drilling / nesting","controller":"Nanxing controller / CAM","type":"P2P / Nesting / Six-sided drilling","verification":"bridge","bridge":"Nanxing CAM","formats":["AJIR","DXF","CSV","ISO_GCODE","NANXING_NATIVE"],"default_format":"DXF","native_formats":["NANXING_NATIVE"],"faces":["TOP","BOTTOM","LEFT","RIGHT","FRONT","BACK"]},{"id":"blue_elephant","maker":"BLUE ELEPHANT","family":"ELECNC nesting / ATC routers","controller":"Syntec / LNC / Weihong / Mach3 variants","type":"Nesting / Router","verification":"bridge","bridge":"Controller post","formats":["AJIR","DXF","CSV","ISO_GCODE","NC","TAP"],"default_format":"ISO_GCODE","faces":["TOP","BOTTOM"]},{"id":"anderson","maker":"ANDERSON","family":"Selexx / Stratos / Exxact / Omnitech","controller":"Anderson / Fanuc variants","type":"P2P / Nesting / 5-axis","verification":"bridge","bridge":"CAM post","formats":["AJIR","DXF","CSV","ISO_GCODE","ANDERSON_NATIVE"],"default_format":"DXF","native_formats":["ANDERSON_NATIVE"],"faces":["TOP","BOTTOM","LEFT","RIGHT","FRONT","BACK"]},{"id":"thermwood","maker":"THERMWOOD","family":"Cut Ready / Model 43 / 45 / 67 / 90","controller":"Thermwood SuperControl","type":"Nesting / 5-axis","verification":"bridge","bridge":"Thermwood post","formats":["AJIR","DXF","CSV","ISO_GCODE","THERMWOOD_NATIVE"],"default_format":"ISO_GCODE","native_formats":["THERMWOOD_NATIVE"],"faces":["TOP","BOTTOM"]},{"id":"multicam","maker":"MULTICAM","family":"3000 / 5000 / Apex / Celero","controller":"MultiCam controller","type":"Nesting / Router","verification":"bridge","bridge":"CAM post","formats":["AJIR","DXF","CSV","ISO_GCODE","NC","TAP"],"default_format":"ISO_GCODE","faces":["TOP","BOTTOM"]},{"id":"biesse_intermac","maker":"INTERMAC / BIESSE","family":"Master / Vertmax","controller":"bSolid / IC","type":"Stone/Glass CNC","verification":"bridge","bridge":"bSolid","formats":["AJIR","DXF","CSV","CIX","BPP"],"default_format":"DXF","native_formats":["CIX","BPP"],"faces":["TOP","BOTTOM"]},{"id":"busellato","maker":"BUSELLATO / CASADEI","family":"Jet / Easy Jet / Speed","controller":"TPA / Genesis / CAM","type":"P2P / Nesting","verification":"bridge","bridge":"Machine CAM","formats":["AJIR","DXF","CSV","BUSSELLATO_NATIVE"],"default_format":"DXF","native_formats":["BUSELLATO_NATIVE"],"faces":["TOP","BOTTOM","LEFT","RIGHT","FRONT","BACK"]},{"id":"routech","maker":"ROUTECH","family":"Chronos / Record / R series","controller":"SCM / Routech controller","type":"P2P / Nesting","verification":"bridge","bridge":"CAM post","formats":["AJIR","DXF","CSV","ROUTECH_NATIVE"],"default_format":"DXF","native_formats":["ROUTECH_NATIVE"],"faces":["TOP","BOTTOM","LEFT","RIGHT","FRONT","BACK"]},{"id":"weeke_legacy","maker":"WEEKE LEGACY","family":"BP / BHC / Venture legacy","controller":"woodWOP legacy","type":"P2P","verification":"bridge","bridge":"woodWOP","formats":["AJIR","DXF","CSV","MPR"],"default_format":"DXF","native_formats":["MPR"],"faces":["TOP","BOTTOM","LEFT","RIGHT","FRONT","BACK"]},{"id":"morbidelli_legacy","maker":"MORBIDELLI LEGACY","family":"Author / Universal / Planet","controller":"Xilog / Xilog Plus","type":"P2P","verification":"bridge","bridge":"Xilog","formats":["AJIR","DXF","CSV","PGM","SCM_NATIVE"],"default_format":"DXF","native_formats":["PGM","SCM_NATIVE"],"faces":["TOP","BOTTOM","LEFT","RIGHT","FRONT","BACK"]},{"id":"vitap","maker":"VITAP","family":"Point / K2 / Eclipse / nesting-drilling","controller":"Vitap CAM / controller","type":"P2P / Vertical / Nesting","verification":"bridge","bridge":"Vitap CAM","formats":["AJIR","DXF","CSV","VITAP_NATIVE"],"default_format":"DXF","native_formats":["VITAP_NATIVE"],"faces":["TOP","BOTTOM","LEFT","RIGHT","FRONT","BACK"]},{"id":"griggio","maker":"GRIGGIO","family":"G series CNC","controller":"Controller / CAM profile","type":"P2P / Router","verification":"bridge","bridge":"CAM post","formats":["AJIR","DXF","CSV","ISO_GCODE"],"default_format":"DXF","faces":["TOP","BOTTOM"]},{"id":"bacci","maker":"BACCI","family":"Master / TWIN / Evolution","controller":"Bacci controller / CAM","type":"5-axis / solid wood","verification":"bridge","bridge":"CAM post","formats":["AJIR","DXF","CSV","BACCI_NATIVE"],"default_format":"DXF","native_formats":["BACCI_NATIVE"],"faces":["TOP","BOTTOM","LEFT","RIGHT","FRONT","BACK"]},{"id":"cms","maker":"CMS","family":"ARES / ANTARES / POSEIDON / Ethos","controller":"CMS / Fanuc variants","type":"3/5-axis router","verification":"bridge","bridge":"CAM post","formats":["AJIR","DXF","CSV","ISO_GCODE","CMS_NATIVE"],"default_format":"ISO_GCODE","native_formats":["CMS_NATIVE"],"faces":["TOP","BOTTOM","LEFT","RIGHT","FRONT","BACK"]},{"id":"breton","maker":"BRETON","family":"Matrix / Eagle / shaping centers","controller":"Siemens / Fanuc variants","type":"5-axis","verification":"bridge","bridge":"CAM post","formats":["AJIR","DXF","CSV","ISO_GCODE","NC"],"default_format":"ISO_GCODE","faces":["TOP","BOTTOM","LEFT","RIGHT","FRONT","BACK"]},{"id":"dms","maker":"DMS CNC","family":"Freedom / 3-axis / 5-axis routers","controller":"Fagor / Siemens / Fanuc variants","type":"Router / 5-axis","verification":"bridge","bridge":"CAM post","formats":["AJIR","DXF","CSV","ISO_GCODE","NC","TAP"],"default_format":"ISO_GCODE","faces":["TOP","BOTTOM"]},{"id":"axyz","maker":"AXYZ","family":"Infinite / Innovator / Trident","controller":"AXYZ A2MC / router control","type":"Router","verification":"bridge","bridge":"CAM post","formats":["AJIR","DXF","CSV","ISO_GCODE","NC"],"default_format":"ISO_GCODE","faces":["TOP","BOTTOM"]},{"id":"shopbot","maker":"SHOPBOT","family":"PRSalpha / Desktop / 5-axis variants","controller":"ShopBot Control","type":"Router","verification":"bridge","bridge":"ShopBot post","formats":["AJIR","DXF","CSV","SBP"],"default_format":"SBP","native_formats":["SBP"],"faces":["TOP","BOTTOM"]},{"id":"laguna","maker":"LAGUNA TOOLS","family":"SmartShop CNC routers","controller":"Syntec / RichAuto / controller variants","type":"Router","verification":"bridge","bridge":"CAM post","formats":["AJIR","DXF","CSV","ISO_GCODE","NC","TAP"],"default_format":"ISO_GCODE","faces":["TOP","BOTTOM"]},{"id":"camaster","maker":"CAMASTER","family":"Stinger / Panther / Cobra","controller":"WinCNC","type":"Router","verification":"bridge","bridge":"WinCNC post","formats":["AJIR","DXF","CSV","ISO_GCODE","TAP"],"default_format":"TAP","faces":["TOP","BOTTOM"]},{"id":"onsrud","maker":"C.R. ONSRUD","family":"Panel Pro / Tech series / 5-axis","controller":"Fanuc / OSAI variants","type":"Router / 5-axis","verification":"bridge","bridge":"CAM post","formats":["AJIR","DXF","CSV","ISO_GCODE","NC"],"default_format":"ISO_GCODE","faces":["TOP","BOTTOM","LEFT","RIGHT","FRONT","BACK"]},{"id":"komo","maker":"KOMO","family":"Mach One / VR / Solution","controller":"Fanuc / Siemens variants","type":"Router","verification":"bridge","bridge":"CAM post","formats":["AJIR","DXF","CSV","ISO_GCODE","NC"],"default_format":"ISO_GCODE","faces":["TOP","BOTTOM"]},{"id":"northwood","maker":"NORTHWOOD","family":"Stone/wood CNC routers","controller":"Fanuc / Siemens variants","type":"Router / 5-axis","verification":"bridge","bridge":"CAM post","formats":["AJIR","DXF","CSV","ISO_GCODE","NC"],"default_format":"ISO_GCODE","faces":["TOP","BOTTOM"]},{"id":"weihong","maker":"WEIHONG / NCSTUDIO OEM","family":"Chinese/Turkish OEM routers","controller":"NcStudio","type":"Router","verification":"bridge","bridge":"Controller post","formats":["AJIR","DXF","CSV","ISO_GCODE","NC","TAP"],"default_format":"ISO_GCODE","faces":["TOP","BOTTOM"]},{"id":"syntec","maker":"SYNTEC OEM","family":"Chinese/Taiwan OEM CNC routers","controller":"Syntec","type":"Router / ATC / 4-5 axis","verification":"bridge","bridge":"Controller post","formats":["AJIR","DXF","CSV","ISO_GCODE","NC","TAP"],"default_format":"ISO_GCODE","faces":["TOP","BOTTOM","LEFT","RIGHT","FRONT","BACK"]},{"id":"fanuc","maker":"FANUC CONTROLLED OEM","family":"Generic OEM CNC","controller":"FANUC","type":"3/4/5-axis","verification":"bridge","bridge":"ISO post","formats":["AJIR","DXF","CSV","ISO_GCODE","NC","TAP"],"default_format":"ISO_GCODE","faces":["TOP","BOTTOM","LEFT","RIGHT","FRONT","BACK"]},{"id":"siemens","maker":"SIEMENS SINUMERIK OEM","family":"Generic OEM CNC","controller":"SINUMERIK","type":"3/4/5-axis","verification":"bridge","bridge":"ISO post","formats":["AJIR","DXF","CSV","ISO_GCODE","MPF","SPF"],"default_format":"ISO_GCODE","faces":["TOP","BOTTOM","LEFT","RIGHT","FRONT","BACK"]},{"id":"osai","maker":"OSAI OEM","family":"Generic OEM CNC","controller":"OSAI","type":"3/4/5-axis","verification":"bridge","bridge":"ISO post","formats":["AJIR","DXF","CSV","ISO_GCODE","NC"],"default_format":"ISO_GCODE","faces":["TOP","BOTTOM","LEFT","RIGHT","FRONT","BACK"]},{"id":"fagor","maker":"FAGOR OEM","family":"Generic OEM CNC","controller":"Fagor CNC","type":"3/4/5-axis","verification":"bridge","bridge":"ISO post","formats":["AJIR","DXF","CSV","ISO_GCODE","PIM"],"default_format":"ISO_GCODE","faces":["TOP","BOTTOM","LEFT","RIGHT","FRONT","BACK"]},{"id":"heidenhain","maker":"HEIDENHAIN OEM","family":"Generic OEM CNC","controller":"TNC","type":"3/4/5-axis","verification":"bridge","bridge":"Heidenhain post","formats":["AJIR","DXF","CSV","H","ISO_GCODE"],"default_format":"H","native_formats":["H"],"faces":["TOP","BOTTOM","LEFT","RIGHT","FRONT","BACK"]},{"id":"linuxcnc","maker":"LINUXCNC","family":"Open controller routers","controller":"LinuxCNC","type":"Router","verification":"configurable","bridge":"RS274/NGC","formats":["AJIR","DXF","CSV","NGC","ISO_GCODE"],"default_format":"NGC","faces":["TOP","BOTTOM"]},{"id":"mach3_4","maker":"MACH3 / MACH4","family":"Open/retrofit routers","controller":"Mach3 / Mach4","type":"Router","verification":"configurable","bridge":"G-code post","formats":["AJIR","DXF","CSV","TAP","NC","ISO_GCODE"],"default_format":"TAP","faces":["TOP","BOTTOM"]},{"id":"grbl","maker":"GRBL / GRBLHAL","family":"Light CNC routers","controller":"GRBL","type":"Router","verification":"configurable","bridge":"G-code post","formats":["AJIR","DXF","CSV","GCODE","NC"],"default_format":"GCODE","faces":["TOP","BOTTOM"]},{"id":"massocnc","maker":"MASSO","family":"Router / retrofit CNC","controller":"MASSO G3","type":"Router","verification":"configurable","bridge":"G-code post","formats":["AJIR","DXF","CSV","NC","TAP","ISO_GCODE"],"default_format":"NC","faces":["TOP","BOTTOM"]},{"id":"custom_cnc","maker":"CUSTOM / OTHER CNC","family":"Çdo makinë tjetër","controller":"Machine Profile + sample/template","type":"Custom","verification":"draft","bridge":"Template Learning Lab","formats":["AJIR","DXF","CSV","ISO_GCODE","CUSTOM_TEMPLATE"],"default_format":"AJIR","native_formats":["CUSTOM_TEMPLATE"],"faces":["TOP","BOTTOM","LEFT","RIGHT","FRONT","BACK"]},{"id":"gannomat","maker":"GANNOMAT","family":"PROTEC / INDEX / CNC drilling & dowel families","controller":"GANNOMAT machine control","type":"P2P / drilling / dowel","verification":"bridge","bridge":"Machine CAM / postprocessor","formats":["AJIR","DXF","CSV","CUSTOM_NATIVE"],"default_format":"DXF","native_formats":["CUSTOM_NATIVE"],"faces":["TOP","BOTTOM","LEFT","RIGHT","FRONT","BACK"]},{"id":"alberti","maker":"ALBERTI","family":"CNC machining centres / drilling-routing","controller":"TPA / machine control variants","type":"P2P / Router","verification":"bridge","bridge":"TPA / CAM post","formats":["AJIR","DXF","CSV","TPA","CUSTOM_NATIVE"],"default_format":"DXF","native_formats":["TPA","CUSTOM_NATIVE"],"faces":["TOP","BOTTOM","LEFT","RIGHT","FRONT","BACK"]},{"id":"cosmec","maker":"COSMEC","family":"Conquest / machining centre families","controller":"Machine control / CAM post","type":"P2P / Router / 5-axis","verification":"bridge","bridge":"CAM post","formats":["AJIR","DXF","CSV","ISO_GCODE","CUSTOM_NATIVE"],"default_format":"DXF","native_formats":["CUSTOM_NATIVE"],"faces":["TOP","BOTTOM","LEFT","RIGHT","FRONT","BACK"]},{"id":"uniteam","maker":"UNITEAM","family":"Working centres / timber & panel CNC","controller":"TPA / controller variants","type":"3/5-axis","verification":"bridge","bridge":"TPA / CAM post","formats":["AJIR","DXF","CSV","TPA","CUSTOM_NATIVE"],"default_format":"DXF","native_formats":["TPA","CUSTOM_NATIVE"],"faces":["TOP","BOTTOM","LEFT","RIGHT","FRONT","BACK"]},{"id":"maaka","maker":"MAKA","family":"PE / HC / custom CNC machining centres","controller":"Siemens / machine-specific control","type":"3/5-axis","verification":"bridge","bridge":"CAM post","formats":["AJIR","DXF","CSV","ISO_GCODE","MPF","CUSTOM_NATIVE"],"default_format":"DXF","native_formats":["CUSTOM_NATIVE"],"faces":["TOP","BOTTOM","LEFT","RIGHT","FRONT","BACK"]},{"id":"reichenbacher","maker":"REICHENBACHER","family":"VISION / ECO / OPUS machining centres","controller":"Siemens / machine-specific control","type":"3/5-axis","verification":"bridge","bridge":"CAM post","formats":["AJIR","DXF","CSV","ISO_GCODE","MPF","CUSTOM_NATIVE"],"default_format":"DXF","native_formats":["CUSTOM_NATIVE"],"faces":["TOP","BOTTOM","LEFT","RIGHT","FRONT","BACK"]},{"id":"essetre","maker":"ESSETRE","family":"Techno / Fusion / woodworking machining centres","controller":"Machine-specific control","type":"3/5-axis","verification":"bridge","bridge":"CAM post","formats":["AJIR","DXF","CSV","ISO_GCODE","CUSTOM_NATIVE"],"default_format":"DXF","native_formats":["CUSTOM_NATIVE"],"faces":["TOP","BOTTOM","LEFT","RIGHT","FRONT","BACK"]},{"id":"shoda","maker":"SHODA","family":"NC router / gantry machining centres","controller":"Fanuc / OEM variants","type":"Router / 5-axis","verification":"bridge","bridge":"ISO post","formats":["AJIR","DXF","CSV","ISO_GCODE","NC","CUSTOM_NATIVE"],"default_format":"ISO_GCODE","native_formats":["CUSTOM_NATIVE"],"faces":["TOP","BOTTOM","LEFT","RIGHT","FRONT","BACK"]},{"id":"heian","maker":"HEIAN","family":"NC router / nesting / special machining","controller":"Fanuc / OEM variants","type":"Router / Nesting","verification":"bridge","bridge":"ISO post","formats":["AJIR","DXF","CSV","ISO_GCODE","NC","CUSTOM_NATIVE"],"default_format":"ISO_GCODE","native_formats":["CUSTOM_NATIVE"],"faces":["TOP","BOTTOM"]},{"id":"hendrick","maker":"HENDRICK","family":"Panel routers / CNC machining systems","controller":"OEM controller / CAM post","type":"Nesting / Router","verification":"bridge","bridge":"CAM post","formats":["AJIR","DXF","CSV","ISO_GCODE","NC","CUSTOM_NATIVE"],"default_format":"DXF","native_formats":["CUSTOM_NATIVE"],"faces":["TOP","BOTTOM"]},{"id":"techno_cnc","maker":"TECHNO CNC","family":"ATC routers / panel routers","controller":"Techno / G-code controller variants","type":"Router / Nesting","verification":"bridge","bridge":"G-code post","formats":["AJIR","DXF","CSV","ISO_GCODE","NC","TAP"],"default_format":"ISO_GCODE","faces":["TOP","BOTTOM"]},{"id":"shopsabre","maker":"SHOP SABRE","family":"PRO / IS / RC CNC routers","controller":"WinCNC / control variants","type":"Router / Nesting","verification":"bridge","bridge":"G-code post","formats":["AJIR","DXF","CSV","ISO_GCODE","NC","TAP"],"default_format":"ISO_GCODE","faces":["TOP","BOTTOM"]},{"id":"newcnc","maker":"NEW CNC","family":"Woodworking routers / ATC / nesting","controller":"Syntec / LNC / OEM variants","type":"Router / Nesting","verification":"bridge","bridge":"Controller post","formats":["AJIR","DXF","CSV","ISO_GCODE","NC","TAP"],"default_format":"ISO_GCODE","faces":["TOP","BOTTOM"]},{"id":"quick_cnc","maker":"QUICK CNC","family":"K-series / ATC / nesting routers","controller":"Syntec / LNC / Weihong variants","type":"Router / Nesting","verification":"bridge","bridge":"Controller post","formats":["AJIR","DXF","CSV","ISO_GCODE","NC","TAP"],"default_format":"ISO_GCODE","faces":["TOP","BOTTOM"]},{"id":"excitech","maker":"EXCITECH","family":"Nesting / drilling / ATC router families","controller":"Syntec / LNC / OEM variants","type":"Nesting / Router / drilling","verification":"bridge","bridge":"Controller post","formats":["AJIR","DXF","CSV","ISO_GCODE","NC","TAP","CUSTOM_NATIVE"],"default_format":"ISO_GCODE","native_formats":["CUSTOM_NATIVE"],"faces":["TOP","BOTTOM","LEFT","RIGHT","FRONT","BACK"]},{"id":"hold","maker":"HOLD CNC","family":"Six-sided drilling / nesting / routers","controller":"OEM / CAM variants","type":"Six-sided drilling / Nesting","verification":"bridge","bridge":"Machine CAM","formats":["AJIR","DXF","CSV","ISO_GCODE","CUSTOM_NATIVE"],"default_format":"DXF","native_formats":["CUSTOM_NATIVE"],"faces":["TOP","BOTTOM","LEFT","RIGHT","FRONT","BACK"]},{"id":"skylark","maker":"SKYLARK / OEM","family":"Six-sided drill / nesting CNC families","controller":"OEM controller / CAM","type":"Six-sided drilling / Nesting","verification":"bridge","bridge":"Machine CAM","formats":["AJIR","DXF","CSV","ISO_GCODE","CUSTOM_NATIVE"],"default_format":"DXF","native_formats":["CUSTOM_NATIVE"],"faces":["TOP","BOTTOM","LEFT","RIGHT","FRONT","BACK"]},{"id":"maggi","maker":"MAGGI TECHNOLOGY","family":"CNC boring / drilling centres","controller":"Machine software / controller","type":"P2P / drilling","verification":"bridge","bridge":"Machine CAM","formats":["AJIR","DXF","CSV","CUSTOM_NATIVE"],"default_format":"DXF","native_formats":["CUSTOM_NATIVE"],"faces":["TOP","BOTTOM","LEFT","RIGHT","FRONT","BACK"]},{"id":"bulleri","maker":"BULLERI","family":"CNC working centres","controller":"Machine control / CAM","type":"P2P / Router","verification":"bridge","bridge":"CAM post","formats":["AJIR","DXF","CSV","ISO_GCODE","CUSTOM_NATIVE"],"default_format":"DXF","native_formats":["CUSTOM_NATIVE"],"faces":["TOP","BOTTOM","LEFT","RIGHT","FRONT","BACK"]},{"id":"pade","maker":"PADE","family":"CNC machining centres for solid wood","controller":"Machine control / CAM","type":"4/5-axis / solid wood","verification":"bridge","bridge":"CAM post","formats":["AJIR","DXF","CSV","ISO_GCODE","CUSTOM_NATIVE"],"default_format":"DXF","native_formats":["CUSTOM_NATIVE"],"faces":["TOP","BOTTOM","LEFT","RIGHT","FRONT","BACK"]},{"id":"hundegger","maker":"HUNDEGGER","family":"K2 / ROBOT-Drive / timber machining","controller":"Hundegger software / machine control","type":"Timber CNC","verification":"bridge","bridge":"Vendor CAM / BTL bridge","formats":["AJIR","DXF","CSV","BTL","CUSTOM_NATIVE"],"default_format":"DXF","native_formats":["BTL","CUSTOM_NATIVE"],"faces":["TOP","BOTTOM","LEFT","RIGHT","FRONT","BACK"]},{"id":"weinmann","maker":"WEINMANN / HOMAG","family":"Wall / timber frame CNC systems","controller":"wupWorks / HOMAG ecosystem","type":"Timber / panel CNC","verification":"bridge","bridge":"HOMAG software bridge","formats":["AJIR","DXF","CSV","BTL","CUSTOM_NATIVE"],"default_format":"DXF","native_formats":["BTL","CUSTOM_NATIVE"],"faces":["TOP","BOTTOM","LEFT","RIGHT","FRONT","BACK"]},{"id":"scm_startech","maker":"SCM","family":"startech cn / drilling-routing families","controller":"Maestro","type":"P2P / drilling","verification":"bridge","bridge":"Maestro CNC / Maestro lab","formats":["AJIR","DXF","CSV","SCM_NATIVE","PGM","PGMX"],"default_format":"DXF","native_formats":["SCM_NATIVE","PGM","PGMX"],"faces":["TOP","BOTTOM","LEFT","RIGHT","FRONT","BACK"]},{"id":"scm_morbidelli_x","maker":"SCM / MORBIDELLI","family":"morbidelli x-series nesting centres","controller":"Maestro","type":"Nesting / drilling / routing","verification":"bridge","bridge":"Maestro CNC / Maestro lab","formats":["AJIR","DXF","CSV","SCM_NATIVE","PGM","PGMX"],"default_format":"DXF","native_formats":["SCM_NATIVE","PGM","PGMX"],"faces":["TOP","BOTTOM"]},{"id":"scm_morbidelli_p","maker":"SCM / MORBIDELLI","family":"morbidelli p-series drilling centres","controller":"Maestro","type":"Six-sided / P2P","verification":"bridge","bridge":"Maestro CNC / Maestro lab","formats":["AJIR","DXF","CSV","SCM_NATIVE","PGM","PGMX"],"default_format":"DXF","native_formats":["SCM_NATIVE","PGM","PGMX"],"faces":["TOP","BOTTOM","LEFT","RIGHT","FRONT","BACK"]},{"id":"homag_centateq_p","maker":"HOMAG","family":"CENTATEQ P-series machining centres","controller":"woodWOP","type":"P2P / 5-axis","verification":"bridge","bridge":"woodWOP","formats":["AJIR","DXF","CSV","MPR","MPRX","MPRXE"],"default_format":"DXF","native_formats":["MPR","MPRX","MPRXE"],"faces":["TOP","BOTTOM","LEFT","RIGHT","FRONT","BACK"]},{"id":"homag_centateq_n","maker":"HOMAG","family":"CENTATEQ N-series nesting centres","controller":"woodWOP","type":"Nesting","verification":"bridge","bridge":"woodWOP","formats":["AJIR","DXF","CSV","MPR","MPRX","MPRXE"],"default_format":"DXF","native_formats":["MPR","MPRX","MPRXE"],"faces":["TOP","BOTTOM"]},{"id":"homag_drillteq_v","maker":"HOMAG","family":"DRILLTEQ V-series vertical drilling","controller":"woodWOP","type":"Vertical / six-sided drilling","verification":"bridge","bridge":"woodWOP","formats":["AJIR","DXF","CSV","MPR","MPRX","MPRXE"],"default_format":"DXF","native_formats":["MPR","MPRX","MPRXE"],"faces":["TOP","BOTTOM","LEFT","RIGHT","FRONT","BACK"]},{"id":"biesse_rover","maker":"BIESSE","family":"ROVER machining centres","controller":"bSolid","type":"P2P / Nesting / 5-axis","verification":"bridge","bridge":"bSolid","formats":["AJIR","DXF","CSV","CIX","BPP"],"default_format":"DXF","native_formats":["CIX","BPP"],"faces":["TOP","BOTTOM","LEFT","RIGHT","FRONT","BACK"]},{"id":"biesse_brema","maker":"BIESSE","family":"BREMA vertical / flexible machining","controller":"bSolid / BiesseWorks","type":"Vertical / P2P","verification":"bridge","bridge":"bSolid","formats":["AJIR","DXF","CSV","CIX","BPP"],"default_format":"DXF","native_formats":["CIX","BPP"],"faces":["TOP","BOTTOM","LEFT","RIGHT","FRONT","BACK"]},{"id":"biesse_skipper","maker":"BIESSE","family":"SKIPPER drilling / routing centres","controller":"bSolid / BiesseWorks","type":"Six-sided drilling / routing","verification":"bridge","bridge":"bSolid","formats":["AJIR","DXF","CSV","CIX","BPP"],"default_format":"DXF","native_formats":["CIX","BPP"],"faces":["TOP","BOTTOM","LEFT","RIGHT","FRONT","BACK"]},{"id":"holzher_dynestic","maker":"HOLZ-HER","family":"DYNESTIC nesting centres","controller":"CAMPUS / NC-HOPS","type":"Nesting","verification":"bridge","bridge":"CAMPUS / NC-HOPS","formats":["AJIR","DXF","CSV","HOP"],"default_format":"DXF","native_formats":["HOP"],"faces":["TOP","BOTTOM"]},{"id":"holzher_promaster","maker":"HOLZ-HER","family":"PRO-MASTER machining centres","controller":"CAMPUS / NC-HOPS","type":"P2P / 3-4 axis","verification":"bridge","bridge":"CAMPUS / NC-HOPS","formats":["AJIR","DXF","CSV","HOP"],"default_format":"DXF","native_formats":["HOP"],"faces":["TOP","BOTTOM","LEFT","RIGHT","FRONT","BACK"]},{"id":"holzher_epicon","maker":"HOLZ-HER","family":"EPICON 5-axis machining centres","controller":"CAMPUS / NC-HOPS","type":"5-axis","verification":"bridge","bridge":"CAMPUS / NC-HOPS","formats":["AJIR","DXF","CSV","HOP"],"default_format":"DXF","native_formats":["HOP"],"faces":["TOP","BOTTOM","LEFT","RIGHT","FRONT","BACK"]},{"id":"holzher_evolution","maker":"HOLZ-HER","family":"EVOLUTION vertical CNC","controller":"CAMPUS / NC-HOPS","type":"Vertical / P2P","verification":"bridge","bridge":"CAMPUS / NC-HOPS","formats":["AJIR","DXF","CSV","HOP"],"default_format":"DXF","native_formats":["HOP"],"faces":["TOP","BOTTOM","LEFT","RIGHT","FRONT","BACK"]},{"id":"felder_profit_h","maker":"FORMAT4 / FELDER","family":"profit H machining centres","controller":"F4Integrate","type":"P2P / Nesting","verification":"bridge","bridge":"F4Integrate","formats":["AJIR","DXF","CSV","TPA","CUSTOM_NATIVE"],"default_format":"DXF","native_formats":["TPA","CUSTOM_NATIVE"],"faces":["TOP","BOTTOM","LEFT","RIGHT","FRONT","BACK"]},{"id":"felder_creator","maker":"FORMAT4 / FELDER","family":"Creator compact CNC families","controller":"F4Integrate","type":"P2P / compact","verification":"bridge","bridge":"F4Integrate","formats":["AJIR","DXF","CSV","TPA","CUSTOM_NATIVE"],"default_format":"DXF","native_formats":["TPA","CUSTOM_NATIVE"],"faces":["TOP","BOTTOM","LEFT","RIGHT","FRONT","BACK"]},{"id":"masterwood_project","maker":"MASTERWOOD","family":"PROJECT machining centre families","controller":"Masterwork / Master AT","type":"P2P / 5-axis","verification":"bridge","bridge":"Masterwork","formats":["AJIR","DXF","CSV","CUSTOM_NATIVE"],"default_format":"DXF","native_formats":["CUSTOM_NATIVE"],"faces":["TOP","BOTTOM","LEFT","RIGHT","FRONT","BACK"]},{"id":"ima_bima","maker":"IMA SCHELLING","family":"BIMA machining centres","controller":"IMA software / controller","type":"P2P / 5-axis","verification":"bridge","bridge":"IMA CAM","formats":["AJIR","DXF","CSV","CUSTOM_NATIVE"],"default_format":"DXF","native_formats":["CUSTOM_NATIVE"],"faces":["TOP","BOTTOM","LEFT","RIGHT","FRONT","BACK"]},{"id":"aes_raptor","maker":"AES","family":"RAPTOR CNC machining centres","controller":"AES software / control","type":"P2P / Nesting","verification":"bridge","bridge":"AES CAM","formats":["AJIR","DXF","CSV","ISO_GCODE","CUSTOM_NATIVE"],"default_format":"DXF","native_formats":["CUSTOM_NATIVE"],"faces":["TOP","BOTTOM","LEFT","RIGHT","FRONT","BACK"]},{"id":"aes_vega","maker":"AES","family":"VEGA CNC machining centres","controller":"AES software / control","type":"P2P / Nesting","verification":"bridge","bridge":"AES CAM","formats":["AJIR","DXF","CSV","ISO_GCODE","CUSTOM_NATIVE"],"default_format":"DXF","native_formats":["CUSTOM_NATIVE"],"faces":["TOP","BOTTOM","LEFT","RIGHT","FRONT","BACK"]},{"id":"kdt_sixside","maker":"KDT","family":"Six-sided drilling centres","controller":"KDT controller / CAM","type":"Six-sided drilling","verification":"bridge","bridge":"KDT CAM","formats":["AJIR","DXF","CSV","CUSTOM_NATIVE"],"default_format":"DXF","native_formats":["CUSTOM_NATIVE"],"faces":["TOP","BOTTOM","LEFT","RIGHT","FRONT","BACK"]},{"id":"nanxing_sixside","maker":"NANXING","family":"Six-sided drilling centres","controller":"Nanxing controller / CAM","type":"Six-sided drilling","verification":"bridge","bridge":"Nanxing CAM","formats":["AJIR","DXF","CSV","CUSTOM_NATIVE"],"default_format":"DXF","native_formats":["CUSTOM_NATIVE"],"faces":["TOP","BOTTOM","LEFT","RIGHT","FRONT","BACK"]},{"id":"vitap_point","maker":"VITAP","family":"POINT CNC drilling-routing families","controller":"Vitap software / control","type":"P2P / drilling / routing","verification":"bridge","bridge":"Vitap CAM","formats":["AJIR","DXF","CSV","CUSTOM_NATIVE"],"default_format":"DXF","native_formats":["CUSTOM_NATIVE"],"faces":["TOP","BOTTOM","LEFT","RIGHT","FRONT","BACK"]},{"id":"busellato_genesis","maker":"BUSELLATO","family":"Genesis / Jet machining centres","controller":"Genesis / TPA variants","type":"P2P / Nesting","verification":"bridge","bridge":"Genesis / TPA","formats":["AJIR","DXF","CSV","TPA","CUSTOM_NATIVE"],"default_format":"DXF","native_formats":["TPA","CUSTOM_NATIVE"],"faces":["TOP","BOTTOM","LEFT","RIGHT","FRONT","BACK"]},{"id":"tpa_generic","maker":"TPA-CONTROLLED OEM","family":"Woodworking CNC using TPA ecosystem","controller":"TPA","type":"P2P / Router / 5-axis","verification":"bridge","bridge":"TPA post","formats":["AJIR","DXF","CSV","TPA","CUSTOM_NATIVE"],"default_format":"DXF","native_formats":["TPA","CUSTOM_NATIVE"],"faces":["TOP","BOTTOM","LEFT","RIGHT","FRONT","BACK"]},{"id":"lnc_oem","maker":"LNC OEM","family":"Router / nesting OEM machines","controller":"LNC","type":"Router / ATC","verification":"bridge","bridge":"G-code post","formats":["AJIR","DXF","CSV","ISO_GCODE","NC","TAP"],"default_format":"ISO_GCODE","faces":["TOP","BOTTOM"]},{"id":"richauto_oem","maker":"RICHAUTO OEM","family":"Router / ATC OEM machines","controller":"RichAuto DSP","type":"Router","verification":"bridge","bridge":"G-code post","formats":["AJIR","DXF","CSV","NC","TAP","ISO_GCODE"],"default_format":"NC","faces":["TOP","BOTTOM"]},{"id":"mitsubishi_oem","maker":"MITSUBISHI CNC OEM","family":"OEM 3/4/5-axis machines","controller":"Mitsubishi CNC","type":"3/4/5-axis","verification":"bridge","bridge":"ISO post","formats":["AJIR","DXF","CSV","ISO_GCODE","NC","CUSTOM_NATIVE"],"default_format":"ISO_GCODE","native_formats":["CUSTOM_NATIVE"],"faces":["TOP","BOTTOM","LEFT","RIGHT","FRONT","BACK"]},{"id":"beckhoff_oem","maker":"BECKHOFF OEM","family":"OEM woodworking CNC / PC-based control","controller":"Beckhoff TwinCAT CNC variants","type":"3/4/5-axis / custom","verification":"bridge","bridge":"Machine post","formats":["AJIR","DXF","CSV","ISO_GCODE","CUSTOM_NATIVE"],"default_format":"DXF","native_formats":["CUSTOM_NATIVE"],"faces":["TOP","BOTTOM","LEFT","RIGHT","FRONT","BACK"]}]!).map do |p|
    p.merge('ops'=>JSON.parse(%q!["DRILL","DRILL_PATTERN","SHELF_LINE","SYSTEM32","HORIZONTAL_DRILL","THROUGH_DRILL","COUNTERSINK","COUNTERBORE","MINIFIX_CAM","MINIFIX_DOWEL","DOWEL","CONFIRMAT","RAFIX","CABINEO","CLAMEX","HINGE_CUP","HINGE_PLATE","DRAWER_RUNNER","HANDLE_DRILL","GROOVE","BACK_GROOVE","LED_SLOT","GOLA_NOTCH","GOLA_SIDE_RECESS","GOLA_END_RELIEF","DADO","RABBET","SLOT","SAW_GROOVE","POCKET","CUTOUT","MORTISE","CONTOUR","INNER_CONTOUR","ARC_ROUTE","ENGRAVE","V_GROOVE","CHAMFER","BEVEL"]!))
  end.freeze

  remove_const(:CNC_CAM_PROGRAMS) if const_defined?(:CNC_CAM_PROGRAMS, false)
  CNC_CAM_PROGRAMS = JSON.parse(%q![{"id":"truncad","name":"TrunCAD","vendor":"TrunCAD GmbH","category":"CAD/CAM furniture + CNC export","safe_bridge":"DXF","imports":["Project/CAD workflow","2D/3D CAD"],"outputs":["Individual CNC postprocessor","DXF","STL"],"native_candidates":["Machine-specific via commissioned postprocessor"],"machines":["HOMAG","Biesse","Holz-Her","SCM","Felder / Format4","Masterwood","Gannomat","Morbidelli","Vectric/vCarve","ALPHACAM"],"status":"POSTPROCESSOR_REQUIRED","note":"CNC export is commissioned per target machine; there is no single universal TrunCAD CNC extension."},{"id":"bsolid","name":"bSolid","vendor":"Biesse","category":"3D CAD/CAM + simulation","safe_bridge":"DXF","imports":["CAD/CAM geometry","machine-specific workflows"],"outputs":["Biesse native via bSolid"],"native_candidates":["CIX","BPP"],"machines":["Biesse Rover","Brema","Skipper","Klever"],"status":"SAMPLE_REQUIRED","note":"Use CIX/BPP only after verifying the target machine/controller sample."},{"id":"woodwop","name":"woodWOP","vendor":"HOMAG","category":"CNC programming","safe_bridge":"DXF","imports":["DXF 2D","3D CAD via plugins"],"outputs":["MPR","MPRX","MPRXE"],"native_candidates":["MPR","MPRX","MPRXE"],"machines":["HOMAG","WEEKE","CENTATEQ","DRILLTEQ","BHX"],"status":"SAMPLE_REQUIRED","note":"MPRXE is documented by HOMAG as an exchange format; verify version/controller before native generation."},{"id":"maestro_cnc","name":"Maestro CNC","vendor":"SCM","category":"SCM CNC programming ecosystem","safe_bridge":"DXF","imports":["DXF","SCM geometry/program data"],"outputs":["SCM machine programs"],"native_candidates":["PGM","PGMX","SCM_NATIVE"],"machines":["SCM","Morbidelli","Routech"],"status":"SAMPLE_REQUIRED","note":"Native program extension varies by SCM generation and machine configuration."},{"id":"maestro_lab","name":"Maestro lab","vendor":"SCM","category":"CAD/CAM for SCM machining centres","safe_bridge":"DXF","imports":["DXF"],"outputs":["Machine programs generated from DXF / Maestro project"],"native_candidates":["PGM","PGMX","SCM_NATIVE"],"machines":["SCM CNC machining centres"],"status":"DXF_BRIDGE_VERIFIED","note":"SCM documents advanced DXF import and wizards that generate machine programs from DXF."},{"id":"campus","name":"CAMPUS","vendor":"HOLZ-HER","category":"Machine control / CAD-CAM suite","safe_bridge":"DXF","imports":["CAD/CAM input formats","DXF workflows"],"outputs":["HOLZ-HER machine programs"],"native_candidates":["HOP"],"machines":["HOLZ-HER PRO-MASTER","DYNESTIC","EVOLUTION","EPICON"],"status":"SAMPLE_REQUIRED","note":"CAMPUS integrates NC-HOPS; exact native program depends on installation."},{"id":"nchops","name":"NC-HOPS","vendor":"directNC / HOLZ-HER ecosystem","category":"Wood CNC CAM / machine programming","safe_bridge":"DXF","imports":["DXF / CAD geometry"],"outputs":["HOP"],"native_candidates":["HOP"],"machines":["HOLZ-HER and other NC-HOPS integrations"],"status":"SAMPLE_REQUIRED","note":"HOP is a known NC-HOPS machine-program path; verify postprocessor and machine."},{"id":"alphacam","name":"ALPHACAM","vendor":"Hexagon","category":"General CAM for wood/router","safe_bridge":"DXF","imports":["CAD geometry / solids"],"outputs":["Machine-specific NC/G-code via postprocessor"],"native_candidates":["NC","GCODE","machine-specific"],"machines":["Routers","P2P","3/4/5-axis controls"],"status":"POSTPROCESSOR_REQUIRED","note":"ALPHACAM relies on optimized postprocessors for the target machine controller."},{"id":"cabinet_vision","name":"CABINET VISION","vendor":"Hexagon","category":"Cabinet design-to-manufacture / S2M","safe_bridge":"DXF","imports":["Layered DXF into xMachining"],"outputs":["Machine-ready G-code via S2M","ARD via x2AC to ALPHACAM"],"native_candidates":["machine-specific G-code","ARD"],"machines":["Flat table routers","P2P","drill/dowel and specialized CNC"],"status":"POSTPROCESSOR_REQUIRED","note":"S2M generates machine-ready code; xMachining supports custom-layered DXF import."},{"id":"swood_cam","name":"SWOOD CAM","vendor":"EFICAD","category":"Woodworking CAM integrated with SOLIDWORKS","safe_bridge":"DXF","imports":["3D project geometry","STEP / X_T workflows"],"outputs":["MPR","CIX","HOP","PGMX","ISO and machine-specific post outputs"],"native_candidates":["MPR","CIX","HOP","PGMX","ISO_GCODE"],"machines":["HOMAG","Biesse","SCM","Felder","HOLZ-HER","many others"],"status":"POSTPROCESSOR_REQUIRED","note":"SWOOD publishes postprocessor coverage across major woodworking CNC brands."},{"id":"woodlab_cam","name":"woodLAB CAM","vendor":"Quality Industriale","category":"Automatic CAM for woodworking CNC","safe_bridge":"DXF","imports":["woodLAB CAD / IronCAD geometry"],"outputs":["BiesseWorks","CIX/bSolid","WoodWOP","Xilog","Maestro","TPA","Genesis","ISO and others"],"native_candidates":["CIX","MPR","TPA","XILOG","GENESIS","ISO_GCODE"],"machines":["Alberti","Biesse","Busellato","HOLZ-HER","HOMAG/WEEKE","Masterwood","Morbidelli","SCM","Uniteam","MultiCam and others"],"status":"POSTPROCESSOR_REQUIRED","note":"woodLAB publishes a broad list of configured postprocessors; each machine is commissioned."},{"id":"vectric_aspire","name":"Vectric Aspire","vendor":"Vectric","category":"2D/2.5D/3D CAM","safe_bridge":"DXF","imports":["DXF","DWG","EPS","AI","PDF","SKP","SVG","3D models"],"outputs":["Machine-specific G-code / HPGL via postprocessor"],"native_candidates":["GCODE","NC","TAP","post-specific"],"machines":["Routers / CNC controls supported by Vectric posts"],"status":"POSTPROCESSOR_REQUIRED","note":"Vectric posts translate toolpaths to the required machine-controller format."},{"id":"vectric_vcarve_pro","name":"Vectric VCarve Pro","vendor":"Vectric","category":"2D/2.5D CAM","safe_bridge":"DXF","imports":["DXF","DWG","EPS","AI","PDF","SKP","SVG"],"outputs":["Machine-specific G-code / HPGL via postprocessor"],"native_candidates":["GCODE","NC","TAP","post-specific"],"machines":["Routers / CNC controls supported by Vectric posts"],"status":"POSTPROCESSOR_REQUIRED","note":"Use a matched Vectric postprocessor for the exact controller."},{"id":"vectric_vcarve_desktop","name":"Vectric VCarve Desktop","vendor":"Vectric","category":"2D/2.5D CAM","safe_bridge":"DXF","imports":["DXF","DWG","EPS","AI","PDF","SKP","SVG"],"outputs":["Machine-specific G-code / HPGL via postprocessor"],"native_candidates":["GCODE","NC","TAP","post-specific"],"machines":["Desktop / router CNC controls supported by Vectric posts"],"status":"POSTPROCESSOR_REQUIRED","note":"Controller output is determined by the selected Vectric postprocessor."},{"id":"vectric_cut2d_pro","name":"Vectric Cut2D Pro","vendor":"Vectric","category":"2D CAM","safe_bridge":"DXF","imports":["DXF","DWG","EPS","AI","PDF","SKP","SVG"],"outputs":["Machine-specific G-code / HPGL via postprocessor"],"native_candidates":["GCODE","NC","TAP","post-specific"],"machines":["2D routers / CNC controls supported by Vectric posts"],"status":"POSTPROCESSOR_REQUIRED","note":"Post-Processor Manager supports machine/controller-specific outputs."},{"id":"vectric_cut2d_desktop","name":"Vectric Cut2D Desktop","vendor":"Vectric","category":"2D CAM","safe_bridge":"DXF","imports":["DXF","DWG","EPS","AI","PDF","SKP","SVG"],"outputs":["Machine-specific G-code / HPGL via postprocessor"],"native_candidates":["GCODE","NC","TAP","post-specific"],"machines":["Desktop / 2D routers supported by Vectric posts"],"status":"POSTPROCESSOR_REQUIRED","note":"Use the exact machine postprocessor; no universal G-code dialect is assumed."}]!).freeze

  remove_const(:CNC_CAM_BRIDGES) if const_defined?(:CNC_CAM_BRIDGES, false)
  CNC_CAM_BRIDGES = (CNC_CAM_PROGRAMS.map { |x| x['name'] } + ['Custom CAM / Controller']).freeze

  remove_const(:CNC_TOOL_LIBRARY) if const_defined?(:CNC_TOOL_LIBRARY, false)
  CNC_TOOL_LIBRARY = JSON.parse(%q![{"id":"DRILL_3","name":"Burgji Ø3","kind":"DRILL","diameter_mm":3.0,"orientation":"AXIAL"},{"id":"DRILL_4","name":"Burgji Ø4","kind":"DRILL","diameter_mm":4.0,"orientation":"AXIAL"},{"id":"DRILL_5","name":"Burgji Ø5","kind":"DRILL","diameter_mm":5.0,"orientation":"AXIAL"},{"id":"DRILL_6","name":"Burgji Ø6","kind":"DRILL","diameter_mm":6.0,"orientation":"AXIAL"},{"id":"DRILL_8","name":"Burgji Ø8","kind":"DRILL","diameter_mm":8.0,"orientation":"AXIAL"},{"id":"DRILL_10","name":"Burgji Ø10","kind":"DRILL","diameter_mm":10.0,"orientation":"AXIAL"},{"id":"DRILL_12","name":"Burgji Ø12","kind":"DRILL","diameter_mm":12.0,"orientation":"AXIAL"},{"id":"DRILL_15","name":"Burgji Ø15","kind":"DRILL","diameter_mm":15.0,"orientation":"AXIAL"},{"id":"DRILL_20","name":"Burgji Ø20","kind":"DRILL","diameter_mm":20.0,"orientation":"AXIAL"},{"id":"DRILL_26","name":"Burgji Ø26","kind":"DRILL","diameter_mm":26.0,"orientation":"AXIAL"},{"id":"DRILL_35","name":"Burgji Ø35","kind":"DRILL","diameter_mm":35.0,"orientation":"AXIAL"},{"id":"HINGE_35","name":"Burgji / Forstner bagllame Ø35","kind":"HINGE_BIT","diameter_mm":35.0,"orientation":"AXIAL"},{"id":"COUNTERSINK_90","name":"Countersink 90°","kind":"COUNTERSINK","diameter_mm":12.0,"orientation":"AXIAL"},{"id":"COUNTERBORE_15","name":"Counterbore Ø15","kind":"COUNTERBORE","diameter_mm":15.0,"orientation":"AXIAL"},{"id":"ENDMILL_3","name":"Freza Ø3","kind":"END_MILL","diameter_mm":3.0,"orientation":"AXIAL"},{"id":"ENDMILL_4","name":"Freza Ø4","kind":"END_MILL","diameter_mm":4.0,"orientation":"AXIAL"},{"id":"ENDMILL_5","name":"Freza Ø5","kind":"END_MILL","diameter_mm":5.0,"orientation":"AXIAL"},{"id":"ENDMILL_6","name":"Freza Ø6","kind":"END_MILL","diameter_mm":6.0,"orientation":"AXIAL"},{"id":"ENDMILL_8","name":"Freza Ø8","kind":"END_MILL","diameter_mm":8.0,"orientation":"AXIAL"},{"id":"ENDMILL_10","name":"Freza Ø10","kind":"END_MILL","diameter_mm":10.0,"orientation":"AXIAL"},{"id":"ENDMILL_12","name":"Freza Ø12","kind":"END_MILL","diameter_mm":12.0,"orientation":"AXIAL"},{"id":"COMPRESSION_6","name":"Compression Ø6","kind":"COMPRESSION","diameter_mm":6.0,"orientation":"AXIAL"},{"id":"COMPRESSION_8","name":"Compression Ø8","kind":"COMPRESSION","diameter_mm":8.0,"orientation":"AXIAL"},{"id":"COMPRESSION_10","name":"Compression Ø10","kind":"COMPRESSION","diameter_mm":10.0,"orientation":"AXIAL"},{"id":"COMPRESSION_12","name":"Compression Ø12","kind":"COMPRESSION","diameter_mm":12.0,"orientation":"AXIAL"},{"id":"ROUGHER_6","name":"Rougher Ø6","kind":"ROUGHER","diameter_mm":6.0,"orientation":"AXIAL"},{"id":"ROUGHER_8","name":"Rougher Ø8","kind":"ROUGHER","diameter_mm":8.0,"orientation":"AXIAL"},{"id":"ROUGHER_12","name":"Rougher Ø12","kind":"ROUGHER","diameter_mm":12.0,"orientation":"AXIAL"},{"id":"BALL_6","name":"Ball nose Ø6","kind":"BALL_NOSE","diameter_mm":6.0,"orientation":"AXIAL"},{"id":"BALL_8","name":"Ball nose Ø8","kind":"BALL_NOSE","diameter_mm":8.0,"orientation":"AXIAL"},{"id":"VBIT_60","name":"V-Bit 60°","kind":"V_BIT","diameter_mm":0.0,"orientation":"AXIAL"},{"id":"VBIT_90","name":"V-Bit 90°","kind":"V_BIT","diameter_mm":0.0,"orientation":"AXIAL"},{"id":"SLOT_3","name":"Slot cutter 3 mm","kind":"SLOT_CUTTER","diameter_mm":3.0,"orientation":"AXIAL"},{"id":"SLOT_4","name":"Slot cutter 4 mm","kind":"SLOT_CUTTER","diameter_mm":4.0,"orientation":"AXIAL"},{"id":"SLOT_6","name":"Slot cutter 6 mm","kind":"SLOT_CUTTER","diameter_mm":6.0,"orientation":"AXIAL"},{"id":"SLOT_8","name":"Slot cutter 8 mm","kind":"SLOT_CUTTER","diameter_mm":8.0,"orientation":"AXIAL"},{"id":"SAW_120","name":"Disk / saw blade Ø120","kind":"SAW","diameter_mm":120.0,"orientation":"AXIAL"},{"id":"SAW_150","name":"Disk / saw blade Ø150","kind":"SAW","diameter_mm":150.0,"orientation":"AXIAL"},{"id":"H_DRILL_5","name":"Burgji horizontal Ø5","kind":"DRILL","diameter_mm":5.0,"orientation":"HORIZONTAL"},{"id":"H_DRILL_8","name":"Burgji horizontal Ø8","kind":"DRILL","diameter_mm":8.0,"orientation":"HORIZONTAL"},{"id":"AGGREGATE","name":"Agregat / spindle i veçantë","kind":"AGGREGATE","diameter_mm":0.0,"orientation":"AXIAL"},{"id":"CUSTOM","name":"Vegël custom / ID real i makinës","kind":"CUSTOM","diameter_mm":0.0,"orientation":"AXIAL"}]!).freeze

  remove_const(:CNC_OPERATION_DEFAULTS) if const_defined?(:CNC_OPERATION_DEFAULTS, false)
  CNC_OPERATION_DEFAULTS = JSON.parse(%q!{"DRILL":{"label":"Vrima e vetme","category":"SHPIME","kind":"DRILL","recipe_status":"CUSTOM","face":"TOP","side_mode":"AUTO","position_mode":"MANUAL","tool_id":"DRILL_5","diameter_mm":5,"depth_mm":12,"x_mm":37,"y_mm":37,"count":1,"pitch_mm":32,"axis":"Y"},"DRILL_PATTERN":{"label":"Pattern vrimash","category":"SHPIME","kind":"DRILL","recipe_status":"CUSTOM","face":"TOP","side_mode":"AUTO","position_mode":"MANUAL","tool_id":"DRILL_5","diameter_mm":5,"depth_mm":12,"x_mm":37,"y_mm":64,"count":6,"pitch_mm":32,"axis":"Y"},"SHELF_LINE":{"label":"Vrima raftesh","category":"SHPIME","kind":"DRILL","recipe_status":"CUSTOM","face":"TOP","side_mode":"AUTO","position_mode":"AUTO","tool_id":"DRILL_5","diameter_mm":5,"depth_mm":12,"x_mm":37,"y_mm":64,"count":8,"pitch_mm":32,"axis":"Y"},"SYSTEM32":{"label":"System 32","category":"SHPIME","kind":"DRILL","recipe_status":"CUSTOM","face":"TOP","side_mode":"AUTO","position_mode":"AUTO","tool_id":"DRILL_5","diameter_mm":5,"depth_mm":12,"x_mm":37,"y_mm":32,"count":12,"pitch_mm":32,"axis":"Y"},"HORIZONTAL_DRILL":{"label":"Shpim horizontal / edge","category":"SHPIME","kind":"DRILL","recipe_status":"CUSTOM","face":"AUTO","side_mode":"AUTO","position_mode":"AUTO","tool_id":"H_DRILL_5","diameter_mm":5,"depth_mm":30,"x_mm":64,"y_mm":9,"count":1,"pitch_mm":32,"axis":"X"},"THROUGH_DRILL":{"label":"Vrima kaluese","category":"SHPIME","kind":"DRILL","recipe_status":"CUSTOM","face":"TOP","side_mode":"AUTO","position_mode":"MANUAL","tool_id":"DRILL_5","diameter_mm":5,"depth_mm":18,"x_mm":37,"y_mm":37,"count":1,"pitch_mm":32,"axis":"Y","through":true},"COUNTERSINK":{"label":"Countersink","category":"SHPIME","kind":"DRILL","recipe_status":"CUSTOM","face":"TOP","side_mode":"AUTO","position_mode":"MANUAL","tool_id":"COUNTERSINK_90","diameter_mm":12,"depth_mm":3,"x_mm":37,"y_mm":37,"count":1,"pitch_mm":32,"axis":"Y"},"COUNTERBORE":{"label":"Counterbore","category":"SHPIME","kind":"DRILL","recipe_status":"CUSTOM","face":"TOP","side_mode":"AUTO","position_mode":"MANUAL","tool_id":"COUNTERBORE_15","diameter_mm":15,"depth_mm":6,"x_mm":37,"y_mm":37,"count":1,"pitch_mm":32,"axis":"Y"},"MINIFIX_CAM":{"label":"Minifix — ekscentrik","category":"LIDHJE","kind":"DRILL","recipe_status":"DEMO_UNVERIFIED","face":"TOP","side_mode":"AUTO","position_mode":"MANUAL","tool_id":"DRILL_15","diameter_mm":15,"depth_mm":12.5,"x_mm":34,"y_mm":37,"count":2,"pitch_mm":320,"axis":"Y","hardware_code":"CUSTOM_MINIFIX"},"MINIFIX_DOWEL":{"label":"Minifix — shpim horizontal EDGE","category":"LIDHJE","kind":"DRILL","recipe_status":"DEMO_UNVERIFIED","face":"AUTO","side_mode":"AUTO","position_mode":"MANUAL","tool_id":"DRILL_8","diameter_mm":8,"depth_mm":34,"x_mm":37,"y_mm":9,"count":2,"pitch_mm":320,"axis":"Y","hardware_code":"CUSTOM_MINIFIX"},"DOWEL":{"label":"Kunj druri / dowel","category":"LIDHJE","kind":"DRILL","recipe_status":"CUSTOM","face":"AUTO","side_mode":"AUTO","position_mode":"MANUAL","tool_id":"DRILL_8","diameter_mm":8,"depth_mm":30,"x_mm":50,"y_mm":9,"count":2,"pitch_mm":320,"axis":"Y"},"CONFIRMAT":{"label":"Confirmat","category":"LIDHJE","kind":"DRILL","recipe_status":"CUSTOM","face":"AUTO","side_mode":"AUTO","position_mode":"MANUAL","tool_id":"DRILL_5","diameter_mm":5,"depth_mm":40,"x_mm":50,"y_mm":9,"count":2,"pitch_mm":320,"axis":"Y"},"RAFIX":{"label":"Rafix / connector","category":"LIDHJE","kind":"DRILL","recipe_status":"DEMO_UNVERIFIED","face":"TOP","side_mode":"AUTO","position_mode":"MANUAL","tool_id":"CUSTOM","diameter_mm":20,"depth_mm":13,"x_mm":30,"y_mm":37,"count":2,"pitch_mm":320,"axis":"Y"},"CABINEO":{"label":"Cabineo pocket / drill","category":"LIDHJE","kind":"RECT","recipe_status":"DEMO_UNVERIFIED","face":"TOP","side_mode":"AUTO","position_mode":"MANUAL","tool_id":"ENDMILL_6","width_mm":12,"height_mm":35,"depth_mm":12,"x_mm":25,"y_mm":25},"CLAMEX":{"label":"Clamex / P-System slot","category":"LIDHJE","kind":"LINE","recipe_status":"DEMO_UNVERIFIED","face":"TOP","side_mode":"AUTO","position_mode":"MANUAL","tool_id":"SLOT_4","width_mm":4,"depth_mm":14,"length_mm":40,"x_mm":50,"y_mm":50,"axis":"X"},"HINGE_CUP":{"label":"Bagllamë — kupa","category":"HARDWARE","kind":"DRILL","recipe_status":"DEMO_UNVERIFIED","face":"TOP","side_mode":"AUTO","position_mode":"AUTO","tool_id":"HINGE_35","diameter_mm":35,"depth_mm":12.5,"x_mm":22.5,"y_mm":100,"count":2,"pitch_mm":500,"axis":"Y","hardware_code":"CUSTOM_HINGE"},"HINGE_PLATE":{"label":"Bagllamë — baza","category":"HARDWARE","kind":"DRILL","recipe_status":"DEMO_UNVERIFIED","face":"TOP","side_mode":"AUTO","position_mode":"AUTO","tool_id":"DRILL_5","diameter_mm":5,"depth_mm":12,"x_mm":37,"y_mm":100,"count":2,"pitch_mm":500,"axis":"Y","hardware_code":"CUSTOM_HINGE"},"DRAWER_RUNNER":{"label":"Vrima shinash sirtari","category":"HARDWARE","kind":"DRILL","recipe_status":"CUSTOM","face":"TOP","side_mode":"AUTO","position_mode":"AUTO","tool_id":"DRILL_5","diameter_mm":5,"depth_mm":12,"x_mm":37,"y_mm":64,"count":4,"pitch_mm":32,"axis":"X"},"HANDLE_DRILL":{"label":"Vrima doreze","category":"HARDWARE","kind":"DRILL","recipe_status":"CUSTOM","face":"TOP","side_mode":"AUTO","position_mode":"MANUAL","tool_id":"DRILL_5","diameter_mm":5,"depth_mm":18,"x_mm":50,"y_mm":50,"count":2,"pitch_mm":160,"axis":"X"},"GROOVE":{"label":"Kanal custom","category":"FREZIME","kind":"LINE","recipe_status":"CUSTOM","face":"TOP","side_mode":"AUTO","position_mode":"MANUAL","tool_id":"ENDMILL_4","width_mm":4,"depth_mm":8,"x_mm":10,"y_mm":10,"length_mm":400,"axis":"Y"},"BACK_GROOVE":{"label":"Kanal shpina — LONG SIDE","category":"FREZIME","kind":"LINE","recipe_status":"CUSTOM","face":"TOP","side_mode":"AUTO","position_mode":"AUTO","tool_id":"ENDMILL_4","width_mm":4,"depth_mm":8,"x_mm":5,"y_mm":10,"length_mm":400,"axis":"X","reference_edge":"AUTO_REAR_LONG_EDGE","rear_offset_mm":10,"end_clearance_mm":5},"LED_SLOT":{"label":"Kanal LED","category":"FREZIME","kind":"LINE","recipe_status":"CUSTOM","face":"TOP","side_mode":"AUTO","position_mode":"MANUAL","tool_id":"ENDMILL_6","width_mm":17,"depth_mm":8,"x_mm":20,"y_mm":20,"length_mm":400,"axis":"Y"},"GOLA_NOTCH":{"label":"GOLA ansore — profil i jashtëm","category":"GOLA","kind":"RECT","recipe_status":"CUSTOM","face":"TOP","side_mode":"MANUAL","position_mode":"AUTO","tool_id":"ENDMILL_6","width_mm":25,"height_mm":45,"depth_mm":18,"x_mm":0,"y_mm":0,"gola_profile":true,"gola_corner":"TOP_LEFT","notch_depth_mm":25,"notch_height_mm":45,"through":true,"source":"GOLA_SIDE_PROFILE"},"GOLA_SIDE_RECESS":{"label":"Frezim anësore për GOLA","category":"GOLA","kind":"LINE","recipe_status":"CUSTOM","face":"AUTO","side_mode":"AUTO","position_mode":"AUTO","tool_id":"ENDMILL_8","width_mm":18,"depth_mm":18,"x_mm":0,"y_mm":0,"length_mm":400,"axis":"Y"},"GOLA_END_RELIEF":{"label":"Relief fundor GOLA","category":"GOLA","kind":"RECT","recipe_status":"CUSTOM","face":"AUTO","side_mode":"AUTO","position_mode":"AUTO","tool_id":"ENDMILL_6","width_mm":25,"height_mm":18,"depth_mm":18,"x_mm":0,"y_mm":0},"DADO":{"label":"Dado / kanal montimi","category":"FREZIME","kind":"LINE","recipe_status":"CUSTOM","face":"TOP","side_mode":"AUTO","position_mode":"MANUAL","tool_id":"ENDMILL_8","width_mm":18,"depth_mm":8,"x_mm":50,"y_mm":50,"length_mm":400,"axis":"Y"},"RABBET":{"label":"Rabat","category":"FREZIME","kind":"LINE","recipe_status":"CUSTOM","face":"AUTO","side_mode":"AUTO","position_mode":"MANUAL","tool_id":"ENDMILL_8","width_mm":10,"depth_mm":8,"x_mm":0,"y_mm":0,"length_mm":400,"axis":"Y"},"SLOT":{"label":"Slot / vijë frezimi","category":"FREZIME","kind":"LINE","recipe_status":"CUSTOM","face":"TOP","side_mode":"AUTO","position_mode":"MANUAL","tool_id":"SLOT_4","width_mm":4,"depth_mm":8,"x_mm":50,"y_mm":50,"length_mm":200,"axis":"X"},"SAW_GROOVE":{"label":"Kanal me disk","category":"FREZIME","kind":"LINE","recipe_status":"CUSTOM","face":"TOP","side_mode":"AUTO","position_mode":"MANUAL","tool_id":"SAW_120","width_mm":3.2,"depth_mm":8,"x_mm":50,"y_mm":50,"length_mm":400,"axis":"Y"},"POCKET":{"label":"Pocket","category":"POCKET/KONTUR","kind":"RECT","recipe_status":"CUSTOM","face":"TOP","side_mode":"AUTO","position_mode":"MANUAL","tool_id":"ENDMILL_6","width_mm":60,"height_mm":40,"depth_mm":6,"x_mm":100,"y_mm":100},"CUTOUT":{"label":"Cutout / hapje","category":"POCKET/KONTUR","kind":"RECT","recipe_status":"CUSTOM","face":"TOP","side_mode":"AUTO","position_mode":"MANUAL","tool_id":"COMPRESSION_6","width_mm":100,"height_mm":60,"depth_mm":18,"x_mm":100,"y_mm":100},"MORTISE":{"label":"Mortise","category":"POCKET/KONTUR","kind":"RECT","recipe_status":"CUSTOM","face":"TOP","side_mode":"AUTO","position_mode":"MANUAL","tool_id":"ENDMILL_8","width_mm":40,"height_mm":12,"depth_mm":25,"x_mm":50,"y_mm":50},"CONTOUR":{"label":"Kontur i jashtëm","category":"POCKET/KONTUR","kind":"CONTOUR","recipe_status":"CUSTOM","face":"TOP","side_mode":"AUTO","position_mode":"MANUAL","tool_id":"COMPRESSION_6","width_mm":6,"depth_mm":18,"x_mm":0,"y_mm":0},"INNER_CONTOUR":{"label":"Kontur i brendshëm","category":"POCKET/KONTUR","kind":"CONTOUR","recipe_status":"CUSTOM","face":"TOP","side_mode":"AUTO","position_mode":"MANUAL","tool_id":"ENDMILL_6","width_mm":6,"depth_mm":18,"x_mm":50,"y_mm":50},"ARC_ROUTE":{"label":"Frezim harku / radius","category":"POCKET/KONTUR","kind":"ARC","recipe_status":"CUSTOM","face":"TOP","side_mode":"AUTO","position_mode":"MANUAL","tool_id":"ENDMILL_6","width_mm":6,"depth_mm":8,"x_mm":100,"y_mm":100,"radius_mm":100,"start_angle_deg":0,"end_angle_deg":90},"ENGRAVE":{"label":"Gdhendje","category":"DEKOR","kind":"LINE","recipe_status":"CUSTOM","face":"TOP","side_mode":"AUTO","position_mode":"MANUAL","tool_id":"VBIT_90","width_mm":1,"depth_mm":1,"x_mm":50,"y_mm":50,"length_mm":150,"axis":"X"},"V_GROOVE":{"label":"V-Groove","category":"DEKOR","kind":"LINE","recipe_status":"CUSTOM","face":"TOP","side_mode":"AUTO","position_mode":"MANUAL","tool_id":"VBIT_90","width_mm":6,"depth_mm":3,"x_mm":50,"y_mm":50,"length_mm":300,"axis":"Y"},"CHAMFER":{"label":"Chamfer / fazetë","category":"EDGE","kind":"CONTOUR","recipe_status":"CUSTOM","face":"AUTO","side_mode":"AUTO","position_mode":"MANUAL","tool_id":"CUSTOM","width_mm":3,"depth_mm":3,"x_mm":0,"y_mm":0},"BEVEL":{"label":"Bevel / pjerrësi","category":"EDGE","kind":"CONTOUR","recipe_status":"CUSTOM","face":"AUTO","side_mode":"AUTO","position_mode":"MANUAL","tool_id":"CUSTOM","width_mm":6,"depth_mm":3,"x_mm":0,"y_mm":0}}!).freeze


  # ---------------------------------------------------------------------------
  # LIVE MACHINE SIMULATOR — boring-head presets and runtime capability map.
  # These presets drive VISUAL/SCHEDULING simulation only. They do not assert
  # that a particular customer's machine physically has that exact head.
  # The operator can override AUTO in the simulator before trusting the motion
  # sequence. Native postprocessor validation remains a separate requirement.
  # ---------------------------------------------------------------------------
  remove_const(:CNC_BORING_HEAD_PRESETS) if const_defined?(:CNC_BORING_HEAD_PRESETS, false)
  CNC_BORING_HEAD_PRESETS = [
    {
      'id'=>'SINGLE','label'=>'Single spindle / pa multi-bore','maker'=>'GENERIC',
      'pitch_mm'=>0.0,'vertical_x'=>1,'vertical_y'=>1,'horizontal_x'=>0,'horizontal_y'=>0,
      'multi_bore'=>false,'status'=>'GENERIC'
    },
    {
      'id'=>'BIESSE_BH10','label'=>'Biesse BH10 style — 5 X + 5 Y / 32 mm','maker'=>'BIESSE',
      'pitch_mm'=>32.0,'vertical_x'=>5,'vertical_y'=>5,'horizontal_x'=>0,'horizontal_y'=>0,
      'multi_bore'=>true,'status'=>'SIMULATION_PRESET_VERIFY_MACHINE'
    },
    {
      'id'=>'BIESSE_BH17L','label'=>'Biesse BH17L style — BH10 + horizontal kit / 32 mm','maker'=>'BIESSE',
      'pitch_mm'=>32.0,'vertical_x'=>5,'vertical_y'=>5,'horizontal_x'=>4,'horizontal_y'=>2,
      'multi_bore'=>true,'status'=>'SIMULATION_PRESET_VERIFY_MACHINE'
    },
    {
      'id'=>'GENERIC_5X32','label'=>'Generic boring head — 5 spindles / 32 mm','maker'=>'GENERIC',
      'pitch_mm'=>32.0,'vertical_x'=>5,'vertical_y'=>5,'horizontal_x'=>2,'horizontal_y'=>2,
      'multi_bore'=>true,'status'=>'CUSTOM_VERIFY_MACHINE'
    }
  ].freeze

  def cnc_simulator_capability(machine)
    m=machine || {}
    id=m['id'].to_s.downcase
    maker=m['maker'].to_s.upcase
    if id=='biesse' || maker.include?('BIESSE')
      {
        'mode'=>'P2P_BORING_HEAD_ATC',
        'default_boring_head'=>'BIESSE_BH10',
        'hinge_tool_source'=>'ATC',
        'top_drill_source'=>'BORING_HEAD',
        'edge_drill_source'=>'HORIZONTAL_HEAD',
        'optimize_tool_changes'=>true,
        'note'=>'Biesse-style simulation: 32 mm boring head + ATC. Verify the actual BH head and spindle layout of the selected machine.'
      }
    elsif m['type'].to_s.upcase.include?('P2P') || m['type'].to_s.upcase.include?('DRILL') || m['type'].to_s.upcase.include?('SIX')
      {
        'mode'=>'P2P_GENERIC',
        'default_boring_head'=>'SINGLE',
        'hinge_tool_source'=>'ATC',
        'top_drill_source'=>'BORING_HEAD',
        'edge_drill_source'=>'HORIZONTAL_HEAD',
        'optimize_tool_changes'=>true,
        'note'=>'Generic P2P simulation. Select the real boring-head preset manually if known.'
      }
    else
      {
        'mode'=>'ROUTER_ATC',
        'default_boring_head'=>'SINGLE',
        'hinge_tool_source'=>'ATC',
        'top_drill_source'=>'ATC',
        'edge_drill_source'=>'ATC',
        'optimize_tool_changes'=>true,
        'note'=>'Router/ATC simulation; no multi-spindle boring head is assumed.'
      }
    end
  end

  def cnc_machine_profiles_for_ui
    CNC_MACHINE_PROFILES.map { |m| m.merge('simulator'=>cnc_simulator_capability(m)) }
  end

  def cnc_machine_profile(id)
    CNC_MACHINE_PROFILES.find { |p| p['id'].to_s == id.to_s } || CNC_MACHINE_PROFILES.first
  end

  CNC_HEAD_SETUP_PREF = 'AJ_CNC_MACHINE_HEAD_SETUP_V1'.freeze unless const_defined?(:CNC_HEAD_SETUP_PREF)

  # Machine head setup is FACTORY/MACHINE configuration, not project geometry.
  # Fixed drill-bank spindles stay installed in the head; ATC tools live in the magazine.
  # Starter layouts are simulation presets only and must be replaced/verified against the real machine.
  def cnc_default_head_setup(machine_id)
    m=cnc_machine_profile(machine_id)
    maker=m['maker'].to_s.upcase
    p2p=[m['type'],m['family']].join(' ').upcase.match?(/P2P|DRILL|SIX|ROVER|MORBIDELLI|CENTATEQ|DRILLTEQ|WEEKE|BREMA|SKIPPER/)
    fixed=[]
    if maker.include?('BIESSE')
      [-64,-32,0,32,64].each_with_index do |off,i|
        fixed << {'spindle_id'=>"VX#{i+1}",'bank'=>'V_X','orientation'=>'VERTICAL','axis'=>'X','offset_mm'=>off,'tool_id'=>'DRILL_5','diameter_mm'=>5.0,'role'=>'SYSTEM32','enabled'=>true}
        fixed << {'spindle_id'=>"VY#{i+1}",'bank'=>'V_Y','orientation'=>'VERTICAL','axis'=>'Y','offset_mm'=>off,'tool_id'=>'DRILL_5','diameter_mm'=>5.0,'role'=>'SYSTEM32','enabled'=>true}
      end
      fixed << {'spindle_id'=>'VC15','bank'=>'V_SINGLE','orientation'=>'VERTICAL','axis'=>'ANY','offset_mm'=>0.0,'tool_id'=>'DRILL_15','diameter_mm'=>15.0,'role'=>'MINIFIX_CAM','enabled'=>true}
      fixed << {'spindle_id'=>'HX8','bank'=>'H_X','orientation'=>'HORIZONTAL','axis'=>'X','offset_mm'=>0.0,'tool_id'=>'H_DRILL_8','diameter_mm'=>8.0,'role'=>'MINIFIX_EDGE','enabled'=>true}
      fixed << {'spindle_id'=>'HY8','bank'=>'H_Y','orientation'=>'HORIZONTAL','axis'=>'Y','offset_mm'=>0.0,'tool_id'=>'H_DRILL_8','diameter_mm'=>8.0,'role'=>'MINIFIX_EDGE','enabled'=>true}
    elsif p2p
      [-64,-32,0,32,64].each_with_index do |off,i|
        fixed << {'spindle_id'=>"VX#{i+1}",'bank'=>'V_X','orientation'=>'VERTICAL','axis'=>'X','offset_mm'=>off,'tool_id'=>'DRILL_5','diameter_mm'=>5.0,'role'=>'SYSTEM32','enabled'=>true}
        fixed << {'spindle_id'=>"VY#{i+1}",'bank'=>'V_Y','orientation'=>'VERTICAL','axis'=>'Y','offset_mm'=>off,'tool_id'=>'DRILL_5','diameter_mm'=>5.0,'role'=>'SYSTEM32','enabled'=>true}
      end
    end
    atc=[
      {'slot'=>'T01','tool_id'=>'HINGE_35','diameter_mm'=>35.0,'kind'=>'HINGE_BIT','role'=>'HINGE_CUP','enabled'=>true},
      {'slot'=>'T02','tool_id'=>'ENDMILL_4','diameter_mm'=>4.0,'kind'=>'END_MILL','role'=>'BACK_GROOVE','enabled'=>true},
      {'slot'=>'T03','tool_id'=>'ENDMILL_6','diameter_mm'=>6.0,'kind'=>'END_MILL','role'=>'ROUTING','enabled'=>true},
      {'slot'=>'T04','tool_id'=>'ENDMILL_8','diameter_mm'=>8.0,'kind'=>'END_MILL','role'=>'ROUTING','enabled'=>true},
      {'slot'=>'T05','tool_id'=>'COMPRESSION_6','diameter_mm'=>6.0,'kind'=>'COMPRESSION','role'=>'CONTOUR','enabled'=>true}
    ]
    {
      'machine_id'=>m['id'].to_s,
      'machine_label'=>"#{m['maker']} — #{m['family']}",
      'status'=>(fixed.empty? ? 'ATC_ONLY_STARTER' : 'STARTER_VERIFY_MACHINE'),
      'pitch_mm'=>32.0,
      'fixed_slots'=>fixed,
      'atc_slots'=>atc,
      'rules'=>{
        'prefer_fixed_drill_head'=>true,
        'hinge_cup_source'=>'ATC',
        'routing_source'=>'ATC',
        'back_groove_source'=>'ATC',
        'fallback_drill_source'=>'ATC'
      }
    }
  end

  def cnc_sanitize_head_setup(raw, machine_id=nil)
    raw=raw.is_a?(Hash) ? raw : {}
    mid=(machine_id || raw['machine_id']).to_s
    base=cnc_default_head_setup(mid)
    fixed=Array(raw['fixed_slots']).first(80).map.with_index do |x,i|
      x=x.is_a?(Hash) ? x : {}
      bank=x['bank'].to_s.upcase
      bank='V_SINGLE' unless %w[V_X V_Y V_SINGLE H_X H_Y H_SINGLE].include?(bank)
      orient=bank.start_with?('H_') ? 'HORIZONTAL' : 'VERTICAL'
      axis=x['axis'].to_s.upcase
      axis= bank.end_with?('_X') ? 'X' : (bank.end_with?('_Y') ? 'Y' : 'ANY') unless %w[X Y ANY].include?(axis)
      {
        'spindle_id'=>(x['spindle_id'].to_s.strip.empty? ? "S#{i+1}" : x['spindle_id'].to_s.strip[0,24]),
        'bank'=>bank,'orientation'=>orient,'axis'=>axis,
        'offset_mm'=>x['offset_mm'].to_f,
        'tool_id'=>(x['tool_id'].to_s.strip.empty? ? 'DRILL_5' : x['tool_id'].to_s.strip[0,40]),
        'diameter_mm'=>[[x['diameter_mm'].to_f,0.1].max,200.0].min,
        'role'=>(x['role'].to_s.strip.empty? ? 'AUTO' : x['role'].to_s.strip[0,40]),
        'enabled'=>x.key?('enabled') ? !!x['enabled'] : true
      }
    end
    atc=Array(raw['atc_slots']).first(120).map.with_index do |x,i|
      x=x.is_a?(Hash) ? x : {}
      {
        'slot'=>(x['slot'].to_s.strip.empty? ? format('T%02d',i+1) : x['slot'].to_s.strip[0,24]),
        'tool_id'=>(x['tool_id'].to_s.strip.empty? ? 'CUSTOM' : x['tool_id'].to_s.strip[0,40]),
        'diameter_mm'=>[[x['diameter_mm'].to_f,0.0].max,500.0].min,
        'kind'=>(x['kind'].to_s.strip.empty? ? 'CUSTOM' : x['kind'].to_s.strip[0,40]),
        'role'=>(x['role'].to_s.strip.empty? ? 'AUTO' : x['role'].to_s.strip[0,40]),
        'enabled'=>x.key?('enabled') ? !!x['enabled'] : true
      }
    end
    rules=base['rules'].merge(raw['rules'].is_a?(Hash) ? raw['rules'] : {})
    {
      'machine_id'=>mid,
      'machine_label'=>base['machine_label'],
      'status'=>(raw['status'].to_s.strip.empty? ? base['status'] : raw['status'].to_s.strip[0,60]),
      'pitch_mm'=>[[raw.fetch('pitch_mm',base['pitch_mm']).to_f,1.0].max,200.0].min,
      'fixed_slots'=>(fixed.empty? && !raw.key?('fixed_slots') ? base['fixed_slots'] : fixed),
      'atc_slots'=>(atc.empty? && !raw.key?('atc_slots') ? base['atc_slots'] : atc),
      'rules'=>rules
    }
  end

  def cnc_load_head_setup(machine_id)
    mid=machine_id.to_s
    raw=Sketchup.read_default(CNC_HEAD_SETUP_PREF,mid,nil) rescue nil
    parsed=raw && !raw.to_s.empty? ? (JSON.parse(raw.to_s) rescue nil) : nil
    cnc_sanitize_head_setup(parsed || cnc_default_head_setup(mid),mid)
  end

  def cnc_save_head_setup(req)
    req=req.is_a?(Hash) ? req : {}
    mid=req['machine_id'].to_s
    raise 'Zgjidh profilin e makinës CNC.' if mid.empty?
    setup=cnc_sanitize_head_setup(req,mid)
    setup['status']='USER_CONFIGURED_UNVERIFIED' if setup['status'].to_s.start_with?('STARTER') || setup['status'].to_s.empty?
    Sketchup.write_default(CNC_HEAD_SETUP_PREF,mid,JSON.generate(setup))
    setup
  end


  def cnc_machine_format(machine, requested=nil)
    formats=Array(machine['formats'])
    fmt=requested.to_s.strip.upcase
    fmt=machine['default_format'].to_s.upcase if fmt.empty?
    fmt=formats.first.to_s.upcase unless formats.map{|x|x.to_s.upcase}.include?(fmt)
    fmt
  end

  def cnc_native_format_blocked?(machine, fmt)
    native=Array(machine['native_formats']).map{|x|x.to_s.upcase}.include?(fmt.to_s.upcase)
    return false unless native
    # A learned sample is evidence, not automatically a production postprocessor.
    # Native output stays blocked until an explicit generator adapter is present and machine-tested.
    post=(cnc_postprocessor_manifest(machine['id']) rescue {})
    ready=post['generator_ready']==true && post['validation_status'].to_s=='MACHINE_TESTED'
    !ready
  end

  def cnc_auto_face_for(part, op)
    face=op['face'].to_s.upcase
    return face unless face.empty? || face=='AUTO'
    typ=op['type'].to_s.upcase
    role=part['role'].to_s.downcase
    edge_ops=%w[HORIZONTAL_DRILL MINIFIX_DOWEL DOWEL CONFIRMAT GOLA_NOTCH GOLA_SIDE_RECESS GOLA_END_RELIEF RABBET CHAMFER BEVEL]
    return 'TOP' unless edge_ops.include?(typ)

    # Deterministic cabinet-role heuristic. AUTO never changes furniture dimensions;
    # it only chooses the most likely machining face and remains manually overridable.
    return 'RIGHT' if role.include?('left') || role.include?('majt')
    return 'LEFT'  if role.include?('right') || role.include?('djatht')
    return 'FRONT' if role.include?('bottom') || role.include?('fund') || role.include?('top') || role.include?('tavan')
    return 'FRONT' if role.include?('shelf') || role.include?('raft')
    'LEFT'
  end


  # AUTO TOOL is deterministic and geometry-aware. It chooses the closest suitable
  # tool from AJ Tool Library; the user can always switch tool_mode to MANUAL.
  def cnc_auto_tool_for(op)
    typ=op['type'].to_s.upcase
    definition=CNC_OPERATION_DEFAULTS[typ] || {}
    kind=definition['kind'].to_s.upcase
    diameter=op['diameter_mm'].to_f
    width=op['width_mm'].to_f

    return 'HINGE_35' if typ=='HINGE_CUP'
    return 'COUNTERSINK_90' if typ=='COUNTERSINK'
    return 'COUNTERBORE_15' if typ=='COUNTERBORE'
    return 'SAW_120' if typ=='SAW_GROOVE'
    return 'SLOT_4' if typ=='CLAMEX'
    return 'VBIT_90' if %w[ENGRAVE V_GROOVE].include?(typ)
    return 'COMPRESSION_6' if %w[CONTOUR CUTOUT].include?(typ)
    if kind=='PATH'
      strategy=op['tool_strategy'].to_s.upcase
      return 'VBIT_90' if %w[V_CARVE ENGRAVE VBIT].include?(strategy)
      return 'BALL_6' if %w[BALL_NOSE RELIEF_3D].include?(strategy)
      target=width>0 ? width : 6.0
      candidates=CNC_TOOL_LIBRARY.select{|t| %w[END_MILL COMPRESSION ROUGHER].include?(t['kind'].to_s) && t['diameter_mm'].to_f>0 && t['diameter_mm'].to_f<=target+0.01}
      hit=candidates.max_by{|t|t['diameter_mm'].to_f}
      return hit ? hit['id'].to_s : 'ENDMILL_3'
    end

    if kind=='DRILL'
      prefix=%w[HORIZONTAL_DRILL MINIFIX_DOWEL].include?(typ) ? 'H_DRILL_' : 'DRILL_'
      candidates=CNC_TOOL_LIBRARY.select{|t| t['id'].to_s.start_with?(prefix) && t['diameter_mm'].to_f>0}
      candidates=CNC_TOOL_LIBRARY.select{|t| t['kind'].to_s=='DRILL' && t['diameter_mm'].to_f>0} if candidates.empty?
      hit=candidates.min_by{|t| (t['diameter_mm'].to_f-diameter).abs}
      return hit['id'].to_s if hit
    end

    if %w[LINE RECT ARC CONTOUR].include?(kind)
      target=width>0 ? width : 6.0
      candidates=CNC_TOOL_LIBRARY.select do |t|
        %w[END_MILL COMPRESSION ROUGHER SLOT_CUTTER].include?(t['kind'].to_s) && t['diameter_mm'].to_f>0 && t['diameter_mm'].to_f<=target+0.01
      end
      hit=candidates.max_by{|t| t['diameter_mm'].to_f}
      return hit['id'].to_s if hit
      return 'ENDMILL_3'
    end

    definition['tool_id'].to_s.empty? ? 'CUSTOM' : definition['tool_id'].to_s
  rescue
    'CUSTOM'
  end

  def cnc_clamp(value, min_value, max_value)
    [[value.to_f,min_value.to_f].max,max_value.to_f].min
  end

  # AUTO POSITION keeps generated features inside the real panel. It is an assistant,
  # not a hidden dimension change; every generated value stays editable in the UI.
  def cnc_auto_position_operation!(op, row)
    l=[row['length'].to_f,1.0].max; w=[row['width'].to_f,1.0].max; t=[row['thickness'].to_f,1.0].max
    typ=op['type'].to_s.upcase
    role=[row['role'],row['name']].join(' ').downcase

    case typ
    when 'SHELF_LINE','SYSTEM32','DRILL_PATTERN'
      # Side panels: System32 runs along the long/height axis; front/rear
      # offsets stay on the panel-depth axis.
      is_side = role.include?('side') || role.include?('ansor') || role.include?('majt') || role.include?('djatht')
      op['pitch_mm']=32.0 if op['pitch_mm'].to_f<=0 || typ=='SYSTEM32'
      start=64.0
      if is_side
        op['axis']='X'
        op['x_mm']=cnc_clamp(op['x_mm'].to_f<=0 ? start : op['x_mm'],5.0,[l-5.0,5.0].max)
        op['y_mm']=cnc_clamp(op['y_mm'].to_f<=0 ? 37.0 : op['y_mm'],5.0,[w-5.0,5.0].max)
        usable=[l-op['x_mm'].to_f-start,0.0].max
      else
        op['axis']='Y'
        op['x_mm']=cnc_clamp(op['x_mm'].to_f<=0 ? 37.0 : op['x_mm'],5.0,[l-5.0,5.0].max)
        op['y_mm']=cnc_clamp(op['y_mm'].to_f<=0 ? start : op['y_mm'],5.0,[w-5.0,5.0].max)
        usable=[w-op['y_mm'].to_f-start,0.0].max
      end
      op['count']=[[((usable/[op['pitch_mm'].to_f,1.0].max).floor+1),1].max,100].min
    when 'HINGE_CUP','HINGE_PLATE'
      # Mechanism-linked operations already contain the real opening side and
      # coordinates. Generic/manual hinge operations keep this editable fallback.
      unless op['mechanism_linked']
        span=[w,1.0].max; count = span<900 ? 2 : (span<1500 ? 3 : (span<2100 ? 4 : 5))
        margin=[100.0,span*0.15].min
        op['axis']='Y'; op['count']=count; op['y_mm']=margin
        op['pitch_mm']= count>1 ? [((span-2.0*margin)/(count-1)),32.0].max : 0
        side=op['hinge_side'].to_s.downcase
        center=typ=='HINGE_CUP' ? 22.5 : 37.0
        op['x_mm']= side=='right' ? cnc_clamp(l-center,0.0,l) : cnc_clamp(center,0.0,l)
      end
    when 'MINIFIX_CAM'
      op['axis']='Y'; op['x_mm']=cnc_clamp(34.0,10.0,[l-10.0,10.0].max); op['y_mm']=cnc_clamp(50.0,15.0,[w-15.0,15.0].max)
      op['count']= w>=250 ? 2 : 1; op['pitch_mm']=op['count'].to_i>1 ? [w-100.0,32.0].max : 0
    when 'MINIFIX_DOWEL','DOWEL','CONFIRMAT','HORIZONTAL_DRILL'
      op['axis']='X'; op['x_mm']=cnc_clamp(50.0,15.0,[([l,w].max)-15.0,15.0].max); op['y_mm']=t/2.0
      op['count']=[op['count'].to_i,1].max; op['pitch_mm']=op['count'].to_i>1 ? [([l,w].max-100.0)/(op['count'].to_i-1),32.0].max : 0
    when 'BACK_GROOVE'
      # v1.6.6: the back groove follows the LONG side of the physical panel.
      # The previous AUTO rule always used axis Y and therefore put the groove
      # across the short/depth edge on tall cabinet sides. Keep the rear-side
      # reference editable because imported/rotated cabinets can have the back
      # on either long edge in local panel coordinates.
      gw=[op['width_mm'].to_f,0.1].max
      inset=op['rear_offset_mm'].to_f; inset=10.0 if inset<=0
      trim=op['end_clearance_mm'].to_f; trim=5.0 if trim<0
      ref=op['reference_edge'].to_s.upcase
      ref='AUTO_REAR_LONG_EDGE' if ref.empty?
      if l >= w
        op['axis']='X'
        op['x_mm']=cnc_clamp(trim,0.0,[l,0.0].max)
        y=(ref=='LONG_EDGE_1' ? inset : w-inset)
        op['y_mm']=cnc_clamp(y,gw/2.0,[w-gw/2.0,gw/2.0].max)
        op['length_mm']=[l-2.0*trim,1.0].max
      else
        op['axis']='Y'
        op['y_mm']=cnc_clamp(trim,0.0,[w,0.0].max)
        x=(ref=='LONG_EDGE_1' ? inset : l-inset)
        op['x_mm']=cnc_clamp(x,gw/2.0,[l-gw/2.0,gw/2.0].max)
        op['length_mm']=[w-2.0*trim,1.0].max
      end
      op['reference_edge']=ref
      op['auto_long_side']=true
    when 'GOLA_SIDE_RECESS'
      op['axis']='Y'; op['x_mm']=0.0; op['y_mm']=0.0; op['length_mm']=[w,10.0].max; op['depth_mm']=[op['depth_mm'].to_f,t].min
    when 'GOLA_NOTCH'
      # v1.7.0 — GOLA on a side panel is an OUTER PROFILE notch, not a pocket.
      # Keep the geometry in panel-local coordinates so DXF, 2D/3D CAD and
      # simulation all show the same real cut. The operator chooses the corner
      # explicitly when AUTO orientation is ambiguous.
      nd=op['notch_depth_mm'].to_f; nd=op['width_mm'].to_f if nd<=0; nd=25.0 if nd<=0
      nh=op['notch_height_mm'].to_f; nh=op['height_mm'].to_f if nh<=0; nh=45.0 if nh<=0
      nd=cnc_clamp(nd,1.0,[l-1.0,1.0].max); nh=cnc_clamp(nh,1.0,[w-1.0,1.0].max)
      corner=op['gola_corner'].to_s.upcase; corner='TOP_LEFT' unless %w[TOP_LEFT TOP_RIGHT BOTTOM_LEFT BOTTOM_RIGHT].include?(corner)
      op['gola_profile']=true if op['gola_profile'].nil?
      op['gola_corner']=corner; op['notch_depth_mm']=nd; op['notch_height_mm']=nh
      op['width_mm']=nd; op['height_mm']=nh; op['depth_mm']=t; op['through']=true
      op['x_mm']=corner.include?('RIGHT') ? [l-nd,0.0].max : 0.0
      op['y_mm']=corner.include?('TOP') ? [w-nh,0.0].max : 0.0
      # Local toolpath for the two actual cuts that create the open-edge notch.
      # This is stored in IR so the simulator and a verified postprocessor can
      # follow the same geometry without inferring it again from a rectangle.
      op['profile_points']=case corner
      when 'TOP_RIGHT' then [[l,w-nh],[l-nd,w-nh],[l-nd,w]]
      when 'BOTTOM_LEFT' then [[0.0,nh],[nd,nh],[nd,0.0]]
      when 'BOTTOM_RIGHT' then [[l,nh],[l-nd,nh],[l-nd,0.0]]
      else [[0.0,w-nh],[nd,w-nh],[nd,w]]
      end
      op['face']='TOP' if op['face'].to_s.empty? || op['face'].to_s.upcase=='AUTO'
      op['tool_strategy']='OUTER_PROFILE_NOTCH' if op['tool_strategy'].to_s.empty?
    when 'GOLA_END_RELIEF'
      op['x_mm']=0.0; op['y_mm']=0.0; op['depth_mm']=[op['depth_mm'].to_f,t].min
      op['width_mm']=[op['width_mm'].to_f,l].min; op['height_mm']=[op['height_mm'].to_f,w].min
    when 'GROOVE','LED_SLOT','DADO','RABBET','SLOT','SAW_GROOVE','ENGRAVE','V_GROOVE'
      axis=op['axis'].to_s.upcase=='X' ? 'X' : 'Y'; op['axis']=axis
      max_len=axis=='X' ? l : w
      op['x_mm']=cnc_clamp(op['x_mm'],0,[l,0].max); op['y_mm']=cnc_clamp(op['y_mm'],0,[w,0].max)
      op['length_mm']=[op['length_mm'].to_f,max_len].min
    when 'POCKET','CUTOUT','MORTISE','CABINEO'
      op['width_mm']=[op['width_mm'].to_f,l].min; op['height_mm']=[op['height_mm'].to_f,w].min
      op['x_mm']=cnc_clamp(op['x_mm'],0,[l-op['width_mm'].to_f,0].max); op['y_mm']=cnc_clamp(op['y_mm'],0,[w-op['height_mm'].to_f,0].max)
    end
    op
  end

  def cnc_build_operation_for_row(row, req)
    type=req['type'].to_s.upcase
    defaults=CNC_OPERATION_DEFAULTS[type]
    raise "Operacion i panjohur: #{type}" unless defaults
    op=defaults.merge(req.transform_keys(&:to_s))
    op['type']=type; op['kind']=defaults['kind'].to_s; op['category']=defaults['category'].to_s
    op['side_mode']=op['side_mode'].to_s.empty? ? 'AUTO' : op['side_mode'].to_s.upcase
    op['position_mode']=op['position_mode'].to_s.empty? ? 'MANUAL' : op['position_mode'].to_s.upcase
    op['face']=cnc_auto_face_for(row,op) if op['side_mode']=='AUTO' || op['face'].to_s.empty? || op['face'].to_s.upcase=='AUTO'
    op['face']=op['face'].to_s.upcase
    cnc_auto_position_operation!(op,row) if op['position_mode']=='AUTO'
    op['operation_id']=req['operation_id'].to_s.empty? ? "OP-#{SecureRandom.hex(6).upcase}" : req['operation_id'].to_s
    op['feature_id']=req['feature_id'].to_s.empty? ? "FT-#{SecureRandom.hex(5).upcase}" : req['feature_id'].to_s
    rec=cnc_part_record(row)
    op['part_id']=rec['part_id'].to_s; op['barcode']=panel_barcode_id(row,nil,project_data); op['revision']=rec['revision'].to_i+1
    op['source']=req['source'].to_s.empty? ? 'AJ CNC Machining Studio PRO' : req['source'].to_s
    op['created_at'] ||= Time.now.iso8601; op['updated_at']=Time.now.iso8601
    op['depth_mm']=op['depth_mm'].to_f
    %w[x_mm y_mm diameter_mm pitch_mm width_mm height_mm length_mm radius_mm start_angle_deg end_angle_deg rpm feed_mm_min plunge_mm_min].each { |k| op[k]=op[k].to_f if op.key?(k) }
    op['count']=[[op['count'].to_i,1].max,500].min if op.key?('count')
    op['axis']=op['axis'].to_s.upcase=='X' ? 'X' : 'Y' if op.key?('axis')
    op['machine_id']=req['machine_id'].to_s; op['cam_bridge']=req['cam_bridge'].to_s
    op['tool_mode']=req['tool_mode'].to_s.empty? ? 'AUTO' : req['tool_mode'].to_s.upcase
    op['tool_id']= if op['tool_mode']=='AUTO'
      cnc_auto_tool_for(op)
    else
      req['tool_id'].to_s.empty? ? defaults['tool_id'].to_s : req['tool_id'].to_s
    end
    op['machine_tool_id']=req['machine_tool_id'].to_s
    op['machine_tool_id']=op['tool_id'] if op['machine_tool_id'].empty? && op['tool_mode']=='AUTO'
    if op['kind'].to_s.upcase=='PATH'
      op['path_points']=Array(op['path_points']).map{|pt| [pt[0].to_f,pt[1].to_f] if pt.is_a?(Array) && pt.length>=2}.compact
      op['closed']=(op['closed']==true || op['closed'].to_s=='true')
      op['tool_strategy']=op['tool_strategy'].to_s.empty? ? 'AUTO_PROFILE' : op['tool_strategy'].to_s.upcase
      op['start_depth_mm']=op['start_depth_mm'].to_f if op.key?('start_depth_mm')
    end
    tool=CNC_TOOL_LIBRARY.find{|t|t['id'].to_s==op['tool_id'].to_s}; op['tool']=tool if tool
    validation=cnc_validate_operation(op,row,req['machine_id'])
    [op,validation,rec]
  end

  # ---------------------------------------------------------------------------
  # WORKPLACE RESOLVER v1.1
  # Reads AJ cabinets directly from the SketchUp workplace instead of depending
  # only on model_cabinet_instances / Cut List. This deliberately supports:
  #   * current AJ ComponentInstances
  #   * older AJ definitions whose aj_component flag is missing
  #   * cabinets nested in wrapper groups/components
  #   * group-based cabinets that contain real AJ part entities
  # The CNC editor therefore sees the actual cabinet/part tree first.
  # ---------------------------------------------------------------------------
  def cnc_child_entities(entity)
    return entity.entities if entity.is_a?(Sketchup::Group)
    return entity.definition.entities if entity.is_a?(Sketchup::ComponentInstance)
    nil
  rescue
    nil
  end

  def cnc_entity_definition(entity)
    return entity.definition if entity.is_a?(Sketchup::ComponentInstance)
    return entity.entities.parent if entity.is_a?(Sketchup::Group) && entity.respond_to?(:entities)
    nil
  rescue
    nil
  end

  def cnc_root_attr(entity, key, default=nil)
    if entity.respond_to?(:get_attribute)
      v=entity.get_attribute(DICT,key,nil)
      return v unless v.nil?
    end
    d=cnc_entity_definition(entity)
    return d.get_attribute(DICT,key,default) if d && d.respond_to?(:get_attribute)
    default
  rescue
    default
  end

  def cnc_part_attr(entity, key, default=nil)
    if entity.respond_to?(:get_attribute)
      v=entity.get_attribute(PART_DICT,key,nil)
      return v unless v.nil?
    end
    d=cnc_entity_definition(entity)
    return d.get_attribute(PART_DICT,key,default) if d && d.respond_to?(:get_attribute)
    default
  rescue
    default
  end

  def cnc_part_marker?(entity)
    !cnc_part_attr(entity,'code','').to_s.empty? || !cnc_part_attr(entity,'role','').to_s.empty?
  rescue
    false
  end

  def cnc_explicit_cabinet?(entity)
    return false unless entity.is_a?(Sketchup::ComponentInstance) || entity.is_a?(Sketchup::Group)
    return false if cnc_part_marker?(entity)
    aj = cnc_root_attr(entity,'aj_component',false) ? true : false
    code = cnc_root_attr(entity,'code','').to_s
    source = cnc_root_attr(entity,'source','').to_s
    ctype = cnc_root_attr(entity,'cabinet_type','').to_s
    category = cnc_root_attr(entity,'category','').to_s
    part_count = cnc_root_attr(entity,'part_count',0).to_i
    aj || (!code.empty? && (!source.empty? || !ctype.empty? || !category.empty? || part_count>0))
  rescue
    false
  end

  def cnc_direct_part_entities(container, out=[])
    ents=cnc_child_entities(container)
    return out unless ents
    ents.to_a.each do |e|
      next unless (e.valid? rescue false)
      next unless e.is_a?(Sketchup::Group) || e.is_a?(Sketchup::ComponentInstance)
      if cnc_part_marker?(e)
        out << e
        next
      end
      # A nested cabinet is a separate workplace object; do not flatten its parts
      # into a wrapper cabinet.
      next if cnc_explicit_cabinet?(e)
      cnc_direct_part_entities(e,out)
    end
    out
  rescue
    out
  end

  def cnc_fallback_cabinet?(entity)
    return false if cnc_part_marker?(entity)
    cnc_direct_part_entities(entity,[]).length >= 2
  rescue
    false
  end

  def cnc_workspace_cabinets
    roots=[]
    # Primary source: the same AJ Studio resolver used by Cut List / production.
    begin
      if respond_to?(:model_cabinet_instances, true)
        roots.concat(Array(model_cabinet_instances))
      end
    rescue => e
      puts("AJ CNC primary workplace resolver: #{e.message}")
    end

    # Secondary source: scan wrappers/groups and older AJ models.
    walk=nil
    walk=lambda do |entities|
      Array(entities.to_a).each do |e|
        next unless (e.valid? rescue false)
        next unless e.is_a?(Sketchup::Group) || e.is_a?(Sketchup::ComponentInstance)
        if cnc_explicit_cabinet?(e) || cnc_fallback_cabinet?(e)
          roots << e
          next
        end
        child=cnc_child_entities(e)
        walk.call(child) if child
      end
    end
    begin
      walk.call(Sketchup.active_model.entities)
    rescue => e
      puts("AJ CNC fallback workplace scan: #{e.message}")
    end

    seen={}
    roots.select do |e|
      id=persistent_id(e).to_i rescue 0
      keep=id>0 && !seen[id] && (e.valid? rescue false)
      seen[id]=true if keep
      keep
    end
  rescue => e
    puts("AJ CNC workplace resolver fatal: #{e.message}")
    []
  end

  def cnc_find_cabinet(pid)
    id=pid.to_i
    cnc_workspace_cabinets.find { |e| persistent_id(e).to_i==id } || (find_instance(id) rescue nil)
  rescue
    nil
  end

  def cnc_part_entity(cabinet_pid, code, entity_pid=nil)
    inst = cnc_find_cabinet(cabinet_pid)
    return nil unless inst && inst.valid?
    entities=cnc_direct_part_entities(inst,[])
    ep=entity_pid.to_i
    if ep>0
      exact=entities.find{|e| (persistent_id(e).to_i rescue 0)==ep}
      return exact if exact && (exact.valid? rescue false)
    end
    token=code.to_s
    matches=entities.select do |e|
      c=cnc_part_attr(e,'code','').to_s
      c==token || (c.empty? && token=="WP-#{persistent_id(e)}")
    end
    # Never guess between two physical panels with the same production code.
    # The caller must resolve by entity_pid or by the conservative row resolver.
    matches.length==1 ? matches.first : nil
  rescue
    nil
  end

  # v1.7.2 — resolve the production/BOM row back to the physical SketchUp
  # Group/Component. Mouse machining must write to the real panel, not only to a
  # generated cut-list row. We first trust persistent entity ids, then exact part
  # codes, and finally a conservative role+dimension match. Ambiguous candidates
  # are deliberately rejected instead of writing CNC data to the wrong panel.
  def cnc_norm_token(value)
    value.to_s.downcase.gsub(/[^a-z0-9]+/,'')
  rescue
    ''
  end

  def cnc_entity_cut_dims(entity)
    l=cnc_part_attr(entity,'cut_length_mm',0).to_f
    w=cnc_part_attr(entity,'cut_width_mm',0).to_f
    t=cnc_part_attr(entity,'cut_thickness_mm',0).to_f
    if l<=0 || w<=0 || t<=0
      b=entity.bounds
      dims=[b.width.to_mm,b.height.to_mm,b.depth.to_mm].map(&:to_f).sort.reverse
      l=dims[0] if l<=0; w=dims[1] if w<=0; t=dims[2] if t<=0
    end
    [l,w,t]
  rescue
    [0.0,0.0,0.0]
  end

  def cnc_row_entity(row)
    return nil unless row.is_a?(Hash)
    ep=row['entity_pid'].to_i
    if ep>0
      e=(cnc_part_entity(row['pid'],row['code'],ep) rescue nil)
      e=(find_instance(ep) rescue nil) unless e && (e.valid? rescue false)
      return e if e && (e.valid? rescue false)
    end
    exact=cnc_part_entity(row['pid'],row['code'],row['entity_pid']) rescue nil
    if exact && (exact.valid? rescue false)
      row['entity_pid']=persistent_id(exact).to_i rescue row['entity_pid']
      return exact
    end
    cab=cnc_find_cabinet(row['pid']) rescue nil
    return nil unless cab && (cab.valid? rescue false)
    entities=cnc_direct_part_entities(cab,[])
    return nil if entities.empty?
    rr=cnc_norm_token(row['role']); rn=cnc_norm_token(row['name'])
    rl=row['length'].to_f; rw=row['width'].to_f; rt=row['thickness'].to_f
    scored=entities.map do |e|
      el,ew,et=cnc_entity_cut_dims(e)
      er=cnc_norm_token(cnc_part_attr(e,'role',''))
      en=cnc_norm_token(cnc_part_attr(e,'name',''))
      en=cnc_norm_token(e.name) if en.empty? && e.respond_to?(:name)
      dim=[(el-rl).abs+(ew-rw).abs,(el-rw).abs+(ew-rl).abs].min + (et-rt).abs*3.0
      role_penalty=(!rr.empty? && !er.empty? && rr!=er) ? 50.0 : 0.0
      name_penalty=(!rn.empty? && !en.empty? && rn!=en) ? 4.0 : 0.0
      [dim+role_penalty+name_penalty,e,dim,er,en]
    end.sort_by{|x|x[0]}
    best=scored[0]; second=scored[1]
    return nil unless best
    # Geometry must be essentially identical; if two candidates are equally good
    # we keep registry storage rather than guessing between repeated panels.
    return nil if best[2] > 2.5
    return nil if second && (second[0]-best[0]).abs < 0.25
    e=best[1]
    row['entity_pid']=persistent_id(e).to_i rescue 0
    e
  rescue => e
    puts("AJ CNC row→entity resolver: #{e.message}")
    nil
  end

  def cnc_attach_entity_ids!(cabinet, rows)
    Array(rows).each { |row| cnc_row_entity(row) if row.is_a?(Hash) }
    rows
  rescue
    rows
  end

  def cnc_row_identity(row)
    ep=row['entity_pid'].to_i
    return [row['pid'].to_i,'ENTITY',ep] if ep>0
    [row['pid'].to_i,'REGISTRY',cnc_registry_key(row)]
  rescue
    [row['pid'].to_i,'CODE',row['code'].to_s]
  end

  def cnc_registry_key(row)
    ep=row['entity_pid'].to_i
    return "ENTITY-#{ep}" if ep>0
    role=cnc_norm_token(row['role'])
    dims=[row['length'].to_f.round(3),row['width'].to_f.round(3),row['thickness'].to_f.round(3)].join('x')
    code=row['code'].to_s
    "#{code}|#{role}|#{dims}"
  rescue
    row['code'].to_s
  end

  def cnc_part_uid(entity, cabinet_pid = nil, code = nil)
    return '' unless entity && entity.valid?
    uid = entity.get_attribute(CNC_IR_DICT, 'part_id', '').to_s
    return uid unless uid.empty?
    project = project_data rescue {}
    seed = [project['id'], cabinet_pid, code, persistent_id(entity)].map(&:to_s).join('|')
    uid = "AJP-#{Digest::SHA1.hexdigest(seed)[0,16].upcase}"
    entity.set_attribute(CNC_IR_DICT, 'part_id', uid)
    uid
  rescue
    ''
  end

  # Some AJ production rows are generated parametrically and do not exist as a
  # dedicated child Group/Component. In that case CNC metadata is stored on the
  # real cabinet instance, keyed by part code. This makes every Cut List part
  # editable in CNC Studio instead of silently disappearing.
  def cnc_cabinet_part_registry(cabinet)
    return {} unless cabinet && (cabinet.valid? rescue false)
    raw=cabinet.get_attribute(CNC_IR_DICT,'part_registry_json','{}').to_s
    reg=JSON.parse(raw) rescue {}
    reg.is_a?(Hash) ? reg : {}
  rescue
    {}
  end

  def cnc_write_cabinet_part_registry(cabinet, registry)
    raise 'Korpusi nuk është i vlefshëm.' unless cabinet && (cabinet.valid? rescue false)
    cabinet.set_attribute(CNC_IR_DICT,'schema',CNC_IR_SCHEMA)
    cabinet.set_attribute(CNC_IR_DICT,'part_registry_json',JSON.generate(registry || {}))
    cabinet.set_attribute(CNC_IR_DICT,'registry_updated_at',Time.now.iso8601)
    true
  end

  def cnc_operations_for_entity(entity)
    return [] unless entity && entity.valid?
    raw = entity.get_attribute(CNC_IR_DICT, 'operations_json', '[]').to_s
    arr = JSON.parse(raw) rescue []
    arr.is_a?(Array) ? arr : []
  rescue
    []
  end

  def cnc_write_operations(entity, operations)
    raise 'Pjesa nuk është e vlefshme.' unless entity && entity.valid?
    entity.set_attribute(CNC_IR_DICT, 'schema', CNC_IR_SCHEMA)
    entity.set_attribute(CNC_IR_DICT, 'operations_json', JSON.generate(Array(operations)))
    entity.set_attribute(CNC_IR_DICT, 'revision', entity.get_attribute(CNC_IR_DICT, 'revision', 0).to_i + 1)
    entity.set_attribute(CNC_IR_DICT, 'updated_at', Time.now.iso8601)
    true
  end

  def cnc_part_storage(row)
    ent=cnc_row_entity(row) rescue nil
    return {'mode'=>'entity','entity'=>ent,'cabinet'=>nil} if ent && (ent.valid? rescue false)
    cab=cnc_find_cabinet(row['pid']) rescue nil
    return {'mode'=>'cabinet_registry','entity'=>nil,'cabinet'=>cab} if cab && (cab.valid? rescue false)
    {'mode'=>'none','entity'=>nil,'cabinet'=>nil}
  end

  def cnc_part_record(row)
    storage=cnc_part_storage(row)
    if storage['mode']=='entity'
      ent=storage['entity']
      return {
        'part_id'=>cnc_part_uid(ent,row['pid'],row['code']),
        'operations'=>cnc_operations_for_entity(ent),
        'revision'=>ent.get_attribute(CNC_IR_DICT,'revision',0).to_i,
        'storage'=>'ENTITY'
      }
    end
    if storage['mode']=='cabinet_registry'
      cab=storage['cabinet']; reg=cnc_cabinet_part_registry(cab)
      key=cnc_registry_key(row)
      rec=reg[key]
      # Backward compatibility: migrate older registry entries that used only code.
      if !rec.is_a?(Hash) && reg[row['code'].to_s].is_a?(Hash)
        rec=reg[row['code'].to_s]
        reg[key]=rec
      end
      unless rec.is_a?(Hash)
        project=project_data rescue {}
        seed=[project['id'],row['pid'],key,row['length'],row['width'],row['thickness']].map(&:to_s).join('|')
        rec={'part_id'=>"AJP-#{Digest::SHA1.hexdigest(seed)[0,16].upcase}",'operations'=>[],'revision'=>0}
        reg[key]=rec
        cnc_write_cabinet_part_registry(cab,reg)
      end
      return {'part_id'=>rec['part_id'].to_s,'operations'=>Array(rec['operations']),'revision'=>rec['revision'].to_i,'storage'=>'CABINET_REGISTRY'}
    end
    {'part_id'=>'','operations'=>[],'revision'=>0,'storage'=>'NONE'}
  rescue
    {'part_id'=>'','operations'=>[],'revision'=>0,'storage'=>'ERROR'}
  end

  def cnc_write_operations_for_row(row, operations)
    storage=cnc_part_storage(row)
    if storage['mode']=='entity'
      cnc_write_operations(storage['entity'],operations)
      return cnc_part_record(row)
    end
    if storage['mode']=='cabinet_registry'
      cab=storage['cabinet']; reg=cnc_cabinet_part_registry(cab)
      code=row['code'].to_s; key=cnc_registry_key(row)
      rec=reg[key].is_a?(Hash) ? reg[key] : (reg[code].is_a?(Hash) ? reg[code] : {})
      if rec['part_id'].to_s.empty?
        project=project_data rescue {}
        seed=[project['id'],row['pid'],key,row['length'],row['width'],row['thickness']].map(&:to_s).join('|')
        rec['part_id']="AJP-#{Digest::SHA1.hexdigest(seed)[0,16].upcase}"
      end
      rec['operations']=Array(operations)
      rec['revision']=rec['revision'].to_i+1
      rec['updated_at']=Time.now.iso8601
      reg[key]=rec
      cnc_write_cabinet_part_registry(cab,reg)
      return cnc_part_record(row)
    end
    raise 'Pjesa nuk ka storage të vlefshëm në SketchUp Workplace.'
  end

  def cnc_row_key(row)
    [row['pid'].to_i, row['code'].to_s]
  end

  def cnc_merge_ops_into_rows!(rows)
    Array(rows).each do |row|
      next if row['code'].to_s.empty? || row['pid'].to_i <= 0
      rec=cnc_part_record(row)
      base=Array(row['ops'])
      row['ops']=base+Array(rec['operations'])
      row['part_id']=rec['part_id']
      row['cnc_revision']=rec['revision']
      row['cnc_storage']=rec['storage']
    end
    rows
  rescue
    rows
  end

  def cnc_geometry_part_row(entity)
    role=cnc_part_attr(entity,'role','').to_s
    code=cnc_part_attr(entity,'code','').to_s
    code="WP-#{persistent_id(entity)}" if code.empty?
    name=cnc_part_attr(entity,'name','').to_s
    name=(entity.respond_to?(:name) ? entity.name.to_s : '') if name.empty?
    name=role.empty? ? 'Panel SketchUp' : role if name.empty?
    l=cnc_part_attr(entity,'cut_length_mm',0).to_f
    w=cnc_part_attr(entity,'cut_width_mm',0).to_f
    t=cnc_part_attr(entity,'cut_thickness_mm',0).to_f
    if l<=0 || w<=0 || t<=0
      b=entity.bounds
      dims=[b.width.to_mm,b.height.to_mm,b.depth.to_mm].map(&:to_f).sort.reverse
      l=dims[0] if l<=0
      w=dims[1] if w<=0
      t=dims[2] if t<=0
    end
    mat=cnc_part_attr(entity,'material','').to_s
    begin
      mat=entity.material.display_name.to_s if mat.empty? && entity.respond_to?(:material) && entity.material
    rescue
    end
    decor=cnc_part_attr(entity,'decor','').to_s
    category=cnc_part_attr(entity,'category','Panel').to_s
    hardware = role.start_with?('Hardware') || category.downcase.include?('hardware') || category.downcase.include?('mekan')
    {
      'code'=>code,'name'=>name,'role'=>role,'role_sq'=>(respond_to?(:part_role_sq) ? part_role_sq(role) : role),
      'length'=>l.round(3),'width'=>w.round(3),'thickness'=>t.round(3),'quantity'=>1,
      'material'=>mat,'decor'=>decor,'category'=>category,'nestable'=>!hardware,
      'edge'=>{},'edge_m'=>0.0,'ops'=>[],'source'=>'sketchup_workplace_geometry'
    }
  rescue
    nil
  end

  def cnc_rows_for_cabinet(inst, index)
    pid=persistent_id(inst)
    name=cnc_root_attr(inst,'name','').to_s
    begin
      d=cnc_entity_definition(inst)
      name=d.name.to_s if name.empty? && d && d.respond_to?(:name)
    rescue
    end
    name="Korpus #{index}" if name.empty?
    rows=[]
    if inst.is_a?(Sketchup::ComponentInstance)
      begin
        generated=dynamic_parts_for(inst)
        generated=production_material_truth_rows(inst,generated) if respond_to?(:production_material_truth_rows)
        rows=Array(generated).map { |r| r.merge({'position'=>index,'cabinet'=>name,'pid'=>pid}) }
      rescue => e
        puts("AJ CNC workplace production resolver fallback: #{e.message}")
      end
    end
    # Older/group-based workplace objects may not have a valid production template.
    # Fall back to the real part entities, never to an empty CNC list.
    if rows.empty?
      rows=cnc_direct_part_entities(inst,[]).map { |e| cnc_geometry_part_row(e) }.compact.map do |r|
        r.merge({'position'=>index,'cabinet'=>name,'pid'=>pid})
      end
    end
    cnc_attach_entity_ids!(inst,rows)
    rows
  rescue
    []
  end

  def cnc_panel_rows
    rows=[]
    cabinets=cnc_workspace_cabinets
    cabinets.each_with_index { |inst,idx| rows.concat(cnc_rows_for_cabinet(inst,idx+1)) }

    # Last-resort compatibility for models where the legacy Cut List can resolve
    # a cabinet that the workplace scan cannot classify.
    if rows.empty?
      begin
        rows=Array(cut_list_data['rows'])
      rescue
        rows=[]
      end
    end

    seen={}
    rows.select do |r|
      valid=r['nestable'] != false && r['pid'].to_i > 0 && !r['code'].to_s.empty? && r['length'].to_f > 0 && r['width'].to_f > 0
      key=cnc_row_identity(r)
      keep=valid && !seen[key]
      seen[key]=true if keep
      keep
    end
  end

  def cnc_row_payload(row)
    rec=cnc_part_record(row)
    project = project_data
    qty = [row['quantity'].to_i, 1].max
    barcodes = (1..qty).map { |copy| panel_barcode_id(row, copy, project) }
    {
      'pid'=>row['pid'].to_i,
      'entity_pid'=>row['entity_pid'].to_i,
      'position'=>row['position'].to_i,
      'cabinet'=>row['cabinet'].to_s,
      'code'=>row['code'].to_s,
      'name'=>row['name'].to_s,
      'role'=>row['role'].to_s,
      'material'=>row['material'].to_s,
      'decor'=>row['decor'].to_s,
      'length'=>row['length'].to_f,
      'width'=>row['width'].to_f,
      'thickness'=>row['thickness'].to_f,
      'quantity'=>qty,
      'part_id'=>rec['part_id'].to_s,
      'barcode'=>panel_barcode_id(row,nil,project),
      'barcodes'=>barcodes,
      'cnc_revision'=>rec['revision'].to_i,
      'cnc_storage'=>rec['storage'].to_s,
      'operations'=>Array(rec['operations']),
      'hardware_link'=>cnc_hardware_link_for_row(row),
      'front_cnc'=>cnc_front_cnc_metadata(row)
    }
  end


  # ---------------------------------------------------------------------------
  # CABINET 3D CAD SCENE v1.6.0
  # Sends the REAL SketchUp Workplace part boxes, transformed into model/world
  # coordinates. The HtmlDialog uses these boxes for orbit/pan/zoom and direct
  # part picking. This is visualization/selection only; it never changes geometry.
  # ---------------------------------------------------------------------------
  def cnc_local_bounds_for_entity(entity)
    d=cnc_entity_definition(entity)
    return d.bounds if d && d.respond_to?(:bounds)
    entity.bounds
  rescue
    nil
  end

  def cnc_transform_for_entity(entity)
    return entity.transformation if entity.respond_to?(:transformation)
    Geom::Transformation.new
  rescue
    Geom::Transformation.new
  end

  def cnc_box_corners_mm(entity, world_transform)
    bb=cnc_local_bounds_for_entity(entity)
    return [] unless bb
    min=bb.min; max=bb.max
    pts=[
      Geom::Point3d.new(min.x,min.y,min.z),
      Geom::Point3d.new(max.x,min.y,min.z),
      Geom::Point3d.new(max.x,max.y,min.z),
      Geom::Point3d.new(min.x,max.y,min.z),
      Geom::Point3d.new(min.x,min.y,max.z),
      Geom::Point3d.new(max.x,min.y,max.z),
      Geom::Point3d.new(max.x,max.y,max.z),
      Geom::Point3d.new(min.x,max.y,max.z)
    ]
    pts.map do |pt|
      q=pt.transform(world_transform)
      [q.x.to_mm.to_f.round(4),q.y.to_mm.to_f.round(4),q.z.to_mm.to_f.round(4)]
    end
  rescue
    []
  end

  # Extracts visible face outlines from the actual SketchUp part geometry so the
  # CNC CAD viewport can show curved/radius/custom panels, not only boxes.
  # A conservative polygon cap protects HtmlDialog payload size on very complex models.
  def cnc_collect_face_polygons_mm(entities, transform, out, limit)
    return out if out.length >= limit
    entities.to_a.each do |e|
      break if out.length >= limit
      next unless (e.valid? rescue false)
      if e.is_a?(Sketchup::Face)
        pts=e.outer_loop.vertices.map do |v|
          q=v.position.transform(transform)
          [q.x.to_mm.to_f.round(4),q.y.to_mm.to_f.round(4),q.z.to_mm.to_f.round(4)]
        end
        out << pts if pts.length >= 3
      elsif e.is_a?(Sketchup::Group) || e.is_a?(Sketchup::ComponentInstance)
        child=cnc_child_entities(e)
        next unless child
        cnc_collect_face_polygons_mm(child, transform * cnc_transform_for_entity(e), out, limit)
      end
    end
    out
  rescue
    out
  end

  def cnc_entity_face_polygons_mm(entity, world_transform, limit=240)
    d=cnc_entity_definition(entity)
    ents=d && d.respond_to?(:entities) ? d.entities : cnc_child_entities(entity)
    return [] unless ents
    cnc_collect_face_polygons_mm(ents, world_transform, [], limit)
  rescue
    []
  end

  def cnc_world_part_records(container, world_transform=nil, out=[])
    return out unless container && (container.valid? rescue false)
    current=world_transform || cnc_transform_for_entity(container)
    ents=cnc_child_entities(container)
    return out unless ents
    ents.to_a.each do |e|
      next unless (e.valid? rescue false)
      next unless e.is_a?(Sketchup::Group) || e.is_a?(Sketchup::ComponentInstance)
      child_tr=current * cnc_transform_for_entity(e)
      if cnc_part_marker?(e)
        out << {'entity'=>e,'transform'=>child_tr}
        next
      end
      # A nested AJ cabinet is shown as a separate cabinet, not flattened.
      next if cnc_explicit_cabinet?(e)
      cnc_world_part_records(e,child_tr,out)
    end
    out
  rescue
    out
  end

  def cnc_cabinet_scene_payload(inst, index, rows)
    pid=persistent_id(inst).to_i
    scene_parts=[]
    cnc_world_part_records(inst).each do |rec|
      e=rec['entity']
      code=cnc_part_attr(e,'code','').to_s
      code="WP-#{persistent_id(e)}" if code.empty?
      row=Array(rows).find{|r| r['pid'].to_i==pid && r['code'].to_s==code}
      corners=cnc_box_corners_mm(e,rec['transform'])
      next unless corners.length==8
      polygons=cnc_entity_face_polygons_mm(e,rec['transform'],240)
      scene_parts << {
        'pid'=>pid,
        'code'=>code,
        'name'=>(row ? row['name'].to_s : cnc_part_attr(e,'name','').to_s),
        'role'=>(row ? row['role'].to_s : cnc_part_attr(e,'role','').to_s),
        'part_id'=>(row ? row['part_id'].to_s : cnc_part_uid(e,pid,code)),
        'operations'=>(row ? Array(row['operations']).length : cnc_operations_for_entity(e).length),
        'corners'=>corners,
        'polygons'=>polygons,
        'mesh_limited'=>(polygons.length >= 240)
      }
    end
    all_points=scene_parts.flat_map{|x|Array(x['corners'])}
    bounds=nil
    unless all_points.empty?
      xs=all_points.map{|p|p[0].to_f}; ys=all_points.map{|p|p[1].to_f}; zs=all_points.map{|p|p[2].to_f}
      bounds={'min'=>[xs.min,ys.min,zs.min],'max'=>[xs.max,ys.max,zs.max]}
    end
    {
      'pid'=>pid,
      'position'=>index,
      'name'=>cnc_root_attr(inst,'name',"Korpus #{index}").to_s,
      'parts'=>scene_parts,
      'bounds'=>bounds,
      'source'=>'SKETCHUP_WORLD_GEOMETRY'
    }
  rescue => e
    {'pid'=>(persistent_id(inst).to_i rescue 0),'position'=>index,'name'=>"Korpus #{index}",'parts'=>[],'bounds'=>nil,'source'=>'SCENE_ERROR','error'=>e.message}
  end

  def cnc_studio_payload
    rows = cnc_panel_rows.map { |r| cnc_row_payload(r) }
    selected = selected_cabinet_instance rescue nil
    workplace_cabinets=cnc_workspace_cabinets
    cabinets_payload=workplace_cabinets.each_with_index.map do |c,i|
      pid=persistent_id(c)
      name=cnc_root_attr(c,'name','').to_s
      d=cnc_entity_definition(c)
      name=d.name.to_s if name.empty? && d && d.respond_to?(:name)
      {
        'pid'=>pid,'position'=>i+1,'name'=>(name.empty? ? "Korpus #{i+1}" : name),
        'code'=>cnc_root_attr(c,'code','').to_s,
        'source'=>cnc_root_attr(c,'source','workplace').to_s,
        'parts'=>rows.count{|r|r['pid'].to_i==pid.to_i}
      }
    end
    {
      'schema'=>CNC_IR_SCHEMA,
      'cnc_build'=>CNC_STUDIO_BUILD,
      'version'=>EXTENSION_VERSION,
      'resolver'=>'SKETCHUP_WORKPLACE_V1_2_PRODUCTION_PLUS_REGISTRY',
      'project'=>project_data,
      'cabinets'=>cabinets_payload,
      'parts'=>rows,
      'cabinet_scene'=>workplace_cabinets.each_with_index.map { |c,i| cnc_cabinet_scene_payload(c,i+1,rows) },
      'machines'=>cnc_machine_profiles_for_ui,
      'boring_head_presets'=>CNC_BORING_HEAD_PRESETS,
      'cam_programs'=>CNC_CAM_PROGRAMS,
      'cam_bridges'=>CNC_CAM_BRIDGES,
      'operation_defaults'=>CNC_OPERATION_DEFAULTS,
      'connector_recipes'=>(const_defined?(:CNC_CONNECTOR_RECIPES) ? cnc_connector_recipes_for_ui : []),
      'front_models'=>(const_defined?(:CNC_FRONT_MODELS) ? CNC_FRONT_MODELS.map{|m| {'code'=>m['code'],'name'=>m['name'],'family'=>m['family']} } : []),
      'tool_library'=>CNC_TOOL_LIBRARY,
      'head_setup'=>cnc_load_head_setup(CNC_MACHINE_PROFILES.first['id']),
      'selected_cabinet_pid'=>(selected ? persistent_id(selected) : nil),
      'summary'=>{
        'cabinets'=>cabinets_payload.length,
        'parts'=>rows.length,
        'pieces'=>rows.sum { |p| p['quantity'].to_i },
        'operations'=>rows.sum { |p| Array(p['operations']).length },
        'barcodes'=>rows.sum { |p| Array(p['barcodes']).length },
        'machines'=>CNC_MACHINE_PROFILES.length,
        'cam_programs'=>CNC_CAM_PROGRAMS.length,
        'tools'=>CNC_TOOL_LIBRARY.length,
        'operation_types'=>CNC_OPERATION_DEFAULTS.length
      }
    }
  end

  def cnc_expand_points(op)
    count = [[op['count'].to_i, 1].max, 500].min
    x = op['x_mm'].to_f
    y = op['y_mm'].to_f
    pitch = op['pitch_mm'].to_f
    axis = op['axis'].to_s.upcase == 'X' ? 'X' : 'Y'
    (0...count).map do |i|
      axis == 'X' ? [x + i*pitch, y] : [x, y + i*pitch]
    end
  end

  def cnc_validate_operation(op, part, machine_id = nil)
    errors=[]; warnings=[]
    l=part['length'].to_f; w=part['width'].to_f; t=part['thickness'].to_f
    typ=op['type'].to_s.upcase
    definition=CNC_OPERATION_DEFAULTS[typ] || {}
    kind=definition['kind'].to_s.upcase
    face=op['face'].to_s.upcase
    machine=cnc_machine_profile(machine_id || op['machine_id'])

    errors << 'Dimensionet e pjesës nuk janë valide.' if l<=0 || w<=0 || t<=0
    errors << "Makina #{machine['maker']} nuk e ka faqen #{face} në profil." unless Array(machine['faces']).include?(face)
    errors << "Profili i makinës nuk deklaron operacionin #{typ}." unless Array(machine['ops']).include?(typ)

    depth=op['depth_mm'].to_f
    errors << 'Thellësia duhet të jetë > 0 mm.' if depth<=0
    if %w[TOP BOTTOM].include?(face) && depth>t+0.5 && !op['through']
      errors << "Thellësia #{depth.round(2)} mm kalon trashësinë #{t.round(2)} mm."
    end

    case kind
    when 'DRILL'
      d=op['diameter_mm'].to_f
      errors << 'Diametri duhet të jetë > 0 mm.' if d<=0
      r=d/2.0
      cnc_expand_points(op).each_with_index do |(x,y),idx|
        if %w[TOP BOTTOM].include?(face)
          errors << "Vrima #{idx+1} del jashtë panelit (X #{x.round(2)}, Y #{y.round(2)})." if x-r < -0.01 || y-r < -0.01 || x+r > l+0.01 || y+r > w+0.01
        else
          edge_len=%w[LEFT RIGHT].include?(face) ? w : l
          errors << "Vrima edge #{idx+1} del jashtë gjatësisë së faqes." if x-r < -0.01 || x+r > edge_len+0.01
          errors << "Vrima edge #{idx+1} del jashtë trashësisë." if y-r < -0.01 || y+r > t+0.01
        end
      end
    when 'LINE'
      gw=op['width_mm'].to_f; gl=op['length_mm'].to_f
      errors << 'Gjerësia e kanalit/frezimit duhet të jetë > 0 mm.' if gw<=0
      errors << 'Gjatësia e kanalit/frezimit duhet të jetë > 0 mm.' if gl<=0
      x=op['x_mm'].to_f; y=op['y_mm'].to_f
      if %w[TOP BOTTOM].include?(face)
        if op['axis'].to_s.upcase=='X'
          errors << 'Frezimi linear del jashtë panelit.' if x<0 || x+gl>l || y-gw/2.0<0 || y+gw/2.0>w
        else
          errors << 'Frezimi linear del jashtë panelit.' if y<0 || y+gl>w || x-gw/2.0<0 || x+gw/2.0>l
        end
      end
    when 'RECT'
      pw=op['width_mm'].to_f; ph=op['height_mm'].to_f; x=op['x_mm'].to_f; y=op['y_mm'].to_f
      errors << 'Zona duhet të ketë gjerësi/lartësi > 0.' if pw<=0 || ph<=0
      errors << 'Zona e frezimit del jashtë panelit.' if %w[TOP BOTTOM].include?(face) && (x<0 || y<0 || x+pw>l || y+ph>w)
    when 'ARC'
      r=op['radius_mm'].to_f
      errors << 'Radiusi duhet të jetë > 0 mm.' if r<=0
    when 'PATH'
      pts=Array(op['path_points'])
      errors << 'Toolpath-i duhet të ketë së paku 2 pika.' if pts.length < 2
      pts.each_with_index do |pt,idx|
        next unless pt.is_a?(Array) && pt.length>=2
        x=pt[0].to_f; y=pt[1].to_f
        errors << "Pika #{idx+1} e toolpath-it del jashtë panelit (X #{x.round(2)}, Y #{y.round(2)})." if %w[TOP BOTTOM].include?(face) && (x < -0.01 || y < -0.01 || x > l+0.01 || y > w+0.01)
      end
      if op['tool_strategy'].to_s.upcase.include?('POCKET')
        warnings << 'Pocket boundary kërkon strategji të verifikuar të pastrimit/rasterit në CAM/postprocessor; DXF ruan kufirin dhe thellësinë.'
      end
    when 'CONTOUR'
      # Contours use the real part boundary or a user-defined contour; exact path
      # collision is validated by the downstream CAM/postprocessor when available.
      warnings << 'Konturi kërkon verifikim të kompensimit të veglës dhe lead-in/out në CAM/postprocessor.'
    end

    tool_id=op['tool_id'].to_s
    errors << 'Cakto veglën/burgjinë për operacionin.' if tool_id.empty?
    tool=CNC_TOOL_LIBRARY.find{|t|t['id'].to_s==tool_id}
    warnings << "Vegla #{tool_id} nuk gjendet në Tool Library." unless tool
    if tool && %w[LINE PATH].include?(kind) && tool['diameter_mm'].to_f>0 && op['width_mm'].to_f>0 && tool['diameter_mm'].to_f>op['width_mm'].to_f+0.01 && tool['kind'].to_s!='SAW'
      errors << "Vegla Ø#{tool['diameter_mm']} mm është më e madhe se kanali #{op['width_mm']} mm."
    end
    warnings << 'Vegla është CUSTOM; verifiko ID, diametrin, holder-in dhe orientimin real në CNC.' if tool_id=='CUSTOM'
    warnings << 'Profili i makinës është bridge/draft; kërkon sample/postprocesor të verifikuar para prodhimit real.' unless %w[machine_tested configurable].include?(machine['verification'].to_s)
    warnings << 'Preset-i i pajisjes është demonstrativ/jo i verifikuar. Dimensionet duhet të kontrollohen sipas kodit real të hardware-it.' if op['recipe_status'].to_s.start_with?('DEMO')
    {'ok'=>errors.empty?,'errors'=>errors.uniq,'warnings'=>warnings.uniq,'machine'=>machine,'kind'=>kind,'tool'=>tool}
  end

  def cnc_find_row(pid, code, entity_pid=nil)
    ep=entity_pid.to_i
    all=cnc_panel_rows.select { |r| r['pid'].to_i == pid.to_i }
    if ep>0
      exact=all.find{|r|r['entity_pid'].to_i==ep}
      return exact if exact
    end
    rows=all.select{|r|r['code'].to_s==code.to_s}
    return rows.first if rows.length<=1
    # Duplicate production codes are legal. Without entity_pid we refuse to
    # silently redirect machining to another physical panel.
    nil
  end

  def cnc_apply_operation(req)
    pid=req['pid'].to_i; code=req['code'].to_s
    row=cnc_find_row(pid,code,req['entity_pid'])
    raise 'Pjesa nuk u gjet në SketchUp Workplace / production BOM.' unless row
    op,validation,rec=cnc_build_operation_for_row(row,req)
    raise validation['errors'].join("\n") unless validation['ok']

    ops=Array(rec['operations']).map{|x|x.is_a?(Hash) ? x.dup : x}
    existing=ops.index{|x|x['operation_id'].to_s==op['operation_id'].to_s}
    existing ? ops[existing]=op : ops << op

    model=Sketchup.active_model
    model.start_operation('AJ CNC - Apliko operacion',true)
    cnc_write_operations_for_row(row,ops)
    model.commit_operation
    {'ok'=>true,'part'=>cnc_row_payload(row),'operation'=>op,'validation'=>validation}
  rescue => e
    model.abort_operation rescue nil
    raise e
  end

  def cnc_delete_operation(req)
    pid=req['pid'].to_i; code=req['code'].to_s; op_id=req['operation_id'].to_s
    row=cnc_find_row(pid,code,req['entity_pid']); raise 'Pjesa nuk u gjet.' unless row
    rec=cnc_part_record(row); ops=Array(rec['operations']).map{|x|x.is_a?(Hash) ? x.dup : x}
    before=ops.length; ops.reject!{|x|x['operation_id'].to_s==op_id}
    raise 'Operacioni nuk u gjet.' if ops.length==before
    model=Sketchup.active_model; model.start_operation('AJ CNC - Fshi operacion',true); cnc_write_operations_for_row(row,ops); model.commit_operation
    {'ok'=>true,'part'=>cnc_row_payload(row)}
  rescue => e
    model.abort_operation rescue nil
    raise e
  end

  def cnc_clear_part(req)
    pid=req['pid'].to_i; code=req['code'].to_s
    row=cnc_find_row(pid,code,req['entity_pid']); raise 'Pjesa nuk u gjet.' unless row
    model=Sketchup.active_model; model.start_operation('AJ CNC - Pastro operacionet',true); cnc_write_operations_for_row(row,[]); model.commit_operation
    {'ok'=>true,'part'=>cnc_row_payload(row)}
  rescue => e
    model.abort_operation rescue nil
    raise e
  end

  def cnc_focus_part(req)
    pid=req['pid'].to_i; code=req['code'].to_s
    inst=cnc_find_cabinet(pid); raise 'Korpusi nuk u gjet në SketchUp Workplace.' unless inst
    model=Sketchup.active_model
    model.selection.clear
    model.selection.add(inst)
    model.active_view.zoom(inst)
    row=cnc_find_row(pid,code,req['entity_pid'])
    {'ok'=>true,'message'=>"Korpusi u fokusua. Pjesa: #{row ? row['name'] : code}"}
  end

  def cnc_scan_barcode(code)
    token=code.to_s.strip.upcase
    raise 'Shkruaj ose skano barkodin.' if token.empty?
    project=project_data
    cnc_panel_rows.each do |row|
      base=panel_barcode_id(row,nil,project).upcase
      qty=[row['quantity'].to_i,1].max
      if token==base
        return {'ok'=>true,'copy'=>nil,'part'=>cnc_row_payload(row)}
      end
      1.upto(qty) do |copy|
        bc=panel_barcode_id(row,copy,project).upcase
        return {'ok'=>true,'copy'=>copy,'part'=>cnc_row_payload(row)} if token==bc
      end
    end
    raise "Barkodi nuk u gjet në projektin aktual: #{token}"
  end

  def cnc_select_from_sketchup
    selection=Sketchup.active_model.selection.to_a
    raise 'Zgjidh një panel ose korpus në SketchUp, pastaj kliko ZGJIDH NGA SKETCHUP.' if selection.empty?
    rows=cnc_panel_rows
    selection.each do |entity|
      eid=persistent_id(entity).to_i rescue 0
      next if eid<=0
      rows.each do |row|
        part=cnc_row_entity(row) rescue nil
        if part && (persistent_id(part).to_i rescue 0)==eid
          return {'ok'=>true,'part'=>cnc_row_payload(row),'selected'=>'part'}
        end
      end
      row=rows.find{|r|r['pid'].to_i==eid}
      return {'ok'=>true,'part'=>cnc_row_payload(row),'selected'=>'cabinet'} if row
    end
    raise 'Selektimi i SketchUp nuk u përputh me panel/korpus të resolver-it CNC.'
  end


  # ---------------------------------------------------------------------------
  # SMART SYSTEM 32 — paired left/right cabinet sides
  # Creates matching front/rear rows on BOTH cabinet side panels. The rows share
  # a pair_id and phase so the cabinet remains aligned. Values remain editable.
  # ---------------------------------------------------------------------------
  def cnc_side_panel_kind(row)
    s=[row['role'],row['name'],row['code']].join(' ').downcase
    return 'LEFT' if s.include?('sideleft') || s.include?('side left') || s.include?('left side') || s.include?('ansore majt') || s.include?('majtas') || s.include?('side-l')
    return 'RIGHT' if s.include?('sideright') || s.include?('side right') || s.include?('right side') || s.include?('ansore djatht') || s.include?('djathtas') || s.include?('side-r')
    return 'SIDE' if s.include?('side') || s.include?('ansor')
    nil
  end

  def cnc_system32_side_rows(pid)
    rows=cnc_panel_rows.select{|r|r['pid'].to_i==pid.to_i}
    sides=rows.select{|r| !cnc_side_panel_kind(r).nil?}
    if sides.length < 2
      candidates=rows.select{|r| r['thickness'].to_f>0 && r['thickness'].to_f<=40 && r['length'].to_f>300 && r['width'].to_f>150}
      candidates=candidates.sort_by{|r| -(r['length'].to_f*r['width'].to_f)}
      if candidates.length>=2
        a,b=candidates[0],candidates[1]
        same=(a['length'].to_f-b['length'].to_f).abs<=2.0 && (a['width'].to_f-b['width'].to_f).abs<=2.0 && (a['thickness'].to_f-b['thickness'].to_f).abs<=0.5
        sides=[a,b] if same
      end
    end
    sides[0,2]
  end

  # Chooses the large panel face that points toward the cabinet interior by
  # comparing the two local thickness-face centres in world coordinates against
  # the cabinet centre. This keeps LEFT/RIGHT side rows on their inward faces
  # even when the cabinet is moved or rotated in SketchUp.
  def cnc_system32_interior_face(row)
    inst=cnc_find_cabinet(row['pid'])
    return 'TOP' unless inst
    code=row['code'].to_s
    rec=cnc_world_part_records(inst).find do |x|
      e=x['entity']; c=cnc_part_attr(e,'code','').to_s; c="WP-#{persistent_id(e)}" if c.empty?
      c==code
    end
    return 'TOP' unless rec
    e=rec['entity']; tr=rec['transform']; bb=cnc_local_bounds_for_entity(e)
    return 'TOP' unless bb
    min=bb.min; max=bb.max
    cx=(min.x+max.x)/2.0; cy=(min.y+max.y)/2.0
    p_bottom=Geom::Point3d.new(cx,cy,min.z).transform(tr)
    p_top=Geom::Point3d.new(cx,cy,max.z).transform(tr)
    pts=cnc_world_part_records(inst).flat_map{|x|cnc_box_corners_mm(x['entity'],x['transform'])}
    return 'TOP' if pts.empty?
    wc=[pts.sum{|q|q[0].to_f}/pts.length,pts.sum{|q|q[1].to_f}/pts.length,pts.sum{|q|q[2].to_f}/pts.length]
    mm=lambda{|pt|[pt.x.to_mm.to_f,pt.y.to_mm.to_f,pt.z.to_mm.to_f]}
    b=mm.call(p_bottom); t=mm.call(p_top)
    db=(b[0]-wc[0])**2+(b[1]-wc[1])**2+(b[2]-wc[2])**2
    dt=(t[0]-wc[0])**2+(t[1]-wc[1])**2+(t[2]-wc[2])**2
    dt<=db ? 'TOP' : 'BOTTOM'
  rescue
    'TOP'
  end

  def cnc_system32_operation(row, rail, req, pair_id, side_index)
    l=[row['length'].to_f,1.0].max
    w=[row['width'].to_f,1.0].max
    pitch=[req['pitch_mm'].to_f,1.0].max
    start=[req['start_mm'].to_f,0.0].max
    finish=[req['end_mm'].to_f,0.0].max
    edge=[req['edge_offset_mm'].to_f,0.0].max
    usable=l-start-finish
    raise "System32: interval jo valid në #{row['name']} (L=#{l.round(1)})." if usable < 0
    count=(usable/pitch).floor+1
    raise "System32: nuk ka hapësirë për vrima në #{row['name']}." if count<=0
    y = rail=='FRONT' ? edge : (w-edge)
    y=cnc_clamp(y,0.0,w)
    {
      'type'=>'SYSTEM32',
      'pid'=>row['pid'],'code'=>row['code'],
      'machine_id'=>req['machine_id'].to_s,
      'side_mode'=>'MANUAL','face'=>cnc_system32_interior_face(row),
      'position_mode'=>'MANUAL',
      'tool_mode'=>'AUTO',
      'diameter_mm'=>(req['diameter_mm'].to_f>0 ? req['diameter_mm'].to_f : 5.0),
      'depth_mm'=>(req['depth_mm'].to_f>0 ? req['depth_mm'].to_f : [12.0,row['thickness'].to_f-1.0].min),
      'axis'=>'X','x_mm'=>start,'y_mm'=>y,'count'=>count,'pitch_mm'=>pitch,
      'source'=>'SMART_SYSTEM32_V159',
      'system32_pair_id'=>pair_id,
      'system32_rail'=>rail,
      'assembly_face'=>'INTERIOR',
      'interior_face_method'=>'WORLD_CABINET_CENTER',
      'side_index'=>side_index
    }
  end

  def cnc_system32_cabinet(req)
    pid=req['pid'].to_i
    sides=cnc_system32_side_rows(pid)
    raise 'SMART SYSTEM32 kërkon dy ansore të korpusit. Nuk u identifikuan sigurt dy panele anësore.' if sides.length<2
    pair_id="S32-#{SecureRandom.hex(5).upcase}"
    plan=[]
    sides.each_with_index do |row,side_index|
      %w[FRONT REAR].each do |rail|
        spec=cnc_system32_operation(row,rail,req,pair_id,side_index)
        op,validation,_rec=cnc_build_operation_for_row(row,spec)
        op['system32_pair_id']=pair_id
        op['system32_rail']=rail
        op['assembly_face']='INTERIOR'
        op['recipe_status']='SMART_SYSTEM32'
        plan << {'pid'=>row['pid'],'code'=>row['code'],'entity_pid'=>row['entity_pid'].to_i,'part'=>row['name'],'role'=>row['role'],'operation'=>op,'validation'=>validation}
      end
    end
    apply=req['apply'] ? true : false
    if apply
      model=Sketchup.active_model
      model.start_operation('AJ CNC - Smart System32 dy ansoret',true)
      plan.group_by{|x|[x['pid'].to_i,x['code'].to_s,x['entity_pid'].to_i]}.each do |(ppid,pcode,peid),items|
        row=cnc_find_row(ppid,pcode,peid); next unless row
        rec=cnc_part_record(row)
        ops=Array(rec['operations']).map{|x|x.is_a?(Hash) ? x.dup : x}
        ops.reject!{|x| x['source'].to_s=='SMART_SYSTEM32_V159'}
        items.each do |item|
          op=item['operation']
          ops << op if op && item.dig('validation','ok')
        end
        cnc_write_operations_for_row(row,ops)
      end
      model.commit_operation
    end
    {
      'ok'=>true,'applied'=>apply,'pid'=>pid,'pair_id'=>pair_id,
      'side_parts'=>sides.map{|r|{'code'=>r['code'],'name'=>r['name'],'role'=>r['role'],'length'=>r['length'],'width'=>r['width']}},
      'plan'=>plan,'operations'=>plan.count{|x|x['operation']},'errors'=>plan.count{|x|!x.dig('validation','ok')}
    }
  rescue => e
    model.abort_operation rescue nil
    raise e
  end

  # ---------------------------------------------------------------------------
  # MECHANISM-LINKED HINGES v1.6.0
  # Priority: front.opening_side -> hardware_config_json -> generated HardwareHinge.
  # If no real mechanism/opening side exists, CNC does not guess the hinge side.
  # ---------------------------------------------------------------------------
  def cnc_front_row?(row)
    text=[row['role'],row['name'],row['code']].join(' ').downcase
    front=(text.include?('front') || text.include?('door') || text.include?('der'))
    drawer=(text.include?('drawer') || text.include?('sirtar'))
    front && !drawer
  rescue
    false
  end

  def cnc_normalized_code(value)
    value.to_s.upcase.gsub(/[^A-Z0-9]/,'')
  end

  def cnc_front_axis_layout(row)
    l=[row['length'].to_f,1.0].max; w=[row['width'].to_f,1.0].max
    ent=cnc_row_entity(row) rescue nil
    horizontal=0.0; vertical=0.0
    if ent && (ent.valid? rescue false)
      begin
        bb=ent.bounds
        axes=respond_to?(:hinge_front_axes,true) ? hinge_front_axes(ent) : nil
        horizontal= if axes && axes['width_axis']==:y
          (bb.max.y-bb.min.y).to_mm.abs
        else
          (bb.max.x-bb.min.x).to_mm.abs
        end
        vertical=(bb.max.z-bb.min.z).to_mm.abs
      rescue
        horizontal=0.0; vertical=0.0
      end
    end
    if horizontal>1.0 && vertical>1.0
      direct=(l-horizontal).abs+(w-vertical).abs
      swapped=(l-vertical).abs+(w-horizontal).abs
      h_axis=direct<=swapped ? 'X' : 'Y'
    else
      h_axis=l>=w ? 'Y' : 'X'
      horizontal=h_axis=='X' ? l : w
      vertical=h_axis=='X' ? w : l
    end
    v_axis=h_axis=='X' ? 'Y' : 'X'
    {'horizontal_axis'=>h_axis,'vertical_axis'=>v_axis,'horizontal_mm'=>horizontal,'vertical_mm'=>vertical}
  end

  def cnc_hinge_assignment_for_row(row)
    return {} unless cnc_front_row?(row)
    inst=cnc_find_cabinet(row['pid'])
    return {} unless inst && (inst.valid? rescue false)
    ent=cnc_row_entity(row) rescue nil
    direct=ent ? cnc_part_attr(ent,'opening_side','').to_s.downcase : ''
    definition=cnc_entity_definition(inst)
    cfg=(definition && respond_to?(:hardware_config_for,true)) ? hardware_config_for(definition) : {'hinges'=>{}}
    hinges=cfg.is_a?(Hash) && cfg['hinges'].is_a?(Hash) ? cfg['hinges'] : {}
    assignment=hinges[row['code'].to_s]
    unless assignment.is_a?(Hash)
      norm=cnc_normalized_code(row['code'])
      pair=hinges.find do |k,_v|
        kn=cnc_normalized_code(k)
        !kn.empty? && !norm.empty? && (kn==norm || kn.end_with?(norm) || norm.end_with?(kn))
      end
      assignment=pair && pair[1]
    end
    assignment=assignment.is_a?(Hash) ? assignment.dup : {}
    side=%w[left right top bottom].include?(direct) ? direct : assignment['side'].to_s.downcase
    source=%w[left right top bottom].include?(direct) ? 'FRONT_OPENING_SIDE' : (assignment.empty? ? '' : 'HARDWARE_CONFIG')

    if !%w[left right top bottom].include?(side)
      target=cnc_normalized_code(row['code'])
      hw=cnc_direct_part_entities(inst,[]).find do |e|
        role=cnc_part_attr(e,'role','').to_s
        next false unless role=='HardwareHinge'
        tp=cnc_normalized_code(cnc_part_attr(e,'target_part',''))
        tp==target && !tp.empty?
      end
      if hw
        hs=cnc_part_attr(hw,'hinge_side','').to_s.downcase
        if %w[left right top bottom].include?(hs)
          side=hs; source='HARDWARE_GEOMETRY'
          assignment['preset_code']=cnc_part_attr(hw,'hardware_preset','').to_s if assignment['preset_code'].to_s.empty?
        end
      end
    end
    return {} unless %w[left right top bottom].include?(side)

    preset_code=assignment['preset_code'].to_s
    preset=(respond_to?(:aux_preset,true) && !preset_code.empty?) ? (aux_preset('hinges',preset_code) || {}) : {}
    count=assignment['count'].to_i
    if count<=0
      vertical=cnc_front_axis_layout(row)['vertical_mm'].to_f
      count=respond_to?(:hardware_assignment_count_for_height,true) ? hardware_assignment_count_for_height(vertical) : (vertical<=900 ? 2 : (vertical<=1500 ? 3 : (vertical<=2200 ? 4 : 5)))
    end
    {
      'side'=>side,'preset_code'=>preset_code,'count'=>count,'source'=>source,
      'manufacturer'=>preset['manufacturer'].to_s,'model'=>preset['model'].to_s,
      'preset'=>preset
    }
  rescue => e
    puts("AJ CNC hinge link warning: #{e.message}")
    {}
  end

  def cnc_hinge_cup_spec(row, ctx, machine_id)
    preset=ctx['preset'].is_a?(Hash) ? ctx['preset'] : {}
    dia=preset['cup_diameter_mm'].to_f; dia=35.0 if dia<=0
    depth=preset['cup_depth_mm'].to_f; depth=12.5 if depth<=0
    edge=preset['cup_edge_distance_mm'].to_f; edge=5.0 if edge<=0
    center=dia/2.0+edge
    top=preset['top_offset_mm'].to_f; top=100.0 if top<=0
    bottom=preset['bottom_offset_mm'].to_f; bottom=100.0 if bottom<=0
    count=[ctx['count'].to_i,1].max
    l=[row['length'].to_f,1.0].max; w=[row['width'].to_f,1.0].max
    layout=cnc_front_axis_layout(row); side=ctx['side'].to_s
    h_axis=layout['horizontal_axis']; v_axis=layout['vertical_axis']
    h_len=h_axis=='X' ? l : w; v_len=v_axis=='X' ? l : w
    first=[bottom,[v_len-2.0,0.0].max].min
    last=[v_len-top,first].max
    pitch=count>1 ? (last-first)/(count-1).to_f : 0.0
    x=0.0; y=0.0; axis=v_axis
    if %w[left right].include?(side)
      fixed=side=='left' ? center : [h_len-center,0.0].max
      if h_axis=='X'; x=fixed; y=first; else y=fixed; x=first; end
    else
      fixed=side=='bottom' ? center : [v_len-center,0.0].max
      axis=h_axis
      if v_axis=='X'; x=fixed; y=[bottom,[h_len-2.0,0.0].max].min; else y=fixed; x=[bottom,[h_len-2.0,0.0].max].min; end
      first_h=axis=='X' ? x : y
      last_h=[h_len-top,first_h].max
      pitch=count>1 ? (last_h-first_h)/(count-1).to_f : 0.0
    end
    {
      'type'=>'HINGE_CUP','pid'=>row['pid'],'code'=>row['code'],'machine_id'=>machine_id.to_s,
      'side_mode'=>'MANUAL','face'=>'TOP','position_mode'=>'MANUAL','tool_mode'=>'AUTO',
      'diameter_mm'=>dia,'depth_mm'=>[depth,[row['thickness'].to_f-0.5,0.5].max].min,
      'x_mm'=>x.round(3),'y_mm'=>y.round(3),'count'=>count,'pitch_mm'=>pitch.round(3),'axis'=>axis,
      'hinge_side'=>side,'opening_side'=>side,'hardware_code'=>ctx['preset_code'].to_s,
      'hardware_preset'=>ctx['preset_code'].to_s,'hardware_source'=>ctx['source'].to_s,
      'mechanism_linked'=>true,'assembly_face'=>'DOOR_INNER','source'=>'MECHANISM_LINK_V160',
      'auto_plan_key'=>"HINGE_CUP:#{row['code']}"
    }
  end

  def cnc_hinge_target_row(rows, side)
    case side.to_s
    when 'left'
      rows.find{|r|cnc_side_panel_kind(r)=='LEFT'}
    when 'right'
      rows.find{|r|cnc_side_panel_kind(r)=='RIGHT'}
    when 'top'
      rows.find{|r|[r['role'],r['name']].join(' ').downcase =~ /(top|tavan)/}
    when 'bottom'
      rows.find{|r|[r['role'],r['name']].join(' ').downcase =~ /(bottom|fund)/}
    end
  rescue
    nil
  end

  def cnc_hinge_plate_spec(side_row, front_row, ctx, cup_spec, machine_id)
    l=[side_row['length'].to_f,1.0].max; w=[side_row['width'].to_f,1.0].max
    vertical_axis=l>=w ? 'X' : 'Y'
    front_layout=cnc_front_axis_layout(front_row)
    cup_axis=cup_spec['axis'].to_s
    vertical_start= if cup_axis==front_layout['vertical_axis']
      cup_axis=='X' ? cup_spec['x_mm'].to_f : cup_spec['y_mm'].to_f
    else
      100.0
    end
    front_offset=37.0
    x=vertical_axis=='X' ? vertical_start : front_offset
    y=vertical_axis=='X' ? front_offset : vertical_start
    {
      'type'=>'HINGE_PLATE','pid'=>side_row['pid'],'code'=>side_row['code'],'machine_id'=>machine_id.to_s,
      'side_mode'=>'MANUAL','face'=>cnc_system32_interior_face(side_row),'position_mode'=>'MANUAL','tool_mode'=>'AUTO',
      'diameter_mm'=>5.0,'depth_mm'=>[12.0,[side_row['thickness'].to_f-0.5,0.5].max].min,
      'x_mm'=>x.round(3),'y_mm'=>y.round(3),'count'=>cup_spec['count'].to_i,'pitch_mm'=>cup_spec['pitch_mm'].to_f.round(3),'axis'=>vertical_axis,
      'hinge_side'=>ctx['side'].to_s,'opening_side'=>ctx['side'].to_s,'hardware_code'=>ctx['preset_code'].to_s,
      'hardware_preset'=>ctx['preset_code'].to_s,'hardware_source'=>ctx['source'].to_s,
      'target_front_code'=>front_row['code'].to_s,'mechanism_linked'=>true,'assembly_face'=>'CABINET_INTERIOR',
      'source'=>'MECHANISM_LINK_V160','auto_plan_key'=>"HINGE_PLATE:#{front_row['code']}"
    }
  end

  def cnc_hardware_link_for_row(row)
    ctx=cnc_hinge_assignment_for_row(row)
    return {} if ctx.empty?
    {'kind'=>'HINGE','opening_side'=>ctx['side'],'preset_code'=>ctx['preset_code'],'count'=>ctx['count'],
     'source'=>ctx['source'],'manufacturer'=>ctx['manufacturer'],'model'=>ctx['model']}
  rescue
    {}
  end

  def cnc_mechanism_hinge_plan(rows, machine_id)
    plan=[]
    Array(rows).select{|r|cnc_front_row?(r)}.each do |front|
      ctx=cnc_hinge_assignment_for_row(front)
      if ctx.empty?
        plan << {'pid'=>front['pid'],'code'=>front['code'],'entity_pid'=>front['entity_pid'].to_i,'part'=>front['name'],'role'=>front['role'],
                 'warning'=>'Bagllama nuk u hamendësua: apliko mekanizmin te fronti në SketchUp ose caktoje manualisht në CNC.'}
        next
      end
      begin
        cup_spec=cnc_hinge_cup_spec(front,ctx,machine_id)
        cup,validation,_rec=cnc_build_operation_for_row(front,cup_spec)
        cup['auto_plan_key']=cup_spec['auto_plan_key']; cup['recipe_status']='MECHANISM_LINKED'
        plan << {'pid'=>front['pid'],'code'=>front['code'],'entity_pid'=>front['entity_pid'].to_i,'part'=>front['name'],'role'=>front['role'],'operation'=>cup,'validation'=>validation,
                 'mechanism'=>cnc_hardware_link_for_row(front)}
        target=cnc_hinge_target_row(rows,ctx['side'])
        if target
          plate_spec=cnc_hinge_plate_spec(target,front,ctx,cup_spec,machine_id)
          plate,pval,_r=cnc_build_operation_for_row(target,plate_spec)
          plate['auto_plan_key']=plate_spec['auto_plan_key']; plate['recipe_status']='MECHANISM_LINKED'
          plan << {'pid'=>target['pid'],'code'=>target['code'],'entity_pid'=>target['entity_pid'].to_i,'part'=>target['name'],'role'=>target['role'],'operation'=>plate,'validation'=>pval,
                   'mechanism'=>cnc_hardware_link_for_row(front)}
        else
          plan << {'pid'=>front['pid'],'code'=>front['code'],'entity_pid'=>front['entity_pid'].to_i,'part'=>front['name'],'role'=>front['role'],
                   'warning'=>"Mentesha #{ctx['side']} u lexua nga SketchUp, por paneli mbajtës nuk u identifikua."}
        end
      rescue => e
        plan << {'pid'=>front['pid'],'code'=>front['code'],'entity_pid'=>front['entity_pid'].to_i,'part'=>front['name'],'role'=>front['role'],'error'=>e.message}
      end
    end
    plan
  end

  def cnc_autoplan_specs_for_row(row, flags, machine_id)
    role=[row['role'],row['name']].join(' ').downcase
    specs=[]
    side=role.include?('side') || role.include?('ansor') || role.include?('majt') || role.include?('djatht')
    top_bottom=role.include?('bottom') || role.include?('fund') || role.include?('top') || role.include?('tavan') || role.include?('shelf') || role.include?('raft')
    door=(role.include?('door') || role.include?('front') || role.include?('der')) && !(role.include?('drawer') || role.include?('sirtar'))
    cabinet_text=row['cabinet'].to_s.downcase
    gola=(role.include?('gola') || row['name'].to_s.downcase.include?('gola') || cabinet_text.include?('gola'))

    if flags['shelf'] && side
      specs << {'type'=>'SHELF_LINE','position_mode'=>'AUTO','side_mode'=>'AUTO','source'=>'AUTO_PLAN_DRAFT','auto_plan_key'=>'SHELF_FRONT'}
      specs << {'type'=>'SHELF_LINE','position_mode'=>'AUTO','side_mode'=>'AUTO','source'=>'AUTO_PLAN_DRAFT','auto_plan_key'=>'SHELF_REAR','x_mm'=>[row['length'].to_f-37.0,37.0].max}
    end
    # Hinges are not guessed per panel anymore. Build 1.6.0 reads the actual
    # SketchUp mechanism/opening side and creates a paired cup + mounting plan.
    # Minifix is planned as a physical 3/3 connector in cnc_autoplan_minifix_connections.
    # Never generate isolated CAM/DOWEL dots here.
    if flags['back_groove'] && (side || top_bottom)
      specs << {'type'=>'BACK_GROOVE','position_mode'=>'AUTO','side_mode'=>'AUTO','source'=>'AUTO_PLAN_DRAFT','auto_plan_key'=>'BACK_GROOVE'}
    end
    if flags['gola'] && (gola || flags['force_gola']) && side
      specs << {'type'=>'GOLA_NOTCH','position_mode'=>'AUTO','side_mode'=>'MANUAL','face'=>'TOP','source'=>'AUTO_PLAN_DRAFT','auto_plan_key'=>'GOLA_SIDE_PROFILE','gola_profile'=>true,'gola_corner'=>'TOP_LEFT','notch_depth_mm'=>25.0,'notch_height_mm'=>45.0}
    end
    specs.each{|x|x['pid']=row['pid'];x['code']=row['code'];x['machine_id']=machine_id.to_s;x['tool_mode']='AUTO'}
    specs
  end

  def cnc_minifix_host_row?(row)
    text=[row['role'],row['name']].join(' ').downcase
    text.include?('bottom') || text.include?('fund') || text.include?('top') || text.include?('tavan') ||
      text.include?('shelf') || text.include?('raft') || text.include?('traverse') || text.include?('travers')
  end

  def cnc_minifix_side_row?(row)
    text=[row['role'],row['name']].join(' ').downcase
    text.include?('side') || text.include?('ansor') || text.include?('left') || text.include?('right') ||
      text.include?('majt') || text.include?('djatht')
  end

  def cnc_minifix_auto_cam_face(row)
    text=[row['role'],row['name']].join(' ').downcase
    return 'BOTTOM' if text.include?('top') || text.include?('tavan')
    return 'TOP' if text.include?('bottom') || text.include?('fund')
    return 'BOTTOM' if text.include?('shelf') || text.include?('raft')
    'TOP'
  end

  def cnc_minifix_contact_pair(host,target)
    scores=%w[LEFT RIGHT FRONT BACK].map{|e|[e,cnc_minifix_edge_score(host,target,e)]}.sort_by{|x|x[1]}
    best=scores.first
    return nil unless best && best[1].to_f < 32.0
    {'edge'=>best[0],'score_mm'=>best[1].to_f}
  rescue
    nil
  end

  def cnc_autoplan_minifix_connections(rows, machine_id)
    hosts=Array(rows).select{|r|cnc_minifix_host_row?(r)}
    sides=Array(rows).select{|r|cnc_minifix_side_row?(r)}
    plan=[]
    hosts.each do |host|
      contacts=sides.map{|target|[target,cnc_minifix_contact_pair(host,target)]}.select{|_t,c|c}.sort_by{|x|x[1]['score_mm']}
      # A horizontal carcass panel normally meets two side panels. Keep at most
      # two distinct physical contacts and never invent a mate with no geometry.
      contacts.first(2).each do |target,contact|
        begin
          q={
            'pid'=>host['pid'],'code'=>host['code'],'entity_pid'=>host['entity_pid'],
            'target_code'=>target['code'],'target_entity_pid'=>target['entity_pid'],
            'recipe_id'=>'SHOP_MINIFIX15_B34','edge'=>contact['edge'],
            'cam_face'=>cnc_minifix_auto_cam_face(host),'count'=>2,'margin_mm'=>50.0,
            'machine_id'=>machine_id.to_s,'apply'=>false
          }
          res=cnc_smart_minifix_plan(q)
          res['plan'].each do |item|
            op=item['operation']
            op['source']='SMART_MINIFIX_AUTO_V173'
            op['auto_plan_key']="SMART_MINIFIX:#{op['connection_id']}:#{op['connection_role']}"
            item['validation']=cnc_minifix_design_validation(item['validation'],op,item['row'],machine_id)
            plan << {
              'pid'=>item['row']['pid'],'code'=>item['row']['code'],'entity_pid'=>item['row']['entity_pid'].to_i,
              'part'=>item['row']['name'],'role'=>item['row']['role'],'operation'=>op,'validation'=>item['validation'],
              'minifix_auto'=>true,'contact_score_mm'=>contact['score_mm'].round(3),
              'mate_code'=>(item['row']['entity_pid'].to_i==host['entity_pid'].to_i ? target['code'] : host['code'])
            }
          end
        rescue => e
          plan << {'pid'=>host['pid'],'code'=>host['code'],'entity_pid'=>host['entity_pid'].to_i,'part'=>host['name'],'role'=>host['role'],
                   'warning'=>"AUTO MINIFIX: #{e.message}"}
        end
      end
      if contacts.empty?
        plan << {'pid'=>host['pid'],'code'=>host['code'],'entity_pid'=>host['entity_pid'].to_i,'part'=>host['name'],'role'=>host['role'],
                 'warning'=>'AUTO MINIFIX: nuk u gjet kontakt fizik me ansore; nuk u krijua lidhje e hamendësuar.'}
      end
    end
    plan
  end

  def cnc_auto_plan_cabinet(req)
    pid=req['pid'].to_i
    rows=cnc_panel_rows.select{|r|r['pid'].to_i==pid}
    raise 'Korpusi nuk ka pjesë të lexueshme.' if rows.empty?
    raw_flags=req['flags'].is_a?(Hash) ? req['flags'] : {}
    flags={
      'shelf'=>raw_flags.fetch('shelf',true), 'hinge'=>raw_flags.fetch('hinge',true),
      'minifix'=>raw_flags.fetch('minifix',true), 'back_groove'=>raw_flags.fetch('back_groove',true),
      'gola'=>raw_flags.fetch('gola',true), 'force_gola'=>raw_flags.fetch('force_gola',false)
    }
    plan=[]
    rows.each do |row|
      cnc_autoplan_specs_for_row(row,flags,req['machine_id']).each do |spec|
        begin
          op,validation,_rec=cnc_build_operation_for_row(row,spec)
          op['auto_plan_key']=spec['auto_plan_key']; op['recipe_status']='AUTO_PLAN_DRAFT'
          plan << {'pid'=>row['pid'],'code'=>row['code'],'entity_pid'=>row['entity_pid'].to_i,'part'=>row['name'],'role'=>row['role'],'operation'=>op,'validation'=>validation}
        rescue => e
          plan << {'pid'=>row['pid'],'code'=>row['code'],'entity_pid'=>row['entity_pid'].to_i,'part'=>row['name'],'role'=>row['role'],'error'=>e.message}
        end
      end
    end
    plan.concat(cnc_autoplan_minifix_connections(rows,req['machine_id'])) if flags['minifix']
    plan.concat(cnc_mechanism_hinge_plan(rows,req['machine_id'])) if flags['hinge']
    apply=req['apply'] ? true : false
    if apply
      model=Sketchup.active_model; model.start_operation('AJ CNC - Auto Plan Korpus',true)
      # v1.6.0: when hinge sync is requested, first remove only stale AUTO/SYNC
      # hinge operations across the whole cabinet. This is essential when the
      # user changes a front from LEFT to RIGHT (or vice versa): the old plate
      # must disappear from the previous carcass side before the new pair is written.
      # Manual hinge operations without auto/sync metadata are preserved.
      if flags['minifix']
        rows.each do |mr|
          mrec=cnc_part_record(mr); mops=Array(mrec['operations']).map{|x|x.is_a?(Hash) ? x.dup : x}
          cleaned=mops.reject{|x|x.is_a?(Hash) && x['source'].to_s.start_with?('SMART_MINIFIX_AUTO_V')}
          cnc_write_operations_for_row(mr,cleaned) if cleaned.length != mops.length
        end
      end
      if flags['hinge']
        rows.each do |hr|
          hrec=cnc_part_record(hr); hops=Array(hrec['operations']).map{|x|x.is_a?(Hash) ? x.dup : x}
          cleaned=hops.reject do |x|
            next false unless x.is_a?(Hash) && %w[HINGE_CUP HINGE_PLATE].include?(x['type'].to_s)
            key=x['auto_plan_key'].to_s
            auto_source=x['source'].to_s.start_with?('AUTO_PLAN') || x['source'].to_s.start_with?('MECHANISM_LINK')
            x['mechanism_linked'] == true || key.start_with?('HINGE_') || auto_source
          end
          cnc_write_operations_for_row(hr,cleaned) if cleaned.length != hops.length
        end
      end
      plan.group_by{|x|[x['pid'].to_i,x['code'].to_s,x['entity_pid'].to_i]}.each do |(ppid,pcode,peid),items|
        row=cnc_find_row(ppid,pcode,peid); next unless row
        rec=cnc_part_record(row); ops=Array(rec['operations']).map{|x|x.is_a?(Hash) ? x.dup : x}
        items.each do |item|
          op=item['operation']; next unless op && item.dig('validation','ok')
          key=op['auto_plan_key'].to_s
          existing=ops.index{|x|!key.empty? && x['auto_plan_key'].to_s==key}
          existing ? ops[existing]=op : ops << op
        end
        cnc_write_operations_for_row(row,ops)
      end
      # Production-safe readback: AUTO Minifix is accepted only when every
      # physical connection survived as CAM_HOUSING + EDGE_BORE + MATE_PILOT.
      if flags['minifix']
        auto_cids=plan.select{|x|x['minifix_auto'] && x['operation']}.map{|x|x['operation']['connection_id'].to_s}.reject(&:empty?).uniq
        cnc_verify_minifix_persisted!(pid,auto_cids) unless auto_cids.empty?
      end
      model.commit_operation
    end
    errors=plan.count{|x| x['error'] || (x.key?('validation') && !x.dig('validation','ok'))}
    warnings=plan.count{|x| !x['warning'].to_s.empty?}
    {'ok'=>true,'applied'=>apply,'pid'=>pid,'plan'=>plan,'parts'=>rows.length,'operations'=>plan.count{|x|x['operation']},'errors'=>errors,'warnings'=>warnings}
  rescue => e
    model.abort_operation rescue nil
    raise e
  end

  def cnc_sync_hinges(req)
    q=req.is_a?(Hash) ? req.dup : {}
    q['flags']={'shelf'=>false,'hinge'=>true,'minifix'=>false,'back_groove'=>false,'gola'=>false,'force_gola'=>false}
    cnc_auto_plan_cabinet(q)
  end

  def cnc_export_test_piece(req)
    machine=cnc_machine_profile(req['machine_id'])
    fmt=cnc_machine_format(machine,req['output_format'])
    fmt='DXF' if cnc_native_format_blocked?(machine,fmt)
    dir=UI.select_directory(title:'AJ CNC — zgjidh folderin për TEST PACKAGE')
    return {'ok'=>false,'cancelled'=>true} if dir.to_s.empty?
    folder=File.join(dir,"AJ_CNC_TEST_#{Time.now.strftime('%Y%m%d_%H%M%S')}"); FileUtils.mkdir_p(folder)
    part={'part_id'=>'AJ-TEST-PANEL','code'=>'TEST-300X200X18','name'=>'AJ CNC TEST PANEL','barcode'=>'AJTEST30020018','length'=>300.0,'width'=>200.0,'thickness'=>18.0}
    specs=[
      {'type'=>'DRILL_PATTERN','x_mm'=>30,'y_mm'=>30,'count'=>4,'pitch_mm'=>32,'axis'=>'X','diameter_mm'=>5,'depth_mm'=>5,'face'=>'TOP'},
      {'type'=>'GROOVE','x_mm'=>80,'y_mm'=>25,'length_mm'=>140,'axis'=>'Y','width_mm'=>4,'depth_mm'=>3,'face'=>'TOP'},
      {'type'=>'POCKET','x_mm'=>210,'y_mm'=>120,'width_mm'=>35,'height_mm'=>25,'depth_mm'=>2,'face'=>'TOP'}
    ]
    ops=[]
    specs.each do |sp|
      d=(CNC_OPERATION_DEFAULTS[sp['type']]||{}).merge(sp); d['operation_id']="TEST-#{sp['type']}"; d['feature_id']="TEST-FT-#{sp['type']}"; d['part_id']=part['part_id']; d['tool_mode']='AUTO'; d['tool_id']=cnc_auto_tool_for(d); d['machine_tool_id']=d['tool_id']; d['machine_id']=machine['id']; ops<<d
    end
    part['operations']=ops
    File.binwrite(File.join(folder,'README_TEST_ONLY.txt'),"AJ CNC TEST PACKAGE\n\nKJO ËSHTË PJESË PROVE 300x200x18 mm.\nMos e nis direkt në makinë pa import/postprocesor të verifikuar, zero të kontrolluar, vegla reale dhe dry-run/single-block nga operator i kualifikuar.\nMachine profile: #{machine['maker']} / #{machine['controller']}\nRequested format: #{req['output_format']}\nGenerated safe format: #{fmt}\n")
    File.binwrite(File.join(folder,'AJ_TEST_PANEL.ajcnc.json'),JSON.pretty_generate(part))
    cnc_write_dxf(File.join(folder,'AJ_TEST_PANEL.dxf'),part,ops)
    cnc_write_face_dxfs(folder,'AJ_TEST_PANEL',part,ops)
    cnc_write_operation_csv(File.join(folder,'AJ_TEST_PANEL.csv'),part,ops)
    if %w[ISO_GCODE NC TAP].include?(fmt)
      ext=cnc_extension_for_format(fmt); cnc_write_iso_gcode(File.join(folder,"AJ_TEST_PANEL.#{ext}"),part,ops,ext)
    end
    {'ok'=>true,'folder'=>folder,'machine'=>machine,'output_format'=>fmt,'operations'=>ops.length,'note'=>'TEST_ONLY'}
  end

  def cnc_validate_part(req)
    pid=req['pid'].to_i; code=req['code'].to_s
    row=cnc_find_row(pid,code,req['entity_pid']); raise 'Pjesa nuk u gjet.' unless row
    # Read through the same storage resolver used by APPLY. Generated BOM parts
    # can live in the cabinet-level registry and must validate exactly like real child entities.
    rec=cnc_part_record(row)
    ops=Array(rec['operations'])
    results=ops.map { |op| {'operation_id'=>op['operation_id'],'type'=>op['type']}.merge(cnc_validate_operation(op,row,req['machine_id'])) }
    errors=results.flat_map{|x|x['errors'].to_a}
    warnings=results.flat_map{|x|x['warnings'].to_a}
    {'ok'=>errors.empty?,'errors'=>errors.uniq,'warnings'=>warnings.uniq,'results'=>results,'part'=>cnc_row_payload(row),'machine'=>cnc_machine_profile(req['machine_id'])}
  end

  def cnc_dxf_layer(value)
    value.to_s.upcase.gsub(/[^A-Z0-9_\-\.]/,'_')[0,80]
  end

  def cnc_dxf_pair(code, value)
    "#{code}\n#{value}\n"
  end

  # v1.7.0 — physical 2D stock outline after outer-profile features.
  # Currently handles the GOLA side notch requested for cabinet side panels.
  # The same outline is used by DXF and by the UI preview so production and CAD
  # do not disagree about the shape of the part.
  def cnc_panel_outline_points(part, ops)
    l=part['length'].to_f; w=part['width'].to_f
    base=[[0.0,0.0],[l,0.0],[l,w],[0.0,w]]
    gola=Array(ops).reverse.find do |op|
      op.is_a?(Hash) && op['type'].to_s.upcase=='GOLA_NOTCH' && (op['gola_profile']==true || op['gola_profile'].to_s=='true')
    end
    return base unless gola
    d=gola['notch_depth_mm'].to_f; d=gola['width_mm'].to_f if d<=0; d=25.0 if d<=0
    h=gola['notch_height_mm'].to_f; h=gola['height_mm'].to_f if h<=0; h=45.0 if h<=0
    d=[[d,1.0].max,[l-1.0,1.0].max].min
    h=[[h,1.0].max,[w-1.0,1.0].max].min
    case gola['gola_corner'].to_s.upcase
    when 'TOP_RIGHT'
      [[0.0,0.0],[l,0.0],[l,w-h],[l-d,w-h],[l-d,w],[0.0,w]]
    when 'BOTTOM_LEFT'
      [[0.0,h],[d,h],[d,0.0],[l,0.0],[l,w],[0.0,w]]
    when 'BOTTOM_RIGHT'
      [[0.0,0.0],[l-d,0.0],[l-d,h],[l,h],[l,w],[0.0,w]]
    else # TOP_LEFT — same visual orientation as the user's reference image.
      [[0.0,0.0],[l,0.0],[l,w],[d,w],[d,w-h],[0.0,w-h]]
    end
  end

  def cnc_write_outline_entities(out, points, layer='PANEL_OUTLINE')
    pts=Array(points)
    return out if pts.length<2
    pts.each_with_index do |a,i|
      b=pts[(i+1)%pts.length]
      out << cnc_dxf_pair(0,'LINE') << cnc_dxf_pair(8,layer) << cnc_dxf_pair(10,a[0]) << cnc_dxf_pair(20,a[1]) << cnc_dxf_pair(30,0) << cnc_dxf_pair(11,b[0]) << cnc_dxf_pair(21,b[1]) << cnc_dxf_pair(31,0)
    end
    out
  end

  def cnc_write_dxf(path, part, ops)
    l=part['length'].to_f; w=part['width'].to_f
    out = +''
    out << cnc_dxf_pair(0,'SECTION') << cnc_dxf_pair(2,'HEADER') << cnc_dxf_pair(0,'ENDSEC')
    out << cnc_dxf_pair(0,'SECTION') << cnc_dxf_pair(2,'ENTITIES')
    # Panel outline is always explicit. GOLA profile notches are part of the
    # outer stock contour rather than a fake pocket/slot.
    cnc_write_outline_entities(out,cnc_panel_outline_points(part,ops),'PANEL_OUTLINE')
    Array(ops).each do |op|
      typ=op['type'].to_s.upcase
      face=op['face'].to_s.upcase
      definition=CNC_OPERATION_DEFAULTS[typ] || {}
      kind=definition['kind'].to_s.upcase
      # Edge machining needs face vectors/setup semantics; keep it in AJ-CNC-IR and setup sheet.
      next unless %w[TOP BOTTOM].include?(face)
      if kind=='DRILL'
        layer=cnc_dxf_layer("#{typ}_D#{op['diameter_mm']}_Z#{op['depth_mm']}_#{face}")
        cnc_expand_points(op).each do |x,y|
          out << cnc_dxf_pair(0,'CIRCLE') << cnc_dxf_pair(8,layer) << cnc_dxf_pair(10,x) << cnc_dxf_pair(20,y) << cnc_dxf_pair(30,0) << cnc_dxf_pair(40,op['diameter_mm'].to_f/2.0)
        end
      elsif kind=='LINE'
        x=op['x_mm'].to_f; y=op['y_mm'].to_f; len=op['length_mm'].to_f
        x2,y2 = op['axis'].to_s.upcase=='X' ? [x+len,y] : [x,y+len]
        layer=cnc_dxf_layer("#{typ}_W#{op['width_mm']}_Z#{op['depth_mm']}_#{face}")
        out << cnc_dxf_pair(0,'LINE') << cnc_dxf_pair(8,layer) << cnc_dxf_pair(10,x) << cnc_dxf_pair(20,y) << cnc_dxf_pair(30,0) << cnc_dxf_pair(11,x2) << cnc_dxf_pair(21,y2) << cnc_dxf_pair(31,0)
      elsif kind=='RECT'
        next if typ=='GOLA_NOTCH' && (op['gola_profile']==true || op['gola_profile'].to_s=='true')
        x=op['x_mm'].to_f; y=op['y_mm'].to_f; pw=op['width_mm'].to_f; ph=op['height_mm'].to_f
        layer=cnc_dxf_layer("#{typ}_Z#{op['depth_mm']}_#{face}")
        [[x,y,x+pw,y],[x+pw,y,x+pw,y+ph],[x+pw,y+ph,x,y+ph],[x,y+ph,x,y]].each do |x1,y1,x2,y2|
          out << cnc_dxf_pair(0,'LINE') << cnc_dxf_pair(8,layer) << cnc_dxf_pair(10,x1) << cnc_dxf_pair(20,y1) << cnc_dxf_pair(30,0) << cnc_dxf_pair(11,x2) << cnc_dxf_pair(21,y2) << cnc_dxf_pair(31,0)
        end
      elsif kind=='PATH'
        pts=Array(op['path_points']).map{|pt| [pt[0].to_f,pt[1].to_f] if pt.is_a?(Array) && pt.length>=2}.compact
        layer=cnc_dxf_layer("#{typ}_#{op['tool_strategy']}_W#{op['width_mm']}_Z#{op['depth_mm']}_#{face}")
        seq=pts.each_cons(2).to_a
        seq << [pts[-1],pts[0]] if op['closed'] && pts.length>2
        seq.each do |a,b|
          out << cnc_dxf_pair(0,'LINE') << cnc_dxf_pair(8,layer) << cnc_dxf_pair(10,a[0]) << cnc_dxf_pair(20,a[1]) << cnc_dxf_pair(30,0) << cnc_dxf_pair(11,b[0]) << cnc_dxf_pair(21,b[1]) << cnc_dxf_pair(31,0)
        end
      elsif kind=='ARC'
        x=op['x_mm'].to_f; y=op['y_mm'].to_f; r=op['radius_mm'].to_f
        layer=cnc_dxf_layer("#{typ}_W#{op['width_mm']}_Z#{op['depth_mm']}_#{face}")
        out << cnc_dxf_pair(0,'ARC') << cnc_dxf_pair(8,layer) << cnc_dxf_pair(10,x) << cnc_dxf_pair(20,y) << cnc_dxf_pair(30,0) << cnc_dxf_pair(40,r) << cnc_dxf_pair(50,op['start_angle_deg'].to_f) << cnc_dxf_pair(51,op['end_angle_deg'].to_f)
      elsif kind=='CONTOUR' && typ=='CONTOUR'
        layer=cnc_dxf_layer("#{typ}_Z#{op['depth_mm']}_#{face}")
        [[0,0,l,0],[l,0,l,w],[l,w,0,w],[0,w,0,0]].each do |x1,y1,x2,y2|
          out << cnc_dxf_pair(0,'LINE') << cnc_dxf_pair(8,layer) << cnc_dxf_pair(10,x1) << cnc_dxf_pair(20,y1) << cnc_dxf_pair(30,0) << cnc_dxf_pair(11,x2) << cnc_dxf_pair(21,y2) << cnc_dxf_pair(31,0)
        end
      end
    end
    out << cnc_dxf_pair(0,'ENDSEC') << cnc_dxf_pair(0,'EOF')
    File.binwrite(path,out)
  end

  # Separate face DXFs make edge machining visible/testable in CAM without
  # pretending that a flat DXF is a native machine program. LEFT/RIGHT use
  # edge-length x thickness; FRONT/BACK use panel-length x thickness.
  def cnc_write_dxf_face(path, part, ops, face)
    face=face.to_s.upcase
    l=part['length'].to_f; w=part['width'].to_f; t=part['thickness'].to_f
    fw,fh = case face
      when 'LEFT','RIGHT' then [w,t]
      when 'FRONT','BACK' then [l,t]
      else [l,w]
    end
    out=+''
    out << cnc_dxf_pair(0,'SECTION') << cnc_dxf_pair(2,'HEADER') << cnc_dxf_pair(0,'ENDSEC')
    out << cnc_dxf_pair(0,'SECTION') << cnc_dxf_pair(2,'ENTITIES')
    if %w[TOP BOTTOM].include?(face)
      cnc_write_outline_entities(out,cnc_panel_outline_points(part,ops),"PANEL_#{face}_OUTLINE")
    else
      [[0,0,fw,0],[fw,0,fw,fh],[fw,fh,0,fh],[0,fh,0,0]].each do |x1,y1,x2,y2|
        out << cnc_dxf_pair(0,'LINE') << cnc_dxf_pair(8,"PANEL_#{face}_OUTLINE") << cnc_dxf_pair(10,x1) << cnc_dxf_pair(20,y1) << cnc_dxf_pair(30,0) << cnc_dxf_pair(11,x2) << cnc_dxf_pair(21,y2) << cnc_dxf_pair(31,0)
      end
    end
    Array(ops).select{|op|op['face'].to_s.upcase==face}.each do |op|
      typ=op['type'].to_s.upcase; kind=(CNC_OPERATION_DEFAULTS[typ]||{})['kind'].to_s.upcase
      layer=cnc_dxf_layer("#{typ}_#{face}_Z#{op['depth_mm']}")
      if kind=='DRILL'
        cnc_expand_points(op).each do |x,y|
          out << cnc_dxf_pair(0,'CIRCLE') << cnc_dxf_pair(8,layer) << cnc_dxf_pair(10,x) << cnc_dxf_pair(20,y) << cnc_dxf_pair(30,0) << cnc_dxf_pair(40,op['diameter_mm'].to_f/2.0)
        end
      elsif kind=='LINE'
        x=op['x_mm'].to_f;y=op['y_mm'].to_f;len=op['length_mm'].to_f;x2,y2=op['axis'].to_s.upcase=='X' ? [x+len,y] : [x,y+len]
        out << cnc_dxf_pair(0,'LINE') << cnc_dxf_pair(8,layer) << cnc_dxf_pair(10,x) << cnc_dxf_pair(20,y) << cnc_dxf_pair(30,0) << cnc_dxf_pair(11,x2) << cnc_dxf_pair(21,y2) << cnc_dxf_pair(31,0)
      elsif kind=='RECT'
        next if typ=='GOLA_NOTCH' && (op['gola_profile']==true || op['gola_profile'].to_s=='true')
        x=op['x_mm'].to_f;y=op['y_mm'].to_f;pw=op['width_mm'].to_f;ph=op['height_mm'].to_f
        [[x,y,x+pw,y],[x+pw,y,x+pw,y+ph],[x+pw,y+ph,x,y+ph],[x,y+ph,x,y]].each do |x1,y1,x2,y2|
          out << cnc_dxf_pair(0,'LINE') << cnc_dxf_pair(8,layer) << cnc_dxf_pair(10,x1) << cnc_dxf_pair(20,y1) << cnc_dxf_pair(30,0) << cnc_dxf_pair(11,x2) << cnc_dxf_pair(21,y2) << cnc_dxf_pair(31,0)
        end
      elsif kind=='PATH'
        pts=Array(op['path_points']).map{|pt| [pt[0].to_f,pt[1].to_f] if pt.is_a?(Array) && pt.length>=2}.compact
        seq=pts.each_cons(2).to_a
        seq << [pts[-1],pts[0]] if op['closed'] && pts.length>2
        seq.each do |a,b|
          out << cnc_dxf_pair(0,'LINE') << cnc_dxf_pair(8,layer) << cnc_dxf_pair(10,a[0]) << cnc_dxf_pair(20,a[1]) << cnc_dxf_pair(30,0) << cnc_dxf_pair(11,b[0]) << cnc_dxf_pair(21,b[1]) << cnc_dxf_pair(31,0)
        end
      end
    end
    out << cnc_dxf_pair(0,'ENDSEC') << cnc_dxf_pair(0,'EOF')
    File.binwrite(path,out)
    path
  end

  def cnc_write_face_dxfs(dir, stem, part, ops)
    files=[]
    %w[TOP BOTTOM LEFT RIGHT FRONT BACK].each do |face|
      face_ops=Array(ops).select{|op|op['face'].to_s.upcase==face}
      next if face_ops.empty?
      path=File.join(dir,"#{stem}_FACE_#{face}.dxf")
      cnc_write_dxf_face(path,part,face_ops,face)
      files << {'face'=>face,'file'=>File.basename(path),'operations'=>face_ops.length}
    end
    files
  end

  def cnc_write_operation_csv(path, part, ops)
    CSV.open(path,'wb') do |csv|
      csv << %w[PART_ID PART_CODE BARCODE OPERATION_ID FEATURE_ID CONNECTION_ID CONNECTION_GROUP CONNECTION_ROLE RECIPE_ID HARDWARE_CODE TYPE FACE X_MM Y_MM DEPTH_MM START_DEPTH_MM DIAMETER_MM WIDTH_MM HEIGHT_MM LENGTH_MM COUNT PITCH_MM AXIS TOOL_ID MACHINE_TOOL_ID TOOL_STRATEGY FRONT_MODEL_CODE FRONT_FEATURE CLOSED PATH_POINTS]
      Array(ops).each do |o|
        csv << [part['part_id'],part['code'],part['barcode'],o['operation_id'],o['feature_id'],o['connection_id'],o['connection_group_id'],o['connection_role'],o['recipe_id'],o['hardware_code'],o['type'],o['face'],o['x_mm'],o['y_mm'],o['depth_mm'],o['start_depth_mm'],o['diameter_mm'],o['width_mm'],o['height_mm'],o['length_mm'],o['count'],o['pitch_mm'],o['axis'],o['tool_id'],o['machine_tool_id'],o['tool_strategy'],o['front_model_code'],o['front_feature'],o['closed'],Array(o['path_points']).length]
      end
    end
    path
  end

  def cnc_write_iso_gcode(path, part, ops, extension='nc')
    unsupported=[]
    lines=[]
    lines << '(AJ CNC GENERIC ISO PREVIEW - VERIFY POSTPROCESSOR BEFORE MACHINE USE)'
    lines << "(PART #{part['code']} #{part['length']}x#{part['width']}x#{part['thickness']} mm)"
    lines << 'G21 G90 G17'
    lines << 'G0 Z20.000'
    Array(ops).each do |o|
      face=o['face'].to_s.upcase
      unless face=='TOP'
        unsupported << o['operation_id']; next
      end
      typ=o['type'].to_s.upcase
      kind=(CNC_OPERATION_DEFAULTS[typ] || {})['kind'].to_s.upcase
      if kind=='DRILL'
        cnc_expand_points(o).each do |x,y|
          lines << "(#{o['operation_id']} #{typ} TOOL #{o['tool_id']} MACHINE_TOOL #{o['machine_tool_id']})"
          lines << format('G0 X%.3f Y%.3f',x,y)
          lines << format('G1 Z-%.3f',o['depth_mm'].to_f)
          lines << 'G0 Z20.000'
        end
      elsif kind=='LINE'
        x=o['x_mm'].to_f;y=o['y_mm'].to_f;len=o['length_mm'].to_f
        x2,y2=o['axis'].to_s.upcase=='X' ? [x+len,y] : [x,y+len]
        lines << "(#{o['operation_id']} #{typ} TOOL #{o['tool_id']} MACHINE_TOOL #{o['machine_tool_id']})"
        lines << format('G0 X%.3f Y%.3f',x,y)
        lines << format('G1 Z-%.3f',o['depth_mm'].to_f)
        lines << format('G1 X%.3f Y%.3f',x2,y2)
        lines << 'G0 Z20.000'
      elsif kind=='PATH'
        pts=Array(o['path_points']).map{|pt| [pt[0].to_f,pt[1].to_f] if pt.is_a?(Array) && pt.length>=2}.compact
        if pts.length < 2 || o['tool_strategy'].to_s.upcase.include?('POCKET')
          unsupported << o['operation_id']; next
        end
        lines << "(#{o['operation_id']} #{typ} #{o['tool_strategy']} TOOL #{o['tool_id']} MACHINE_TOOL #{o['machine_tool_id']})"
        lines << format('G0 X%.3f Y%.3f',pts[0][0],pts[0][1])
        lines << format('G1 Z-%.3f',o['depth_mm'].to_f)
        pts[1..-1].each{|pt| lines << format('G1 X%.3f Y%.3f',pt[0],pt[1])}
        lines << format('G1 X%.3f Y%.3f',pts[0][0],pts[0][1]) if o['closed'] && pts.length>2
        lines << 'G0 Z20.000'
      else
        unsupported << o['operation_id']
      end
    end
    lines << 'M30'
    File.binwrite(path,lines.join("\n")+"\n")
    {'path'=>path,'unsupported'=>unsupported}
  end

  def cnc_extension_for_format(fmt)
    {'AJIR'=>'ajcnc.json','DXF'=>'dxf','CSV'=>'csv','ISO_GCODE'=>'nc','NC'=>'nc','TAP'=>'tap','GCODE'=>'gcode','NGC'=>'ngc','MPF'=>'mpf','SPF'=>'spf','H'=>'h','SBP'=>'sbp','MPR'=>'mpr','MPRX'=>'mprx','MPRXE'=>'mprxe','CIX'=>'cix','BPP'=>'bpp','HOP'=>'hop','PGM'=>'pgm','PGMX'=>'pgmx','TPA'=>'tpa','ARD'=>'ard'}[fmt.to_s.upcase] || fmt.to_s.downcase
  end

  def cnc_export_package(req)
    machine=cnc_machine_profile(req['machine_id'])
    cam_bridge=req['cam_bridge'].to_s
    output_format=cnc_machine_format(machine,req['output_format'])
    if cnc_native_format_blocked?(machine,output_format)
      raise "Formati #{output_format} për #{machine['maker']} kërkon postprocesor/sample real të verifikuar. Zgjidh DXF/CSV/AJIR ose konfiguro template të makinës."
    end
    requested_pid=req['pid'].to_i
    requested_code=req['code'].to_s
    requested_entity_pid=req['entity_pid'].to_i
    rows=cnc_panel_rows
    if requested_pid>0 && requested_entity_pid>0
      rows=rows.select{|r|r['pid'].to_i==requested_pid && r['entity_pid'].to_i==requested_entity_pid}
    elsif requested_pid>0 && !requested_code.empty?
      candidates=rows.select{|r|r['pid'].to_i==requested_pid && r['code'].to_s==requested_code}
      raise 'Ka më shumë se një panel me të njëjtin kod. Zgjidh panelin fizik përsëri që eksporti të marrë entity_pid.' if candidates.length>1
      rows=candidates
    end
    raise 'Nuk ka pjesë për eksport.' if rows.empty?

    parts=rows.map{|r|cnc_row_payload(r)}.select{|p|Array(p['operations']).any?}
    raise 'Pjesët e zgjedhura nuk kanë operacione CNC.' if parts.empty?

    process_profile=cnc_load_process_profile(machine['id'])
    preflight=cnc_preflight_for_rows(rows,machine,process_profile)
    raise "Eksporti u bllokua nga PRE-FLIGHT: #{preflight['summary']['errors']} gabime kritike. Hap PRODUCTION CONTROL për detaje." unless preflight['ok']
    enabled_operation_count=parts.sum{|p|cnc_production_ops_for_part(p,process_profile).length}
    raise 'Production Profile i ka çaktivizuar të gjitha operacionet. Aktivizo të paktën një proces para eksportit.' if enabled_operation_count<=0
    process_queue=cnc_process_queue(parts,machine,process_profile)
    validation=preflight['operations'].select{|v|v['enabled']}
    setup_parts=parts.map do |p|
      q=p.dup; q['operations']=cnc_production_ops_for_part(p,process_profile); q
    end.select{|p|Array(p['operations']).any?}

    base=UI.select_directory(title:'AJ CNC — zgjidh folderin për paketën e punës')
    return {'ok'=>false,'cancelled'=>true} unless base
    prj=project_data
    safe=barcode_safe_token(prj['name'].to_s.empty? ? 'PROJECT' : prj['name'],28)
    dir=File.join(base,"AJ_CNC_#{safe}_#{Time.now.strftime('%Y%m%d_%H%M%S')}")
    FileUtils.mkdir_p(dir)

    manifest={
      'schema'=>CNC_IR_SCHEMA,'generated_at'=>Time.now.iso8601,'project'=>prj,
      'machine'=>machine,'cam_bridge'=>cam_bridge,'output_format'=>output_format,'parts'=>parts,'validation'=>validation,'production_profile'=>process_profile,'process_queue'=>process_queue,'preflight'=>preflight.reject{|k,_|k=='parts_payload'},
      'notice'=>'Output generated according to selected safe/verified path. Native proprietary formats remain blocked until a verified machine template/postprocessor exists.'
    }
    manifest_path=File.join(dir,'AJ_CNC_JOB_MANIFEST.json')

    map_rows=[]
    face_file_rows=[]
    parts.each do |p|
      production_ops=cnc_production_ops_for_part(p,process_profile)
      next if production_ops.empty?
      stem=barcode_safe_token(p['barcode'],40)
      json_path=File.join(dir,"#{stem}.ajcnc.json")
      dxf_path=File.join(dir,"#{stem}.dxf")
      payload={'schema'=>CNC_IR_SCHEMA,'machine'=>machine,'cam_bridge'=>cam_bridge,'output_format'=>output_format,'part'=>p,'production_operations'=>production_ops,'production_profile'=>process_profile}
      File.binwrite(json_path,JSON.pretty_generate(payload))
      cnc_write_dxf(dxf_path,p,production_ops)
      face_dxfs=cnc_write_face_dxfs(dir,stem,p,production_ops)
      face_dxfs.each{|ff|face_file_rows << [p['barcode'],p['part_id'],p['code'],ff['face'],ff['operations'],ff['file']]}
      ext=cnc_extension_for_format(output_format)
      generated_path=nil
      if output_format=='AJIR'
        generated_path=json_path
      elsif output_format=='DXF'
        generated_path=dxf_path
      elsif output_format=='CSV'
        generated_path=File.join(dir,"#{stem}.csv"); cnc_write_operation_csv(generated_path,p,production_ops)
      elsif %w[ISO_GCODE NC TAP GCODE NGC MPF SPF].include?(output_format)
        generated_path=File.join(dir,"#{stem}.#{ext}")
        g=cnc_write_iso_gcode(generated_path,p,production_ops,ext)
        unless g['unsupported'].empty?
          raise "Generic ISO nuk mund t'i përkthejë #{g['unsupported'].length} operacione/faqe për #{p['code']}. Përdor DXF/AJIR ose postprocesor të verifikuar."
        end
      else
        generated_path=File.join(dir,"#{stem}.#{ext}")
        raise "Nuk ka adapter të verifikuar për formatin #{output_format}."
      end
      Array(p['barcodes']).each_with_index do |bc,i|
        map_rows << [bc,p['part_id'],p['position'],p['cabinet'],p['code'],p['name'],i+1,File.basename(json_path),File.basename(dxf_path),File.basename(generated_path),machine['id'],cam_bridge,output_format]
      end
    end
    CSV.open(File.join(dir,'BARCODE_CNC_MAP.csv'),'wb') do |csv|
      csv << %w[BARCODE PART_ID POSITION CABINET PART_CODE PART_NAME COPY AJ_CNC_IR_FILE DXF_FILE GENERATED_FILE MACHINE_PROFILE CAM_BRIDGE OUTPUT_FORMAT]
      map_rows.each{|r|csv<<r}
    end
    CSV.open(File.join(dir,'FACE_DXF_MAP.csv'),'wb') do |csv|
      csv << %w[BARCODE PART_ID PART_CODE FACE OPERATIONS DXF_FILE]
      face_file_rows.each{|r|csv<<r}
    end
    cnc_write_production_control_files(dir,rows,machine,process_profile,preflight,process_queue)
    File.binwrite(File.join(dir,'SETUP_SHEET.html'),cnc_setup_sheet_html(setup_parts,machine,cam_bridge,output_format))
    manifest['outputs']={
      'barcode_map'=>'BARCODE_CNC_MAP.csv','face_dxf_map'=>'FACE_DXF_MAP.csv','setup_sheet'=>'SETUP_SHEET.html','production_profile'=>'AJ_CNC_MACHINE_PROCESS_PROFILE.json','preflight'=>'AJ_CNC_PREFLIGHT.csv','process_queue'=>'AJ_CNC_PROCESS_QUEUE.csv','layer_audit'=>'AJ_CNC_LAYER_AUDIT.csv','part_attributes'=>'AJ_CNC_PART_ATTRIBUTES.csv',
      'face_dxfs'=>face_file_rows.length,'files'=>(Dir.children(dir).sort + ['AJ_CNC_JOB_MANIFEST.json']).uniq.sort
    }
    manifest_json=JSON.pretty_generate(manifest)
    File.binwrite(manifest_path,manifest_json)
    sha=Digest::SHA256.hexdigest(manifest_json)
    File.binwrite(File.join(dir,'MANIFEST_SHA256.txt'),"#{sha}  AJ_CNC_JOB_MANIFEST.json\n")
    {'ok'=>true,'folder'=>dir,'parts'=>setup_parts.length,'operations'=>enabled_operation_count,'face_dxfs'=>face_file_rows.length,'machine'=>machine,'output_format'=>output_format,'manifest_sha256'=>sha}
  end

  def cnc_html_with_boot(file_path, variable_name, payload)
    html=File.binread(file_path)
    encoded=Base64.strict_encode64(JSON.generate(payload))
    token="window.#{variable_name}='';"
    replacement="window.#{variable_name}=#{JSON.generate(encoded)};"
    raise "Bootstrap token #{variable_name} mungon në UI." unless html.include?(token)
    html.sub(token,replacement)
  end

  def cnc_cam_program(id_or_name)
    token=id_or_name.to_s
    CNC_CAM_PROGRAMS.find{|c| c['id'].to_s==token || c['name'].to_s==token } || CNC_CAM_PROGRAMS.first
  end

  # ---------------- CNC POSTPROCESSOR LEARNING LAB v1.6.1 ----------------
  # Stores real samples byte-for-byte and builds a transparent evidence matrix.
  # It never executes imported machine files and never claims that a proprietary
  # format is generatable merely because the extension is known.
  CNC_POST_SAMPLE_ROLES = [
    ['VERTICAL_DRILL','Shpim vertikal / TOP-BOTTOM'],
    ['HORIZONTAL_DRILL','Shpim horizontal / EDGE'],
    ['HINGE','Bagllamë / kupa + baza'],
    ['GROOVE','Kanal / groove'],
    ['POCKET','Pocket / recess'],
    ['CONTOUR','Kontur / cutout'],
    ['TOOL_CHANGE','Ndërrim vegle / ATC'],
    ['SECOND_SETUP','Setup i dytë / flip'],
    ['EMPTY_PART','Pjesë bosh / header-footer'],
    ['POSTPROCESSOR_FILE','Postprocessor / config nga CAM']
  ].freeze unless const_defined?(:CNC_POST_SAMPLE_ROLES)

  def cnc_postprocessor_root
    base=ENV['APPDATA'].to_s.strip
    base=File.expand_path('~') if base.empty?
    root=File.join(base,'AJ_STUDIO_PRO','CNC_Postprocessor_Lab')
    FileUtils.mkdir_p(root)
    root
  end

  def cnc_post_safe_token(value)
    t=value.to_s.gsub(/[^A-Za-z0-9_.-]+/,'_').gsub(/_+/,'_').sub(/^_+/,'').sub(/_+$/,'')
    t.empty? ? 'machine' : t[0,90]
  end

  def cnc_postprocessor_dir(machine_id)
    dir=File.join(cnc_postprocessor_root,cnc_post_safe_token(machine_id))
    FileUtils.mkdir_p(File.join(dir,'samples'))
    dir
  end

  def cnc_postprocessor_manifest_path(machine_id)
    File.join(cnc_postprocessor_dir(machine_id),'profile.json')
  end

  def cnc_postprocessor_manifest(machine_id)
    path=cnc_postprocessor_manifest_path(machine_id)
    data=File.file?(path) ? (JSON.parse(File.binread(path).force_encoding('UTF-8')) rescue {}) : {}
    data={} unless data.is_a?(Hash)
    data['machine_id']=machine_id.to_s
    data['samples']=[] unless data['samples'].is_a?(Array)
    data['validation_status']='DRAFT' if data['validation_status'].to_s.empty?
    data['generator_ready']=false unless data.key?('generator_ready')
    data
  end

  def cnc_postprocessor_save(machine_id,data)
    data['machine_id']=machine_id.to_s
    data['updated_at']=Time.now.iso8601
    File.binwrite(cnc_postprocessor_manifest_path(machine_id),JSON.pretty_generate(data).encode('UTF-8'))
    data
  end

  def cnc_post_text?(bytes)
    return false if bytes.to_s.include?("\x00".b)
    sample=bytes.byteslice(0,[bytes.bytesize,262144].min).to_s
    sample.force_encoding('UTF-8').scrub.length>0
  rescue
    false
  end

  def cnc_post_analyze_bytes(name,bytes,known={})
    ext=File.extname(name.to_s).downcase
    sha=Digest::SHA256.hexdigest(bytes)
    info={'extension'=>ext,'size'=>bytes.bytesize,'sha256'=>sha,'binary'=>!cnc_post_text?(bytes)}
    return info.merge('format_guess'=>'BINARY/PROPRIETARY','line_count'=>0,'markers'=>[],'known_value_hits'=>{}) if info['binary']
    text=bytes.byteslice(0,[bytes.bytesize,4*1024*1024].min).to_s.force_encoding('UTF-8').scrub
    lines=text.gsub("\r\n","\n").gsub("\r","\n").split("\n",-1)
    guess=case ext
          when '.mpr','.mprx','.mprxe' then 'WOODWOP/MPR'
          when '.cix' then 'BIESSE/CIX'
          when '.bpp' then 'BIESSE/BPP'
          when '.hop' then 'NC-HOPS/HOP'
          when '.pgm','.pgmx' then 'SCM/MAESTRO'
          when '.tpa' then 'TPA'
          when '.nc','.cnc','.tap','.gcode','.ngc','.mpf','.spf' then 'ISO/GCODE-LIKE'
          when '.xml' then 'XML'
          when '.csv','.tsv' then 'DELIMITED_TEXT'
          else 'TEXT/UNKNOWN'
          end
    markers=%w[X Y Z U V W DIA DIAMETER DEPTH TOOL T= F= S= G0 G1 G2 G3 M03 M05 M06 MPR CIX BPP HOP PGM PGMX].select{|m| text.upcase.include?(m)}
    hits={}
    known.to_h.each do |k,v|
      raw=v.to_s.strip
      next if raw.empty?
      variants=[raw]
      begin
        f=Float(raw)
        variants += [format('%.1f',f),format('%.2f',f),format('%.3f',f),f.to_i.to_s]
      rescue
      end
      idx=[]
      lines.each_with_index do |ln,i|
        if variants.uniq.any?{|vv| !vv.empty? && ln.include?(vv)}
          idx << (i+1)
          break if idx.length>=20
        end
      end
      hits[k.to_s]=idx unless idx.empty?
    end
    info.merge('format_guess'=>guess,'line_count'=>lines.length,'line_ending'=>(text.include?("\r\n")?'CRLF':'LF'),'markers'=>markers,'known_value_hits'=>hits)
  end

  def cnc_post_required_roles(machine)
    faces=Array(machine['faces']).map{|x|x.to_s.upcase}
    type=machine['type'].to_s.downcase
    req=['VERTICAL_DRILL','HINGE','GROOVE','TOOL_CHANGE']
    req << 'HORIZONTAL_DRILL' if (faces & %w[LEFT RIGHT FRONT BACK]).any?
    req << 'CONTOUR' if type.include?('nest') || type.include?('router') || type.include?('5-axis') || type.include?('3-axis')
    req.uniq
  end

  def cnc_postprocessor_relearn(machine_id)
    machine=cnc_machine_profile(machine_id)
    m=cnc_postprocessor_manifest(machine['id'])
    samples=m['samples'].select{|x|x.is_a?(Hash) && File.file?(x['path'].to_s)}
    groups=[]
    samples.group_by{|x|[x['role'].to_s,x.dig('analysis','extension').to_s]}.each do |(role,ext),arr|
      g={'role'=>role,'extension'=>ext,'samples'=>arr.length,'static_lines'=>[],'variable_lines'=>[],'unknown'=>[]}
      text_arr=[]
      arr.each do |x|
        next if x.dig('analysis','binary')
        raw=File.binread(x['path']) rescue nil
        next unless raw
        text_arr << raw.force_encoding('UTF-8').scrub.gsub("\r\n","\n").gsub("\r","\n").split("\n",-1)
      end
      if text_arr.length>=2
        max=text_arr.map{|a|a.length}.max.to_i
        (0...max).each do |i|
          vals=text_arr.map{|a|a[i]}
          if vals.all?{|v|v==vals.first}
            g['static_lines'] << (i+1)
          else
            g['variable_lines'] << (i+1)
          end
        end
      else
        g['unknown'] << 'Duhet të paktën 2 sample të krahasueshme për STATIC/VARIABLE learning.'
      end
      groups << g
    end
    covered=samples.map{|x|x['role'].to_s}.reject{|x|x.empty?}.uniq
    required=cnc_post_required_roles(machine)
    missing=required-covered
    current=m['validation_status'].to_s
    auto= if samples.empty? then 'DRAFT'
          elsif missing.empty? && samples.length>=required.length then 'STRUCTURE_VERIFIED'
          else 'SAMPLE_PARSED' end
    if %w[CAM_VERIFIED MACHINE_TESTED].include?(current)
      status=current
    else
      status=auto
    end
    m['validation_status']=status
    m['coverage']={'required'=>required,'covered'=>covered,'missing'=>missing,'ready'=>missing.empty?}
    m['learning']={'generated_at'=>Time.now.iso8601,'groups'=>groups,'sample_count'=>samples.length}
    m['generator_ready']=false unless m['generator_adapter'].is_a?(Hash) && m['generator_adapter']['verified']==true && status=='MACHINE_TESTED'
    cnc_postprocessor_save(machine['id'],m)
  end

  def cnc_postprocessor_import(req)
    machine=cnc_machine_profile(req['machine_id'])
    path=UI.openpanel('AJ CNC — zgjidh SAMPLE real nga makina ose CAM-i',nil,'All files|*.*||')
    return {'ok'=>false,'cancelled'=>true} unless path && File.file?(path)
    bytes=File.binread(path)
    raise 'Sample-i është më i madh se 100 MB; zgjidh sample/program prove më të vogël.' if bytes.bytesize>100*1024*1024
    role=req['role'].to_s.upcase
    role='VERTICAL_DRILL' if role.empty?
    known=req['known'].is_a?(Hash) ? req['known'] : {}
    analysis=cnc_post_analyze_bytes(File.basename(path),bytes,known)
    sha=analysis['sha256']
    safe="#{Time.now.strftime('%Y%m%d_%H%M%S')}_#{sha[0,10]}_#{cnc_post_safe_token(File.basename(path))}"
    dst=File.join(cnc_postprocessor_dir(machine['id']),'samples',safe)
    File.binwrite(dst,bytes)
    m=cnc_postprocessor_manifest(machine['id'])
    sample={
      'sample_id'=>SecureRandom.uuid,'role'=>role,'name'=>File.basename(path),'path'=>dst,
      'source_path'=>path.to_s,'imported_at'=>Time.now.iso8601,'analysis'=>analysis,
      'known'=>known,'note'=>req['note'].to_s,'read_only_original'=>true
    }
    m['samples'] << sample
    cnc_postprocessor_save(machine['id'],m)
    cnc_postprocessor_relearn(machine['id'])
  end

  # v1.6.7 — import a whole TrunCAD/CAM output reference folder.
  # Only output/config/sample file types are copied. Executables, DLLs, RBZ/RBE,
  # databases and protected program binaries are deliberately ignored.
  CNC_POST_REFERENCE_EXTS = %w[
    .mpr .mprx .mprxe .cix .bpp .hop .pgm .pgmx .tpa
    .nc .cnc .tap .gcode .ngc .mpf .spf
    .xml .csv .tsv .txt .ini .cfg .conf .json .dxf .pp .post
  ].freeze unless const_defined?(:CNC_POST_REFERENCE_EXTS)

  def cnc_post_role_from_filename(name)
    n=File.basename(name.to_s).downcase
    return 'HORIZONTAL_DRILL' if n =~ /(edge|horizontal|side[_ -]?drill|h[_ -]?drill|quer|seitenbohr)/
    return 'HINGE' if n =~ /(hinge|band|topf|cup|bagll|mentesh)/
    return 'GROOVE' if n =~ /(groove|slot|nute|kanal|falz)/
    return 'POCKET' if n =~ /(pocket|tasche|recess|xhep)/
    return 'CONTOUR' if n =~ /(contour|profile|outline|cutout|kontur)/
    return 'TOOL_CHANGE' if n =~ /(tool[_ -]?change|atc|wechsel|magazin)/
    return 'SECOND_SETUP' if n =~ /(setup[_ -]?2|second[_ -]?setup|flip|bottom|seite[_ -]?2)/
    return 'EMPTY_PART' if n =~ /(empty|blank|header|footer|leer)/
    return 'VERTICAL_DRILL' if n =~ /(drill|bore|hole|bohr|vrim)/
    'POSTPROCESSOR_FILE'
  end

  def cnc_postprocessor_import_reference_folder(req)
    machine=cnc_machine_profile(req['machine_id'])
    folder=UI.select_directory(title: 'AJ CNC — zgjidh folderin e exporteve SAMPLE nga TrunCAD / CAM')
    return {'ok'=>false,'cancelled'=>true} unless folder && File.directory?(folder)

    files=Dir.glob(File.join(folder,'**','*'),File::FNM_DOTMATCH).select{|p|File.file?(p)}
    candidates=files.select{|p|CNC_POST_REFERENCE_EXTS.include?(File.extname(p).downcase)}
    candidates=candidates.first(500)
    raise 'Nuk u gjet asnjë fajll output/config i mbështetur në folder.' if candidates.empty?

    m=cnc_postprocessor_manifest(machine['id'])
    m['samples']=[] unless m['samples'].is_a?(Array)
    imported=0
    skipped=[]
    pack_id="TRUNCAD-#{Time.now.strftime('%Y%m%d_%H%M%S')}-#{SecureRandom.hex(3).upcase}"

    candidates.each do |path|
      begin
        bytes=File.binread(path)
        if bytes.bytesize>100*1024*1024
          skipped << "#{File.basename(path)} >100MB"
          next
        end
        analysis=cnc_post_analyze_bytes(File.basename(path),bytes,{})
        sha=analysis['sha256']
        safe="#{Time.now.strftime('%Y%m%d_%H%M%S')}_#{sha[0,10]}_#{cnc_post_safe_token(File.basename(path))}"
        dst=File.join(cnc_postprocessor_dir(machine['id']),'samples',safe)
        File.binwrite(dst,bytes)
        role=cnc_post_role_from_filename(path)
        sample={
          'sample_id'=>SecureRandom.uuid,
          'role'=>role,
          'name'=>File.basename(path),
          'path'=>dst,
          'source_path'=>path.to_s,
          'source_vendor'=>'TRUNCAD_REFERENCE_EXPORT',
          'reference_pack_id'=>pack_id,
          'imported_at'=>Time.now.iso8601,
          'analysis'=>analysis,
          'known'=>{},
          'note'=>'Imported from a user-selected TrunCAD/CAM reference-output folder. Stored read-only; never executed.',
          'read_only_original'=>true
        }
        m['samples'] << sample
        imported += 1
      rescue => e
        skipped << "#{File.basename(path)}: #{e.message}"
      end
    end

    m['reference_packs']=[] unless m['reference_packs'].is_a?(Array)
    m['reference_packs'] << {
      'pack_id'=>pack_id,
      'vendor'=>'TRUNCAD / CAM REFERENCE',
      'source_vendor'=>'TRUNCAD_REFERENCE_EXPORT',
      'source_folder'=>folder.to_s,
      'imported_at'=>Time.now.iso8601,
      'files'=>imported,
      'file_count'=>imported,
      'skipped'=>skipped.first(50)
    }
    cnc_postprocessor_save(machine['id'],m)
    cnc_postprocessor_relearn(machine['id'])
    payload=cnc_postprocessor_payload(machine['id'])
    payload['reference_import']={'pack_id'=>pack_id,'folder'=>folder,'imported'=>imported,'skipped'=>skipped}
    payload
  end

  def cnc_postprocessor_delete(machine_id,sample_id)
    m=cnc_postprocessor_manifest(machine_id)
    hit=m['samples'].find{|x|x['sample_id'].to_s==sample_id.to_s}
    File.delete(hit['path'].to_s) if hit && File.file?(hit['path'].to_s)
    m['samples'].reject!{|x|x['sample_id'].to_s==sample_id.to_s}
    cnc_postprocessor_save(machine_id,m)
    cnc_postprocessor_relearn(machine_id)
  end

  def cnc_postprocessor_clear(machine_id)
    dir=cnc_postprocessor_dir(machine_id)
    FileUtils.rm_rf(File.join(dir,'samples'))
    FileUtils.mkdir_p(File.join(dir,'samples'))
    m={'machine_id'=>machine_id.to_s,'samples'=>[],'validation_status'=>'DRAFT','generator_ready'=>false}
    cnc_postprocessor_save(machine_id,m)
    cnc_postprocessor_relearn(machine_id)
  end

  def cnc_postprocessor_mark(machine_id,status,note='')
    allowed=%w[SAMPLE_PARSED STRUCTURE_VERIFIED CAM_VERIFIED MACHINE_TESTED]
    target=status.to_s.upcase
    raise 'Status i panjohur.' unless allowed.include?(target)
    m=cnc_postprocessor_relearn(machine_id)
    cov=m['coverage'].is_a?(Hash) ? m['coverage'] : {}
    if %w[CAM_VERIFIED MACHINE_TESTED].include?(target) && !cov['ready']
      raise "Mungojnë sample të detyrueshme: #{Array(cov['missing']).join(', ')}"
    end
    m['validation_status']=target
    m['operator_note']=note.to_s
    m['validated_at']=Time.now.iso8601
    m['generator_ready']=false # Requires a real, verified adapter; samples alone are not an executable postprocessor.
    cnc_postprocessor_save(machine_id,m)
  end

  def cnc_postprocessor_payload(machine_id)
    machine=cnc_machine_profile(machine_id)
    m=cnc_postprocessor_relearn(machine['id'])
    samples=m['samples'].map do |x|
      a=x['analysis'].is_a?(Hash) ? x['analysis'] : {}
      {'sample_id'=>x['sample_id'],'role'=>x['role'],'name'=>x['name'],'imported_at'=>x['imported_at'],
       'size'=>a['size'],'extension'=>a['extension'],'format_guess'=>a['format_guess'],'binary'=>a['binary'],
       'sha256'=>a['sha256'],'line_count'=>a['line_count'],'markers'=>a['markers'],'known_value_hits'=>a['known_value_hits'],
       'note'=>x['note'],'source_vendor'=>x['source_vendor'],'reference_pack_id'=>x['reference_pack_id']}
    end
    {
      'ok'=>true,'machine'=>machine,'machine_id'=>machine['id'],'validation_status'=>m['validation_status'],
      'generator_ready'=>m['generator_ready']==true,'samples'=>samples,'coverage'=>m['coverage']||{},'learning'=>m['learning']||{},
      'roles'=>CNC_POST_SAMPLE_ROLES.map{|r|{'id'=>r[0],'label'=>r[1]}},'profile_folder'=>cnc_postprocessor_dir(machine['id']),
      'reference_packs'=>Array(m['reference_packs']),
      'operator_note'=>m['operator_note'].to_s,
      'message'=> samples.empty? ? 'Nuk ka sample. Ngarko program/e prove reale nga makina ose CAM-i.' : "#{samples.length} sample të ruajtura; status #{m['validation_status']}."
    }
  end

  def cnc_postprocessor_catalog_summary
    out={}
    CNC_MACHINE_PROFILES.each do |machine|
      begin
        m=cnc_postprocessor_manifest(machine['id'])
        out[machine['id']]={'status'=>m['validation_status'].to_s,'samples'=>Array(m['samples']).length,'generator_ready'=>m['generator_ready']==true}
      rescue
        out[machine['id']]={'status'=>'DRAFT','samples'=>0,'generator_ready'=>false}
      end
    end
    out
  end

  def cnc_postprocessor_open_folder(machine_id)
    path=cnc_postprocessor_dir(machine_id)
    url='file:///'+path.tr('\\','/').gsub(' ','%20')
    UI.openURL(url)
    {'ok'=>true,'folder'=>path}
  end

  def show_cnc_machine_hub
    ui_file=File.join(__dir__,'ui','machines.html')
    payload={'cnc_build'=>CNC_STUDIO_BUILD,'machines'=>cnc_machine_profiles_for_ui,'boring_head_presets'=>CNC_BORING_HEAD_PRESETS,'cam_programs'=>CNC_CAM_PROGRAMS,'cam_bridges'=>CNC_CAM_BRIDGES,'post_status'=>cnc_postprocessor_catalog_summary,'post_roles'=>CNC_POST_SAMPLE_ROLES.map{|r|{'id'=>r[0],'label'=>r[1]}}}
    @cnc_machine_hub ||= UI::HtmlDialog.new(
      dialog_title: 'AJ CNC MACHINE HUB — CNC ONLY',
      preferences_key: 'AJ_CNC_MACHINE_HUB_V4_158',
      scrollable: true, resizable: true,
      width: 1120, height: 760, min_width: 860, min_height: 580,
      style: UI::HtmlDialog::STYLE_DIALOG
    )
    # Important: inject the catalog in the initial HTML. This avoids the HtmlDialog
    # ready-callback race that previously produced "0 CNC" even with a populated Ruby catalog.
    @cnc_machine_hub.set_html(cnc_html_with_boot(ui_file,'AJ_CNC_HUB_BOOT_B64',payload))
    @cnc_machine_hub.add_action_callback('cnc_machine_hub_ready') do |_ctx,_|
      @cnc_machine_hub.execute_script("window.HUB && HUB.load(#{JSON.generate(payload)})") if @cnc_machine_hub
    end
    @cnc_machine_hub.add_action_callback('cnc_machine_hub_select') do |_ctx,raw|
      req=JSON.parse(raw.to_s) rescue {'machine_id'=>raw.to_s}
      profile=cnc_machine_profile(req['machine_id'].to_s)
      if @cnc_studio_dialog && @cnc_studio_dialog.visible?
        @cnc_studio_dialog.execute_script("window.CNC && CNC.setMachine(#{JSON.generate(profile['id'])})")
      end
      @cnc_machine_hub.execute_script("window.HUB && HUB.selected(#{JSON.generate(profile)})") if @cnc_machine_hub
    end
    @cnc_machine_hub.add_action_callback('cnc_machine_hub_select_cam') do |_ctx,raw|
      req=JSON.parse(raw.to_s) rescue {'cam_id'=>raw.to_s}
      cam=cnc_cam_program(req['cam_id'] || req['name'])
      if @cnc_studio_dialog && @cnc_studio_dialog.visible?
        @cnc_studio_dialog.execute_script("window.CNC && CNC.setCam(#{JSON.generate(cam['id'] || cam['name'])})")
      end
      @cnc_machine_hub.execute_script("window.HUB && HUB.selectedCam(#{JSON.generate(cam)})") if @cnc_machine_hub
    end
    @cnc_machine_hub.add_action_callback('cnc_post_refresh') do |_ctx,raw|
      begin
        req=JSON.parse(raw.to_s) rescue {'machine_id'=>raw.to_s}
        res=cnc_postprocessor_payload(req['machine_id'])
        @cnc_machine_hub.execute_script("window.HUB && HUB.postLoaded(#{JSON.generate(res)})") if @cnc_machine_hub
      rescue => e
        @cnc_machine_hub.execute_script("window.HUB && HUB.postError(#{JSON.generate(e.message)})") if @cnc_machine_hub
      end
    end
    @cnc_machine_hub.add_action_callback('cnc_post_import') do |_ctx,raw|
      begin
        req=JSON.parse(raw.to_s) rescue {}
        res=cnc_postprocessor_import(req)
        res=cnc_postprocessor_payload(req['machine_id']) unless res['cancelled']
        @cnc_machine_hub.execute_script("window.HUB && HUB.postLoaded(#{JSON.generate(res)})") if @cnc_machine_hub
      rescue => e
        @cnc_machine_hub.execute_script("window.HUB && HUB.postError(#{JSON.generate(e.message)})") if @cnc_machine_hub
      end
    end
    @cnc_machine_hub.add_action_callback('cnc_post_import_truncad_folder') do |_ctx,raw|
      begin
        req=JSON.parse(raw.to_s) rescue {}
        res=cnc_postprocessor_import_reference_folder(req)
        @cnc_machine_hub.execute_script("window.HUB && HUB.postLoaded(#{JSON.generate(res)})") if @cnc_machine_hub
      rescue => e
        @cnc_machine_hub.execute_script("window.HUB && HUB.postError(#{JSON.generate(e.message)})") if @cnc_machine_hub
      end
    end
    @cnc_machine_hub.add_action_callback('cnc_post_relearn') do |_ctx,raw|
      begin
        req=JSON.parse(raw.to_s) rescue {'machine_id'=>raw.to_s}
        cnc_postprocessor_relearn(req['machine_id'])
        res=cnc_postprocessor_payload(req['machine_id'])
        @cnc_machine_hub.execute_script("window.HUB && HUB.postLoaded(#{JSON.generate(res)})") if @cnc_machine_hub
      rescue => e
        @cnc_machine_hub.execute_script("window.HUB && HUB.postError(#{JSON.generate(e.message)})") if @cnc_machine_hub
      end
    end
    @cnc_machine_hub.add_action_callback('cnc_post_delete') do |_ctx,raw|
      begin
        req=JSON.parse(raw.to_s) rescue {}
        cnc_postprocessor_delete(req['machine_id'],req['sample_id'])
        res=cnc_postprocessor_payload(req['machine_id'])
        @cnc_machine_hub.execute_script("window.HUB && HUB.postLoaded(#{JSON.generate(res)})") if @cnc_machine_hub
      rescue => e
        @cnc_machine_hub.execute_script("window.HUB && HUB.postError(#{JSON.generate(e.message)})") if @cnc_machine_hub
      end
    end
    @cnc_machine_hub.add_action_callback('cnc_post_clear') do |_ctx,raw|
      begin
        req=JSON.parse(raw.to_s) rescue {'machine_id'=>raw.to_s}
        cnc_postprocessor_clear(req['machine_id'])
        res=cnc_postprocessor_payload(req['machine_id'])
        @cnc_machine_hub.execute_script("window.HUB && HUB.postLoaded(#{JSON.generate(res)})") if @cnc_machine_hub
      rescue => e
        @cnc_machine_hub.execute_script("window.HUB && HUB.postError(#{JSON.generate(e.message)})") if @cnc_machine_hub
      end
    end
    @cnc_machine_hub.add_action_callback('cnc_post_mark') do |_ctx,raw|
      begin
        req=JSON.parse(raw.to_s) rescue {}
        cnc_postprocessor_mark(req['machine_id'],req['status'],req['note'])
        res=cnc_postprocessor_payload(req['machine_id'])
        @cnc_machine_hub.execute_script("window.HUB && HUB.postLoaded(#{JSON.generate(res)})") if @cnc_machine_hub
      rescue => e
        @cnc_machine_hub.execute_script("window.HUB && HUB.postError(#{JSON.generate(e.message)})") if @cnc_machine_hub
      end
    end
    @cnc_machine_hub.add_action_callback('cnc_post_open_folder') do |_ctx,raw|
      begin
        req=JSON.parse(raw.to_s) rescue {'machine_id'=>raw.to_s}
        res=cnc_postprocessor_open_folder(req['machine_id'])
        @cnc_machine_hub.execute_script("window.HUB && HUB.postMessage(#{JSON.generate('Folderi u hap: '+res['folder'].to_s)})") if @cnc_machine_hub
      rescue => e
        @cnc_machine_hub.execute_script("window.HUB && HUB.postError(#{JSON.generate(e.message)})") if @cnc_machine_hub
      end
    end
    @cnc_machine_hub.add_action_callback('cnc_post_export_test') do |_ctx,raw|
      begin
        req=JSON.parse(raw.to_s) rescue {}
        res=cnc_export_test_piece({'machine_id'=>req['machine_id'],'output_format'=>req['output_format']})
        @cnc_machine_hub.execute_script("window.HUB && HUB.testGenerated(#{JSON.generate(res)})") if @cnc_machine_hub
      rescue => e
        @cnc_machine_hub.execute_script("window.HUB && HUB.postError(#{JSON.generate(e.message)})") if @cnc_machine_hub
      end
    end
    @cnc_machine_hub.set_on_closed { @cnc_machine_hub=nil }
    @cnc_machine_hub.show
    @cnc_machine_hub.bring_to_front
    true
  rescue => e
    UI.messagebox("AJ CNC Machine Hub nuk u hap.\n\n#{e.message}")
    false
  end

  def show_cnc_machining_studio
    @cnc_studio_dialog ||= UI::HtmlDialog.new(
      dialog_title: 'AJ CNC STUDIO PRO v1.8.0 — INDUSTRIAL FEATURE ENGINE / UNIVERSAL CNC',
      preferences_key: 'AJ_CNC_MACHINING_STUDIO_PRO_V6_165',
      scrollable: true, resizable: true,
      width: 1480, height: 900, min_width: 1100, min_height: 700,
      style: UI::HtmlDialog::STYLE_DIALOG
    )
    initial_payload=cnc_studio_payload
    # Bootstrap the complete Workplace/CNC payload in the first HTML document.
    # Refresh callbacks remain active, but the UI no longer depends on callback timing to show cabinets/machines.
    @cnc_studio_dialog.set_html(cnc_html_with_boot(CNC_STUDIO_UI_FILE,'AJ_CNC_STUDIO_BOOT_B64',initial_payload))
    send_payload=lambda do
      payload=cnc_studio_payload
      @cnc_studio_dialog.execute_script("window.CNC && CNC.load(#{JSON.generate(payload)})") if @cnc_studio_dialog
    end
    @cnc_studio_dialog.add_action_callback('cnc_ready'){|_ctx,_| send_payload.call}
    @cnc_studio_dialog.add_action_callback('cnc_refresh'){|_ctx,_| send_payload.call}
    @cnc_studio_dialog.add_action_callback('cnc_apply') do |_ctx,raw|
      begin
        res=cnc_apply_operation(JSON.parse(raw.to_s)); @cnc_studio_dialog.execute_script("window.CNC && CNC.applied(#{JSON.generate(res)})")
      rescue => e
        @cnc_studio_dialog.execute_script("window.CNC && CNC.fail(#{JSON.generate(e.message)})")
      end
    end
    @cnc_studio_dialog.add_action_callback('cnc_delete') do |_ctx,raw|
      begin
        res=cnc_delete_operation(JSON.parse(raw.to_s)); @cnc_studio_dialog.execute_script("window.CNC && CNC.applied(#{JSON.generate(res)})")
      rescue => e
        @cnc_studio_dialog.execute_script("window.CNC && CNC.fail(#{JSON.generate(e.message)})")
      end
    end
    @cnc_studio_dialog.add_action_callback('cnc_clear') do |_ctx,raw|
      begin
        res=cnc_clear_part(JSON.parse(raw.to_s)); @cnc_studio_dialog.execute_script("window.CNC && CNC.applied(#{JSON.generate(res)})")
      rescue => e
        @cnc_studio_dialog.execute_script("window.CNC && CNC.fail(#{JSON.generate(e.message)})")
      end
    end
    @cnc_studio_dialog.add_action_callback('cnc_scan') do |_ctx,raw|
      begin
        req=JSON.parse(raw.to_s) rescue {'barcode'=>raw.to_s}; res=cnc_scan_barcode(req['barcode']); @cnc_studio_dialog.execute_script("window.CNC && CNC.scanned(#{JSON.generate(res)})")
      rescue => e
        @cnc_studio_dialog.execute_script("window.CNC && CNC.fail(#{JSON.generate(e.message)})")
      end
    end
    @cnc_studio_dialog.add_action_callback('cnc_focus') do |_ctx,raw|
      begin
        res=cnc_focus_part(JSON.parse(raw.to_s)); @cnc_studio_dialog.execute_script("window.CNC && CNC.notice(#{JSON.generate(res['message'])})")
      rescue => e
        @cnc_studio_dialog.execute_script("window.CNC && CNC.fail(#{JSON.generate(e.message)})")
      end
    end
    @cnc_studio_dialog.add_action_callback('cnc_head_setup_get') do |_ctx,raw|
      begin
        req=JSON.parse(raw.to_s) rescue {'machine_id'=>raw.to_s}
        res=cnc_load_head_setup(req['machine_id'])
        @cnc_studio_dialog.execute_script("window.CNC && CNC.headSetupLoaded(#{JSON.generate(res)})")
      rescue => e
        @cnc_studio_dialog.execute_script("window.CNC && CNC.fail(#{JSON.generate(e.message)})")
      end
    end
    @cnc_studio_dialog.add_action_callback('cnc_head_setup_save') do |_ctx,raw|
      begin
        res=cnc_save_head_setup(JSON.parse(raw.to_s))
        @cnc_studio_dialog.execute_script("window.CNC && CNC.headSetupSaved(#{JSON.generate(res)})")
      rescue => e
        @cnc_studio_dialog.execute_script("window.CNC && CNC.fail(#{JSON.generate(e.message)})")
      end
    end
    @cnc_studio_dialog.add_action_callback('cnc_select_from_sketchup') do |_ctx,_|
      begin
        res=cnc_select_from_sketchup; @cnc_studio_dialog.execute_script("window.CNC && CNC.selectedFromSketchup(#{JSON.generate(res)})")
      rescue => e
        @cnc_studio_dialog.execute_script("window.CNC && CNC.fail(#{JSON.generate(e.message)})")
      end
    end
    @cnc_studio_dialog.add_action_callback('cnc_auto_plan') do |_ctx,raw|
      begin
        res=cnc_auto_plan_cabinet(JSON.parse(raw.to_s)); @cnc_studio_dialog.execute_script("window.CNC && CNC.autoPlanResult(#{JSON.generate(res)})")
        send_payload.call if res['applied']
      rescue => e
        @cnc_studio_dialog.execute_script("window.CNC && CNC.fail(#{JSON.generate(e.message)})")
      end
    end
    @cnc_studio_dialog.add_action_callback('cnc_sync_hinges') do |_ctx,raw|
      begin
        res=cnc_sync_hinges(JSON.parse(raw.to_s)); @cnc_studio_dialog.execute_script("window.CNC && CNC.hingeSyncResult(#{JSON.generate(res)})")
        send_payload.call if res['applied']
      rescue => e
        @cnc_studio_dialog.execute_script("window.CNC && CNC.fail(#{JSON.generate(e.message)})")
      end
    end
    @cnc_studio_dialog.add_action_callback('cnc_system32') do |_ctx,raw|
      begin
        res=cnc_system32_cabinet(JSON.parse(raw.to_s)); @cnc_studio_dialog.execute_script("window.CNC && CNC.system32Result(#{JSON.generate(res)})")
        send_payload.call if res['applied']
      rescue => e
        @cnc_studio_dialog.execute_script("window.CNC && CNC.fail(#{JSON.generate(e.message)})")
      end
    end
    @cnc_studio_dialog.add_action_callback('cnc_export_test') do |_ctx,raw|
      begin
        res=cnc_export_test_piece(JSON.parse(raw.to_s)); @cnc_studio_dialog.execute_script("window.CNC && CNC.testExported(#{JSON.generate(res)})")
      rescue => e
        @cnc_studio_dialog.execute_script("window.CNC && CNC.fail(#{JSON.generate(e.message)})")
      end
    end
    @cnc_studio_dialog.add_action_callback('cnc_validate') do |_ctx,raw|
      begin
        res=cnc_validate_part(JSON.parse(raw.to_s)); @cnc_studio_dialog.execute_script("window.CNC && CNC.validated(#{JSON.generate(res)})")
      rescue => e
        @cnc_studio_dialog.execute_script("window.CNC && CNC.fail(#{JSON.generate(e.message)})")
      end
    end
    @cnc_studio_dialog.add_action_callback('cnc_export') do |_ctx,raw|
      begin
        res=cnc_export_package(JSON.parse(raw.to_s)); @cnc_studio_dialog.execute_script("window.CNC && CNC.exported(#{JSON.generate(res)})")
      rescue => e
        @cnc_studio_dialog.execute_script("window.CNC && CNC.fail(#{JSON.generate(e.message)})")
      end
    end
    @cnc_studio_dialog.add_action_callback('cnc_move_operation') do |_ctx,raw|
      begin
        res=cnc_move_operation(JSON.parse(raw.to_s)); @cnc_studio_dialog.execute_script("window.CNC && CNC.movedOperation(#{JSON.generate(res)})")
      rescue => e
        @cnc_studio_dialog.execute_script("window.CNC && CNC.fail(#{JSON.generate(e.message)})")
      end
    end

    @cnc_studio_dialog.add_action_callback('cnc_smart_minifix') do |_ctx,raw|
      begin
        res=cnc_smart_minifix(JSON.parse(raw.to_s)); @cnc_studio_dialog.execute_script("window.CNC && CNC.smartMinifixResult(#{JSON.generate(res)})")
        send_payload.call if res['applied']
      rescue => e
        @cnc_studio_dialog.execute_script("window.CNC && CNC.fail(#{JSON.generate(e.message)})")
      end
    end
    @cnc_studio_dialog.add_action_callback('cnc_place_minifix_mouse') do |_ctx,raw|
      begin
        res=cnc_place_minifix_mouse(JSON.parse(raw.to_s))
        @cnc_studio_dialog.execute_script("window.CNC && CNC.mouseMinifixResult(#{JSON.generate(res)})")
        send_payload.call if res['applied']
      rescue => e
        @cnc_studio_dialog.execute_script("window.CNC && CNC.fail(#{JSON.generate(e.message)})")
      end
    end
    @cnc_studio_dialog.add_action_callback('cnc_minifix_health') do |_ctx,raw|
      begin
        res=cnc_minifix_health(JSON.parse(raw.to_s))
        @cnc_studio_dialog.execute_script("window.CNC && CNC.minifixHealthResult(#{JSON.generate(res)})")
      rescue => e
        @cnc_studio_dialog.execute_script("window.CNC && CNC.fail(#{JSON.generate(e.message)})")
      end
    end
    @cnc_studio_dialog.add_action_callback('cnc_save_minifix_preset') do |_ctx,raw|
      begin
        res=cnc_save_connector_preset(JSON.parse(raw.to_s))
        @cnc_studio_dialog.execute_script("window.CNC && CNC.minifixPresetSaved(#{JSON.generate(res)})")
        send_payload.call
      rescue => e
        @cnc_studio_dialog.execute_script("window.CNC && CNC.fail(#{JSON.generate(e.message)})")
      end
    end
    @cnc_studio_dialog.add_action_callback('cnc_front_model') do |_ctx,raw|
      begin
        res=cnc_front_model_apply(JSON.parse(raw.to_s)); @cnc_studio_dialog.execute_script("window.CNC && CNC.frontModelResult(#{JSON.generate(res)})")
        send_payload.call if res['applied']
      rescue => e
        @cnc_studio_dialog.execute_script("window.CNC && CNC.fail(#{JSON.generate(e.message)})")
      end
    end
    @cnc_studio_dialog.add_action_callback('cnc_production_control_get') do |_ctx,raw|
      begin
        req=JSON.parse(raw.to_s) rescue {'machine_id'=>raw.to_s}
        res=cnc_production_control_payload(req['machine_id'],req['pid'].to_i,req['code'].to_s)
        @cnc_studio_dialog.execute_script("window.CNC && CNC.productionLoaded(#{JSON.generate(res)})")
      rescue => e
        @cnc_studio_dialog.execute_script("window.CNC && CNC.fail(#{JSON.generate(e.message)})")
      end
    end
    @cnc_studio_dialog.add_action_callback('cnc_production_profile_save') do |_ctx,raw|
      begin
        req=JSON.parse(raw.to_s)
        cnc_save_process_profile(req)
        res=cnc_production_control_payload(req['machine_id'],req['pid'].to_i,req['code'].to_s)
        res['saved']=true
        @cnc_studio_dialog.execute_script("window.CNC && CNC.productionLoaded(#{JSON.generate(res)})")
      rescue => e
        @cnc_studio_dialog.execute_script("window.CNC && CNC.fail(#{JSON.generate(e.message)})")
      end
    end
    @cnc_studio_dialog.add_action_callback('cnc_industrial_recipe') do |_ctx,raw|
      begin
        res=cnc_industrial_recipe(JSON.parse(raw.to_s))
        @cnc_studio_dialog.execute_script("window.CNC && CNC.industrialRecipeResult(#{JSON.generate(res)})")
        send_payload.call if res['applied']
      rescue => e
        @cnc_studio_dialog.execute_script("window.CNC && CNC.fail(#{JSON.generate(e.message)})")
      end
    end
    @cnc_studio_dialog.add_action_callback('cnc_industrial_audit') do |_ctx,raw|
      begin
        res=cnc_industrial_audit(JSON.parse(raw.to_s))
        @cnc_studio_dialog.execute_script("window.CNC && CNC.industrialAuditResult(#{JSON.generate(res)})")
      rescue => e
        @cnc_studio_dialog.execute_script("window.CNC && CNC.fail(#{JSON.generate(e.message)})")
      end
    end
    @cnc_studio_dialog.add_action_callback('cnc_open_machine_export') do |_ctx,_|
      show_cnc_machine_hub
    end
    @cnc_studio_dialog.add_action_callback('cnc_open_postprocessor_lab') do |_ctx,_|
      if show_cnc_machine_hub
        UI.start_timer(0.12,false){ @cnc_machine_hub.execute_script("window.HUB && HUB.setTab('post')") if @cnc_machine_hub && @cnc_machine_hub.visible? }
      end
    end
    @cnc_studio_dialog.set_on_closed { @cnc_studio_dialog=nil }
    @cnc_studio_dialog.show
    @cnc_studio_dialog.bring_to_front
    UI.start_timer(0.15,false){ send_payload.call if @cnc_studio_dialog && @cnc_studio_dialog.visible? }
    true
  rescue => e
    UI.messagebox("AJ CNC Machining Studio nuk u hap.\n\n#{e.message}")
    false
  end
  # ---------------------------------------------------------------------------
  # v1.6.4 — SMART CONNECTOR / MINIFIX + FRONT MODEL TOOLPATH BRIDGE
  # Industrial rule: a connector is one feature spanning every affected panel.
  # The three machining operations stay paired through connection_id.
  # ---------------------------------------------------------------------------
  remove_const(:CNC_CONNECTOR_RECIPES) if const_defined?(:CNC_CONNECTOR_RECIPES, false)
  CNC_CONNECTOR_RECIPES = [
    {
      'id'=>'SHOP_MINIFIX15_B34','manufacturer'=>'SHOP / CUSTOM','family'=>'Minifix 15 compatible',
      'label'=>'Minifix 15 — B34 / pilot Ø5 (shop preset)','status'=>'SHOP_STANDARD_VERIFY_HARDWARE_CODE',
      'housing_diameter_mm'=>15.0,'housing_depth_mm'=>12.5,'b_mm'=>34.0,
      'edge_bore_diameter_mm'=>8.0,'edge_bore_depth_mm'=>34.0,
      'mate_pilot_diameter_mm'=>5.0,'mate_pilot_depth_mm'=>11.5,
      'source_note'=>'User-editable production preset; verify the exact housing/bolt code before machine use.'
    },
    {
      'id'=>'HAFELE_MINIFIX15_M200_B34_5','manufacturer'=>'HAFELE','family'=>'Minifix 15 + M200',
      'label'=>'Häfele Minifix 15 + M200 — B34 / Ø5','status'=>'CATALOG_GEOMETRY_PARTIAL_DEPTH_VERIFY',
      'housing_diameter_mm'=>15.0,'housing_depth_mm'=>14.0,'housing_depth_for_thickness_mm'=>19.0,'b_mm'=>34.0,
      'edge_bore_diameter_mm'=>8.0,'edge_bore_depth_mm'=>34.0,
      'mate_pilot_diameter_mm'=>5.0,'mate_pilot_depth_mm'=>11.5,
      'source_note'=>'Catalog: housing Ø15; M200 drilling dimension B34; direct-fixing drill Ø5; bolt hole Ø8. Housing depth 14+0.5 applies to the listed 19 mm housing variant.'
    },
    {
      'id'=>'HAFELE_MINIFIX15_M200_B24_5','manufacturer'=>'HAFELE','family'=>'Minifix 15 + M200',
      'label'=>'Häfele Minifix 15 + M200 — B24 / Ø5','status'=>'CATALOG_GEOMETRY_PARTIAL_DEPTH_VERIFY',
      'housing_diameter_mm'=>15.0,'housing_depth_mm'=>12.5,'b_mm'=>24.0,
      'edge_bore_diameter_mm'=>8.0,'edge_bore_depth_mm'=>24.0,
      'mate_pilot_diameter_mm'=>5.0,'mate_pilot_depth_mm'=>11.5,
      'source_note'=>'Catalog: housing Ø15; M200 drilling dimension B24; direct-fixing drill Ø5; bolt hole Ø8. Verify housing depth for selected panel thickness.'
    },
    {
      'id'=>'HETTICH_RASTEX15_TWISTER_B34_5','manufacturer'=>'HETTICH','family'=>'Rastex 15 + Twister',
      'label'=>'Hettich Rastex 15 + Twister 30 — B34 / Ø5','status'=>'CATALOG_GEOMETRY_PARTIAL_DEPTH_VERIFY',
      'housing_diameter_mm'=>15.0,'housing_depth_mm'=>12.5,'b_mm'=>34.0,
      'edge_bore_diameter_mm'=>8.0,'edge_bore_depth_mm'=>34.0,
      'mate_pilot_diameter_mm'=>5.0,'mate_pilot_depth_mm'=>12.0,
      'source_note'=>'Catalog: Rastex 15; 30 mm Twister uses B34 and direct-fixing Ø5. Verify housing/pilot depth against exact article and panel thickness.'
    },
    {
      'id'=>'HETTICH_RASTEX15_RAPID_B34_8','manufacturer'=>'HETTICH','family'=>'Rastex 15 + Rapid S',
      'label'=>'Hettich Rastex 15 + Rapid S 30 — B34 / Ø8','status'=>'CATALOG_GEOMETRY_PARTIAL_DEPTH_VERIFY',
      'housing_diameter_mm'=>15.0,'housing_depth_mm'=>12.5,'b_mm'=>34.0,
      'edge_bore_diameter_mm'=>8.0,'edge_bore_depth_mm'=>34.0,
      'mate_pilot_diameter_mm'=>8.0,'mate_pilot_depth_mm'=>30.0,
      'source_note'=>'Catalog: Rastex 15; Rapid S expanding socket Ø8, dowel length 30 mm, drilling dimension B34. Verify exact insertion depth/machine cycle.'
    }
  ].freeze

  # Extend the operation vocabulary without breaking old AJ-CNC-IR projects.
  # CNC_OPERATION_DEFAULTS is intentionally frozen in the legacy build, so v1.6.4
  # replaces the top-level hash atomically instead of mutating the frozen object.
  cnc_v164_operation_defaults = CNC_OPERATION_DEFAULTS.dup
  cnc_v164_operation_defaults.merge!({
    'MINIFIX_BOLT_PILOT'=>{
      'label'=>'Minifix — vrima e boltit në panelin çift','category'=>'LIDHJE','kind'=>'DRILL','recipe_status'=>'CUSTOM',
      'face'=>'TOP','side_mode'=>'MANUAL','position_mode'=>'MANUAL','tool_id'=>'DRILL_5',
      'diameter_mm'=>5.0,'depth_mm'=>11.5,'x_mm'=>37.0,'y_mm'=>100.0,'count'=>1,'pitch_mm'=>0.0,'axis'=>'Y'
    },
    'FRONT_TOOLPATH'=>{
      'label'=>'Front CNC — profil / gravim','category'=>'FRONT CNC','kind'=>'PATH','recipe_status'=>'FRONT_MODEL',
      'face'=>'TOP','side_mode'=>'MANUAL','position_mode'=>'MANUAL','tool_id'=>'ENDMILL_3',
      'width_mm'=>3.0,'depth_mm'=>1.5,'start_depth_mm'=>0.0,'tool_strategy'=>'AUTO_PROFILE','path_points'=>[],'closed'=>false
    },
    'FRONT_POCKET'=>{
      'label'=>'Front CNC — panel pocket','category'=>'FRONT CNC','kind'=>'PATH','recipe_status'=>'FRONT_MODEL',
      'face'=>'TOP','side_mode'=>'MANUAL','position_mode'=>'MANUAL','tool_id'=>'ENDMILL_6',
      'width_mm'=>6.0,'depth_mm'=>5.0,'start_depth_mm'=>0.0,'tool_strategy'=>'POCKET_BOUNDARY','path_points'=>[],'closed'=>true
    }
  })
  remove_const(:CNC_OPERATION_DEFAULTS)
  CNC_OPERATION_DEFAULTS = cnc_v164_operation_defaults.freeze

  CNC_MACHINE_PROFILES.each do |profile|
    profile['ops']=Array(profile['ops']) | %w[MINIFIX_BOLT_PILOT FRONT_TOOLPATH FRONT_POCKET]
  end

  # v1.6.7 — user Minifix/connector recipes.
  # Factory recipes remain immutable; user presets are stored separately and
  # merged only for the UI/runtime lookup.
  def cnc_connector_preset_dir
    base=ENV['APPDATA'].to_s.strip
    base=File.expand_path('~') if base.empty?
    dir=File.join(base,'AJ_STUDIO_PRO','CNC_Connector_Presets')
    FileUtils.mkdir_p(dir)
    dir
  end

  def cnc_connector_preset_path
    File.join(cnc_connector_preset_dir,'minifix_user_recipes.json')
  end

  def cnc_user_connector_recipes
    path=cnc_connector_preset_path
    data=File.file?(path) ? (JSON.parse(File.binread(path).force_encoding('UTF-8')) rescue []) : []
    Array(data).select{|r|r.is_a?(Hash)}
  rescue
    []
  end

  def cnc_connector_recipes_for_ui
    all=CNC_CONNECTOR_RECIPES.map{|r|r.dup}+cnc_user_connector_recipes
    seen={}
    all.select do |r|
      id=r['id'].to_s
      next false if id.empty? || seen[id]
      seen[id]=true
    end
  end

  def cnc_connector_recipe(recipe_id)
    cnc_connector_recipes_for_ui.find{|r|r['id'].to_s==recipe_id.to_s} || CNC_CONNECTOR_RECIPES.first
  end

  def cnc_save_connector_preset(req)
    label=req['label'].to_s.strip
    label="Minifix custom #{Time.now.strftime('%Y-%m-%d %H:%M')}" if label.empty?
    token=label.upcase.gsub(/[^A-Z0-9]+/,'_').gsub(/^_+|_+$/,'')[0,48]
    token='CUSTOM' if token.to_s.empty?
    id=req['recipe_id'].to_s
    id="USER_#{token}" unless id.start_with?('USER_')
    row={
      'id'=>id,
      'manufacturer'=>'USER / AJ STUDIO',
      'family'=>'Custom connector recipe',
      'label'=>label,
      'status'=>'USER_PRESET_VERIFY_HARDWARE',
      'housing_diameter_mm'=>req['cam_diameter_mm'].to_f,
      'housing_depth_mm'=>req['cam_depth_mm'].to_f,
      'b_mm'=>req['b_mm'].to_f,
      'edge_bore_diameter_mm'=>req['edge_diameter_mm'].to_f,
      'edge_bore_depth_mm'=>req['edge_depth_mm'].to_f,
      'mate_pilot_diameter_mm'=>req['pilot_diameter_mm'].to_f,
      'mate_pilot_depth_mm'=>req['pilot_depth_mm'].to_f,
      'source_note'=>'User-saved Minifix recipe. Verify exact hardware article, drilling table and machine tool mapping before production.',
      'saved_at'=>Time.now.iso8601
    }
    raise 'B duhet të jetë > 0 mm.' unless row['b_mm']>0
    raise 'Diametrat e Minifix-it duhet të jenë > 0.' unless [row['housing_diameter_mm'],row['edge_bore_diameter_mm'],row['mate_pilot_diameter_mm']].all?{|v|v>0}
    list=cnc_user_connector_recipes
    list.reject!{|r|r['id'].to_s==id}
    list << row
    File.binwrite(cnc_connector_preset_path,JSON.pretty_generate(list).encode('UTF-8'))
    {'ok'=>true,'recipe'=>row,'recipe_id'=>row['id'],'label'=>row['label'],'recipes'=>cnc_connector_recipes_for_ui}
  end

  def cnc_front_cnc_metadata(row)
    entity=cnc_row_entity(row) rescue nil
    return nil unless entity && (entity.valid? rescue false)
    code=cnc_part_attr(entity,'cnc_model_code','').to_s
    return nil if code.empty?
    {
      'model_code'=>code,
      'model_name'=>cnc_part_attr(entity,'cnc_model_name','').to_s,
      'generator'=>cnc_part_attr(entity,'cnc_generator','').to_s,
      'front_width_mm'=>cnc_part_attr(entity,'cnc_front_width_mm',0).to_f,
      'front_height_mm'=>cnc_part_attr(entity,'cnc_front_height_mm',0).to_f,
      'toolpath_mode'=>cnc_part_attr(entity,'cnc_toolpath_mode','').to_s,
      'groove_depth_mm'=>cnc_part_attr(entity,'cnc_groove_depth_mm',0).to_f,
      'face_mode'=>cnc_part_attr(entity,'cnc_front_face_mode','').to_s,
      'cut_count'=>cnc_part_attr(entity,'cnc_cut_count',0).to_i,
      'profile_passes'=>cnc_part_attr(entity,'cnc_profile_passes',0).to_i,
      'adaptive_pitch'=>cnc_part_attr(entity,'cnc_adaptive_pitch',false)==true,
      'pattern_repeat_json'=>cnc_part_attr(entity,'cnc_pattern_repeat_json','').to_s,
      'panel_border_mm'=>cnc_part_attr(entity,'cnc_panel_border_mm',0).to_f,
      'panel_depth_mm'=>cnc_part_attr(entity,'cnc_panel_depth_mm',0).to_f
    }
  rescue
    nil
  end

  def cnc_world_record_for_row(row)
    cabinet=cnc_find_cabinet(row['pid'])
    entity=cnc_row_entity(row)
    return nil unless cabinet && entity
    eid=persistent_id(entity).to_i
    rec=cnc_world_part_records(cabinet).find{|r|persistent_id(r['entity']).to_i==eid}
    rec || {'entity'=>entity,'transform'=>cnc_transform_for_entity(entity)}
  rescue
    nil
  end

  def cnc_axis_value(point, axis)
    axis==0 ? point.x : (axis==1 ? point.y : point.z)
  end

  def cnc_basis_for_row(row)
    rec=cnc_world_record_for_row(row)
    return nil unless rec
    entity=rec['entity']; bb=cnc_local_bounds_for_entity(entity)
    return nil unless bb
    mins=[bb.min.x,bb.min.y,bb.min.z]; maxs=[bb.max.x,bb.max.y,bb.max.z]
    dims=[bb.width,bb.depth,bb.height]
    t_axis=(0..2).min_by{|i|dims[i].to_f}
    planar=(0..2).to_a-[t_axis]
    planar.sort_by!{|i|-dims[i].to_f}
    {
      'entity'=>entity,'transform'=>rec['transform'],'bbox'=>bb,
      'u_axis'=>planar[0],'v_axis'=>planar[1],'t_axis'=>t_axis,
      'mins'=>mins,'maxs'=>maxs,
      'u_mm'=>dims[planar[0]].to_mm.to_f,'v_mm'=>dims[planar[1]].to_mm.to_f,'t_mm'=>dims[t_axis].to_mm.to_f
    }
  rescue
    nil
  end

  def cnc_local_point_from_basis(basis,u_mm,v_mm,t_mm)
    vals=basis['mins'].dup
    vals[basis['u_axis']]=basis['mins'][basis['u_axis']] + u_mm.to_f.mm
    vals[basis['v_axis']]=basis['mins'][basis['v_axis']] + v_mm.to_f.mm
    vals[basis['t_axis']]=basis['mins'][basis['t_axis']] + t_mm.to_f.mm
    Geom::Point3d.new(vals[0],vals[1],vals[2])
  end

  def cnc_world_point_for_uv(row,u_mm,v_mm,t_mm=nil)
    basis=cnc_basis_for_row(row)
    return nil unless basis
    t_mm=basis['t_mm']/2.0 if t_mm.nil?
    cnc_local_point_from_basis(basis,u_mm,v_mm,t_mm).transform(basis['transform'])
  rescue
    nil
  end

  def cnc_world_to_part_uv(row,world_point)
    basis=cnc_basis_for_row(row)
    return nil unless basis && world_point
    lp=world_point.transform(basis['transform'].inverse)
    raw=[lp.x,lp.y,lp.z]
    u=(raw[basis['u_axis']]-basis['mins'][basis['u_axis']]).to_mm.to_f
    v=(raw[basis['v_axis']]-basis['mins'][basis['v_axis']]).to_mm.to_f
    tv=(raw[basis['t_axis']]-basis['mins'][basis['t_axis']]).to_mm.to_f
    face=(tv-basis['t_mm']).abs < tv.abs ? 'TOP' : 'BOTTOM'
    {'x_mm'=>u,'y_mm'=>v,'t_mm'=>tv,'face'=>face,'basis'=>basis}
  rescue
    nil
  end

  def cnc_minifix_edge_world_point(row,edge,s)
    basis=cnc_basis_for_row(row)
    return nil unless basis
    u=basis['u_mm']/2.0; v=basis['v_mm']/2.0
    case edge.to_s.upcase
    when 'LEFT' then u=0.0; v=s.to_f
    when 'RIGHT' then u=basis['u_mm']; v=s.to_f
    when 'FRONT' then u=s.to_f; v=0.0
    when 'BACK' then u=s.to_f; v=basis['v_mm']
    end
    cnc_world_point_for_uv(row,u,v,basis['t_mm']/2.0)
  end

  def cnc_minifix_edge_score(host,target,edge)
    hb=cnc_basis_for_row(host); tb=cnc_basis_for_row(target)
    return 1.0e12 unless hb && tb
    span=%w[LEFT RIGHT].include?(edge) ? hb['v_mm'] : hb['u_mm']
    wp=cnc_minifix_edge_world_point(host,edge,span/2.0)
    q=cnc_world_to_part_uv(target,wp)
    return 1.0e12 unless q
    x=q['x_mm']; y=q['y_mm']; t=q['t_mm']; penalty=0.0
    penalty += -x if x<0; penalty += x-tb['u_mm'] if x>tb['u_mm']
    penalty += -y if y<0; penalty += y-tb['v_mm'] if y>tb['v_mm']
    face_dist=[t.abs,(t-tb['t_mm']).abs].min
    face_dist + penalty*5.0
  rescue
    1.0e12
  end

  def cnc_minifix_auto_edge(host,target)
    edges=%w[LEFT RIGHT FRONT BACK]
    hit=edges.min_by{|edge|cnc_minifix_edge_score(host,target,edge)}
    return hit if hit && cnc_minifix_edge_score(host,target,hit) < 30.0
    # Role fallback only if model geometry cannot resolve the contact.
    target_text=[target['role'],target['name']].join(' ').downcase
    return 'LEFT' if target_text.include?('left') || target_text.include?('majt')
    return 'RIGHT' if target_text.include?('right') || target_text.include?('djatht')
    'LEFT'
  end

  def cnc_minifix_positions(host,edge,count,margin)
    hb=cnc_basis_for_row(host)
    l=hb ? hb['u_mm'] : host['length'].to_f
    w=hb ? hb['v_mm'] : host['width'].to_f
    span=%w[LEFT RIGHT].include?(edge.to_s.upcase) ? w : l
    n=[[count.to_i,1].max,12].min
    m=[[margin.to_f,0.0].max,span/2.0].min
    return [span/2.0] if n==1
    usable=span-2.0*m
    raise 'Minifix: margjina është më e madhe se intervali i vlefshëm.' if usable < 0
    (0...n).map{|i|m+i*usable/(n-1).to_f}
  end

  def cnc_minifix_cam_xy(host,edge,s,b_mm)
    l=host['length'].to_f; w=host['width'].to_f
    hb=cnc_basis_for_row(host); l=hb['u_mm'] if hb; w=hb['v_mm'] if hb
    case edge.to_s.upcase
    when 'LEFT' then [b_mm,s]
    when 'RIGHT' then [l-b_mm,s]
    when 'FRONT' then [s,b_mm]
    when 'BACK' then [s,w-b_mm]
    else [b_mm,s]
    end
  end

  # v1.6.8 — Minifix is DESIGN DATA first, machine capability second.
  # A router/nesting profile that cannot reach LEFT/RIGHT/FRONT/BACK must not
  # cancel the connector itself. The horizontal bore is persisted and flagged
  # for another setup/station; export/preflight still remains strict.
  def cnc_minifix_geometry_errors(op, row)
    role=op['connection_role'].to_s
    return [] unless cnc_minifix_expected_roles.include?(role)
    b=cnc_basis_for_row(row)
    l=b ? b['u_mm'].to_f : row['length'].to_f
    w=b ? b['v_mm'].to_f : row['width'].to_f
    t=b ? b['t_mm'].to_f : row['thickness'].to_f
    d=op['diameter_mm'].to_f; r=d/2.0; depth=op['depth_mm'].to_f
    out=[]
    out << 'Minifix: dimensionet reale të panelit nuk janë valide.' if l<=0 || w<=0 || t<=0
    out << 'Minifix: diametri i shpimit duhet të jetë > 0.' if d<=0
    out << 'Minifix: thellësia e shpimit duhet të jetë > 0.' if depth<=0
    if role=='EDGE_BORE'
      edge=op['face'].to_s.upcase
      span=%w[LEFT RIGHT].include?(edge) ? w : l
      s=op['x_mm'].to_f; z=op['y_mm'].to_f
      out << "Minifix EDGE #{edge}: pozicioni #{s.round(2)} mm del jashtë gjatësisë #{span.round(2)} mm." if s-r < -0.01 || s+r > span+0.01
      out << "Minifix EDGE #{edge}: qendra në trashësi #{z.round(2)} mm nuk lejon Ø#{d.round(2)} në panel #{t.round(2)} mm." if z-r < -0.01 || z+r > t+0.01
    else
      x=op['x_mm'].to_f; y=op['y_mm'].to_f
      out << "Minifix #{role}: vrima del jashtë panelit (X #{x.round(2)}, Y #{y.round(2)})." if x-r < -0.01 || y-r < -0.01 || x+r > l+0.01 || y+r > w+0.01
      out << "Minifix #{role}: thellësia #{depth.round(2)} mm kalon trashësinë #{t.round(2)} mm." if depth>t+0.5 && !op['through']
    end
    out
  rescue => e
    ["Minifix geometry check: #{e.message}"]
  end

  def cnc_minifix_design_validation(validation, op, row, machine_id=nil)
    v=(validation || {}).dup
    errors=Array(v['errors']).dup
    warnings=Array(v['warnings']).dup
    machine_errors=[]
    geometry_errors=[]
    generic_geometry=[]
    errors.each do |msg|
      s=msg.to_s
      if s.start_with?('Makina ') || s.start_with?('Profili i makinës nuk deklaron operacionin ')
        machine_errors << s
      elsif s.start_with?('Vrima ') || s.start_with?('Vrima edge ') || (s.start_with?('Thellësia ') && s.include?('kalon trashësinë'))
        generic_geometry << s
      else
        geometry_errors << s
      end
    end
    if cnc_minifix_expected_roles.include?(op['connection_role'].to_s)
      exact=cnc_minifix_geometry_errors(op,row)
      geometry_errors.concat(exact)
      warnings << 'Minifix: validimi i koordinatave u bë në bazën reale U/V/T të panelit.' if exact.empty? && !generic_geometry.empty?
    else
      geometry_errors.concat(generic_geometry)
    end
    unless machine_errors.empty?
      warnings.concat(machine_errors.map{|s| "PLANIFIKIM CNC: #{s} Operacioni ruhet; cakto setup/stacion horizontal në Production Control."})
      op['machine_capability_pending']=true
      op['requires_other_setup']=true
      op['required_station']='HORIZONTAL_DRILLING' if %w[LEFT RIGHT FRONT BACK].include?(op['face'].to_s.upcase)
    end
    v['errors']=geometry_errors.uniq
    v['warnings']=warnings.uniq
    v['ok']=geometry_errors.empty?
    v
  end

  def cnc_minifix_expected_roles
    %w[CAM_HOUSING EDGE_BORE MATE_PILOT]
  end

  def cnc_verify_minifix_persisted!(pid, connection_ids)
    wanted=Array(connection_ids).map(&:to_s).reject(&:empty?).uniq
    raise 'Minifix: nuk u krijua Connection ID.' if wanted.empty?
    found={}
    cnc_panel_rows.select{|r|r['pid'].to_i==pid.to_i}.each do |row|
      rec=cnc_part_record(row)
      Array(rec['operations']).each do |op|
        next unless op.is_a?(Hash) && wanted.include?(op['connection_id'].to_s)
        cid=op['connection_id'].to_s
        found[cid] ||= []
        found[cid] << op['connection_role'].to_s
      end
    end
    wanted.each do |cid|
      roles=Array(found[cid]).uniq
      missing=cnc_minifix_expected_roles-roles
      raise "Minifix #{cid}: ruajtja dështoi; mungon #{missing.join(', ')}." unless missing.empty?
    end
    found.transform_values{|roles|roles.uniq}
  end

  # v1.7.3 — audit every linked Minifix in the cabinet. This is intentionally
  # read-only: it tells the operator exactly which physical panel / role is
  # missing instead of silently inventing or repairing machining.
  def cnc_minifix_health(req)
    req=req.is_a?(Hash) ? req : {}
    pid=req['pid'].to_i
    raise 'Zgjidh një pjesë të korpusit para kontrollit 3/3.' if pid<=0
    rows=cnc_panel_rows.select{|r|r['pid'].to_i==pid}
    raise 'Korpusi nuk ka pjesë CNC të lexueshme.' if rows.empty?
    expected=cnc_minifix_expected_roles
    groups={}
    orphans=[]
    rows.each do |row|
      rec=cnc_part_record(row)
      Array(rec['operations']).each do |op|
        next unless op.is_a?(Hash)
        role=op['connection_role'].to_s
        typ=op['type'].to_s.upcase
        looks_minifix=expected.include?(role) || typ.start_with?('MINIFIX')
        next unless looks_minifix
        cid=op['connection_id'].to_s
        item={
          'role'=>role,'type'=>typ,'operation_id'=>op['operation_id'].to_s,
          'part_code'=>row['code'].to_s,'part_name'=>row['name'].to_s,
          'entity_pid'=>row['entity_pid'].to_i,'face'=>op['face'].to_s,
          'mate_entity_pid'=>op['mate_entity_pid'].to_i
        }
        begin
          val=cnc_validate_operation(op,row,req['machine_id'])
          val=cnc_minifix_design_validation(val,op,row,req['machine_id']) if expected.include?(role)
          item['ok']=val['ok'] ? true : false
          item['errors']=Array(val['errors'])
          item['warnings']=Array(val['warnings'])
        rescue => e
          item['ok']=false; item['errors']=[e.message]; item['warnings']=[]
        end
        if cid.empty?
          item['reason']='NO_CONNECTION_ID'
          orphans << item
          next
        end
        g=(groups[cid] ||= {'connection_id'=>cid,'items'=>[]})
        g['items'] << item
      end
    end
    connections=groups.values.map do |g|
      roles=g['items'].map{|x|x['role'].to_s}.reject(&:empty?)
      missing=expected-roles.uniq
      duplicates=expected.select{|r|roles.count(r)>1}
      bad=g['items'].reject{|x|x['ok']}
      entities=g['items'].map{|x|x['entity_pid'].to_i}.select{|v|v>0}.uniq
      g.merge(
        'roles'=>roles.uniq,
        'missing_roles'=>missing,
        'duplicate_roles'=>duplicates,
        'entity_pids'=>entities,
        'complete'=>(missing.empty? && duplicates.empty? && bad.empty?),
        'geometry_ok'=>bad.empty?
      )
    end.sort_by{|g|g['connection_id'].to_s}
    complete=connections.count{|g|g['complete']}
    incomplete=connections.length-complete
    {
      'ok'=>incomplete==0 && orphans.empty?, 'pid'=>pid,
      'connections'=>connections, 'orphans'=>orphans,
      'total'=>connections.length, 'complete'=>complete,
      'incomplete'=>incomplete, 'orphan_operations'=>orphans.length,
      'expected_roles'=>expected,
      'message'=>(connections.empty? && orphans.empty? ? 'Nuk u gjet asnjë Minifix i ruajtur në këtë korpus.' :
        "Minifix Health: #{complete}/#{connections.length} lidhje COMPLETE; #{incomplete} INCOMPLETE; #{orphans.length} operacione pa Connection ID.")
    }
  end

  def cnc_smart_minifix_plan(req)
    pid=req['pid'].to_i; host=cnc_find_row(pid,req['code'].to_s,req['entity_pid'])
    target=cnc_find_row(pid,req['target_code'].to_s,req['target_entity_pid'])
    raise 'Zgjidh panelin kryesor të lidhjes Minifix.' unless host
    raise 'Zgjidh panelin çift ku futet bolti/kunji.' unless target
    same_entity=host['entity_pid'].to_i>0 && host['entity_pid'].to_i==target['entity_pid'].to_i
    same_fallback=host['entity_pid'].to_i<=0 && target['entity_pid'].to_i<=0 && cnc_registry_key(host)==cnc_registry_key(target)
    raise 'Paneli kryesor dhe paneli çift nuk mund të jenë i njëjti.' if same_entity || same_fallback
    recipe=cnc_connector_recipe(req['recipe_id'])
    edge=req['edge'].to_s.upcase
    edge=cnc_minifix_auto_edge(host,target) if edge.empty? || edge=='AUTO'
    raise 'Ana e lidhjes Minifix nuk është valide.' unless %w[LEFT RIGHT FRONT BACK].include?(edge)
    count=[[req['count'].to_i,1].max,12].min
    margin=req['margin_mm'].to_f; margin=50.0 if margin<=0
    b=req.key?('b_mm') ? req['b_mm'].to_f : recipe['b_mm'].to_f
    cam_d=req.key?('cam_diameter_mm') ? req['cam_diameter_mm'].to_f : recipe['housing_diameter_mm'].to_f
    cam_depth=req.key?('cam_depth_mm') ? req['cam_depth_mm'].to_f : recipe['housing_depth_mm'].to_f
    edge_d=req.key?('edge_diameter_mm') ? req['edge_diameter_mm'].to_f : recipe['edge_bore_diameter_mm'].to_f
    edge_depth=req.key?('edge_depth_mm') ? req['edge_depth_mm'].to_f : recipe['edge_bore_depth_mm'].to_f
    pilot_d=req.key?('pilot_diameter_mm') ? req['pilot_diameter_mm'].to_f : recipe['mate_pilot_diameter_mm'].to_f
    pilot_depth=req.key?('pilot_depth_mm') ? req['pilot_depth_mm'].to_f : recipe['mate_pilot_depth_mm'].to_f
    cam_face=req['cam_face'].to_s.upcase; cam_face='TOP' unless %w[TOP BOTTOM].include?(cam_face)

    # Standard mode distributes the requested count. Mouse/CAD mode can provide
    # exact positions along the physical edge and each click becomes its own
    # persistent connection instead of overwriting the previous pattern.
    explicit_positions=Array(req['positions_mm']).map{|v|v.to_f}.select{|v|v.finite?}
    explicit_positions=[req['connection_s_mm'].to_f] if explicit_positions.empty? && req.key?('connection_s_mm')
    positions=explicit_positions.empty? ? cnc_minifix_positions(host,edge,count,margin) : explicit_positions.map{|v|cnc_clamp_minifix_s(host,edge,v,edge_d)}
    manual_instance=(req['manual_instance']==true || req['manual_instance'].to_s=='true' || !explicit_positions.empty?)
    group_seed=[pid,host['code'],host['entity_pid'],target['code'],target['entity_pid'],edge,recipe['id']].join('|')
    group_seed += "|MANUAL|#{req['placement_uid'].to_s.empty? ? SecureRandom.uuid : req['placement_uid']}" if manual_instance
    group_id="MFG-#{Digest::SHA1.hexdigest(group_seed)[0,12].upcase}"
    plan=[]; warnings=[]
    positions.each_with_index do |s,idx|
      connection_id="CN-#{Digest::SHA1.hexdigest(group_seed+"|#{idx}")[0,12].upcase}"
      cx,cy=cnc_minifix_cam_xy(host,edge,s,b)
      cam_req={'type'=>'MINIFIX_CAM','pid'=>pid,'code'=>host['code'],'machine_id'=>req['machine_id'],'side_mode'=>'MANUAL','position_mode'=>'MANUAL','face'=>cam_face,'x_mm'=>cx,'y_mm'=>cy,'diameter_mm'=>cam_d,'depth_mm'=>cam_depth,'count'=>1,'pitch_mm'=>0,'axis'=>'Y','tool_mode'=>'AUTO','source'=>'SMART_MINIFIX_V173','connection_edge'=>edge,'connection_s_mm'=>s,'b_mm'=>b}
      edge_req={'type'=>'MINIFIX_DOWEL','pid'=>pid,'code'=>host['code'],'machine_id'=>req['machine_id'],'side_mode'=>'MANUAL','position_mode'=>'MANUAL','face'=>edge,'x_mm'=>s,'y_mm'=>host['thickness'].to_f/2.0,'diameter_mm'=>edge_d,'depth_mm'=>edge_depth,'count'=>1,'pitch_mm'=>0,'axis'=>(%w[LEFT RIGHT].include?(edge) ? 'Y' : 'X'),'tool_mode'=>'AUTO','source'=>'SMART_MINIFIX_V173','connection_edge'=>edge,'connection_s_mm'=>s,'b_mm'=>b,'horizontal_drill'=>true,'drill_orientation'=>'HORIZONTAL','required_station'=>'HORIZONTAL_DRILLING'}
      wp=cnc_minifix_edge_world_point(host,edge,s)
      mate=cnc_world_to_part_uv(target,wp)
      if mate
        mx=[[mate['x_mm'],0.0].max,target['length'].to_f].min
        my=[[mate['y_mm'],0.0].max,target['width'].to_f].min
        mate_face=mate['face']
      else
        mx=target['length'].to_f/2.0; my=target['width'].to_f/2.0; mate_face='TOP'
        warnings << "#{target['code']}: transformimi real nuk u gjet; pilot-i është vendosur në qendër si fallback dhe duhet korrigjuar manualisht."
      end
      pilot_req={'type'=>'MINIFIX_BOLT_PILOT','pid'=>pid,'code'=>target['code'],'machine_id'=>req['machine_id'],'side_mode'=>'MANUAL','position_mode'=>'MANUAL','face'=>mate_face,'x_mm'=>mx,'y_mm'=>my,'diameter_mm'=>pilot_d,'depth_mm'=>pilot_depth,'count'=>1,'pitch_mm'=>0,'axis'=>'Y','tool_mode'=>'AUTO','source'=>'SMART_MINIFIX_V173','connection_edge'=>edge,'connection_s_mm'=>s,'b_mm'=>b}
      [[host,cam_req,'CAM_HOUSING'],[host,edge_req,'EDGE_BORE'],[target,pilot_req,'MATE_PILOT']].each do |row,oreq,role|
        op,val,_rec=cnc_build_operation_for_row(row,oreq)
        op['connection_id']=connection_id; op['connection_group_id']=group_id
        op['connection_role']=role; op['recipe_id']=recipe['id']; op['recipe_status']=recipe['status']
        val=cnc_minifix_design_validation(val,op,row,req['machine_id'])
        op['hardware_code']=recipe['id']; op['recipe_source_note']=recipe['source_note']
        op['part_entity_pid']=row['entity_pid'].to_i
        op['mate_part_code']=(row.equal?(host) ? target['code'].to_s : host['code'].to_s)
        op['mate_entity_pid']=(row.equal?(host) ? target['entity_pid'].to_i : host['entity_pid'].to_i)
        op['b_mm']=b; op['connection_edge']=edge; op['connection_s_mm']=s; op['connector_index']=idx+1
        if role=='EDGE_BORE'
          op['horizontal_drill']=true
          op['drill_orientation']='HORIZONTAL'
          op['required_station']='HORIZONTAL_DRILLING'
          op['edge_face']=edge
          op['edge_center_thickness_mm']=(host['thickness'].to_f/2.0).round(3)
          op['edge_bore_to_cam_mm']=b.round(3)
        end
        plan << {'row'=>row,'operation'=>op,'validation'=>val}
      end
    end
    {'ok'=>plan.all?{|x|x['validation']['ok']},'pid'=>pid,'host'=>host,'target'=>target,'edge'=>edge,'recipe'=>recipe,'connection_group_id'=>group_id,'positions'=>positions,'plan'=>plan,'warnings'=>warnings.uniq}
  end

  # v1.6.6 — CAD placement / linked connector movement.
  # A dragged Minifix cam is not an isolated dot. The cam, horizontal EDGE bore
  # and mate pilot remain one connection and are recalculated together.
  def cnc_connection_items(pid, connection_id)
    out=[]
    cnc_panel_rows.select{|r|r['pid'].to_i==pid.to_i}.each do |row|
      rec=cnc_part_record(row)
      Array(rec['operations']).each_with_index do |op,idx|
        next unless op.is_a?(Hash) && op['connection_id'].to_s==connection_id.to_s
        out << {'row'=>row,'rec'=>rec,'op'=>op.dup,'index'=>idx}
      end
    end
    out
  end

  def cnc_clamp_minifix_s(row, edge, s, diameter_mm=8.0)
    b=cnc_basis_for_row(row)
    span= if b
      %w[LEFT RIGHT].include?(edge.to_s.upcase) ? b['v_mm'].to_f : b['u_mm'].to_f
    else
      %w[LEFT RIGHT].include?(edge.to_s.upcase) ? row['width'].to_f : row['length'].to_f
    end
    safe=[diameter_mm.to_f/2.0+1.0,5.0].max
    return span/2.0 if span <= safe*2.0
    cnc_clamp(s.to_f,safe,span-safe)
  end

  def cnc_move_minifix_connection(req, source_row, source_op)
    cid=source_op['connection_id'].to_s
    items=cnc_connection_items(source_row['pid'],cid)
    raise 'Lidhja Minifix nuk u gjet në të dy panelet.' if items.empty?
    cam=items.find{|x|x['op']['connection_role'].to_s=='CAM_HOUSING'}
    edge_item=items.find{|x|x['op']['connection_role'].to_s=='EDGE_BORE'}
    pilot=items.find{|x|x['op']['connection_role'].to_s=='MATE_PILOT'}
    raise 'SMART MINIFIX është i paplotë: mungon CAM_HOUSING.' unless cam
    raise 'SMART MINIFIX është i paplotë: mungon EDGE_BORE horizontal.' unless edge_item
    raise 'SMART MINIFIX është i paplotë: mungon MATE_PILOT.' unless pilot

    host=cam['row']; target=pilot['row']; edge=edge_item['op']['face'].to_s.upcase
    edge=source_op['connection_edge'].to_s.upcase unless %w[LEFT RIGHT FRONT BACK].include?(edge)
    raise 'Ana EDGE e Minifix-it nuk është valide.' unless %w[LEFT RIGHT FRONT BACK].include?(edge)

    nx=req['x_mm'].to_f; ny=req['y_mm'].to_f
    role=source_op['connection_role'].to_s
    s=case role
      when 'CAM_HOUSING'
        %w[LEFT RIGHT].include?(edge) ? ny : nx
      when 'EDGE_BORE'
        nx
      when 'MATE_PILOT'
        # Convert the dragged mate point back into host coordinates so the
        # connection can still move from either panel without breaking pairing.
        face=source_op['face'].to_s.upcase
        tb=cnc_basis_for_row(source_row)
        tv=(face=='BOTTOM' ? 0.0 : (tb ? tb['t_mm'].to_f : source_row['thickness'].to_f))
        wp=cnc_world_point_for_uv(source_row,nx,ny,tv)
        hq=cnc_world_to_part_uv(host,wp)
        hq ? (%w[LEFT RIGHT].include?(edge) ? hq['y_mm'].to_f : hq['x_mm'].to_f) : source_op['connection_s_mm'].to_f
      else
        %w[LEFT RIGHT].include?(edge) ? ny : nx
    end
    s=cnc_clamp_minifix_s(host,edge,s,edge_item['op']['diameter_mm'])
    b=cam['op']['b_mm'].to_f; b=34.0 if b<=0
    cx,cy=cnc_minifix_cam_xy(host,edge,s,b)

    # Recompute all three machining operations from the new physical location.
    cam['op']['x_mm']=cx.round(3); cam['op']['y_mm']=cy.round(3)
    edge_item['op']['face']=edge; edge_item['op']['x_mm']=s.round(3)
    edge_item['op']['y_mm']=(host['thickness'].to_f/2.0).round(3)
    wp=cnc_minifix_edge_world_point(host,edge,s)
    mate=cnc_world_to_part_uv(target,wp)
    if mate
      pilot['op']['x_mm']=cnc_clamp(mate['x_mm'].to_f,0.0,target['length'].to_f).round(3)
      pilot['op']['y_mm']=cnc_clamp(mate['y_mm'].to_f,0.0,target['width'].to_f).round(3)
      pilot['op']['face']=mate['face'].to_s
    else
      raise 'Nuk u llogarit transformimi i panelit çift pas lëvizjes së Minifix-it.'
    end

    changed=[cam,edge_item,pilot]
    changed.each do |it|
      op=it['op']; op['connection_edge']=edge; op['connection_s_mm']=s.round(3)
      op['position_mode']='MANUAL'; op['updated_at']=Time.now.iso8601; op['source']='SMART_MINIFIX_V173_CAD_MOVE'
      v=cnc_validate_operation(op,it['row'],req['machine_id'])
      raise v['errors'].join("\n") unless v['ok']
    end

    model=Sketchup.active_model
    model.start_operation('AJ CNC - Lëviz SMART MINIFIX',true)
    changed.group_by{|it|cnc_row_identity(it['row'])}.each_value do |group|
      row=group.first['row']; rec=cnc_part_record(row)
      ops=Array(rec['operations']).map{|o|o.is_a?(Hash) ? o.dup : o}
      group.each do |it|
        idx=ops.index{|o|o.is_a?(Hash) && o['operation_id'].to_s==it['op']['operation_id'].to_s}
        raise "Operacioni #{it['op']['operation_id']} nuk u gjet." unless idx
        ops[idx]=it['op']
      end
      cnc_write_operations_for_row(row,ops)
    end
    model.commit_operation
    rows=changed.map{|x|x['row']}.uniq{|r|cnc_row_identity(r)}
    {'ok'=>true,'linked'=>true,'connection_id'=>cid,'connection_s_mm'=>s.round(3),'edge'=>edge,'parts'=>rows.map{|r|cnc_row_payload(r)}}
  rescue => e
    model.abort_operation rescue nil
    raise e
  end

  def cnc_move_operation(req)
    pid=req['pid'].to_i; code=req['code'].to_s; oid=req['operation_id'].to_s
    row=cnc_find_row(pid,code,req['entity_pid']); raise 'Pjesa nuk u gjet.' unless row
    rec=cnc_part_record(row); ops=Array(rec['operations']).map{|o|o.is_a?(Hash) ? o.dup : o}
    idx=ops.index{|o|o.is_a?(Hash) && o['operation_id'].to_s==oid}
    raise 'Operacioni për CAD MOVE nuk u gjet.' unless idx
    op=ops[idx]
    if !op['connection_id'].to_s.empty? && %w[CAM_HOUSING EDGE_BORE MATE_PILOT].include?(op['connection_role'].to_s)
      return cnc_move_minifix_connection(req,row,op)
    end

    face=op['face'].to_s.upcase
    if %w[LEFT RIGHT FRONT BACK].include?(face)
      op['x_mm']=req['x_mm'].to_f.round(3)
      # Y is depth through the physical edge thickness, not a second planar axis.
      op['y_mm']=(row['thickness'].to_f/2.0).round(3) if op['kind'].to_s.upcase=='DRILL'
    else
      op['x_mm']=cnc_clamp(req['x_mm'].to_f,0.0,row['length'].to_f).round(3)
      op['y_mm']=cnc_clamp(req['y_mm'].to_f,0.0,row['width'].to_f).round(3)
    end
    op['position_mode']='MANUAL'; op['updated_at']=Time.now.iso8601; op['cad_moved']=true
    v=cnc_validate_operation(op,row,req['machine_id'])
    raise v['errors'].join("\n") unless v['ok']
    ops[idx]=op
    model=Sketchup.active_model; model.start_operation('AJ CNC - CAD Move Operation',true)
    cnc_write_operations_for_row(row,ops); model.commit_operation
    {'ok'=>true,'linked'=>false,'operation_id'=>oid,'parts'=>[cnc_row_payload(row)]}
  rescue => e
    model.abort_operation rescue nil
    raise e
  end

  # v1.6.7 — place a Minifix from a click on the panel face.
  # The click chooses the connection position; AUTO chooses the nearest physical
  # edge with a geometry-contact bias toward the selected mate panel.
  def cnc_minifix_click_edge(host,target,x_mm,y_mm,requested_edge='AUTO')
    edge=requested_edge.to_s.upcase
    return edge if %w[LEFT RIGHT FRONT BACK].include?(edge)
    hb=cnc_basis_for_row(host)
    l=hb ? hb['u_mm'].to_f : host['length'].to_f
    w=hb ? hb['v_mm'].to_f : host['width'].to_f
    x=cnc_clamp(x_mm.to_f,0.0,l)
    y=cnc_clamp(y_mm.to_f,0.0,w)
    click_dist={'LEFT'=>x,'RIGHT'=>l-x,'FRONT'=>y,'BACK'=>w-y}
    # Contact score keeps AUTO from choosing a visually close edge which is not
    # actually adjacent to the selected mate panel in the Workplace assembly.
    click_dist.keys.min_by do |e|
      contact=cnc_minifix_edge_score(host,target,e)
      contact_penalty=contact>=1.0e11 ? 250.0 : [contact,120.0].min*1.5
      click_dist[e].to_f + contact_penalty
    end
  end

  def cnc_place_minifix_mouse(req)
    pid=req['pid'].to_i
    host=cnc_find_row(pid,req['code'].to_s,req['entity_pid'])
    target=cnc_find_row(pid,req['target_code'].to_s,req['target_entity_pid'])
    raise 'Zgjidh panelin ku vendoset ekscentriku.' unless host
    raise 'Zgjidh panelin çift ku futet bolti.' unless target
    x=req['x_mm'].to_f
    y=req['y_mm'].to_f
    edge=cnc_minifix_click_edge(host,target,x,y,req['edge'])
    hb=cnc_basis_for_row(host)
    l=hb ? hb['u_mm'].to_f : host['length'].to_f
    w=hb ? hb['v_mm'].to_f : host['width'].to_f
    s=%w[LEFT RIGHT].include?(edge) ? cnc_clamp(y,0.0,w) : cnc_clamp(x,0.0,l)
    q=req.dup
    q['edge']=edge
    q['count']=1
    q['connection_s_mm']=s
    q['positions_mm']=[s]
    q['manual_instance']=true
    q['placement_uid']=SecureRandom.uuid
    q['apply']=true
    result=cnc_smart_minifix(q)
    result['mouse_placed']=true
    result['click']={'x_mm'=>x.round(3),'y_mm'=>y.round(3)}
    result['edge']=edge
    result['connection_s_mm']=s.round(3)
    result
  end

  def cnc_smart_minifix(req)
    result=cnc_smart_minifix_plan(req)
    apply=req['apply']==true || req['apply'].to_s=='true'
    persisted={}
    if apply
      bad=result['plan'].flat_map{|x|Array(x['validation']['errors'])}
      raise bad.uniq.join("\n") unless bad.empty?

      # Group by the actual row object identity, not only the displayed part code.
      # This avoids losing the mate operation when a cabinet contains repeated codes.
      grouped=result['plan'].group_by{|x| cnc_row_identity(x['row'])}
      model=Sketchup.active_model
      model.start_operation('AJ CNC - Smart Minifix Connection 3/3',true)
      grouped.each_value do |items|
        row=items.first['row']; rec=cnc_part_record(row)
        ops=Array(rec['operations']).map{|o|o.is_a?(Hash) ? o.dup : o}
        gid=result['connection_group_id']
        ops.reject!{|o|o.is_a?(Hash) && o['source'].to_s.start_with?('SMART_MINIFIX_V') && o['connection_group_id'].to_s==gid.to_s}
        ops.concat(items.map{|x|x['operation']})
        cnc_write_operations_for_row(row,ops)
      end

      # Read back from SketchUp attributes/registry BEFORE commit. A Minifix is
      # accepted only if CAM + EDGE_BORE + MATE_PILOT all survived persistence.
      cids=result['plan'].map{|x|x['operation']['connection_id']}.uniq
      persisted=cnc_verify_minifix_persisted!(result['pid'],cids)
      model.commit_operation
    end
    {
      'ok'=>result['ok'],'applied'=>apply,'edge'=>result['edge'],'recipe'=>result['recipe'],
      'connection_group_id'=>result['connection_group_id'],'positions'=>result['positions'],'warnings'=>result['warnings'],
      'host'=>{'code'=>result['host']['code'],'name'=>result['host']['name'],'entity_pid'=>result['host']['entity_pid'].to_i},
      'target'=>{'code'=>result['target']['code'],'name'=>result['target']['name'],'entity_pid'=>result['target']['entity_pid'].to_i},
      'parts'=>(apply ? [cnc_row_payload(result['host']),cnc_row_payload(result['target'])] : []),
      'operations'=>result['plan'].map{|x|x['operation']},
      'validations'=>result['plan'].map{|x|x['validation']},
      'persisted_roles'=>persisted,
      'edge_bore_saved'=>(apply ? persisted.values.all?{|roles|Array(roles).include?('EDGE_BORE')} : result['plan'].any?{|x|x['operation']['connection_role']=='EDGE_BORE'})
    }
  rescue => e
    model.abort_operation rescue nil
    raise e
  end

  def cnc_front_model_by_code(code)
    return nil unless const_defined?(:CNC_FRONT_MODELS)
    CNC_FRONT_MODELS.find{|m|m['code'].to_s==code.to_s}
  end

  def cnc_front_map_xy(row,meta,x,y)
    fw=meta['front_width_mm'].to_f; fh=meta['front_height_mm'].to_f
    fw=row['width'].to_f if fw<=0; fh=row['length'].to_f if fh<=0
    direct=(row['length'].to_f-fw).abs+(row['width'].to_f-fh).abs
    swapped=(row['length'].to_f-fh).abs+(row['width'].to_f-fw).abs
    swapped <= direct ? [y.to_f,x.to_f] : [x.to_f,y.to_f]
  end

  def cnc_front_mm_pocket_polygon(width_mm,height_mm,pocket)
    w=width_mm.to_f; h=height_mm.to_f; min_side=[w,h].min
    border=[[pocket['border_mm'].to_f,18.0].max,min_side*0.34].min
    left=border; right=w-border; bottom=border; top=h-border
    return nil if right-left<=20.0 || top-bottom<=20.0
    shape=pocket['shape'].to_s
    rise=[[pocket['rise_mm'].to_f,20.0].max,(top-bottom)*0.30].min
    case shape
    when 'soft_arch_top','cathedral'
      base=top-rise; top_pts=[]
      33.times do |i|
        t=i/32.0; sh=Math.sin(Math::PI*t); sh=sh**0.55 if shape=='cathedral'
        top_pts << [left+(right-left)*t,base+rise*sh]
      end
      [[left,bottom],[right,bottom]]+top_pts.reverse
    when 'soft_arch_bottom'
      base=bottom+rise; bot=[]
      33.times{|i|t=i/32.0;bot << [left+(right-left)*t,base-rise*Math.sin(Math::PI*t)]}
      bot+[[right,top],[left,top]]
    when 'soft_arch_both'
      tb=top-rise; bb=bottom+rise; bot=[]; top_pts=[]
      33.times do |i|
        t=i/32.0; bot << [left+(right-left)*t,bb-rise*Math.sin(Math::PI*t)]; top_pts << [left+(right-left)*t,tb+rise*Math.sin(Math::PI*t)]
      end
      bot+top_pts.reverse
    else
      [[left,bottom],[right,bottom],[right,top],[left,top]]
    end
  end

  def cnc_front_machining_face(row, meta, requested='AUTO')
    req=requested.to_s.upcase
    return 'TOP' if %w[FRONT TOP FRONT_FACE].include?(req)
    return 'BOTTOM' if %w[BACK BOTTOM BACK_FACE].include?(req)
    stored=meta.is_a?(Hash) ? meta['face_mode'].to_s.upcase : ''
    return 'BOTTOM' if %w[BACK BOTTOM BACK_FACE].include?(stored)
    'TOP'
  end

  def cnc_front_design_validation(validation, op)
    v=(validation || {}).dup
    errors=Array(v['errors']).dup
    warnings=Array(v['warnings']).dup
    keep=[]
    errors.each do |msg|
      t=msg.to_s
      if t.start_with?('Makina ') || t.start_with?('Profili i makinës nuk deklaron operacionin ')
        warnings << "FRONT FACE design u ruajt; capability e makinës: #{t}"
      else
        keep << t
      end
    end
    v['errors']=keep.uniq; v['warnings']=warnings.uniq; v['ok']=keep.empty?
    v
  end

  def cnc_front_path_operation(row,model,meta,points,width,depth,strategy,closed,label,start_depth=0.0,machine_id='',face='TOP')
    mapped=Array(points).map{|pt|cnc_front_map_xy(row,meta,pt[0],pt[1])}
    # Clamp tiny floating point overshoots at the stock boundary.
    mapped=mapped.map{|pt|[[[pt[0].to_f,0.0].max,row['length'].to_f].min,[[pt[1].to_f,0.0].max,row['width'].to_f].min]}
    req={'type'=> strategy.to_s.include?('POCKET') ? 'FRONT_POCKET' : 'FRONT_TOOLPATH','pid'=>row['pid'],'code'=>row['code'],'entity_pid'=>row['entity_pid'].to_i,'machine_id'=>machine_id.to_s,'side_mode'=>'MANUAL','position_mode'=>'MANUAL','face'=>face,'width_mm'=>width.to_f,'depth_mm'=>depth.to_f,'start_depth_mm'=>start_depth.to_f,'path_points'=>mapped,'closed'=>closed,'tool_strategy'=>strategy,'tool_mode'=>'AUTO','source'=>'FRONT_MODEL_V172'}
    op,val,_rec=cnc_build_operation_for_row(row,req)
    op['front_model_code']=model['code']; op['front_model_name']=model['name']; op['front_feature']=label
    op['part_entity_pid']=row['entity_pid'].to_i; op['front_surface']=(face=='BOTTOM' ? 'BACK_FACE' : 'FRONT_FACE')
    op['feature_id']="FRONT-#{model['code']}-#{Digest::SHA1.hexdigest(label.to_s+mapped.flatten.join(','))[0,10].upcase}"
    val=cnc_front_design_validation(val,op)
    [op,val]
  end

  def cnc_front_model_plan(req)
    row=cnc_find_row(req['pid'].to_i,req['code'].to_s,req['entity_pid']); raise 'Fronti/paneli nuk u gjet.' unless row
    meta=cnc_front_cnc_metadata(row)
    requested_code=req['model_code'].to_s.strip
    if meta.nil?
      raise 'Zgjidh një model fronti nga biblioteka CNC.' if requested_code.empty?
      meta={
        'model_code'=>requested_code,'model_name'=>'','generator'=>'CNC_STUDIO_MANUAL',
        'front_width_mm'=>row['length'].to_f,'front_height_mm'=>row['width'].to_f,
        'toolpath_mode'=>'MANUAL_LIBRARY','groove_depth_mm'=>0.0,'face_mode'=>'TOP',
        'cut_count'=>0,'profile_passes'=>0,'adaptive_pitch'=>true,'pattern_repeat_json'=>'',
        'panel_border_mm'=>0.0,'panel_depth_mm'=>0.0
      }
    elsif !requested_code.empty?
      meta=meta.dup
      meta['model_code']=requested_code
      meta['generator']='CNC_STUDIO_LIBRARY_OVERRIDE'
    end
    model=cnc_front_model_by_code(meta['model_code']); raise "Modeli CNC #{meta['model_code']} nuk u gjet në katalog." unless model
    meta['model_name']=model['name'].to_s if meta['model_name'].to_s.empty? || !requested_code.empty?
    front_face=cnc_front_machining_face(row,meta,req['front_face'])
    fw=meta['front_width_mm'].to_f; fh=meta['front_height_mm'].to_f
    fw=row['width'].to_f if fw<=0; fh=row['length'].to_f if fh<=0
    min_mm=[fw,fh].min; scale=[[min_mm/500.0,0.24].max,1.55].min; profile_scale=[[scale,0.55].max,1.15].min
    safe_margin=[8.0,min_mm*0.08].min
    ops=[]; validations=[]; pocket_depth=0.0
    Array(model['frames']).each_with_index do |fr,i|
      inset=[[fr[0].to_f*scale,min_mm*0.22].min,safe_margin].max
      rail=[[fr[1].to_f*scale,min_mm*0.10].min,0.8].max
      depth=[[fr[2].to_f*profile_scale,0.45].max,4.0].min
      left=inset+rail/2.0; right=fw-inset-rail/2.0; bottom=inset+rail/2.0; top=fh-inset-rail/2.0
      next if right<=left || top<=bottom
      pts=[[left,bottom],[right,bottom],[right,top],[left,top]]
      op,val=cnc_front_path_operation(row,model,meta,pts,rail,depth,req['strategy'].to_s.empty? ? 'AUTO_PROFILE' : req['strategy'],true,"FRAME_#{i+1}",0.0,req['machine_id'],front_face)
      ops << op; validations << val
    end
    unless model['panel_pocket'].is_a?(Hash)
      Array(model['splits']).each_with_index do |sp,i|
        orient=sp[0].to_s; ratio=[[sp[1].to_f,0.08].max,0.92].min; rail=[sp[2].to_f*scale,0.8].max; depth=[[sp[3].to_f*profile_scale,0.45].max,4.0].min
        inset=[[42.0*scale,safe_margin].max,min_mm*0.18].min
        pts= if orient=='h'
          y=fh*ratio; [[inset,y],[fw-inset,y]]
        else
          x=fw*ratio; [[x,inset],[x,fh-inset]]
        end
        op,val=cnc_front_path_operation(row,model,meta,pts,rail,depth,req['strategy'].to_s.empty? ? 'AUTO_PROFILE' : req['strategy'],false,"SPLIT_#{i+1}",0.0,req['machine_id'],front_face)
        ops << op; validations << val
      end
    end
    if model['panel_pocket'].is_a?(Hash)
      pocket=model['panel_pocket']; poly=cnc_front_mm_pocket_polygon(fw,fh,pocket); pocket_depth=[[pocket['depth_mm'].to_f,0.8].max,9.0].min
      if poly
        op,val=cnc_front_path_operation(row,model,meta,poly,6.0,pocket_depth,'POCKET_BOUNDARY',true,'CENTER_PANEL_POCKET',0.0,req['machine_id'],front_face)
        ops << op; validations << val
      end
    end
    Array(model['motifs']).each_with_index do |mo,mi|
      depth=[[((mo[4] || 1.8).to_f*profile_scale),0.45].max,4.0].min
      begin
        paths=cnc_motif_paths(mo[0].to_s,0.mm,fw.mm,0.mm,fh.mm,mo,scale)
      rescue
        paths=[]
      end
      paths.each_with_index do |pair,pi|
        raw=pair[0]; rail=pair[1].respond_to?(:to_mm) ? pair[1].to_mm.to_f : pair[1].to_f
        pts=Array(raw).map{|pt|[pt[0].respond_to?(:to_mm) ? pt[0].to_mm.to_f : pt[0].to_f,pt[1].respond_to?(:to_mm) ? pt[1].to_mm.to_f : pt[1].to_f]}
        total_depth=(model['motifs_on_panel'] && pocket_depth>0 ? pocket_depth : 0.0)+depth
        strategy=req['strategy'].to_s.empty? ? 'AUTO_PROFILE' : req['strategy'].to_s.upcase
        strategy='V_CARVE' if req['engrave']==true || req['engrave'].to_s=='true'
        op,val=cnc_front_path_operation(row,model,meta,pts,rail,total_depth,strategy,false,"MOTIF_#{mo[0]}_#{mi+1}_#{pi+1}",model['motifs_on_panel'] ? pocket_depth : 0.0,req['machine_id'],front_face)
        ops << op; validations << val
      end
    end
    {'ok'=>validations.all?{|v|v['ok']},'row'=>row,'meta'=>meta,'model'=>model,'front_face'=>front_face,'operations'=>ops,'validations'=>validations}
  end

  def cnc_front_model_apply(req)
    plan=cnc_front_model_plan(req); apply=req['apply']==true || req['apply'].to_s=='true'
    bad=plan['validations'].flat_map{|v|Array(v['errors'])}; raise bad.uniq.join("\n") unless bad.empty?
    if apply
      row=plan['row']; rec=cnc_part_record(row); ops=Array(rec['operations']).map{|o|o.is_a?(Hash) ? o.dup : o}
      ops.reject!{|o|%w[FRONT_MODEL_V164 FRONT_MODEL_V172].include?(o['source'].to_s)}
      ops.concat(plan['operations'])
      model=Sketchup.active_model; model.start_operation('AJ CNC - Front Model Toolpaths',true); cnc_write_operations_for_row(row,ops)
      saved=cnc_part_record(row); expected=plan['operations'].map{|o|o['feature_id'].to_s}.sort; actual=Array(saved['operations']).select{|o|o['source'].to_s=='FRONT_MODEL_V172'}.map{|o|o['feature_id'].to_s}.sort
      raise 'FRONT CNC: toolpath-et nuk u ruajtën plotësisht në panelin fizik.' unless expected==actual
      model.commit_operation
    end
    {'ok'=>plan['ok'],'applied'=>apply,'model_code'=>plan['model']['code'],'model_name'=>plan['model']['name'],'front_face'=>plan['front_face'],'entity_pid'=>plan['row']['entity_pid'].to_i,'part'=>(apply ? cnc_row_payload(plan['row']) : nil),'operations'=>plan['operations'],'validations'=>plan['validations'],'count'=>plan['operations'].length}
  rescue => e
    model.abort_operation rescue nil
    raise e
  end


  # ---------------------------------------------------------------------------
  # v1.6.5 — CNC PRODUCTION CONTROL / PROCESS PLANNER
  # Inspired by production-control concepts visible in professional nesting/CAM
  # systems, but implemented natively on AJ-CNC-IR.  It never decodes or copies
  # proprietary machine logic.  Native machine output still requires a verified
  # postprocessor/profile.
  # ---------------------------------------------------------------------------
  CNC_PRODUCTION_PROFILE_SCHEMA = 'AJ-CNC-PRODUCTION-PROFILE/1.0'.freeze unless const_defined?(:CNC_PRODUCTION_PROFILE_SCHEMA)
  CNC_PRODUCTION_PREF_NS = 'AJ_CNC_PRODUCTION_CONTROL_V165'.freeze unless const_defined?(:CNC_PRODUCTION_PREF_NS)

  remove_const(:CNC_PROCESS_GROUP_DEFS) if const_defined?(:CNC_PROCESS_GROUP_DEFS, false)
  CNC_PROCESS_GROUP_DEFS = [
    {'id'=>'EXTERNAL_CUTTING','label'=>'Kontur i jashtëm','family'=>'ROUTING'},
    {'id'=>'INTERNAL_CUTTING','label'=>'Kontur / cutout i brendshëm','family'=>'ROUTING'},
    {'id'=>'SLOT_MILLING_TOP','label'=>'Kanale / slot — TOP','family'=>'ROUTING'},
    {'id'=>'SLOT_MILLING_BOTTOM','label'=>'Kanale / slot — BOTTOM','family'=>'ROUTING'},
    {'id'=>'POCKET_MILLING_TOP','label'=>'Pocket / recess — TOP','family'=>'ROUTING'},
    {'id'=>'POCKET_MILLING_BOTTOM','label'=>'Pocket / recess — BOTTOM','family'=>'ROUTING'},
    {'id'=>'FACE_DRILLING_TOP','label'=>'Shpime — TOP','family'=>'DRILLING'},
    {'id'=>'FACE_DRILLING_BOTTOM','label'=>'Shpime — BOTTOM','family'=>'DRILLING'},
    {'id'=>'SIDE_DRILLING','label'=>'Shpime horizontale / EDGE','family'=>'DRILLING'},
    {'id'=>'FRONT_DECOR','label'=>'Front CNC / gravim / V-groove','family'=>'DECOR'},
    {'id'=>'OTHER','label'=>'Të tjera / custom','family'=>'OTHER'}
  ].freeze

  def cnc_process_group_id(op)
    typ=op['type'].to_s.upcase
    face=op['face'].to_s.upcase
    return 'EXTERNAL_CUTTING' if typ=='GOLA_NOTCH' && (op['gola_profile']==true || op['gola_profile'].to_s=='true')
    defn=CNC_OPERATION_DEFAULTS[typ] || {}
    kind=defn['kind'].to_s.upcase
    return 'SIDE_DRILLING' if kind=='DRILL' && !%w[TOP BOTTOM AUTO].include?(face)
    return face=='BOTTOM' ? 'FACE_DRILLING_BOTTOM' : 'FACE_DRILLING_TOP' if kind=='DRILL'
    return 'FRONT_DECOR' if typ.start_with?('FRONT_') || %w[ENGRAVE V_GROOVE CHAMFER BEVEL].include?(typ) || op['front_model_code'].to_s!=''
    if kind=='LINE' || %w[GROOVE BACK_GROOVE LED_SLOT SLOT SAW_GROOVE DADO RABBET CLAMEX GOLA_SIDE_RECESS].include?(typ)
      return face=='BOTTOM' ? 'SLOT_MILLING_BOTTOM' : 'SLOT_MILLING_TOP'
    end
    if kind=='RECT' || %w[POCKET MORTISE GOLA_NOTCH GOLA_END_RELIEF CABINEO].include?(typ) || op['tool_strategy'].to_s.upcase.include?('POCKET')
      return face=='BOTTOM' ? 'POCKET_MILLING_BOTTOM' : 'POCKET_MILLING_TOP'
    end
    return 'EXTERNAL_CUTTING' if typ=='CONTOUR'
    return 'INTERNAL_CUTTING' if %w[INNER_CONTOUR CUTOUT ARC_ROUTE].include?(typ) || kind=='PATH'
    'OTHER'
  end

  def cnc_default_group_process(defn,index)
    gid=defn['id'].to_s
    drill=defn['family'].to_s=='DRILLING'
    {
      'id'=>gid,'label'=>defn['label'].to_s,'family'=>defn['family'].to_s,
      'enabled'=>true,'order'=>(index+1)*10,
      'tool_mode'=>'AUTO','tool_id'=>'AUTO','machine_tool_id'=>'AUTO',
      'radius_comp'=>(gid=='EXTERNAL_CUTTING' ? 'AUTO_OUTSIDE' : (gid=='INTERNAL_CUTTING' ? 'AUTO_INSIDE' : 'CENTER')),
      'entry_mode'=>'MACHINE_DEFAULT','exit_mode'=>'MACHINE_DEFAULT',
      'feed_mode'=>'TOOL_RECIPE','feed_mm_min'=>0.0,'plunge_mm_min'=>0.0,'rpm'=>0,
      'allowance_mm'=>0.0,'z_offset_mm'=>0.0,'direction'=>'AUTO',
      'step_percent'=>100.0,'slot_as_pocket'=>false,
      'blind_cycle'=>'MACHINE_DEFAULT','through_cycle'=>'MACHINE_DEFAULT','drill_speed'=>'MACHINE_DEFAULT',
      'drill_to_pocket_threshold_mm'=>0.0,
      'notes'=>(drill ? 'Koka fikse/ATC zgjidhet nga Head Setup dhe Tool Manager.' : 'Feed/RPM = TOOL_RECIPE derisa receta reale e makinës të verifikohet.')
    }
  end

  def cnc_default_process_profile(machine_id)
    machine=cnc_machine_profile(machine_id)
    {
      'schema'=>CNC_PRODUCTION_PROFILE_SCHEMA,'version'=>1,
      'machine_id'=>machine['id'],'machine_label'=>"#{machine['maker']} — #{machine['family']}",
      'status'=>'DRAFT_UNVERIFIED','updated_at'=>nil,
      'coordinate'=>{
        'system'=>'X+Y+','origin'=>'LOWER_LEFT','rotation_deg'=>0,
        'mirror_x'=>false,'mirror_y'=>false,'apply_to_safe_exports'=>false,
        'note'=>'Koordinatat e makinës ruhen në queue; transformimi i output-it aktivizohet vetëm me postprocessor të verifikuar.'
      },
      'optimizer'=>{'group_by_process'=>true,'group_by_tool'=>true,'preserve_connector_pairs'=>true,'minimize_tool_changes'=>true},
      'groups'=>CNC_PROCESS_GROUP_DEFS.each_with_index.map{|d,i|cnc_default_group_process(d,i)},
      'layer_compatibility'=>{'scan_enabled'=>true,'accept_ajcnc'=>true,'accept_abf_aliases'=>true},
      'source'=>'AJ_CNC_PRODUCTION_CONTROL'
    }
  end

  def cnc_process_profile_key(machine_id)
    "PROFILE_#{machine_id.to_s.gsub(/[^A-Za-z0-9_-]/,'_')}"
  end

  def cnc_sanitize_process_profile(raw,machine_id=nil)
    base=cnc_default_process_profile(machine_id || (raw.is_a?(Hash) ? raw['machine_id'] : nil))
    src=raw.is_a?(Hash) ? raw : {}
    base['status']=src['status'].to_s unless src['status'].to_s.empty?
    coord=src['coordinate'].is_a?(Hash) ? src['coordinate'] : {}
    c=base['coordinate']
    c['system']=%w[X+Y+ X+Y- X-Y+ X-Y-].include?(coord['system'].to_s) ? coord['system'].to_s : c['system']
    c['origin']=%w[LOWER_LEFT LOWER_RIGHT UPPER_LEFT UPPER_RIGHT].include?(coord['origin'].to_s) ? coord['origin'].to_s : c['origin']
    rot=coord['rotation_deg'].to_i; c['rotation_deg']=[0,90,180,270].include?(rot) ? rot : 0
    c['mirror_x']=coord['mirror_x']==true || coord['mirror_x'].to_s=='true'
    c['mirror_y']=coord['mirror_y']==true || coord['mirror_y'].to_s=='true'
    c['apply_to_safe_exports']=coord['apply_to_safe_exports']==true || coord['apply_to_safe_exports'].to_s=='true'
    opt=src['optimizer'].is_a?(Hash) ? src['optimizer'] : {}
    base['optimizer'].keys.each{|k|base['optimizer'][k]=opt[k]==true || opt[k].to_s=='true' if opt.key?(k)}
    incoming={}; Array(src['groups']).each{|g|incoming[g['id'].to_s]=g if g.is_a?(Hash)}
    base['groups'].each do |g|
      x=incoming[g['id']]; next unless x
      g['enabled']=!(x['enabled']==false || x['enabled'].to_s=='false')
      g['order']=[[x['order'].to_i,1].max,999].min if x.key?('order')
      g['tool_mode']=%w[AUTO MANUAL].include?(x['tool_mode'].to_s.upcase) ? x['tool_mode'].to_s.upcase : 'AUTO'
      g['tool_id']=x['tool_id'].to_s.empty? ? 'AUTO' : x['tool_id'].to_s
      g['machine_tool_id']=x['machine_tool_id'].to_s.empty? ? 'AUTO' : x['machine_tool_id'].to_s
      g['radius_comp']=%w[AUTO_OUTSIDE AUTO_INSIDE LEFT RIGHT CENTER MACHINE_DEFAULT].include?(x['radius_comp'].to_s.upcase) ? x['radius_comp'].to_s.upcase : g['radius_comp']
      g['entry_mode']=%w[MACHINE_DEFAULT VERTICAL TANGENTIAL SIDE].include?(x['entry_mode'].to_s.upcase) ? x['entry_mode'].to_s.upcase : 'MACHINE_DEFAULT'
      g['exit_mode']=%w[MACHINE_DEFAULT VERTICAL TANGENTIAL SIDE].include?(x['exit_mode'].to_s.upcase) ? x['exit_mode'].to_s.upcase : 'MACHINE_DEFAULT'
      g['feed_mode']=%w[TOOL_RECIPE MANUAL MACHINE_DEFAULT].include?(x['feed_mode'].to_s.upcase) ? x['feed_mode'].to_s.upcase : 'TOOL_RECIPE'
      %w[feed_mm_min plunge_mm_min allowance_mm z_offset_mm step_percent drill_to_pocket_threshold_mm].each{|k|g[k]=x[k].to_f if x.key?(k)}
      g['rpm']=x['rpm'].to_i if x.key?('rpm')
      g['step_percent']=[[g['step_percent'].to_f,1.0].max,100.0].min
      g['slot_as_pocket']=x['slot_as_pocket']==true || x['slot_as_pocket'].to_s=='true'
      g['direction']=%w[AUTO CW CCW].include?(x['direction'].to_s.upcase) ? x['direction'].to_s.upcase : 'AUTO'
      g['blind_cycle']=x['blind_cycle'].to_s.empty? ? 'MACHINE_DEFAULT' : x['blind_cycle'].to_s.upcase
      g['through_cycle']=x['through_cycle'].to_s.empty? ? 'MACHINE_DEFAULT' : x['through_cycle'].to_s.upcase
      g['drill_speed']=x['drill_speed'].to_s.empty? ? 'MACHINE_DEFAULT' : x['drill_speed'].to_s.upcase
      g['notes']=x['notes'].to_s if x.key?('notes')
    end
    base['groups'].sort_by!{|g|g['order'].to_i}
    base['updated_at']=Time.now.iso8601
    base
  end

  def cnc_load_process_profile(machine_id)
    machine=cnc_machine_profile(machine_id)
    raw=Sketchup.read_default(CNC_PRODUCTION_PREF_NS,cnc_process_profile_key(machine['id']),'').to_s
    return cnc_default_process_profile(machine['id']) if raw.strip.empty?
    cnc_sanitize_process_profile(JSON.parse(raw),machine['id'])
  rescue
    cnc_default_process_profile(machine_id)
  end

  def cnc_save_process_profile(req)
    machine=cnc_machine_profile(req['machine_id'])
    profile=cnc_sanitize_process_profile(req['profile'].is_a?(Hash) ? req['profile'] : req,machine['id'])
    profile['status']='USER_CONFIGURED_UNVERIFIED' if profile['status'].to_s=='DRAFT_UNVERIFIED'
    profile['updated_at']=Time.now.iso8601
    Sketchup.write_default(CNC_PRODUCTION_PREF_NS,cnc_process_profile_key(machine['id']),JSON.generate(profile))
    {'ok'=>true,'profile'=>profile,'message'=>"Production profile u ruajt për #{machine['maker']} — #{machine['family']}."}
  end

  def cnc_group_config(profile,group_id)
    Array(profile['groups']).find{|g|g['id'].to_s==group_id.to_s} || cnc_default_group_process({'id'=>group_id,'label'=>group_id,'family'=>'OTHER'},99)
  end

  def cnc_effective_operation(op,profile)
    x=op.dup
    gid=cnc_process_group_id(x); cfg=cnc_group_config(profile,gid)
    x['_process_group']=gid; x['_process_order']=cfg['order'].to_i; x['_process_enabled']=cfg['enabled']!=false
    x['_process_config']=cfg
    if cfg['tool_mode'].to_s=='MANUAL'
      x['tool_id']=cfg['tool_id'] unless cfg['tool_id'].to_s.empty? || cfg['tool_id'].to_s=='AUTO'
      x['machine_tool_id']=cfg['machine_tool_id'] unless cfg['machine_tool_id'].to_s.empty? || cfg['machine_tool_id'].to_s=='AUTO'
    end
    x
  end

  def cnc_production_ops_for_part(part,profile)
    Array(part['operations']).each_with_index.map{|op,i|[cnc_effective_operation(op,profile),i]}
      .select{|pair|pair[0]['_process_enabled']}
      .sort_by{|pair|[pair[0]['_process_order'].to_i,pair[1]]}.map(&:first)
  end

  def cnc_machine_xy_for_queue(op,part,profile)
    x=op['x_mm'].to_f; y=op['y_mm'].to_f; l=part['length'].to_f; w=part['width'].to_f
    c=profile['coordinate'].is_a?(Hash) ? profile['coordinate'] : {}
    case c['origin'].to_s
    when 'LOWER_RIGHT' then x=l-x
    when 'UPPER_LEFT' then y=w-y
    when 'UPPER_RIGHT' then x=l-x; y=w-y
    end
    x=l-x if c['mirror_x']; y=w-y if c['mirror_y']
    case c['rotation_deg'].to_i
    when 90 then x,y=w-y,x
    when 180 then x,y=l-x,w-y
    when 270 then x,y=y,l-x
    end
    sys=c['system'].to_s
    x=-x if sys.start_with?('X-')
    y=-y if sys.end_with?('Y-')
    [x.round(4),y.round(4)]
  end

  def cnc_machine_unit_for_op(op,machine,head_setup=nil)
    setup=head_setup || cnc_load_head_setup(machine['id'])
    typ=op['type'].to_s.upcase; face=op['face'].to_s.upcase
    kind=(CNC_OPERATION_DEFAULTS[typ] || {})['kind'].to_s.upcase
    return 'ATC_ROUTER' unless kind=='DRILL'
    rules=setup['rules'].is_a?(Hash) ? setup['rules'] : {}
    return 'ATC_HINGE' if typ=='HINGE_CUP' && rules['hinge_cup_source'].to_s.upcase=='ATC'
    dia=op['diameter_mm'].to_f; edge=!%w[TOP BOTTOM AUTO].include?(face)
    slots=Array(setup['fixed_slots']).select do |sl|
      next false if sl['enabled']==false
      bank=sl['bank'].to_s.upcase; horizontal=bank.start_with?('H_')
      horizontal==edge && (sl['diameter_mm'].to_f-dia).abs<=0.26
    end
    return edge ? 'FIXED_HORIZONTAL_HEAD' : 'FIXED_DRILL_HEAD' unless slots.empty?
    edge ? 'ATC_OR_HORIZONTAL_AGGREGATE' : 'ATC_DRILL'
  rescue
    'AUTO_UNIT'
  end

  def cnc_process_queue(parts,machine,profile)
    queue=[]
    head_setup=cnc_load_head_setup(machine['id'])
    Array(parts).each do |p|
      Array(p['operations']).each_with_index do |op,idx|
        e=cnc_effective_operation(op,profile); cfg=e['_process_config']; mx,my=cnc_machine_xy_for_queue(e,p,profile)
        queue << {
          'enabled'=>e['_process_enabled'],'group_id'=>e['_process_group'],'group_order'=>e['_process_order'],
          'part_id'=>p['part_id'],'barcode'=>p['barcode'],'position'=>p['position'],'cabinet'=>p['cabinet'],'part_code'=>p['code'],'part_name'=>p['name'],
          'operation_index'=>idx,'operation_id'=>e['operation_id'],'type'=>e['type'],'face'=>e['face'],
          'source_x_mm'=>e['x_mm'],'source_y_mm'=>e['y_mm'],'machine_x_mm'=>mx,'machine_y_mm'=>my,'depth_mm'=>e['depth_mm'],
          'tool_id'=>e['tool_id'],'machine_tool_id'=>e['machine_tool_id'],'tool_mode'=>cfg['tool_mode'],'machine_unit'=>cnc_machine_unit_for_op(e,machine,head_setup),
          'radius_comp'=>cfg['radius_comp'],'entry_mode'=>cfg['entry_mode'],'exit_mode'=>cfg['exit_mode'],'direction'=>cfg['direction'],
          'feed_mode'=>cfg['feed_mode'],'feed_mm_min'=>cfg['feed_mm_min'],'plunge_mm_min'=>cfg['plunge_mm_min'],'rpm'=>cfg['rpm'],
          'machine_id'=>machine['id']
        }
      end
    end
    queue.sort_by{|q|[q['enabled'] ? 0 : 1,q['group_order'].to_i,q['position'].to_i,q['part_code'].to_s,q['operation_index'].to_i]}.each_with_index{|q,i|q['sequence']=i+1}
    queue
  end

  def cnc_parse_process_layer(name)
    s=name.to_s.strip; u=s.upcase
    return nil if s.empty?
    h={'layer'=>s,'recognized'=>true,'source'=>(u.start_with?('ABF') || u.start_with?('POCKET_') ? 'ABF_COMPAT' : 'AJCNC')}
    z=(u.match(/(?:^|[-_])Z(-?\d+(?:\.\d+)?)/)); d=(u.match(/(?:^|[-_])D(\d+(?:\.\d+)?)/)); c=(u.match(/(?:^|[-_])C(-?\d+(?:\.\d+)?)/))
    h['depth_mm']=z[1].to_f if z; h['diameter_mm']=d[1].to_f if d; h['center_mm']=c[1].to_f if c
    if u.include?('DSIDE') || u.include?('SIDE_DRILL')
      h['process']='SIDE_DRILLING'
    elsif u.start_with?('ABF-') && d
      h['process']='FACE_DRILLING'
    elsif u.include?('GROOVE') || u.include?('SLOT')
      h['process']='SLOT_MILLING'
    elsif u.include?('POCKET')
      h['process']='POCKET_MILLING'
    elsif u.include?('PROFILE_ON') || u.include?('PROFILE-ON') || u.include?('CONTOUR')
      h['process']='PROFILE_ON'
    elsif u.start_with?('AJCNC') && (u.include?('DRILL') || d)
      h['process']='FACE_DRILLING'
    else
      return {'layer'=>s,'recognized'=>false,'source'=>'UNKNOWN'} if u.start_with?('ABF') || u.start_with?('AJCNC') || u.include?('POCKET')
      return nil
    end
    h
  end

  def cnc_collect_layer_names(entity,out,depth=0)
    return out if depth>8 || out.length>5000 || !entity
    begin
      lname=entity.layer.name.to_s if entity.respond_to?(:layer) && entity.layer
      out << lname unless lname.to_s.empty? || lname.to_s=='Layer0' || lname.to_s=='Untagged'
    rescue
    end
    if entity.is_a?(Sketchup::Group) || entity.is_a?(Sketchup::ComponentInstance)
      ents=cnc_child_entities(entity)
      ents.to_a.each{|ch|cnc_collect_layer_names(ch,out,depth+1)} if ents
    end
    out
  rescue
    out
  end

  def cnc_layer_audit_for_rows(rows)
    counts=Hash.new(0)
    Array(rows).each do |r|
      e=r['entity'] rescue nil
      cnc_collect_layer_names(e,[]).each{|n|counts[n]+=1} if e
    end
    counts.keys.sort.map do |name|
      parsed=cnc_parse_process_layer(name) || {'layer'=>name,'recognized'=>false,'source'=>'NORMAL_TAG'}
      parsed.merge('count'=>counts[name])
    end
  end

  def cnc_preflight_for_rows(rows,machine,profile)
    parts=Array(rows).map{|r|cnc_row_payload(r)}
    row_index={}; Array(rows).each{|r|row_index[[r['pid'].to_i,r['code'].to_s]]=r}
    part_rows=[]; op_rows=[]; err_total=0; warn_total=0
    parts.each do |p|
      errs=[]; warns=[]
      errs << 'Dimensione jo valide.' if p['length'].to_f<=0 || p['width'].to_f<=0 || p['thickness'].to_f<=0
      errs << 'Part ID mungon.' if p['part_id'].to_s.strip.empty?
      errs << 'Barcode mungon.' if p['barcode'].to_s.strip.empty?
      warns << 'Materiali mungon.' if p['material'].to_s.strip.empty?
      enabled=0; excluded=0
      Array(p['operations']).each do |op|
        e=cnc_effective_operation(op,profile)
        if e['_process_enabled']
          enabled+=1
          vr=cnc_validate_operation(e,p,machine['id'])
          errs.concat(vr['errors']) unless vr['ok']
          warns.concat(vr['warnings'])
          op_rows << {'part_id'=>p['part_id'],'code'=>p['code'],'barcode'=>p['barcode'],'operation_id'=>op['operation_id'],'type'=>op['type'],'face'=>op['face'],'group'=>e['_process_group'],'enabled'=>true,'ok'=>vr['ok'],'errors'=>vr['errors'],'warnings'=>vr['warnings']}
        else
          excluded+=1
          op_rows << {'part_id'=>p['part_id'],'code'=>p['code'],'barcode'=>p['barcode'],'operation_id'=>op['operation_id'],'type'=>op['type'],'face'=>op['face'],'group'=>e['_process_group'],'enabled'=>false,'ok'=>true,'errors'=>[],'warnings'=>['Përjashtuar nga Production Profile.']}
        end
      end
      warns << 'Pjesa nuk ka operacione CNC.' if Array(p['operations']).empty?
      warns << 'Të gjitha operacionet janë çaktivizuar në Production Profile.' if !Array(p['operations']).empty? && enabled==0
      errs=errs.map(&:to_s).reject(&:empty?).uniq; warns=warns.map(&:to_s).reject(&:empty?).uniq
      status=errs.any? ? 'ERROR' : (warns.any? ? 'WARN' : 'OK')
      err_total+=errs.length; warn_total+=warns.length
      part_rows << {'status'=>status,'position'=>p['position'],'cabinet'=>p['cabinet'],'part_id'=>p['part_id'],'barcode'=>p['barcode'],'code'=>p['code'],'name'=>p['name'],'material'=>p['material'],'decor'=>p['decor'],'quantity'=>p['quantity'],'length'=>p['length'],'width'=>p['width'],'thickness'=>p['thickness'],'operations'=>Array(p['operations']).length,'enabled_operations'=>enabled,'excluded_operations'=>excluded,'errors'=>errs,'warnings'=>warns}
    end
    layer_audit=cnc_layer_audit_for_rows(rows)
    bad_layers=layer_audit.select{|x|x['source']!='NORMAL_TAG' && !x['recognized']}
    warn_total+=bad_layers.length
    {
      'ok'=>err_total==0,'summary'=>{'parts'=>parts.length,'pieces'=>parts.sum{|p|p['quantity'].to_i},'operations'=>parts.sum{|p|Array(p['operations']).length},'enabled_operations'=>part_rows.sum{|p|p['enabled_operations'].to_i},'errors'=>err_total,'warnings'=>warn_total,'layer_warnings'=>bad_layers.length},
      'parts'=>part_rows,'operations'=>op_rows,'layers'=>layer_audit,'parts_payload'=>parts
    }
  end

  def cnc_production_control_payload(machine_id,pid=0,code='')
    machine=cnc_machine_profile(machine_id)
    rows=cnc_panel_rows
    rows=rows.select{|r|r['pid'].to_i==pid.to_i && r['code'].to_s==code.to_s} if pid.to_i>0 && !code.to_s.empty?
    profile=cnc_load_process_profile(machine['id'])
    pre=cnc_preflight_for_rows(rows,machine,profile)
    queue=cnc_process_queue(pre['parts_payload'],machine,profile)
    {
      'ok'=>true,'machine'=>machine,'profile'=>profile,'groups'=>CNC_PROCESS_GROUP_DEFS,
      'preflight'=>pre.reject{|k,_|k=='parts_payload'},'queue'=>queue,
      'layer_standard'=>[
        {'example'=>'AJCNC-DRILL-Z11-D8','meaning'=>'Shpim faqe: depth 11 / Ø8'},
        {'example'=>'AJCNC-DSIDE-Z8-D5-C9','meaning'=>'Shpim horizontal / edge'},
        {'example'=>'AJCNC-GROOVE-Z7','meaning'=>'Kanal përgjatë vijës'},
        {'example'=>'AJCNC-POCKET-Z5','meaning'=>'Pocket brenda konturit'},
        {'example'=>'AJCNC-PROFILE_ON-Z18','meaning'=>'Kontur / profile-on'},
        {'example'=>'ABF-Z11-D8','meaning'=>'Alias importi për layer ABF të njohur'},
        {'example'=>'ABF-DSIDE-Z8','meaning'=>'Alias importi horizontal'},
        {'example'=>'ABF_GROOVE-Z7','meaning'=>'Alias importi groove'},
        {'example'=>'POCKET_PROFILE-Z5','meaning'=>'Alias importi pocket'}
      ]
    }
  end

  def cnc_write_production_control_files(dir,rows,machine,profile,preflight,queue)
    File.binwrite(File.join(dir,'AJ_CNC_MACHINE_PROCESS_PROFILE.json'),JSON.pretty_generate(profile))
    CSV.open(File.join(dir,'AJ_CNC_PREFLIGHT.csv'),'wb') do |csv|
      csv << %w[STATUS POSITION CABINET PART_ID BARCODE PART_CODE PART_NAME MATERIAL DECOR QTY LENGTH WIDTH THICKNESS OPS ENABLED_OPS EXCLUDED_OPS ERRORS WARNINGS]
      Array(preflight['parts']).each{|p|csv << [p['status'],p['position'],p['cabinet'],p['part_id'],p['barcode'],p['code'],p['name'],p['material'],p['decor'],p['quantity'],p['length'],p['width'],p['thickness'],p['operations'],p['enabled_operations'],p['excluded_operations'],Array(p['errors']).join(' | '),Array(p['warnings']).join(' | ')]}
    end
    CSV.open(File.join(dir,'AJ_CNC_PROCESS_QUEUE.csv'),'wb') do |csv|
      csv << %w[SEQUENCE ENABLED GROUP GROUP_ORDER POSITION CABINET PART_ID BARCODE PART_CODE OPERATION_ID TYPE FACE SOURCE_X SOURCE_Y MACHINE_X MACHINE_Y DEPTH MACHINE_UNIT TOOL_ID MACHINE_TOOL_ID TOOL_MODE RADIUS_COMP ENTRY EXIT DIRECTION FEED_MODE FEED PLUNGE RPM]
      Array(queue).each{|q|csv << [q['sequence'],q['enabled'],q['group_id'],q['group_order'],q['position'],q['cabinet'],q['part_id'],q['barcode'],q['part_code'],q['operation_id'],q['type'],q['face'],q['source_x_mm'],q['source_y_mm'],q['machine_x_mm'],q['machine_y_mm'],q['depth_mm'],q['machine_unit'],q['tool_id'],q['machine_tool_id'],q['tool_mode'],q['radius_comp'],q['entry_mode'],q['exit_mode'],q['direction'],q['feed_mode'],q['feed_mm_min'],q['plunge_mm_min'],q['rpm']]}
    end
    CSV.open(File.join(dir,'AJ_CNC_LAYER_AUDIT.csv'),'wb') do |csv|
      csv << %w[LAYER COUNT RECOGNIZED SOURCE PROCESS DEPTH_MM DIAMETER_MM CENTER_MM]
      Array(preflight['layers']).each{|x|csv << [x['layer'],x['count'],x['recognized'],x['source'],x['process'],x['depth_mm'],x['diameter_mm'],x['center_mm']]}
    end
    CSV.open(File.join(dir,'AJ_CNC_PART_ATTRIBUTES.csv'),'wb') do |csv|
      csv << %w[POSITION CABINET PART_ID BARCODE PART_CODE PART_NAME MATERIAL DECOR QTY LENGTH WIDTH THICKNESS]
      Array(preflight['parts']).each{|p|csv << [p['position'],p['cabinet'],p['part_id'],p['barcode'],p['code'],p['name'],p['material'],p['decor'],p['quantity'],p['length'],p['width'],p['thickness']]}
    end
    true
  end


  # ---------------------------------------------------------------------------
  # INDUSTRIAL FEATURE ENGINE v1.8.0
  # Design principle: machining is represented as manufacturing FEATURES/RECIPES
  # bound to the physical panel (entity_pid), then validated, simulated and only
  # afterwards translated by a machine-specific postprocessor.
  # ---------------------------------------------------------------------------
  remove_const(:CNC_INDUSTRIAL_BENCHMARK_SYSTEMS) if const_defined?(:CNC_INDUSTRIAL_BENCHMARK_SYSTEMS, false)
  CNC_INDUSTRIAL_BENCHMARK_SYSTEMS = [
    {'id'=>'WOODWOP','name'=>'HOMAG woodWOP','dna'=>['reusable machining components','drilling','grooves','pockets','machine-oriented program']},
    {'id'=>'BSOLID','name'=>'Biesse bSolid','dna'=>['3D CAD/CAM','machining operations','simulation','collision/virtual prototype']},
    {'id'=>'MAESTRO','name'=>'SCM Maestro','dna'=>['DXF/CAD recognition','drilling recognition','3/5-axis','toolpath simulation']},
    {'id'=>'CABINET_VISION','name'=>'Cabinet Vision S2M','dna'=>['construction rules','shelf holes','part CAM','machine-ready workflow']},
    {'id'=>'IMOS','name'=>'imos iX CAM','dna'=>['technology assignment','machine allocation','zero point','tool assignment','barcode workflow']},
    {'id'=>'SWOOD','name'=>'SWOOD CAM','dna'=>['furniture CAD/CAM','P2P','nesting','postprocessor workflow']},
    {'id'=>'ALPHACAM','name'=>'ALPHACAM','dna'=>['rule-based machining','drilling styles','labels','machine post']},
    {'id'=>'VECTRIC','name'=>'Vectric Aspire','dna'=>['drilling','pocket/profile','2D/2.5D toolpaths','simulation']},
    {'id'=>'TOPSOLID','name'=>'TopSolid WoodCam','dna'=>['feature recognition','drilling/groove/pocket','associative CAM','postprocessors']},
    {'id'=>'NCHOPS','name'=>'NC-HOPS / CAMPUS','dna'=>['woodworking CAM bridge','P2P/vertical CNC','machine post workflow']}
  ].freeze

  remove_const(:CNC_INDUSTRIAL_FEATURE_RECIPES) if const_defined?(:CNC_INDUSTRIAL_FEATURE_RECIPES, false)
  CNC_INDUSTRIAL_FEATURE_RECIPES = [
    {'id'=>'MINIFIX_3X3_AUTO','label'=>'MINIFIX 3/3 — CAM + EDGE + PILOT','family'=>'CONNECTOR','scope'=>'CABINET','roles'=>['CAM_HOUSING','EDGE_BORE','MATE_PILOT'],'status'=>'PRODUCTION_RULE'},
    {'id'=>'SYSTEM32_PAIR','label'=>'SYSTEM32 — dy ansore / FRONT + REAR','family'=>'SYSTEM32','scope'=>'CABINET','roles'=>['FRONT_ROW','REAR_ROW'],'status'=>'PRODUCTION_RULE'},
    {'id'=>'HINGE_MECHANISM','label'=>'MENTESHA — nga mekanizmi / opening side','family'=>'HINGE','scope'=>'CABINET','roles'=>['HINGE_CUP','HINGE_PLATE'],'status'=>'PRODUCTION_RULE'},
    {'id'=>'BACK_GROOVE_AUTO','label'=>'KANAL SHPINE — long edge auto','family'=>'GROOVE','scope'=>'CABINET','roles'=>['BACK_GROOVE'],'status'=>'PRODUCTION_RULE'},
    {'id'=>'DRAWER_RUNNER_32','label'=>'SHINA SIRTARI — System32','family'=>'HARDWARE','scope'=>'PART','roles'=>['DRAWER_RUNNER'],'status'=>'EDITABLE_RULE'},
    {'id'=>'HANDLE_DRILL','label'=>'DOREZA — drilling pattern','family'=>'HARDWARE','scope'=>'PART','roles'=>['HANDLE_DRILL'],'status'=>'EDITABLE_RULE'},
    {'id'=>'LED_SLOT','label'=>'KANAL LED','family'=>'ROUTING','scope'=>'PART','roles'=>['LED_SLOT'],'status'=>'EDITABLE_RULE'},
    {'id'=>'DADO','label'=>'DADO / KANAL MONTIMI','family'=>'ROUTING','scope'=>'PART','roles'=>['DADO'],'status'=>'EDITABLE_RULE'},
    {'id'=>'POCKET','label'=>'POCKET','family'=>'POCKET','scope'=>'PART','roles'=>['POCKET'],'status'=>'EDITABLE_RULE'},
    {'id'=>'CUTOUT','label'=>'CUTOUT','family'=>'CONTOUR','scope'=>'PART','roles'=>['CUTOUT'],'status'=>'EDITABLE_RULE'},
    {'id'=>'FRONT_LIBRARY','label'=>'FRONT CNC — library / decorative CAM','family'=>'FRONT','scope'=>'PART','roles'=>['FRONT_TOOLPATH','FRONT_POCKET'],'status'=>'PRODUCTION_RULE'}
  ].freeze

  CNC_MACHINE_PROFILES.each do |profile|
    fmts=Array(profile['formats'])
    profile['formats']=(fmts + ['AJ_CAM_PACKAGE']).uniq
  end

  def cnc_industrial_feature_family(op)
    t=op['type'].to_s.upcase
    return 'CONNECTOR' if t.start_with?('MINIFIX') || %w[DOWEL CONFIRMAT RAFIX CABINEO CLAMEX].include?(t)
    return 'SYSTEM32' if %w[SHELF_LINE SYSTEM32 DRILL_PATTERN].include?(t)
    return 'HINGE' if t.start_with?('HINGE_')
    return 'HARDWARE' if %w[DRAWER_RUNNER HANDLE_DRILL].include?(t)
    return 'FRONT' if t.start_with?('FRONT_') || t=='ENGRAVE' || t=='V_GROOVE'
    return 'GROOVE' if %w[GROOVE BACK_GROOVE LED_SLOT DADO RABBET SLOT SAW_GROOVE GOLA_SIDE_RECESS].include?(t)
    return 'CONTOUR' if %w[CUTOUT CONTOUR INNER_CONTOUR ARC_ROUTE CHAMFER BEVEL GOLA_NOTCH GOLA_END_RELIEF].include?(t)
    return 'POCKET' if %w[POCKET MORTISE].include?(t)
    return 'DRILLING' if op['kind'].to_s.upcase=='DRILL'
    'MACHINING'
  end

  def cnc_industrial_recipe_for_operation(op)
    return op['feature_recipe_id'].to_s unless op['feature_recipe_id'].to_s.empty?
    t=op['type'].to_s.upcase
    return 'MINIFIX_3X3_AUTO' if t.start_with?('MINIFIX')
    return 'SYSTEM32_PAIR' if %w[SHELF_LINE SYSTEM32 DRILL_PATTERN].include?(t)
    return 'HINGE_MECHANISM' if t.start_with?('HINGE_')
    return 'BACK_GROOVE_AUTO' if t=='BACK_GROOVE'
    return 'DRAWER_RUNNER_32' if t=='DRAWER_RUNNER'
    return 'HANDLE_DRILL' if t=='HANDLE_DRILL'
    return 'LED_SLOT' if t=='LED_SLOT'
    return 'DADO' if t=='DADO'
    return 'POCKET' if t=='POCKET'
    return 'CUTOUT' if t=='CUTOUT'
    return 'FRONT_LIBRARY' if t.start_with?('FRONT_') || %w[ENGRAVE V_GROOVE].include?(t)
    "CUSTOM_#{t}"
  end

  alias_method :cnc_build_operation_for_row_v173_industrial_base, :cnc_build_operation_for_row unless method_defined?(:cnc_build_operation_for_row_v173_industrial_base)
  def cnc_build_operation_for_row(row, req)
    op,validation,rec=cnc_build_operation_for_row_v173_industrial_base(row,req)
    op['feature_family']=cnc_industrial_feature_family(op)
    op['feature_recipe_id']=req['feature_recipe_id'].to_s.empty? ? cnc_industrial_recipe_for_operation(op) : req['feature_recipe_id'].to_s
    op['manufacturing_class']=op['feature_family']
    op['part_entity_pid']=row['entity_pid'].to_i
    face=op['face'].to_s.upcase
    op['setup_group']=%w[TOP BOTTOM].include?(face) ? "FACE_#{face}" : "EDGE_#{face}"
    op['feature_engine']='AJ_INDUSTRIAL_FEATURE_ENGINE/1.0'
    [op,validation,rec]
  end

  alias_method :cnc_studio_payload_v173_industrial_base, :cnc_studio_payload unless method_defined?(:cnc_studio_payload_v173_industrial_base)
  def cnc_studio_payload
    p=cnc_studio_payload_v173_industrial_base
    p['industrial_feature_recipes']=CNC_INDUSTRIAL_FEATURE_RECIPES
    p['industrial_benchmark_systems']=CNC_INDUSTRIAL_BENCHMARK_SYSTEMS
    p['industrial_feature_engine']='AJ_INDUSTRIAL_FEATURE_ENGINE/1.0'
    p
  end

  def cnc_industrial_recipe(req)
    id=req['recipe_id'].to_s.upcase
    apply=req['apply'] ? true : false
    pid=req['pid'].to_i
    machine_id=req['machine_id'].to_s
    case id
    when 'MINIFIX_3X3_AUTO'
      q=req.dup; q['flags']={'shelf'=>false,'hinge'=>false,'minifix'=>true,'back_groove'=>false,'gola'=>false,'force_gola'=>false}; q['apply']=apply
      r=cnc_auto_plan_cabinet(q); r['recipe_id']=id; r
    when 'SYSTEM32_PAIR'
      q=req.merge('pitch_mm'=>32.0,'edge_offset_mm'=>37.0,'start_mm'=>64.0,'end_mm'=>64.0,'diameter_mm'=>5.0,'depth_mm'=>12.0,'apply'=>apply)
      r=cnc_system32_cabinet(q); r['recipe_id']=id; r
    when 'HINGE_MECHANISM'
      q=req.dup; q['apply']=apply; r=cnc_sync_hinges(q); r['recipe_id']=id; r
    when 'BACK_GROOVE_AUTO'
      q=req.dup; q['flags']={'shelf'=>false,'hinge'=>false,'minifix'=>false,'back_groove'=>true,'gola'=>false,'force_gola'=>false}; q['apply']=apply
      r=cnc_auto_plan_cabinet(q); r['recipe_id']=id; r
    when 'FRONT_LIBRARY'
      {'ok'=>true,'applied'=>false,'recipe_id'=>id,'action'=>'OPEN_FRONT_EDITOR','message'=>'Zgjidh modelin e frontit dhe strategjinë; toolpath-i ruhet te fronti fizik.'}
    else
      map={'DRAWER_RUNNER_32'=>'DRAWER_RUNNER','HANDLE_DRILL'=>'HANDLE_DRILL','LED_SLOT'=>'LED_SLOT','DADO'=>'DADO','POCKET'=>'POCKET','CUTOUT'=>'CUTOUT'}
      typ=map[id]; raise "Recetë industriale e panjohur: #{id}" unless typ
      row=cnc_find_row(pid,req['code'].to_s,req['entity_pid']); raise 'Zgjidh panelin fizik për recetën industriale.' unless row
      spec={'type'=>typ,'pid'=>pid,'code'=>row['code'],'entity_pid'=>row['entity_pid'].to_i,'machine_id'=>machine_id,'tool_mode'=>'AUTO','position_mode'=>'AUTO','side_mode'=>'AUTO','feature_recipe_id'=>id,'source'=>'AJ_INDUSTRIAL_RECIPE_V180'}
      if apply
        r=cnc_apply_operation(spec); r['applied']=true; r['recipe_id']=id; r
      else
        op,val,_rec=cnc_build_operation_for_row(row,spec)
        {'ok'=>true,'applied'=>false,'recipe_id'=>id,'operation'=>op,'validation'=>val,'part'=>cnc_row_payload(row)}
      end
    end
  end

  def cnc_industrial_audit_for_rows(rows,machine=nil)
    ops=[]
    Array(rows).each do |r|
      rec=cnc_part_record(r)
      Array(rec['operations']).each do |op|
        next unless op.is_a?(Hash)
        x=op.dup
        x['_part_code']=r['code']; x['_part_name']=r['name']; x['_entity_pid']=r['entity_pid'].to_i
        ops << x
      end
    end
    errors=[]; warnings=[]; details=[]
    minifix=ops.select{|o|o['type'].to_s.start_with?('MINIFIX')}
    groups=minifix.group_by{|o|o['connection_id'].to_s}
    groups.each do |cid,items|
      if cid.empty?
        errors << "Minifix pa Connection ID në #{items.first['_part_code']}"
        next
      end
      roles=items.map{|o|o['connection_role'].to_s}.reject(&:empty?).uniq
      missing=%w[CAM_HOUSING EDGE_BORE MATE_PILOT]-roles
      if missing.any?
        errors << "#{cid}: mungon #{missing.join(', ')}"
      else
        details << {'feature'=>'MINIFIX_3X3','id'=>cid,'status'=>'COMPLETE','roles'=>roles,'parts'=>items.map{|o|o['_part_code']}.uniq}
      end
    end
    s32=ops.select{|o|%w[SYSTEM32 SHELF_LINE DRILL_PATTERN].include?(o['type'].to_s)}
    s32.group_by{|o|o['system32_pair_id'].to_s}.each do |pair,items|
      next if pair.empty?
      rails=items.map{|o|o['system32_rail'].to_s}.uniq
      warnings << "System32 #{pair}: kontrollo FRONT/REAR rows" unless (%w[FRONT REAR]-rails).empty?
      details << {'feature'=>'SYSTEM32','id'=>pair,'status'=>(%w[FRONT REAR]-rails).empty? ? 'COMPLETE':'CHECK','rails'=>rails}
    end
    hinges=ops.select{|o|%w[HINGE_CUP HINGE_PLATE].include?(o['type'].to_s)}
    hc=hinges.count{|o|o['type'].to_s=='HINGE_CUP'}; hp=hinges.count{|o|o['type'].to_s=='HINGE_PLATE'}
    warnings << "Mentesha: kupa #{hc}, baza #{hp}; kontrollo çiftet mekanike." if hc!=hp && (hc+hp)>0
    front_ops=ops.select{|o|o['type'].to_s.start_with?('FRONT_') || o['feature_family'].to_s=='FRONT'}
    if machine
      allowed=Array(machine['faces']).map{|x|x.to_s.upcase}
      ops.each do |o|
        face=o['face'].to_s.upcase
        warnings << "#{o['_part_code']} / #{o['type']}: faqja #{face} nuk është në profilin #{machine['maker']}." if !face.empty? && !allowed.empty? && !allowed.include?(face) && face!='AUTO'
      end
    end
    summary={'parts'=>Array(rows).length,'operations'=>ops.length,'minifix_connections'=>groups.keys.reject(&:empty?).length,'system32_operations'=>s32.length,'hinge_operations'=>hinges.length,'front_toolpaths'=>front_ops.length,'errors'=>errors.uniq.length,'warnings'=>warnings.uniq.length}
    {'ok'=>errors.empty?,'status'=>errors.any? ? 'ERROR' : (warnings.any? ? 'WARN':'READY'),'summary'=>summary,'errors'=>errors.uniq,'warnings'=>warnings.uniq,'details'=>details}
  end

  def cnc_industrial_audit(req)
    pid=req['pid'].to_i
    rows=cnc_panel_rows
    rows=rows.select{|r|r['pid'].to_i==pid} if pid>0
    raise 'Nuk u gjetën panele për audit industrial.' if rows.empty?
    machine=cnc_machine_profile(req['machine_id'])
    r=cnc_industrial_audit_for_rows(rows,machine)
    r['machine']=machine; r['feature_engine']='AJ_INDUSTRIAL_FEATURE_ENGINE/1.0'; r
  end

  def cnc_industrial_feature_export_rows(rows)
    out=[]
    Array(rows).each do |r|
      rec=cnc_part_record(r)
      Array(rec['operations']).each do |op|
        next unless op.is_a?(Hash)
        out << {
          'part_id'=>rec['part_id'],'part_code'=>r['code'],'entity_pid'=>r['entity_pid'].to_i,
          'operation_id'=>op['operation_id'],'feature_id'=>op['feature_id'],'feature_family'=>cnc_industrial_feature_family(op),
          'feature_recipe_id'=>cnc_industrial_recipe_for_operation(op),'type'=>op['type'],'face'=>op['face'],
          'setup_group'=>op['setup_group'].to_s.empty? ? ((%w[TOP BOTTOM].include?(op['face'].to_s.upcase)) ? "FACE_#{op['face'].to_s.upcase}" : "EDGE_#{op['face'].to_s.upcase}") : op['setup_group'],
          'tool_id'=>op['tool_id'],'machine_tool_id'=>op['machine_tool_id'],'connection_id'=>op['connection_id'],'connection_role'=>op['connection_role']
        }
      end
    end
    out
  end

  def cnc_write_industrial_export_files(dir,rows,machine,audit)
    feats=cnc_industrial_feature_export_rows(rows)
    File.binwrite(File.join(dir,'AJ_CNC_FEATURE_SUMMARY.json'),JSON.pretty_generate({'feature_engine'=>'AJ_INDUSTRIAL_FEATURE_ENGINE/1.0','machine'=>machine,'audit'=>audit,'features'=>feats}))
    CSV.open(File.join(dir,'AJ_CNC_FEATURES.csv'),'wb') do |csv|
      csv << %w[PART_ID PART_CODE ENTITY_PID OPERATION_ID FEATURE_ID FEATURE_FAMILY FEATURE_RECIPE TYPE FACE SETUP_GROUP TOOL_ID MACHINE_TOOL_ID CONNECTION_ID CONNECTION_ROLE]
      feats.each{|f|csv << [f['part_id'],f['part_code'],f['entity_pid'],f['operation_id'],f['feature_id'],f['feature_family'],f['feature_recipe_id'],f['type'],f['face'],f['setup_group'],f['tool_id'],f['machine_tool_id'],f['connection_id'],f['connection_role']]}
    end
    File.binwrite(File.join(dir,'README_MACHINE_TRANSFER.txt'),<<~TXT)
      AJ STUDIO PRO v1.8.0 — UNIVERSAL CNC TRANSFER PACKAGE

      Kjo paketë përmban AJ-CNC-IR, DXF, DXF sipas faqes, CSV operacione,
      barcode map, setup sheet, preflight, process queue dhe feature summary.

      STATUS I FORMATIT:
      - AJ_CAM_PACKAGE është paketë CAM/bridge, jo format proprietary i makinës.
      - MPR/MPRXE, CIX/BPP, HOP, PGM dhe formate të tjera native gjenerohen vetëm
        kur profili/postprocessori për modelin/controller-in konkret është shënuar MACHINE_TESTED.
      - Para prodhimit: kontrollo zero/origin, orientimin e panelit, veglat, fixture/pods,
        dry-run/single-block dhe simulimin në CAM/controller-in real.

      Machine profile: #{machine['maker']} / #{machine['family']} / #{machine['controller']}
      Feature audit: #{audit['status']} (errors #{audit.dig('summary','errors')}, warnings #{audit.dig('summary','warnings')})
    TXT
    true
  end

  alias_method :cnc_export_package_v173_industrial_base, :cnc_export_package unless method_defined?(:cnc_export_package_v173_industrial_base)
  def cnc_export_package(req)
    package=req['output_format'].to_s.upcase=='AJ_CAM_PACKAGE'
    q=req.dup
    q['output_format']='CSV' if package
    pid=q['pid'].to_i; ep=q['entity_pid'].to_i; code=q['code'].to_s
    rows=cnc_panel_rows
    if pid>0 && ep>0
      rows=rows.select{|r|r['pid'].to_i==pid && r['entity_pid'].to_i==ep}
    elsif pid>0 && !code.empty?
      rows=rows.select{|r|r['pid'].to_i==pid && r['code'].to_s==code}
    elsif pid>0
      rows=rows.select{|r|r['pid'].to_i==pid}
    end
    machine=cnc_machine_profile(q['machine_id'])
    audit=cnc_industrial_audit_for_rows(rows,machine)
    raise "INDUSTRIAL AUDIT e bllokoi eksportin: #{audit['errors'].join(' | ')}" unless audit['ok']
    res=cnc_export_package_v173_industrial_base(q)
    return res unless res['ok'] && !res['folder'].to_s.empty?
    dir=res['folder']
    cnc_write_industrial_export_files(dir,rows,machine,audit)
    manifest_path=File.join(dir,'AJ_CNC_JOB_MANIFEST.json')
    if File.file?(manifest_path)
      man=JSON.parse(File.binread(manifest_path)) rescue {}
      man['feature_engine']='AJ_INDUSTRIAL_FEATURE_ENGINE/1.0'
      man['industrial_audit']=audit
      man['output_format']='AJ_CAM_PACKAGE' if package
      man['outputs'] ||= {}
      man['outputs']['feature_summary']='AJ_CNC_FEATURE_SUMMARY.json'
      man['outputs']['feature_csv']='AJ_CNC_FEATURES.csv'
      man['outputs']['machine_transfer_readme']='README_MACHINE_TRANSFER.txt'
      man['outputs']['files']=(Dir.children(dir).sort + ['AJ_CNC_JOB_MANIFEST.json']).uniq.sort
      txt=JSON.pretty_generate(man)
      File.binwrite(manifest_path,txt)
      sha=Digest::SHA256.hexdigest(txt)
      File.binwrite(File.join(dir,'MANIFEST_SHA256.txt'),"#{sha}  AJ_CNC_JOB_MANIFEST.json\n")
      res['manifest_sha256']=sha
    end
    res['output_format']='AJ_CAM_PACKAGE' if package
    res['industrial_audit']=audit
    res['feature_engine']='AJ_INDUSTRIAL_FEATURE_ENGINE/1.0'
    res
  end

end
