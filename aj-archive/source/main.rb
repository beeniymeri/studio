# frozen_string_literal: true
require 'sketchup.rb'
require 'json'
require 'time'

module AJStudioPro
  extend self

  NAME = 'AJ STUDIO PRO'.freeze unless const_defined?(:NAME)
  VERSION = '1.8.65'.freeze unless const_defined?(:VERSION)
  BUILD = 'AJ_LAUNCHER_MATCH_TOOLBAR_RESTORE_WARDROBE_V150'.freeze
  ROOT = File.expand_path(__dir__).freeze
  MODULES_ROOT = File.join(ROOT, 'modules').freeze
  ASSETS_ROOT = File.join(ROOT, 'assets').freeze
  ICONS_ROOT = File.join(ASSETS_ROOT, 'icons').freeze
  THEMED_ICONS_ROOT = File.join(ASSETS_ROOT, 'themed_icons').freeze
  CONTACT = 'AJ STUDIO PRO v1.4.0 • Krijuar nga Armend Jetishi • Ferizaj, Kosovë • +38348222271 • armend.jetishi1@gmail.com'.freeze


  # AJ Studio Pro v1.1.0 uses one native toolbar only. Embedded modules still
  # create all of their commands/menus/observers, but their standalone toolbar
  # containers are suppressed. This removes duplicate rows without removing
  # any underlying function.
  class NullToolbar
    def initialize(name = '')
      @name = name.to_s
      @items = []
    end
    attr_reader :name
    def add_item(item); @items << item; @items.length - 1; end
    def add_separator; @items << :separator; @items.length - 1; end
    def show; self; end
    def restore; self; end
    def hide; self; end
    def visible?; false; end
    def get_last_state; 0; end
    def method_missing(_name, *_args, &_block); nil; end
    def respond_to_missing?(_name, _include_private = false); true; end
  end

  def suppress_original_toolbars?
    true
  end

  def module_toolbar(name)
    suppress_original_toolbars? ? NullToolbar.new(name) : UI::Toolbar.new(name)
  end

  PREF_SECTION = 'AJ_STUDIO_PRO_V110'.freeze

  MODULE_SPECS = [
    ['cabinet', 'ARMENDI CABINET STUDIO PRO', File.join(MODULES_ROOT, 'armendi_cabinet_studio_pro', 'main'), -> { defined?(::ArmendiCabinetStudioPro) && ::ArmendiCabinetStudioPro.respond_to?(:open_home) }],
    ['floor', 'AJ FLOOR STUDIO PRO', File.join(MODULES_ROOT, 'aj_floor_studio_pro', 'main'), -> { defined?(::AJ::FloorStudioPro::Controller) && ::AJ::FloorStudioPro::Controller.respond_to?(:open_dialog) }],
    ['decor', 'AJ Wall Decor Studio PRO', File.join(MODULES_ROOT, 'aj_wall_decor_studio', 'main'), -> { defined?(::AJ::WallDecorStudio) && ::AJ::WallDecorStudio.respond_to?(:show) }],
    ['worktop', 'Armendi Worktop PRO', File.join(MODULES_ROOT, 'armendi_worktop_pro', 'main'), -> { defined?(::ArmendiJetishi::WorktopPro) && ::ArmendiJetishi::WorktopPro.respond_to?(:show_dialog) }],
    ['component', 'Armendi Component Controller PRO', File.join(MODULES_ROOT, 'armendi_component_controller', 'main'), -> { defined?(::ArmendiJetishi::ComponentController) && ::ArmendiJetishi::ComponentController.respond_to?(:refresh_for_selection) }],
    ['sink', 'AJ Lavaman PRO', File.join(MODULES_ROOT, 'aj_lavaman_pro', 'main'), -> { defined?(::ArmendiJetishi::AJLavamanPro) && ::ArmendiJetishi::AJLavamanPro.respond_to?(:show_dialog) }],
    ['architect', 'ARMENDI ARCHITECT PRO', File.join(MODULES_ROOT, 'armendi_architect_pro', 'main'), -> { defined?(::Armendi::ArchitectPro) && ::Armendi::ArchitectPro.respond_to?(:show_dialog) }],
    ['wall_layout', 'Armendi Wall Layout PRO', File.join(MODULES_ROOT, 'armendi_wall_layout_pro', 'main'), -> { defined?(::Armendi::WallLayoutPro) && ::Armendi::WallLayoutPro.respond_to?(:show_dialog) }],
    ['radius_panel', 'AJ RADIUS PANEL PRO', File.join(MODULES_ROOT, 'aj_radius_panel_pro', 'main'), -> { defined?(::AJ::RadiusPanelPro) && ::AJ::RadiusPanelPro.respond_to?(:show_dialog) }],
    ['offer', 'ARMENDI PROJECT & OFFER PRO', File.join(MODULES_ROOT, 'armendi_project_offer_pro', 'main'), -> { defined?(::ArmendiJetishi::ProjectOfferPro) && ::ArmendiJetishi::ProjectOfferPro.respond_to?(:open_dialog) }]
  ].freeze

  # All original toolbar commands are mirrored in the optional Launcher.
  # The original module toolbars themselves are created by the untouched module code.
  ACTIONS = [
    # CABINET — 27 original toolbar commands.
    { key: 'cab_home', group: 'Cabinet Studio', title: 'HOME', desc: 'Hap ARMENDI CABINET STUDIO PRO', icon: '../modules/armendi_cabinet_studio_pro/library_studio/assets/pro_icons/home.svg' },
    { key: 'cab_standard', group: 'Cabinet Studio', title: 'STANDARD', desc: 'Korpuset standarde — databaza e ndarë', icon: '../modules/armendi_cabinet_studio_pro/library_studio/assets/pro_icons/cabinet_standard.svg' },
    { key: 'cab_gola', group: 'Cabinet Studio', title: 'GOLA', desc: 'Korpuset me GOLA — databaza e ndarë', icon: '../modules/armendi_cabinet_studio_pro/library_studio/assets/pro_icons/cabinet_gola.svg' },
    { key: 'cab_builder', group: 'Cabinet Studio', title: 'Cabinet Editor', desc: 'Editor i plotë i korpusit', icon: '../modules/armendi_cabinet_studio_pro/library_studio/assets/pro_icons/cabinet_editor.svg' },
    { key: 'cab_quick', group: 'Cabinet Studio', title: 'Editor Modular', desc: 'Dimensione / Ngjyra / Kantim / Doreza / Mekanizma / Transform', icon: '../modules/armendi_cabinet_studio_pro/library_studio/assets/pro_icons/quick_edit.svg' },
    { key: 'cab_door', group: 'Cabinet Studio', title: 'Door Editor', desc: 'Ndarje, dimensione, hapje dhe prodhim', icon: '../modules/armendi_cabinet_studio_pro/library_studio/assets/pro_icons/cnc_front.svg' },
    { key: 'cab_under_stairs', group: 'Cabinet Studio', title: 'NËN SHKALLË', desc: 'AJ Under Stairs Studio PRO — H1/H2, 2 pika, pjerrësi reale dhe prodhim', icon: '../modules/armendi_cabinet_studio_pro/library_studio/assets/pro_icons/under_stairs.svg' },
    { key: 'cab_structure', group: 'Cabinet Studio', title: 'Tavan/Fund/Traversë', desc: 'Editor konstruktiv industrial', icon: '../modules/armendi_cabinet_studio_pro/library_studio/assets/pro_icons/structure_editor.svg' },
    { key: 'cab_cnc_front', group: 'Cabinet Studio', title: 'CNC Front', desc: 'Gjenerator CNC për dyer/fronte', icon: '../modules/armendi_cabinet_studio_pro/library_studio/assets/pro_icons/cnc_front.svg' },
    { key: 'cab_open_close', group: 'Cabinet Studio', title: 'Hap / Mbyll', desc: 'Hap ose mbyll dyer, sirtarë dhe AVENTOS', icon: '../modules/armendi_cabinet_studio_pro/library_studio/assets/pro_icons/cabinet_open.svg' },
    { key: 'cab_smart', group: 'Cabinet Studio', title: 'Smart Editor 3D', desc: 'Smart Component Editor PRO 3D', icon: '../modules/armendi_cabinet_studio_pro/library_studio/assets/pro_icons/smart_edit.svg' },
    { key: 'cab_components', group: 'Cabinet Studio', title: 'Components', desc: 'Component Finder', icon: '../modules/armendi_cabinet_studio_pro/library_studio/assets/pro_icons/components.svg' },
    { key: 'cab_material_editor', group: 'Cabinet Studio', title: 'Ngjyrat', desc: 'Material Editor PRO', icon: '../modules/armendi_cabinet_studio_pro/library_studio/assets/pro_icons/materials_editor.svg' },
    { key: 'cab_mechanisms', group: 'Cabinet Studio', title: 'Mekanizma', desc: 'Editor mentesha / sirtarë / mekanizma', icon: '../modules/armendi_cabinet_studio_pro/library_studio/assets/pro_icons/mechanisms.svg' },
    { key: 'cab_material_finder', group: 'Cabinet Studio', title: 'Material Finder', desc: 'Material Finder i përgjithshëm', icon: '../modules/armendi_cabinet_studio_pro/library_studio/assets/pro_icons/materials.svg' },
    { key: 'cab_hardware', group: 'Cabinet Studio', title: 'Hardware', desc: 'Mentesha, sirtarë, mekanizma dhe pajisje', icon: '../modules/armendi_cabinet_studio_pro/library_studio/assets/pro_icons/hardware.svg' },
    { key: 'cab_room', group: 'Cabinet Studio', title: 'Room Builder', desc: 'Krijo dhomë', icon: '../modules/armendi_cabinet_studio_pro/library_studio/assets/pro_icons/room.svg' },
    { key: 'cab_openings', group: 'Cabinet Studio', title: 'Openings', desc: 'Shto dyer/dritare në Room Builder', icon: '../modules/armendi_cabinet_studio_pro/library_studio/assets/pro_icons/opening.svg' },
    { key: 'cab_cutlist', group: 'Cabinet Studio', title: 'Cut List', desc: 'Lista e prerjes / BOM', icon: '../modules/armendi_cabinet_studio_pro/library_studio/assets/pro_icons/cutlist.svg' },
    { key: 'cab_saw', group: 'Cabinet Studio', title: 'Lista për Sharrë', desc: 'Machine Export Center', icon: '../modules/armendi_cabinet_studio_pro/library_studio/assets/pro_icons/production_list.svg' },
    { key: 'cab_cnc_machining', group: 'Cabinet Studio', title: 'CNC Machining', desc: 'Në proces — do të aktivizohet në versionet e ardhshme', icon: '../modules/armendi_cabinet_studio_pro/library_studio/assets/pro_icons/cnc_machining_48.png' },
    { key: 'cab_edge', group: 'Cabinet Studio', title: 'Kantimi', desc: 'Editor Kantimi PRO', icon: '../modules/armendi_cabinet_studio_pro/library_studio/assets/pro_icons/edge_editor.svg' },
    { key: 'cab_nesting', group: 'Cabinet Studio', title: 'Nesting', desc: 'Optimizer / Nesting Industrial PRO', icon: '../modules/armendi_cabinet_studio_pro/library_studio/assets/pro_icons/nesting.svg' },
    { key: 'cab_supply', group: 'Cabinet Studio', title: 'Furnizimi', desc: 'Materiale + ABS + GOLA + këmbë + mekanizma', icon: '../modules/armendi_cabinet_studio_pro/library_studio/assets/pro_icons/production.svg' },
    { key: 'cab_offers', group: 'Cabinet Studio', title: 'Ofertat', desc: 'Oferta profesionale', icon: '../modules/armendi_cabinet_studio_pro/library_studio/assets/pro_icons/offers_pro.svg' },
    { key: 'cab_reports', group: 'Cabinet Studio', title: 'Raporte / CNC', desc: 'Raporte, CNC, etiketa dhe prodhim', icon: '../modules/armendi_cabinet_studio_pro/library_studio/assets/pro_icons/cnc.svg' },
    { key: 'cab_license', group: 'Cabinet Studio', title: 'LICENCA', desc: 'Qendra e licencës', icon: '../modules/armendi_cabinet_studio_pro/library_studio/assets/pro_icons/license.svg' },
    { key: 'cab_update', group: 'Cabinet Studio', title: 'UPDATE', desc: 'Update Center', icon: '../modules/armendi_cabinet_studio_pro/library_studio/assets/pro_icons/update_center.svg' },
    { key: 'cab_about', group: 'Cabinet Studio', title: 'Rreth', desc: 'Rreth ARMENDI CABINET STUDIO PRO', icon: '../modules/armendi_cabinet_studio_pro/library_studio/assets/pro_icons/about.svg' },

    # Useful original Cabinet menu commands that never had to disappear.
    { key: 'cab_wardrobe', group: 'Cabinet Studio — Extra', title: 'Garderoba PRO', desc: 'Wardrobe Designer PRO', icon: '../modules/armendi_cabinet_studio_pro/library_studio/assets/pro_icons/cabinet_standard.svg' },
    { key: 'cab_corner', group: 'Cabinet Studio — Extra', title: 'Korpuset në KËND', desc: 'Corner Cabinet Editor PRO', icon: '../modules/armendi_cabinet_studio_pro/library_studio/assets/pro_icons/cabinet_editor.svg' },
    { key: 'cab_part', group: 'Cabinet Studio — Extra', title: 'Part Editor', desc: 'Editor i pjesës së zgjedhur', icon: '../modules/armendi_cabinet_studio_pro/library_studio/assets/pro_icons/part_editor.svg' },
    { key: 'cab_room_edit', group: 'Cabinet Studio — Extra', title: 'Edit Room', desc: 'Edito Room Builder', icon: '../modules/armendi_cabinet_studio_pro/library_studio/assets/pro_icons/room_edit.svg' },
    { key: 'cab_room_settings', group: 'Cabinet Studio — Extra', title: 'Room Settings', desc: 'Cilësimet e Room Builder', icon: '../modules/armendi_cabinet_studio_pro/library_studio/assets/pro_icons/room_settings.svg' },

    # RADIUS PANEL — transplanted unchanged from AJ Studio Pro v1.3.8.
    { key: 'cab_radius_panel', group: 'Cabinet Studio', title: 'RADIUS PANEL', desc: 'Radius Cabinet v1.3.8: gap real 4 mm + tangjencë e përbashkët + traversë e përparme radius + raport A3/A4 industrial', icon: '../modules/aj_radius_panel_pro/assets/radius_panel.svg' },

    # FLOOR — both original toolbar icons.
    { key: 'floor_open', group: 'Floor Studio', title: 'AJ FLOOR STUDIO PRO', desc: 'Hap Floor Studio', icon: '../modules/aj_floor_studio_pro/assets/icons/floor_32.png' },
    { key: 'floor_4', group: 'Floor Studio', title: 'AJ FLOOR — 4 PIKA', desc: 'Cakto 4 pika për zonën e dyshemesë', icon: '../modules/aj_floor_studio_pro/assets/icons/floor4_32.png' },

    # WALL DECOR.
    { key: 'decor_open', group: 'Wall Decor', title: 'AJ Wall Decor Studio PRO', desc: 'Listella, panele dhe dekor muri', icon: '../modules/aj_wall_decor_studio/assets/icons/aj_wall_decor_32.png' },

    # WORKTOP.
    { key: 'worktop_open', group: 'Worktop', title: 'Armendi Worktop PRO', desc: 'Krijo drrasa pune', icon: '../modules/armendi_worktop_pro/assets/worktop_24.png' },

    # COMPONENT CONTROLLER (original is selection-driven and has no native toolbar icon).
    { key: 'component_open', group: 'Component Controller', title: 'Component Controller PRO', desc: 'Controller i komponentit/grupit të selektuar', icon: 'icons/launcher_64.png' },

    # LAVAMAN.
    { key: 'sink_open', group: 'Lavaman', title: 'AJ Lavaman PRO', desc: 'Bibliotekë lavamanash + Auto Cut', icon: '../modules/aj_lavaman_pro/icons/sink.svg' },

    # ARCHITECT — both original toolbar icons.
    { key: 'architect_open', group: 'Architect', title: 'ARMENDI ARCHITECT PRO', desc: 'Hap panelin Architect', icon: '../modules/armendi_architect_pro/icons/architect.svg' },
    { key: 'architect_wall', group: 'Architect', title: 'Krijo Mur', desc: 'Krijo mur me maus', icon: '../modules/armendi_architect_pro/icons/wall.svg' },

    # WALL LAYOUT — all 3 original toolbar icons.
    { key: 'wall_panel', group: 'Wall Layout', title: 'Wall Layout Panel', desc: 'Hap panelin Wall Layout', icon: '../modules/armendi_wall_layout_pro/icons/wall_48.png' },
    { key: 'wall_set', group: 'Wall Layout', title: 'Vendos si mur', desc: 'Vendos objektin e selektuar si muri aktiv', icon: '../modules/armendi_wall_layout_pro/icons/setwall_48.png' },
    { key: 'wall_live', group: 'Wall Layout', title: 'Dimensionet LIVE', desc: 'Shfaq/Fsheh dimensionet LIVE', icon: '../modules/armendi_wall_layout_pro/icons/live_48.png' },

    # PROJECT & OFFER — both original toolbar icons.
    { key: 'offer_open', group: 'Project & Offer', title: 'PROJECT & OFFER PRO', desc: 'Projektet + ofertat', icon: '../modules/armendi_project_offer_pro/assets/project_offer_32.png' },
    { key: 'offer_quick', group: 'Project & Offer', title: 'Ruaj projektin aktual', desc: 'Quick Save Project', icon: '../modules/armendi_project_offer_pro/assets/quick_save_32.png' }
  ].freeze

  def load_original_modules
    @module_status = {}
    MODULE_SPECS.each do |key, title, path, loaded_probe|
      begin
        if loaded_probe.call
          @module_status[key] = { ok: true, source: 'already_loaded' }
          next
        end
        require path
        ok = loaded_probe.call
        @module_status[key] = { ok: !!ok, source: 'embedded_original' }
      rescue Exception => e # isolate a module failure so the remaining originals still load
        @module_status[key] = { ok: false, source: 'error', error: "#{e.class}: #{e.message}" }
        warn "[AJ STUDIO PRO] #{title} load error: #{e.class}: #{e.message}\n#{Array(e.backtrace).first(10).join("\n")}" 
      end
    end
  end

  def run_action(key, hide_launcher: false)
    cfg = ACTIONS.find { |a| a[:key] == key.to_s }
    return unless cfg
    activity_progress("Duke nisur #{cfg[:title]}…", 12)
    close_launcher if hide_launcher

    UI.start_timer(0.035, false) do
      begin
        activity_progress("#{cfg[:title]} — duke punuar…", 56)
        dispatch_action(key.to_s)
        activity_progress("#{cfg[:title]} — gati", 100)
        schedule_activity_reset
      rescue Exception => e
        activity_progress("Gabim: #{cfg[:title]}", 100, true)
        warn "[AJ STUDIO PRO] action #{key} error: #{e.class}: #{e.message}\n#{Array(e.backtrace).first(8).join("\n")}"
        UI.messagebox("#{cfg[:title]} nuk u hap.\n\n#{e.class}: #{e.message}")
      end
    end
  end

  def dispatch_action(key)
    case key
    when 'cab_home' then ArmendiCabinetStudioPro.open_home
    when 'cab_standard' then ArmendiCabinetStudioPro.open_catalog_family(:catalog)
    when 'cab_gola' then ArmendiCabinetStudioPro.open_catalog_family(:gola)
    when 'cab_builder' then ArmendiCabinetStudioPro.open_aj_tab('builder')
    when 'cab_quick' then ArmendiCabinetStudioPro.open_quick_editor
    when 'cab_door' then ArmendiCabinetStudioPro.open_door_editor
    when 'cab_under_stairs' then ArmendiCabinetStudioPro.open_under_stairs_editor
    when 'cab_structure' then ArmendiCabinetStudioPro.open_structure_editor
    when 'cab_cnc_front' then ArmendiCabinetStudioPro.open_cnc_front_editor
    when 'cab_open_close' then ArmendiCabinetStudioPro.toggle_selected_cabinet_open
    when 'cab_smart' then ArmendiCabinetStudioPro.open_smart_editor
    when 'cab_components' then ArmendiCabinetStudioPro.open_component_finder(:components)
    when 'cab_material_editor' then ArmendiCabinetStudioPro.open_material_editor
    when 'cab_mechanisms' then ArmendiCabinetStudioPro.open_hardware_editor
    when 'cab_material_finder' then ArmendiCabinetStudioPro.open_component_finder(:materials)
    when 'cab_hardware' then ArmendiCabinetStudioPro.open_aj_tab('hardware')
    when 'cab_room' then ArmendiCabinetStudioPro.open_room(:create)
    when 'cab_openings' then ArmendiCabinetStudioPro.open_room(:openings)
    when 'cab_cutlist' then ArmendiCabinetStudioPro.open_aj_tab('cutlist')
    when 'cab_saw' then ArmendiCabinetStudioPro.open_machine_export_center
    when 'cab_cnc_machining' then ArmendiCabinetStudioPro.open_cnc_machining_studio
    when 'cab_edge' then ArmendiCabinetStudioPro.open_cabinet_edge_editor
    when 'cab_nesting' then ArmendiCabinetStudioPro.open_aj_tab('nesting')
    when 'cab_supply' then ArmendiCabinetStudioPro.open_aj_tab('cutlist')
    when 'cab_offers' then ArmendiCabinetStudioPro.open_aj_tab('offers')
    when 'cab_reports' then ArmendiCabinetStudioPro.open_aj_tab('reports')
    when 'cab_license' then ArmendiCabinetStudioPro.open_license_center
    when 'cab_update' then ArmendiCabinetStudioPro.open_update_center
    when 'cab_about' then ArmendiCabinetStudioPro.show_about
    when 'cab_wardrobe' then ArmendiCabinetStudioPro.open_wardrobe_designer
    when 'cab_corner' then ArmendiCabinetStudioPro.open_corner_editor
    when 'cab_part' then ArmendiCabinetStudioPro.open_part_quick_editor
    when 'cab_room_edit' then ArmendiCabinetStudioPro.open_room(:edit)
    when 'cab_room_settings' then ArmendiCabinetStudioPro.open_room(:settings)
    when 'cab_radius_panel' then AJ::RadiusPanelPro.show_dialog
    when 'floor_open' then AJ::FloorStudioPro::Controller.open_dialog
    when 'floor_4'
      AJ::FloorStudioPro::Controller.open_dialog
      AJ::FloorStudioPro::Controller.start_four_point_boundary
    when 'decor_open' then AJ::WallDecorStudio.show
    when 'worktop_open' then ArmendiJetishi::WorktopPro.show_dialog
    when 'component_open' then open_component_controller
    when 'sink_open' then ArmendiJetishi::AJLavamanPro.show_dialog
    when 'architect_open' then Armendi::ArchitectPro.show_dialog
    when 'architect_wall' then launcher_architect_wall
    when 'wall_panel' then Armendi::WallLayoutPro.show_dialog
    when 'wall_set' then Armendi::WallLayoutPro.set_wall_from_selection
    when 'wall_live' then Armendi::WallLayoutPro.toggle_live_dimensions
    when 'offer_open' then ArmendiJetishi::ProjectOfferPro.open_dialog
    when 'offer_quick' then launcher_offer_quick_save
    else
      raise ArgumentError, "Komandë e panjohur: #{key}"
    end
  end

  def open_component_controller
    mod = ArmendiJetishi::ComponentController
    selected = mod.controllable_selection
    if selected.empty?
      UI.messagebox('Selekto një Group ose Component dhe pastaj hape Component Controller PRO.')
    else
      mod.refresh_for_selection
    end
  end

  # Same behavior as the original Architect toolbar command; this is only its Launcher mirror.
  def launcher_architect_wall
    mod = Armendi::ArchitectPro
    pref = mod.const_get(:PREF_SECTION)
    default_height = Sketchup.read_default(pref, 'wall_height', 2800).to_f
    default_thickness = Sketchup.read_default(pref, 'wall_thickness', 180).to_f
    values = UI.inputbox(
      ['Lartesia e murit (mm):', 'Trashesia e murit (mm):'],
      [default_height, default_thickness],
      'Krijo Mur - ARMENDI ARCHITECT PRO'
    )
    mod.start_wall_tool('height' => values[0].to_f, 'thickness' => values[1].to_f) if values
  end

  # Same behavior as the original Project & Offer Quick Save toolbar command.
  def launcher_offer_quick_save
    project = ArmendiJetishi::ProjectOfferPro.quick_save_current_project
    if project
      UI.messagebox("Projekti u ruajt / përditësua.\n#{project['project_code']} — #{project['name']}")
    end
  end

  def themed_icon(key, size)
    style = Sketchup.read_default('AJStudioPro', 'icon_style', 'blue').to_s
    style = 'gold' unless %w[gold mono blue glass classic].include?(style)
    # Prefer the selected real icon pack; then fall back to the packaged unified icons.
    style_dir = File.join(ASSETS_ROOT, 'icon_styles', style)
    candidates = [
      File.join(style_dir, "#{key}_#{size}.png"),
      File.join(style_dir, "#{key.sub(/^cab_/, '')}_#{size}.png"),
      File.join(THEMED_ICONS_ROOT, "#{key}_#{size}.png")
    ]
    candidates.find { |path| File.file?(path) }
  end

  # Settings dialog calls this after changing the icon family. SketchUp commands
  # keep their icon paths after creation, so the unified toolbar must be rebuilt.
  def refresh_unified_toolbar
    if @unified_toolbar
      @unified_toolbar.hide rescue nil
      @unified_toolbar = nil
    end
    build_unified_toolbar
    @unified_toolbar.restore if @unified_toolbar
    true
  rescue => e
    puts("AJ STUDIO PRO toolbar refresh failed: #{e.class}: #{e.message}")
    false
  end

  # v1.1.0: vetëm Launcher-i mbetet si kontroll në toolbar.
  # RGB Toolbar Loader shfaqet si shirit i hollë poshtë toolbar-it dhe nuk zë ikonë.
  def toolbar_actions
    preferred_groups = [
      'Cabinet Studio',
      'Floor Studio',
      'Wall Decor',
      'Worktop',
      'Component Controller',
      'Lavaman',
      'Architect',
      'Wall Layout',
      'Project & Offer',
      'Cabinet Studio — Extra'
    ]
    rank = {}
    preferred_groups.each_with_index { |group, idx| rank[group] = idx }
    ACTIONS.each_with_index
           .sort_by { |(action, idx)| [rank.fetch(action[:group], 99), idx] }
           .map(&:first)
  end

  def build_unified_toolbar
    return if @unified_toolbar
    tb = UI::Toolbar.new('AJ STUDIO PRO — ALL TOOLS')

    launcher_cmd = UI::Command.new('AJ Studio Launcher') { show_launcher }
    launcher_cmd.tooltip = 'AJ STUDIO PRO — Launcher profesional'
    launcher_cmd.status_bar_text = 'Hap Launcher-in profesional.'
    # Keep the native toolbar launcher icon visually consistent with the
    # selected launcher/icon family. Fall back to the original icons if the
    # selected style pack does not contain both sizes.
    icon_style = Sketchup.read_default('AJStudioPro', 'icon_style', 'blue').to_s
    icon_style = 'gold' unless %w[gold mono blue glass classic].include?(icon_style)
    style_icons = File.join(ASSETS_ROOT, 'icon_styles', icon_style)
    launcher_small = File.join(style_icons, 'launcher_24.png')
    launcher_large = File.join(style_icons, 'launcher_32.png')
    launcher_small = File.join(ICONS_ROOT, 'launcher_24.png') unless File.file?(launcher_small)
    launcher_large = File.join(ICONS_ROOT, 'launcher_32.png') unless File.file?(launcher_large)
    launcher_cmd.small_icon = launcher_small if File.file?(launcher_small)
    launcher_cmd.large_icon = launcher_large if File.file?(launcher_large)
    tb.add_item(launcher_cmd)
    tb.add_separator

    last_group = nil
    toolbar_actions.each do |action|
      if last_group && last_group != action[:group]
        tb.add_separator
      end
      cmd = UI::Command.new(action[:title]) { run_action(action[:key]) }
      cmd.tooltip = "#{action[:title]} — #{action[:desc]}"
      cmd.status_bar_text = action[:desc]
      sm = themed_icon(action[:key], 24)
      lg = themed_icon(action[:key], 32)
      cmd.small_icon = sm if sm
      cmd.large_icon = lg if lg
      tb.add_item(cmd)
      last_group = action[:group]
    end
    tb.restore
    @unified_toolbar = tb
  end

  def build_menu
    root = UI.menu('Extensions').add_submenu(NAME)
    root.add_item('AJ Studio Launcher — të gjitha komandat') { show_launcher }
    root.add_separator
    root.add_item('RADIUS CABINET PRO') { run_action('cab_radius_panel') }
    root.add_separator
    root.add_item('Statusi i moduleve') { show_module_status }
    root.add_item('Rreth AJ Studio Pro') { show_about }
  end

  def show_launcher
    if @launcher
      begin
        if @launcher.visible?
          @launcher.bring_to_front
          return
        end
      rescue StandardError
        @launcher = nil
      end
    end

    @launcher = UI::HtmlDialog.new(
      dialog_title: 'AJ STUDIO PRO v1.1.2 — FULL LAUNCHER',
      preferences_key: 'AJ_STUDIO_PRO_FULL_LAUNCHER_V111',
      scrollable: true,
      resizable: true,
      width: 1240,
      height: 820,
      min_width: 900,
      min_height: 620,
      style: UI::HtmlDialog::STYLE_DIALOG
    )
    @launcher.set_file(File.join(ASSETS_ROOT, 'launcher.html'))
    @launcher.add_action_callback('ready') { |_ctx| push_launcher_data }
    @launcher.add_action_callback('runAction') { |_ctx, key| run_action(key.to_s, hide_launcher: true) }
    @launcher.add_action_callback('about') { |_ctx| show_about }
    @launcher.add_action_callback('status') { |_ctx| show_module_status }
    @launcher.set_on_closed { @launcher = nil }
    @launcher.show
  end

  def push_launcher_data
    return unless @launcher
    payload = JSON.generate(ACTIONS)
    status = JSON.generate(@module_status || {})
    license = JSON.generate(license_snapshot)
    @launcher.execute_script("window.AJStudio && AJStudio.bootstrap(#{payload}, #{status}, #{license});")
  rescue StandardError => e
    warn "[AJ STUDIO PRO] launcher data error: #{e.message}"
  end

  def close_launcher
    return unless @launcher
    begin
      @launcher.close if @launcher.visible?
    rescue StandardError
      nil
    end
  end

  def license_snapshot
    result = { valid: false, type: 'NONE', type_label: 'Jo aktive', customer: '—', activated_at: '—', expiry: '—' }
    return result unless defined?(::ArmendComponentFinder)
    manager = ::ArmendComponentFinder.instance_variable_get(:@license_manager)
    return result unless manager
    status = manager.check_license
    type = (status[:type] || status['type']).to_s.upcase
    label = case type
            when 'PERMANENT', 'LIFETIME', 'PERM' then 'E përhershme'
            when '365', 'YEAR', 'YEARLY', 'ANNUAL' then '1 vit'
            when '30', 'MONTH', 'MONTHLY' then '30 ditë'
            when '7', 'WEEK', 'WEEKLY' then '7 ditë'
            else type.empty? || type == 'NONE' ? 'Jo aktive' : type
            end
    customer = (status[:customer] || status['customer']).to_s.strip
    expiry = (status[:expiry] || status['expiry']).to_s.strip
    activated = '—'
    begin
      data_dir = manager.instance_variable_get(:@path)
      lf = File.join(data_dir.to_s, 'license_v1.json')
      if File.file?(lf)
        data = JSON.parse(File.read(lf, encoding: 'UTF-8'))
        raw = data['activated_at'].to_s
        activated = Time.parse(raw).getlocal.strftime('%d.%m.%Y') unless raw.empty?
      end
    rescue StandardError
      activated = '—'
    end
    {
      valid: !!(status[:valid] || status['valid']),
      type: type,
      type_label: label,
      customer: customer.empty? ? '—' : customer,
      activated_at: activated,
      expiry: expiry.empty? ? '—' : expiry,
      error: (status[:error] || status['error']).to_s
    }
  rescue StandardError => e
    { valid: false, type: 'ERROR', type_label: 'Gabim licence', customer: '—', activated_at: '—', expiry: '—', error: e.message }
  end

  def activity_progress(text, percent, error = false)
    payload = JSON.generate({ text: text.to_s, percent: percent.to_i, error: !!error })
    [@launcher].compact.each do |dlg|
      begin
        next unless dlg.visible?
        dlg.execute_script("window.AJStudio && AJStudio.progress(#{payload});")
      rescue StandardError
        nil
      end
    end
    begin
      Sketchup.status_text = text.to_s
    rescue StandardError
      nil
    end
  end

  alias progress activity_progress

  def schedule_activity_reset
    UI.start_timer(1.15, false) { activity_progress('Gati', 0, false) }
  end

  def activity_loader_pin_mode
    raw = Sketchup.read_default(PREF_SECTION, 'rgb_activity_loader_pin', 'top').to_s
    %w[top left free].include?(raw) ? raw : 'top'
  rescue StandardError
    'top'
  end

  def apply_activity_loader_pin(mode = activity_loader_pin_mode)
    return unless @activity_loader
    case mode.to_s
    when 'left'
      @activity_loader.set_size(860, 62) if @activity_loader.respond_to?(:set_size)
      @activity_loader.set_position(56, 86) if @activity_loader.respond_to?(:set_position)
    when 'top'
      @activity_loader.set_size(1500, 62) if @activity_loader.respond_to?(:set_size)
      @activity_loader.set_position(72, 66) if @activity_loader.respond_to?(:set_position)
    else
      # Free mode intentionally keeps the last Chromium/SketchUp window position.
    end
  rescue StandardError => e
    warn "[AJ STUDIO PRO] activity loader pin error: #{e.message}"
  end

  def pin_activity_loader(mode, ensure_visible = false)
    value = %w[top left free].include?(mode.to_s) ? mode.to_s : 'top'
    Sketchup.write_default(PREF_SECTION, 'rgb_activity_loader_pin', value)
    show_activity_loader if ensure_visible && (!@activity_loader || !@activity_loader.visible?)
    apply_activity_loader_pin(value)
    begin
      payload = JSON.generate(value)
      @activity_loader.execute_script("window.AJStudio && AJStudio.setPin(#{payload});") if @activity_loader && @activity_loader.visible?
    rescue StandardError
      nil
    end
  end

  def show_activity_loader
    if @activity_loader
      begin
        if @activity_loader.visible?
          @activity_loader.bring_to_front
          apply_activity_loader_pin
          return
        end
      rescue StandardError
        @activity_loader = nil
      end
    end
    @activity_loader = UI::HtmlDialog.new(
      dialog_title: 'AJ STUDIO PRO',
      preferences_key: 'AJ_STUDIO_PRO_RGB_TOOLBAR_LOADER_V103',
      scrollable: false,
      resizable: false,
      width: 1500,
      height: 62,
      min_width: 620,
      min_height: 58,
      style: UI::HtmlDialog::STYLE_UTILITY
    )
    @activity_loader.set_file(File.join(ASSETS_ROOT, 'activity_loader.html'))
    @activity_loader.add_action_callback('ready') do |_ctx|
      pin = JSON.generate(activity_loader_pin_mode)
      contact = JSON.generate(CONTACT)
      @activity_loader.execute_script("window.AJStudio && AJStudio.bootstrap(#{pin}, #{contact});") if @activity_loader
      UI.start_timer(0.05, false) { apply_activity_loader_pin }
    end
    @activity_loader.set_on_closed { @activity_loader = nil }
    @activity_loader.show
    UI.start_timer(0.06, false) { apply_activity_loader_pin }
  end

  def toggle_activity_loader
    if @activity_loader
      begin
        if @activity_loader.visible?
          @activity_loader.close
          return
        end
      rescue StandardError
        @activity_loader = nil
      end
    end
    show_activity_loader
  end

  class ActivityModelObserver < Sketchup::ModelObserver
    def onTransactionStart(_model)
      AJStudioPro.activity_progress('Duke përpunuar veprimin…', 24)
    rescue StandardError
      nil
    end

    def onTransactionCommit(_model)
      AJStudioPro.activity_progress('Veprimi u përfundua', 100)
      AJStudioPro.schedule_activity_reset
    rescue StandardError
      nil
    end

    def onTransactionAbort(_model)
      AJStudioPro.activity_progress('Veprimi u anulua', 100, true)
      AJStudioPro.schedule_activity_reset
    rescue StandardError
      nil
    end
  end

  class ActivityEntitiesObserver < Sketchup::EntitiesObserver
    def onElementAdded(_entities, entity)
      return unless entity.is_a?(Sketchup::ComponentInstance) || entity.is_a?(Sketchup::Group)
      AJStudioPro.activity_progress('Duke vendosur komponentin në workspace…', 72)
      UI.start_timer(0.22, false) do
        AJStudioPro.activity_progress('Komponenti u vendos', 100)
        AJStudioPro.schedule_activity_reset
      end
    rescue StandardError
      nil
    end
  end

  def install_activity_observer
    model = Sketchup.active_model
    return unless model
    @activity_model_observer ||= ActivityModelObserver.new
    @activity_entities_observer ||= ActivityEntitiesObserver.new
    begin
      model.add_observer(@activity_model_observer)
      model.entities.add_observer(@activity_entities_observer)
    rescue StandardError
      nil
    end
  end

  def show_module_status
    lines = MODULE_SPECS.map do |key, title, _path, _probe|
      info = (@module_status || {})[key] || {}
      mark = info[:ok] ? 'OK' : 'GABIM'
      detail = info[:error] ? " — #{info[:error]}" : ''
      "#{mark} — #{title}#{detail}"
    end
    UI.messagebox("AJ STUDIO PRO v#{VERSION}\n\n#{lines.join("\n")}")
  end

  def show_about
    UI.messagebox(
      "AJ STUDIO PRO v#{VERSION}\n" \
      "Build: #{BUILD}\n\n" \
      "Krijuar nga Armend Jetishi\nFerizaj, Kosovë\n+38348222271\narmend.jetishi1@gmail.com\n\n" \
      "AJ Studio Pro — Launcher, ALL TOOLS toolbar dhe Dark Comfort UI.\n" \
      "Funksionet e moduleve ruhen; toolbar-at standalone të integruar janë fshehur për një pamje unike. Startup RGB loader nuk hapet më; activity footer mbetet brenda UI-ve të moduleve."
    )
  end

  def show_splash
    return if @splash_shown
    @splash_shown = true
    @splash = UI::HtmlDialog.new(
      dialog_title: 'AJ STUDIO PRO',
      preferences_key: 'AJ_STUDIO_PRO_SPLASH_FULL_V100',
      scrollable: false,
      resizable: false,
      width: 760,
      height: 350,
      style: UI::HtmlDialog::STYLE_DIALOG
    )
    @splash.set_file(File.join(ASSETS_ROOT, 'splash.html'))
    @splash.show
    UI.start_timer(3.2, false) do
      begin
        @splash.close if @splash
      rescue StandardError
        nil
      ensure
        @splash = nil
      end
    end
  rescue StandardError => e
    warn "[AJ STUDIO PRO] splash error: #{e.message}"
  end

  def install
    return if @installed
    @installed = true

    # v1.8.54 toolbar color migration: move prior installations from the old gold
    # default to the blue technical icon pack exactly once. Explicit user changes
    # made afterward in Global Settings remain respected.
    unless Sketchup.read_default('AJStudioPro', 'blue_toolbar_migration_1854', false)
      Sketchup.write_default('AJStudioPro', 'icon_style', 'blue')
      Sketchup.write_default('AJStudioPro', 'blue_toolbar_migration_1854', true)
    end

    # Ensure the shared Library Studio namespace is alive even if SketchUp has
    # cached/reused an older Cabinet module during an RBZ update. This prevents
    # NameError: uninitialized constant ArmendiEditionDizajni3D.
    begin
      require File.join(MODULES_ROOT, 'armendi_cabinet_studio_pro', 'library_studio', 'license_manager')
      require File.join(MODULES_ROOT, 'armendi_cabinet_studio_pro', 'library_studio', 'vendor_loader')
    rescue Exception => e
      warn "[AJ STUDIO PRO] Library services preload error: #{e.class}: #{e.message}"
    end

    # Ngarko motorët origjinalë; toolbar-at standalone janë të neutralizuar vetëm
    # në këtë paketë, ndërsa menutë, observers dhe funksionet mbeten aktive.
    load_original_modules

    # Vetëm një toolbar native: AJ STUDIO PRO — ALL TOOLS.
    build_unified_toolbar
    build_menu
    install_activity_observer
  end

  install unless file_loaded?(__FILE__)
  file_loaded(__FILE__)
end
