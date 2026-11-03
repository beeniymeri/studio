# frozen_string_literal: true

#=============================================================================
# Armend Component Finder extension loader
#
# This file is executed when the Armend Component Finder extension is enabled
# inside SketchUp.  It sets up the module namespace, loads all the
# sub‑modules, registers toolbar and menu commands, and provides entry points
# for the user interface.  The real work is done in classes under the
# ``core`` directory.  See the individual files for detailed documentation.
#
# Author: Armend Jetishi
#=============================================================================

require 'sketchup'
require 'fileutils'
require 'json'
require 'digest/md5'
require 'digest/sha2'

module ArmendComponentFinder
  VERSION = '3.0.0' unless const_defined?(:VERSION)

  # Versioni që updateri duhet të krahasojë është versioni i plugin-it HOST,
  # jo versioni i brendshëm i Component Finder. Kjo shmang false-positive
  # p.sh. Studio PRO 5.6.10 kundrejt Finder 3.0.0.
  def self.host_plugin_version
    if defined?(::ArmendiCabinetStudioPro) && ::ArmendiCabinetStudioPro.const_defined?(:EXTENSION_VERSION)
      ::ArmendiCabinetStudioPro::EXTENSION_VERSION.to_s
    elsif defined?(::AJCabinetProductionSystem) && ::AJCabinetProductionSystem.const_defined?(:EXTENSION_VERSION)
      ::AJCabinetProductionSystem::EXTENSION_VERSION.to_s
    else
      VERSION.to_s
    end
  rescue
    VERSION.to_s
  end
  # Directory of the extension.  ``__dir__`` refers to the folder containing
  # this loader file.  We store commonly used paths in constants for easy
  # reference throughout the extension.
  EXT_DIR         = File.expand_path(__dir__).freeze
  CORE_DIR        = File.join(EXT_DIR, 'core').freeze
  UI_DIR          = File.join(EXT_DIR, 'ui').freeze
  ICONS_DIR       = File.join(EXT_DIR, 'icons').freeze
  DATA_DIR        = File.join(EXT_DIR, 'data').freeze
  THUMB_DIR       = File.join(DATA_DIR, 'thumbnails').freeze
  MAT_THUMB_DIR   = File.join(DATA_DIR, 'mat_thumbnails').freeze
  CONFIG_FILE     = File.join(DATA_DIR, 'config.json').freeze
  FAVORITES_FILE  = File.join(DATA_DIR, 'favorites.json').freeze
  COMPONENT_CACHE_FILE = File.join(DATA_DIR, 'component_index.json').freeze
  MATERIAL_CACHE_FILE  = File.join(DATA_DIR, 'material_index.json').freeze

  # Path to usage tracking file.  This JSON file records how many times
  # each component or material has been used.  Counts are keyed by the
  # absolute file path (normalised).  See ``UsageManager`` for details.
  USAGE_FILE      = File.join(DATA_DIR, 'usage.json').freeze
  RECENTS_FILE    = File.join(DATA_DIR, 'recents.json').freeze

  # Ensure required directories exist.  Thumbnail and data folders live inside
  # the extension directory so they are packaged with the RBZ.  Users can
  # delete these folders to reset caches.
  FileUtils.mkdir_p(DATA_DIR) unless Dir.exist?(DATA_DIR)
  FileUtils.mkdir_p(THUMB_DIR) unless Dir.exist?(THUMB_DIR)
  FileUtils.mkdir_p(MAT_THUMB_DIR) unless Dir.exist?(MAT_THUMB_DIR)

  # Load helper classes.  We use ``require_relative`` so that Ruby can
  # correctly resolve the files regardless of the current working directory.
  require_relative 'core/settings_manager'
  require_relative 'core/component_manager'
  require_relative 'core/favorites_manager'
  require_relative 'core/material_manager'
  require_relative 'core/usage_manager'
  require_relative 'core/recent_manager'
  require_relative 'core/material_paint_tool'
  require_relative 'core/license_manager'
  require_relative 'core/update_manager'
  require_relative 'core/advanced_manager'
  require_relative '../../redakto_komponenten/redakto_komponenten/loader'

  # Setup and activate the extension.  This method is called as soon as
  # SketchUp loads the extension.  It installs toolbar buttons and menu
  # commands and loads any existing settings.
  def self.activate
    # Load settings from disk (or defaults).  Settings are cached in
    # ``@settings`` for reuse by the component and favourites managers.
    @settings = SettingsManager.new(CONFIG_FILE)
    # Initialize managers.  ``ComponentManager`` will perform a scan of the
    # configured library directories when it is created.
    @component_manager = ComponentManager.new(@settings, THUMB_DIR, COMPONENT_CACHE_FILE)
    notify_unified_catalog_changed!
    @favorites_manager = FavoritesManager.new(FAVORITES_FILE)
    # Material manager for handling images as textures
    @material_manager = MaterialManager.new(@settings, MAT_THUMB_DIR, MATERIAL_CACHE_FILE)
    # Usage manager records how many times each component or material has
    # been used.  This information is used to display popularity in the UI.
    @usage_manager = UsageManager.new(USAGE_FILE)
    @recent_manager = RecentManager.new(RECENTS_FILE)
    # Update manager is also reused by the signed Google Drive license channel.
    @update_manager = UpdateManager.new
    license_dir = if defined?(::ArmendiEditionDizajni3D::LicenseManager)
                    ::ArmendiEditionDizajni3D::LicenseManager.data_dir
                  else
                    File.join(DATA_DIR, 'license_shared')
                  end
    @license_manager = LicenseManager.new(license_dir, settings: @settings, update_manager: @update_manager)
    @advanced_manager = AdvancedManager.new(@settings, @component_manager, @material_manager, @favorites_manager, @usage_manager, @recent_manager, DATA_DIR)
    @admin_unlocked = false

    # Define a toolbar command.  Toolbar icons must be PNG images.  You can
    # supply different sizes for high‑dpi screens by naming files appropriately
    # (see ``icons`` folder).  If the file is not found SketchUp will show a
    # generic icon.
    cmd = UI::Command.new('Armend Component Finder') do
      self.open_main_dialog
    end
    icon_small = File.join(ICONS_DIR, 'acf_24.png')
    icon_large = File.join(ICONS_DIR, 'acf_48.png')
    # Fallback to bundled default icon if custom sizes are missing
    icon_fallback = File.join(ICONS_DIR, 'armend_cf.png')
    cmd.small_icon = (File.exist?(icon_small) ? icon_small : icon_fallback) if File.exist?(icon_small) || File.exist?(icon_fallback)
    cmd.large_icon = (File.exist?(icon_large) ? icon_large : icon_fallback) if File.exist?(icon_large) || File.exist?(icon_fallback)
    cmd.tooltip    = 'Armend Component Finder'
    cmd.status_bar_text = 'Hap dritaren kryesore të Armend Component Finder'

    # Create or restore toolbar (keep a reference so SketchUp won't drop it).
    # NOTE: UI::Toolbar does NOT expose a `count_items` method. Guard toolbar
    # population with an internal flag to avoid duplicates on reload.
    cmd_components = UI::Command.new('Components') { self.open_components_dialog }
    c_small = File.join(ICONS_DIR, 'components_pro.svg')
    c_large = File.join(ICONS_DIR, 'components_pro.svg')
    cmd_components.small_icon = c_small if File.exist?(c_small)
    cmd_components.large_icon = c_large if File.exist?(c_large)
    cmd_components.tooltip = 'Components Browser'
    cmd_components.status_bar_text = 'Shfleto komponentat me UI premium'

    cmd_materials = UI::Command.new('Materials') { self.open_materials_dialog }
    m_small = File.join(ICONS_DIR, 'materials_pro.svg')
    m_large = File.join(ICONS_DIR, 'materials_pro.svg')
    cmd_materials.small_icon = m_small if File.exist?(m_small)
    cmd_materials.large_icon = m_large if File.exist?(m_large)
    cmd_materials.tooltip = 'Materials Browser'
    cmd_materials.status_bar_text = 'Shfleto materialet dhe apliko tekstura'

    cmd_settings = UI::Command.new('Settings') { self.open_settings_dialog }
    s_small = File.join(ICONS_DIR, 'settings_pro.svg')
    s_large = File.join(ICONS_DIR, 'settings_pro.svg')
    cmd_settings.small_icon = s_small if File.exist?(s_small)
    cmd_settings.large_icon = s_large if File.exist?(s_large)
    cmd_settings.tooltip = 'Settings'
    cmd_settings.status_bar_text = 'Hap konfigurimet e plugin-it'

    cmd_update = UI::Command.new('UPDATE') { self.open_settings_dialog }
    u_small = File.join(ICONS_DIR, 'update_pro.svg')
    u_large = File.join(ICONS_DIR, 'update_pro.svg')
    cmd_update.small_icon = u_small if File.exist?(u_small)
    cmd_update.large_icon = u_large if File.exist?(u_large)
    cmd_update.tooltip = 'UPDATE Plugin'
    cmd_update.status_bar_text = 'Shkarko dhe instalo versionin e fundit të plugin-it'

    @toolbar ||= ::AJStudioPro.module_toolbar('Armend Library Studio PRO')
    unless defined?(@toolbar_initialized) && @toolbar_initialized
      @toolbar.add_item(cmd_components)
      @toolbar.add_item(cmd_materials)
      @toolbar.add_separator
      @toolbar.add_item(cmd_settings)
      @toolbar.add_item(cmd_update)
      @toolbar_initialized = true
    end
    @toolbar.restore
    begin
      @toolbar.show if @toolbar.respond_to?(:show)
    rescue
    end

    # Create menu entries under the Extensions menu.  Some users still have
    # an old “Plugins” menu, so we try both names.
    begin
      parent_menu = UI.menu('Extensions')
    rescue
      parent_menu = UI.menu('Plugins')
    end
    submenu = parent_menu.add_submenu('Armend Component Finder')
    submenu.add_item('Open') { self.open_main_dialog }
    submenu.add_item('Components') { self.open_components_dialog }
    submenu.add_item('Materials') { self.open_materials_dialog }
    submenu.add_separator
    submenu.add_item('Settings') { self.open_settings_dialog }
    submenu.add_item('UPDATE Plugin') { self.open_settings_dialog }
  end

  # Public bridge used by ARMENDI CABINET STUDIO PRO. The AJ cabinet
  # database reads from this exact Component Finder manager.
  def self.component_manager
    @component_manager
  end

  # Public material bridge used by the unified Cabinet Studio.
  def self.material_manager
    @material_manager
  end

  def self.notify_unified_catalog_changed!
    if defined?(::ArmendiCabinetStudioPro::IntegrationBridge)
      ::ArmendiCabinetStudioPro::IntegrationBridge.notify_finder_changed!
    end
    true
  rescue
    false
  end

  def self.refresh_component_index!
    @component_manager.scan_libraries if @component_manager
    notify_unified_catalog_changed!
    @component_manager ? @component_manager.components : []
  end

  # v5.6.72 — public bridge for AJ Cabinet's personal component folders.
  def self.register_component_library(path)
    return false unless @settings
    full = File.expand_path(path.to_s)
    return false if full.empty?
    roots = Array(@settings.libraries).map { |x| File.expand_path(x.to_s) rescue x.to_s }.reject(&:empty?)
    roots << full unless roots.any? { |x| x.to_s.casecmp(full).zero? }
    @settings.update({'libraries'=>roots})
    @settings.save
    refresh_component_index!
    true
  rescue => e
    puts("Armend Component Finder register library warning: #{e.message}")
    false
  end

  # Entry point for opening the main component browser.  It builds an
  # HtmlDialog, registers callback handlers for communication with the
  # JavaScript front‑end, and passes the initial dataset to the dialog.  The
  # dialog object is stored in an instance variable so that it can be reused
  # when the user opens it again without creating a second instance.

  def self.open_main_dialog
    open_dashboard_dialog
  end

  def self.open_dashboard_dialog
    if @dashboard_dialog
      begin
        @dashboard_dialog.bring_to_front
        send_dashboard_state
        return
      rescue
        @dashboard_dialog = nil
      end
    end

    @dashboard_dialog = UI::HtmlDialog.new(
      dialog_title: 'ARMENDI LIBRARY STUDIO PRO - HOME',
      preferences_key: 'ArmendiLibraryStudioDashboard',
      scrollable: true,
      resizable: true,
      width: 1180,
      height: 760,
      min_width: 900,
      min_height: 620,
      style: UI::HtmlDialog::STYLE_DIALOG
    )
    @dashboard_dialog.set_file(File.join(UI_DIR, 'dashboard.html'))
    @dashboard_dialog.set_on_closed { @dashboard_dialog = nil }

    @dashboard_dialog.add_action_callback('ready') { |_ctx| send_dashboard_state }
    @dashboard_dialog.add_action_callback('open_module') do |_ctx, name|
      case name.to_s
      when 'components'
        open_components_dialog
      when 'materials'
        open_materials_dialog
      when 'settings'
        open_settings_dialog
      when 'room_builder'
        if defined?(::ArmendiEditionDizajni3D::VendorLoader)
          ::ArmendiEditionDizajni3D::VendorLoader.load_room_builder
        end
        ::AJE::RoomBuilderProV3.ui_create_room if defined?(::AJE) && defined?(::AJE::RoomBuilderProV3)
      when 'offer_pro'
        if defined?(::ArmendiEditionDizajni3D::VendorLoader)
          ::ArmendiEditionDizajni3D::VendorLoader.load_offer_pro
        end
        ::ArmendiEditionDizajni3D::OfferPro.open_dialog if defined?(::ArmendiEditionDizajni3D::OfferPro)
      end
    end
    @dashboard_dialog.add_action_callback('quick_filter') do |_ctx, filter|
      @pending_quick_filter = filter.to_s
      open_components_dialog
      apply_pending_quick_filter
    end
    @dashboard_dialog.add_action_callback('refresh_indexes') do |_ctx|
      begin
        refresh_component_index!
        @material_manager.scan_libraries
        @advanced_manager.component_manager = @component_manager
        @advanced_manager.material_manager = @material_manager
        send_dashboard_state('Index u rifreskua me sukses.')
      rescue => e
        send_dashboard_state("Gabim ne index: #{e.message}")
      end
    end
    @dashboard_dialog.add_action_callback('detect_duplicates') do |_ctx|
      result = @advanced_manager.detect_duplicates
      @dashboard_dialog.execute_script("Studio.onDuplicates(#{JSON.generate(result)});") if @dashboard_dialog
    end
    @dashboard_dialog.add_action_callback('health_check') do |_ctx|
      result = @advanced_manager.health_check
      @dashboard_dialog.execute_script("Studio.onHealth(#{JSON.generate(result)});") if @dashboard_dialog
    end
    @dashboard_dialog.add_action_callback('preview3d') do |_ctx, path|
      result = @advanced_manager.preview_component_3d(path.to_s)
      type = result[:ok] ? 'ok' : 'error'
      @dashboard_dialog.execute_script("Studio.notify(#{JSON.generate(result[:message].to_s)}, #{JSON.generate(type)});") if @dashboard_dialog
    end
    @dashboard_dialog.add_action_callback('cancel_preview3d') do |_ctx|
      result = @advanced_manager.cancel_preview
      @dashboard_dialog.execute_script("Studio.notify(#{JSON.generate(result[:ok] ? 'Preview 3D u mbyll.' : result[:message].to_s)}, #{JSON.generate(result[:ok] ? 'ok' : 'error')});") if @dashboard_dialog
    end
    @dashboard_dialog.show
  end

  def self.send_dashboard_state(message = nil)
    return unless @dashboard_dialog
    state = @advanced_manager.dashboard_state
    state[:message] = message if message
    @dashboard_dialog.execute_script("Studio.setState(#{JSON.generate(state)});")
  rescue
  end

  def self.apply_pending_quick_filter
    return if @pending_quick_filter.to_s.empty?
    dlg = @dialogs && @dialogs[:components]
    return unless dlg
    filter = @pending_quick_filter
    @pending_quick_filter = nil
    UI.start_timer(0.25, false) do
      begin
        if filter.to_s.start_with?('collection:')
          collection = filter.to_s.sub(/\Acollection:/, '')
          dlg.execute_script("SketchUp.setSmartCollection(#{JSON.generate(collection)});")
        else
          dlg.execute_script("SketchUp.setQuickFilter(#{JSON.generate(filter)});")
        end
      rescue
      end
    end
  end

  def self.open_components_dialog
    open_mode_dialog('components')
  end

  def self.open_materials_dialog(context = nil)
    open_mode_dialog('materials', context)
  end

  def self.open_mode_dialog(mode, context = nil)
    mode = (mode.to_s == 'materials') ? 'materials' : 'components'
    @aj_material_contexts ||= {}
    @dialogs ||= {}
    dialog_key = mode.to_sym

    if @dialogs[dialog_key]
      begin
        dlg_existing = @dialogs[dialog_key]
        @aj_material_contexts[dlg_existing.object_id] = context if mode == 'materials'
        dlg_existing.bring_to_front
        begin
          if mode == 'materials' && context.is_a?(Hash)
            role_names={'body'=>'Korpusi','front'=>'Dera / fronti','back'=>'Shpina','plinth'=>'Coklla','filler'=>'Paneli anësor','gola'=>'GOLA'}
            label=role_names[context['role'].to_s] || 'Korpusi'
            dlg_existing.execute_script("document.title='AJ Material Editor — #{label}';")
          end
        rescue
        end
        return
      rescue
        @dialogs.delete(dialog_key)
      end
    end

    title = (mode == 'materials') ? 'Armend Material Finder' : 'Armend Component Finder'
    pref_key = (mode == 'materials') ? 'ArmendMaterialFinderMain' : 'ArmendComponentFinderMain'

    dialog = UI::HtmlDialog.new(
      dialog_title:    title,
      preferences_key: pref_key,
      scrollable:      true,
      resizable:       true,
      width:           1120,
      height:          760,
      style:           UI::HtmlDialog::STYLE_DIALOG
    )
    dialog.set_file(File.join(UI_DIR, 'dialog.html'))
    @dialogs[dialog_key] = dialog
    @aj_material_contexts[dialog.object_id] = context if mode == 'materials'

    dialog.set_on_closed do
      @dialogs.delete(dialog_key) if @dialogs
      @aj_material_contexts.delete(dialog.object_id) if defined?(@aj_material_contexts) && @aj_material_contexts
    end

    dialog.add_action_callback('ready') do |_action_context|
      favs   = @favorites_manager.list
      counts = @usage_manager.counts
      prefs = {
        theme: (@settings.to_h['ui_theme'] || 'midnight'),
        lang: (@settings.to_h['ui_lang'] || 'sq'),
        mode: mode
      }
      begin
        dialog.execute_script("SketchUp.setUsageCounts(#{JSON.generate(counts)});")
        dialog.execute_script("SketchUp.setRecentList(#{JSON.generate(@recent_manager.items)});")
        dialog.execute_script("SketchUp.setUiPrefs(#{JSON.generate(prefs)});")
        dialog.execute_script("SketchUp.configureStandaloneMode('#{mode}');")
        apply_pending_quick_filter if mode == 'components'
        if mode == 'materials'
          # Material Finder është dritare e dedikuar: kur hapet, sigurohu që
          # folderët e ruajtur lexohen realisht edhe kur auto_scan është OFF.
          begin
            @material_manager.scan_libraries if @material_manager.materials.empty? && @material_manager.library_paths.any?
          rescue
          end
          send_material_data(dialog: dialog, reset: true)
          begin
            roots = @material_manager.library_paths.map { |x| {'path'=>x.to_s,'name'=>File.basename(x.to_s),'exists'=>File.directory?(x.to_s)} }
            dialog.execute_script("SketchUp.setMaterialLibraryRoots(#{JSON.generate(roots)});")
          rescue
          end
        else
          send_component_data(dialog: dialog, reset: true)
          begin
            roots = Array(@settings.libraries).map do |x|
              count = File.directory?(x.to_s) ? Dir.glob(File.join(x.to_s, '**', '*.skp')).length : 0
              {'path'=>x.to_s,'name'=>File.basename(x.to_s),'exists'=>File.directory?(x.to_s),'count'=>count}
            end
            dialog.execute_script("SketchUp.setComponentLibraryRoots(#{JSON.generate(roots)});")
          rescue
          end
        end
      rescue
      end
    end

    dialog.add_action_callback('load_components') do |_context|
      refresh_component_index!
      send_component_data(dialog: dialog, reset: true)
    end

    dialog.add_action_callback('load_materials') do |_context|
      @material_manager.scan_libraries
      send_material_data(dialog: dialog, reset: true)
    end


    # v5.2.0 — Folderët e komponentave menaxhohen direkt nga Component Finder.
    # Korpuset AJ të integruara mbeten gjithmonë; këto roots shtojnë vetëm .SKP të përdoruesit.
    dialog.add_action_callback('add_component_folder') do |_context|
      begin
        selected = UI.select_directory(title: 'Zgjidh folderin me komponenta SketchUp (.SKP)', select_multiple: false)
        if selected && !selected.to_s.empty?
          roots = Array(@settings.libraries).map(&:to_s).reject(&:empty?)
          roots << File.expand_path(selected.to_s)
          roots = roots.map { |x| File.expand_path(x.to_s) }.uniq
          @settings.update({'libraries'=>roots})
          @settings.save
          refresh_component_index!
          send_component_data(dialog: dialog, reset: true)
          payload = roots.map do |x|
            count = File.directory?(x) ? Dir.glob(File.join(x, '**', '*.skp')).length : 0
            {'path'=>x,'name'=>File.basename(x),'exists'=>File.directory?(x),'count'=>count}
          end
          dialog.execute_script("SketchUp.setComponentLibraryRoots(#{JSON.generate(payload)});")
          dialog.execute_script("SketchUp.componentFolderMessage(#{JSON.generate("Folderi u shtua. U gjetën #{payload.last ? payload.last['count'] : 0} komponenta .SKP; korpuset AJ mbetën aktive.")});")
        end
      rescue => e
        dialog.execute_script("SketchUp.componentFolderMessage(#{JSON.generate('Gabim: ' + e.message)});") rescue nil
      end
    end

    dialog.add_action_callback('remove_component_folder') do |_context, path|
      begin
        target = File.expand_path(path.to_s)
        roots = Array(@settings.libraries).map { |x| File.expand_path(x.to_s) rescue x.to_s }
        roots.reject! { |x| x.to_s.casecmp(target.to_s).zero? }
        @settings.update({'libraries'=>roots})
        @settings.save
        refresh_component_index!
        send_component_data(dialog: dialog, reset: true)
        payload = roots.map do |x|
          count = File.directory?(x) ? Dir.glob(File.join(x, '**', '*.skp')).length : 0
          {'path'=>x,'name'=>File.basename(x),'exists'=>File.directory?(x),'count'=>count}
        end
        dialog.execute_script("SketchUp.setComponentLibraryRoots(#{JSON.generate(payload)});")
        dialog.execute_script("SketchUp.componentFolderMessage(#{JSON.generate('Folderi u hoq nga Component Finder. Korpuset AJ nuk u prekën.')});")
      rescue => e
        dialog.execute_script("SketchUp.componentFolderMessage(#{JSON.generate('Gabim: ' + e.message)});") rescue nil
      end
    end

    dialog.add_action_callback('rescan_component_folders') do |_context|
      begin
        refresh_component_index!
        send_component_data(dialog: dialog, reset: true)
        payload = Array(@settings.libraries).map do |x|
          count = File.directory?(x.to_s) ? Dir.glob(File.join(x.to_s, '**', '*.skp')).length : 0
          {'path'=>x.to_s,'name'=>File.basename(x.to_s),'exists'=>File.directory?(x.to_s),'count'=>count}
        end
        dialog.execute_script("SketchUp.setComponentLibraryRoots(#{JSON.generate(payload)});")
        dialog.execute_script("SketchUp.componentFolderMessage(#{JSON.generate("Komponentat u skanuan përsëri. Folderë: #{payload.length}.")});")
      rescue => e
        dialog.execute_script("SketchUp.componentFolderMessage(#{JSON.generate('Gabim: ' + e.message)});") rescue nil
      end
    end

    # v4.9.0 — Folderët e materialeve menaxhohen direkt nga Material Finder.
    # Janë të ndarë nga folderët e komponentave dhe ruhen në settings.
    dialog.add_action_callback('add_material_folder') do |_context|
      begin
        selected = UI.select_directory(title: 'Zgjidh folderin me materiale / ngjyra', select_multiple: false)
        if selected && !selected.to_s.empty?
          # Pasi përdoruesi përdor këtë buton, kalojmë në listë të dedikuar
          # materialesh dhe nuk skanojmë më folderët e komponentave për JPG/PNG.
          roots = Array(@settings.to_h['material_libraries']).map(&:to_s).reject(&:empty?)
          roots << File.expand_path(selected.to_s)
          roots = roots.map { |x| File.expand_path(x.to_s) }.uniq
          @settings.update({'material_libraries'=>roots})
          @settings.save
          @material_manager.scan_libraries
          send_material_data(dialog: dialog, reset: true)
          payload = roots.map { |x| {'path'=>x,'name'=>File.basename(x),'exists'=>File.directory?(x)} }
          dialog.execute_script("SketchUp.setMaterialLibraryRoots(#{JSON.generate(payload)});")
          dialog.execute_script("SketchUp.materialFolderMessage(#{JSON.generate('Folderi u shtua dhe materialet u rifreskuan.')});")
        end
      rescue => e
        dialog.execute_script("SketchUp.materialFolderMessage(#{JSON.generate('Gabim: ' + e.message)});") rescue nil
      end
    end

    dialog.add_action_callback('remove_material_folder') do |_context, path|
      begin
        target = File.expand_path(path.to_s)
        roots = Array(@settings.to_h['material_libraries']).map { |x| File.expand_path(x.to_s) rescue x.to_s }
        roots.reject! { |x| x.to_s.casecmp(target.to_s).zero? }
        @settings.update({'material_libraries'=>roots})
        @settings.save
        @material_manager.scan_libraries
        send_material_data(dialog: dialog, reset: true)
        payload = @material_manager.library_paths.map { |x| {'path'=>x.to_s,'name'=>File.basename(x.to_s),'exists'=>File.directory?(x.to_s)} }
        dialog.execute_script("SketchUp.setMaterialLibraryRoots(#{JSON.generate(payload)});")
        dialog.execute_script("SketchUp.materialFolderMessage(#{JSON.generate('Folderi u hoq nga Material Finder.')});")
      rescue => e
        dialog.execute_script("SketchUp.materialFolderMessage(#{JSON.generate('Gabim: ' + e.message)});") rescue nil
      end
    end

    dialog.add_action_callback('rescan_material_folders') do |_context|
      begin
        @material_manager.scan_libraries
        send_material_data(dialog: dialog, reset: true)
        payload = @material_manager.library_paths.map { |x| {'path'=>x.to_s,'name'=>File.basename(x.to_s),'exists'=>File.directory?(x.to_s)} }
        dialog.execute_script("SketchUp.setMaterialLibraryRoots(#{JSON.generate(payload)});")
        dialog.execute_script("SketchUp.materialFolderMessage(#{JSON.generate('Materialet u skanuan përsëri.')});")
      rescue => e
        dialog.execute_script("SketchUp.materialFolderMessage(#{JSON.generate('Gabim: ' + e.message)});") rescue nil
      end
    end

    dialog.add_action_callback('open_material_folders_in_settings') do |_context|
      open_settings_dialog
    end

    dialog.add_action_callback('save_ui_prefs') do |_context, theme, lang, current_mode|
      begin
        @settings.update({ 'ui_theme' => theme, 'ui_lang' => lang, 'start_mode' => current_mode })
        @settings.save
      rescue
      end
    end

    dialog.add_action_callback('load_component') do |_context, path|
      begin
        @component_manager.place_component(path)
        @usage_manager.increment(path)
        @recent_manager.touch(path)
        count = @usage_manager.count(path)
        safe_path = path.to_s.gsub('\\', '\\\\')
        dialog.execute_script("SketchUp.updateUsage('#{safe_path}', #{count});")
        dialog.execute_script("SketchUp.setRecentList(#{JSON.generate(@recent_manager.items)});")
      rescue => e
        UI.messagebox("Nuk u mund të ngarkohet komponenti:\n#{e.message}")
      end
    end

    dialog.add_action_callback('apply_material') do |_context, path, scope, orientation, stretch, scale, mode|
      begin
        orientation = (orientation || 'horizontal').to_s
        stretch_bool = (stretch == true || stretch.to_s.downcase == 'true' || stretch.to_s == '1')
        scale_val = scale.to_f
        scale_val = 1.0 if scale_val <= 0.0
        mode = (mode || 'stretch').to_s
        aj_ctx = (@aj_material_contexts && @aj_material_contexts[dialog.object_id]) rescue nil
        if aj_ctx.is_a?(Hash) && aj_ctx['source'].to_s == 'wardrobe_pro' && defined?(::ArmendiCabinetStudioPro::WardrobeDesignerPro) && ::ArmendiCabinetStudioPro::WardrobeDesignerPro.respond_to?(:apply_external_material_path)
          ::ArmendiCabinetStudioPro::WardrobeDesignerPro.apply_external_material_path({
            'pid'=>aj_ctx['pid'], 'key'=>aj_ctx['key'], 'path'=>path.to_s,
            'orientation'=>orientation, 'scale'=>scale_val, 'mode'=>mode
          })
        elsif aj_ctx.is_a?(Hash) && aj_ctx['source'].to_s == 'aj_cabinet' && defined?(::AJCabinetProductionSystem) && ::AJCabinetProductionSystem.respond_to?(:apply_external_material_path)
          ::AJCabinetProductionSystem.apply_external_material_path({
            'pid'=>aj_ctx['pid'], 'role'=>aj_ctx['role'], 'path'=>path.to_s,
            'orientation'=>orientation, 'scale'=>scale_val, 'mode'=>mode
          })
        else
          @material_manager.apply_material(path, scope, orientation: orientation, stretch: stretch_bool, scale: scale_val, mode: mode)
        end
        @usage_manager.increment(path)
        @recent_manager.touch(path)
        count = @usage_manager.count(path)
        safe_path = path.to_s.gsub('\\', '\\\\')
        dialog.execute_script("SketchUp.updateUsage('#{safe_path}', #{count});")
        dialog.execute_script("SketchUp.setRecentList(#{JSON.generate(@recent_manager.items)});")
      rescue => e
        UI.messagebox("Nuk u mund të aplikojmë materialin:\n#{e.message}")
      end
    end

    dialog.add_action_callback('paint_material') do |_context, path|
      begin
        tool = MaterialPaintTool.new(@material_manager, path)
        Sketchup.active_model.tools.push_tool(tool)
      rescue => e
        UI.messagebox("Nuk u mund të nisë mjeti paint:\n#{e.message}")
      end
    end

    dialog.add_action_callback('activate_license') do |_context, code|
      begin
        result = @license_manager.activate_license(code.to_s)
        dialog.execute_script("SketchUp.licenseActivationResult(#{JSON.generate(result)})")
        status = @license_manager.check_license
        dialog.execute_script("SketchUp.setLicenseStatus(#{JSON.generate(status)})")
      rescue => e
        msg = { valid: false, error: e.message }
        dialog.execute_script("SketchUp.licenseActivationResult(#{JSON.generate(msg)})")
      end
    end

    dialog.add_action_callback('get_license_status') do |_context|
      begin
        status = @license_manager.check_license
        dialog.execute_script("SketchUp.setLicenseStatus(#{JSON.generate(status)})")
      rescue
      end
    end

    dialog.add_action_callback('refresh_license_status') do |_context|
      begin
        status = @license_manager.check_license(refresh_remote: true)
        dialog.execute_script("SketchUp.setLicenseStatus(#{JSON.generate(status)})")
      rescue => e
        status = { valid: false, pc_id: @license_manager.pc_id, error: e.message }
        dialog.execute_script("SketchUp.setLicenseStatus(#{JSON.generate(status)})")
      end
    end

    dialog.add_action_callback('toggle_favorite') do |_context, path|
      state = @favorites_manager.toggle(path)
      safe_path = path.to_s.gsub('\\', '\\\\')
      dialog.execute_script("SketchUp.updateFavoriteState('#{safe_path}', #{state});")
    end

    dialog.add_action_callback('preview_component_3d') do |_context, path|
      result = if defined?(::ArmendiCabinetStudioPro::IntegrationBridge) && ::ArmendiCabinetStudioPro::IntegrationBridge.virtual_component_path?(path)
                 ::ArmendiCabinetStudioPro::IntegrationBridge.preview_virtual_component(path)
               else
                 @advanced_manager.preview_component_3d(path.to_s)
               end
      dialog.execute_script("SketchUp.selectionActionResult(#{JSON.generate({ note: result[:message].to_s })});")
    end

    # Lazy real thumbnails for AJ Cabinet virtual components. Only components
    # that actually enter the viewport request a preview, so 7,000+ library
    # items do not block SketchUp startup. The thumbnail is generated from the
    # same parametric JSON geometry used by AJ Cabinet itself.
    dialog.add_action_callback('request_component_thumbnail') do |_context, path|
      begin
        thumbnail = ''
        if defined?(::ArmendiCabinetStudioPro::IntegrationBridge) &&
           ::ArmendiCabinetStudioPro::IntegrationBridge.virtual_component_path?(path)
          thumbnail = ::ArmendiCabinetStudioPro::IntegrationBridge.virtual_thumbnail(path.to_s)
        else
          normalized = path.to_s.tr('\\', '/').gsub(%r{/+}, '/')
          info = @component_manager.components.find do |item|
            item.path.to_s.tr('\\', '/').gsub(%r{/+}, '/') == normalized
          end
          thumbnail = info.thumbnail_data.to_s if info
        end
        payload = { path: path.to_s, thumbnail: thumbnail.to_s }
        dialog.execute_script("SketchUp.componentThumbnailReady(#{JSON.generate(payload)});")
      rescue => e
        payload = { path: path.to_s, thumbnail: '', error: e.message.to_s }
        dialog.execute_script("SketchUp.componentThumbnailReady(#{JSON.generate(payload)});") rescue nil
      end
    end

    dialog.add_action_callback('cancel_component_preview_3d') do |_context|
      virtual_removed = if defined?(::ArmendiCabinetStudioPro::IntegrationBridge)
                          ::ArmendiCabinetStudioPro::IntegrationBridge.cancel_virtual_preview
                        else
                          0
                        end
      result = @advanced_manager.cancel_preview
      note = (result[:ok] || virtual_removed.to_i > 0) ? 'Preview 3D u mbyll.' : result[:message].to_s
      dialog.execute_script("SketchUp.selectionActionResult(#{JSON.generate({ note: note })});")
    end

    dialog.add_action_callback('save_material_metadata') do |_context, path, payload|
      begin
        attrs = JSON.parse(payload.to_s) rescue {}
        result = @material_manager.save_metadata(path.to_s, attrs)
        send_material_data(dialog: dialog, reset: true)
        dialog.execute_script("SketchUp.materialMetadataSaved(#{JSON.generate(result)});")
      rescue => e
        dialog.execute_script("SketchUp.materialMetadataSaved(#{JSON.generate({ 'ok' => false, 'message' => e.message })});")
      end
    end

    dialog.add_action_callback('read_selected_component_dims') do |_context|
      begin
        ent = if defined?(ArmendJetishi::RedaktoKomponenten)
                ArmendJetishi::RedaktoKomponenten.pick_target
              else
                sel = Sketchup.active_model.selection
                sel.empty? ? nil : sel.first
              end
        data = nil
        if ent && defined?(ArmendJetishi::RedaktoKomponenten)
          rk = ArmendJetishi::RedaktoKomponenten.read_dims_cm(ent)
          if rk
            data = {
              width: rk[:y_cm].to_f.round(1),
              depth: rk[:x_cm].to_f.round(1),
              height: rk[:z_cm].to_f.round(1),
              name: (ent.respond_to?(:name) && !ent.name.to_s.empty? ? ent.name.to_s : (ent.respond_to?(:definition) ? ent.definition.name.to_s : '')),
              note: rk[:note].to_s
            }
          end
        end
        if data.nil? && ent && (ent.is_a?(Sketchup::ComponentInstance) || ent.is_a?(Sketchup::Group))
          bb = ent.bounds
          cm = 2.54
          data = {
            width: ((bb.max.y - bb.min.y).abs * cm).round(1),
            depth: ((bb.max.x - bb.min.x).abs * cm).round(1),
            height: ((bb.max.z - bb.min.z).abs * cm).round(1),
            name: (ent.respond_to?(:name) && !ent.name.to_s.empty? ? ent.name.to_s : (ent.respond_to?(:definition) ? ent.definition.name.to_s : '')),
            note: ''
          }
        end
        data ||= { width: '', depth: '', height: '', name: '', note: 'Selekto një komponent ose grup.' }
        dialog.execute_script("SketchUp.fillComponentDims(#{JSON.generate(data)});")
      rescue => e
        dialog.execute_script("SketchUp.fillComponentDims(#{JSON.generate({ width: '', depth: '', height: '', name: '', note: e.message })});")
      end
    end

    dialog.add_action_callback('apply_component_dims_to_selected') do |_context, width, depth, height|
      begin
        ent = if defined?(ArmendJetishi::RedaktoKomponenten)
                ArmendJetishi::RedaktoKomponenten.pick_target
              else
                sel = Sketchup.active_model.selection
                sel.empty? ? nil : sel.first
              end
        result = nil
        if ent && defined?(ArmendJetishi::RedaktoKomponenten)
          result = ArmendJetishi::RedaktoKomponenten.apply_dims(ent, depth, width, height, nil, nil, true)
        elsif ent && (ent.is_a?(Sketchup::ComponentInstance) || ent.is_a?(Sketchup::Group))
          model = Sketchup.active_model
          bb = ent.bounds
          cm = 2.54
          cur_w = (bb.max.y - bb.min.y).abs * cm
          cur_d = (bb.max.x - bb.min.x).abs * cm
          cur_h = (bb.max.z - bb.min.z).abs * cm
          tx = width.to_f; ty = depth.to_f; tz = height.to_f
          if tx > 0 && ty > 0 && tz > 0 && cur_w > 0 && cur_d > 0 && cur_h > 0
            sx = tx / cur_w
            sy = ty / cur_d
            sz = tz / cur_h
            model.start_operation('Apply Component Dimensions', true)
            center = bb.center
            base_origin = Geom::Point3d.new(center.x, center.y, bb.min.z)
            sc_xy = Geom::Transformation.scaling(center, 1.0, sx, 1.0)
            sc_x  = Geom::Transformation.scaling(center, sy, 1.0, 1.0)
            sc_z  = Geom::Transformation.scaling(base_origin, 1.0, 1.0, sz)
            ent.transformation = sc_z * sc_x * sc_xy * ent.transformation
            model.commit_operation
            result = { note: 'Dimensionet u aplikuan.' }
          else
            result = { note: 'Vlera jo valide.' }
          end
        else
          result = { note: 'Selekto një komponent ose grup.' }
        end
        dialog.execute_script("SketchUp.componentDimsApplied(#{JSON.generate(result)});")
      rescue => e
        dialog.execute_script("SketchUp.componentDimsApplied(#{JSON.generate({ note: e.message })});")
      end
    end

    dialog.add_action_callback('insert_scaled_component') do |_context, path, width, depth, height|
      begin
        @component_manager.insert_scaled_component(path, width, depth, height)
        @usage_manager.increment(path)
        @recent_manager.touch(path)
        count = @usage_manager.count(path)
        safe_path = path.to_s.gsub('\\', '\\\\')
        dialog.execute_script("SketchUp.updateUsage('#{safe_path}', #{count});")
        dialog.execute_script("SketchUp.setRecentList(#{JSON.generate(@recent_manager.items)});")
      rescue => e
        UI.messagebox("Insert me dimensione dështoi:\n#{e.message}")
      end
    end

    dialog.add_action_callback('open_aj_cabinet_editor') do |_context|
      begin
        model = Sketchup.active_model
        ent = model.selection.to_a.find { |e| e.is_a?(Sketchup::ComponentInstance) }
        unless ent
          dialog.execute_script("SketchUp.selectionActionResult(#{JSON.generate({ note: 'Selekto një komponent në SketchUp.' })});")
          next
        end
        if defined?(::ArmendiCabinetStudioPro::IntegrationBridge)
          ::ArmendiCabinetStudioPro::IntegrationBridge.adopt_library_instance(ent)
        end
        if defined?(::AJCabinetProductionSystem)
          ::AJCabinetProductionSystem.show_dialog('builder')
          UI.start_timer(0.15, false) { ::AJCabinetProductionSystem.sync_selection_to_ui if ::AJCabinetProductionSystem.respond_to?(:sync_selection_to_ui) }
          dialog.execute_script("SketchUp.selectionActionResult(#{JSON.generate({ note: 'AJ Cabinet Editor u hap për komponentën e selektuar.' })});")
        else
          raise 'AJ Cabinet Editor nuk u gjet.'
        end
      rescue => e
        dialog.execute_script("SketchUp.selectionActionResult(#{JSON.generate({ note: e.message })});")
      end
    end

    dialog.add_action_callback('open_smart_component_editor') do |_context|
      begin
        model = Sketchup.active_model
        ent = model.selection.to_a.find { |e| e.is_a?(Sketchup::ComponentInstance) || e.is_a?(Sketchup::Group) }
        unless ent
          dialog.execute_script("SketchUp.selectionActionResult(#{JSON.generate({ note: 'Selekto një komponent ose grup në SketchUp.' })});")
          next
        end
        if defined?(::ArmendJetishi::RedaktoKomponenten)
          ::ArmendJetishi::RedaktoKomponenten.open_dialog(ent)
          dialog.execute_script("SketchUp.selectionActionResult(#{JSON.generate({ note: 'Smart Editor 3D u hap për komponentën e selektuar.' })});")
        else
          raise 'Smart Component Editor 3D nuk u gjet.'
        end
      rescue => e
        dialog.execute_script("SketchUp.selectionActionResult(#{JSON.generate({ note: e.message })});")
      end
    end

    dialog.add_action_callback('replace_selected_component') do |_context, path|
      begin
        model = Sketchup.active_model
        selected = model.selection.to_a.select { |e| e.is_a?(Sketchup::ComponentInstance) }
        if selected.empty?
          dialog.execute_script("SketchUp.selectionActionResult(#{JSON.generate({ note: 'Selekto së paku një komponent për Replace.' })});")
          next
        end
        if defined?(::ArmendiCabinetStudioPro::IntegrationBridge) && ::ArmendiCabinetStudioPro::IntegrationBridge.virtual_component_path?(path)
          count = ::ArmendiCabinetStudioPro::IntegrationBridge.replace_selected_with_virtual(path, selected)
          @usage_manager.increment(path)
          @recent_manager.touch(path)
          dialog.execute_script("SketchUp.selectionActionResult(#{JSON.generate({ note: "U zëvendësuan #{count} komponentë me AJ Cabinet." })});")
          next
        end
        comp_def = model.definitions.load(path)
        @component_manager.tag_definition(comp_def, path) if @component_manager.respond_to?(:tag_definition)
        model.start_operation('Replace Selected Component', true)
        selected.each { |inst| inst.definition = comp_def }
        model.commit_operation
        @usage_manager.increment(path)
        @recent_manager.touch(path)
        dialog.execute_script("SketchUp.selectionActionResult(#{JSON.generate({ note: "U zëvendësuan #{selected.length} komponentë." })});")
        dialog.execute_script("SketchUp.setRecentList(#{JSON.generate(@recent_manager.items)});")
      rescue => e
        begin model.abort_operation rescue nil end
        dialog.execute_script("SketchUp.selectionActionResult(#{JSON.generate({ note: e.message })});")
      end
    end

    dialog.add_action_callback('selection_action') do |_context, action, value|
      begin
        model = Sketchup.active_model
        ent = model.selection.first
        unless ent && (ent.is_a?(Sketchup::ComponentInstance) || ent.is_a?(Sketchup::Group))
          dialog.execute_script("SketchUp.selectionActionResult(#{JSON.generate({ note: 'Selekto një komponent ose grup.' })});")
          next
        end

        action = action.to_s
        model.start_operation("Armendi #{action}", true)
        note = ''
        case action
        when 'make_unique'
          ent.make_unique
          note = 'Komponenta u bë Unique.'
        when 'duplicate'
          offset = 100.mm
          if ent.is_a?(Sketchup::Group)
            copy = ent.copy
            copy.transform!(Geom::Transformation.translation([offset, 0, 0]))
          else
            copy = model.active_entities.add_instance(ent.definition, Geom::Transformation.translation([offset, 0, 0]) * ent.transformation)
            copy.name = ent.name if copy.respond_to?(:name=)
          end
          model.selection.clear
          model.selection.add(copy)
          note = 'U krijua kopja +100 mm.'
        when 'rotate_z_90'
          center = ent.bounds.center
          ent.transform!(Geom::Transformation.rotation(center, Z_AXIS, 90.degrees))
          note = 'U rrotullua 90° në boshtin Z.'
        when 'floor_z0'
          dz = -ent.bounds.min.z
          ent.transform!(Geom::Transformation.translation([0, 0, dz]))
          note = 'Komponenta u vendos në Z = 0.'
        when 'rename'
          name = value.to_s.strip
          if name.empty?
            note = 'Emri nuk mund të jetë bosh.'
          else
            ent.name = name if ent.respond_to?(:name=)
            if ent.is_a?(Sketchup::ComponentInstance) && ent.definition && ent.definition.respond_to?(:name=)
              ent.definition.name = name
            end
            note = "Emri u ndryshua në: #{name}"
          end
        else
          note = 'Veprim i panjohur.'
        end
        model.commit_operation
        dialog.execute_script("SketchUp.selectionActionResult(#{JSON.generate({ note: note })});")
      rescue => e
        begin model.abort_operation rescue nil end
        dialog.execute_script("SketchUp.selectionActionResult(#{JSON.generate({ note: e.message })});")
      end
    end

    dialog.add_action_callback('save_selected_component') do |_context|
      begin
        model = Sketchup.active_model
        ent = model.selection.first
        unless ent && (ent.is_a?(Sketchup::ComponentInstance) || ent.is_a?(Sketchup::Group))
          dialog.execute_script("SketchUp.selectionActionResult(#{JSON.generate({ note: 'Selekto një komponent ose grup për ruajtje.' })});")
          next
        end
        definition = ent.definition
        default_name = (ent.respond_to?(:name) && !ent.name.to_s.strip.empty?) ? ent.name.to_s : definition.name.to_s
        default_name = 'Armendi_Component' if default_name.strip.empty?
        file_name = default_name.gsub(/[\\\/:*?\"<>|]/, '_') + '.skp'
        base_dir = @settings.libraries.find { |p| File.directory?(p.to_s) } || Dir.home
        destination = UI.savepanel('Ruaj komponentën në bibliotekë', base_dir, file_name)
        if destination && !destination.empty?
          destination += '.skp' unless File.extname(destination).downcase == '.skp'
          ok = definition.save_as(destination)
          if ok
            refresh_component_index!
            send_component_data(dialog: dialog, reset: true)
            dialog.execute_script("SketchUp.selectionActionResult(#{JSON.generate({ note: 'Komponenta u ruajt në bibliotekë.' })});")
          else
            dialog.execute_script("SketchUp.selectionActionResult(#{JSON.generate({ note: 'SketchUp nuk e ruajti komponentën.' })});")
          end
        end
      rescue => e
        dialog.execute_script("SketchUp.selectionActionResult(#{JSON.generate({ note: e.message })});")
      end
    end

    dialog.add_action_callback('refresh') do |_context, current_mode|
      current_mode = current_mode.to_s
      if current_mode == 'materials'
        @material_manager.scan_libraries
        send_material_data(dialog: dialog, reset: true)
      else
        refresh_component_index!
        send_component_data(dialog: dialog, reset: true)
      end
    end

    dialog.show
  end

  def self.send_ui_prefs
    prefs = {
      theme: (@settings.to_h['ui_theme'] || 'midnight'),
      lang: (@settings.to_h['ui_lang'] || 'sq'),
      mode: (@settings.to_h['start_mode'] || 'components')
    }
    if defined?(@dialogs) && @dialogs
      @dialogs.each_value do |dlg|
        begin
          dlg.execute_script("SketchUp.setUiPrefs(#{JSON.generate(prefs)});")
        rescue
        end
      end
    elsif defined?(@dialog) && @dialog
      @dialog.execute_script("SketchUp.setUiPrefs(#{JSON.generate(prefs)});")
    end
  rescue
  end

  def self.send_component_data(dialog: nil, reset: true)
    dialog ||= (defined?(@dialog) ? @dialog : nil)
    return unless dialog
    favs = @favorites_manager.list
    counts = @usage_manager.counts
    dialog.execute_script("SketchUp.beginBulkLoad();SketchUp.setUsageCounts(#{JSON.generate(counts)});")
    dialog.execute_script("SketchUp.setComponentList([], #{JSON.generate(favs)});") if reset
    comp_list = @component_manager.components
    chunk = 60
    i = 0
    timer = nil
    timer = UI.start_timer(0.0, true) do
      begin
        if dialog.nil? || i >= comp_list.length
          dialog.execute_script('SketchUp.endBulkLoad();') if dialog && i >= comp_list.length
          UI.stop_timer(timer) if timer
          next
        end
        part = (comp_list[i, chunk] || []).map(&:to_h)
        i += chunk
        dialog.execute_script("SketchUp.appendComponentList(#{JSON.generate(part)});")
      rescue
        UI.stop_timer(timer) if timer
      end
    end
  end

  def self.send_material_data(dialog: nil, reset: true)
    dialog ||= (defined?(@dialog) ? @dialog : nil)
    return unless dialog
    favs = @favorites_manager.list
    counts = @usage_manager.counts
    dialog.execute_script("SketchUp.beginBulkLoad();SketchUp.setUsageCounts(#{JSON.generate(counts)});")
    dialog.execute_script("SketchUp.setMaterialList([], #{JSON.generate(favs)});") if reset
    mat_list = @material_manager.materials
    chunk = 60
    i = 0
    timer = nil
    timer = UI.start_timer(0.0, true) do
      begin
        if dialog.nil? || i >= mat_list.length
          dialog.execute_script('SketchUp.endBulkLoad();') if dialog && i >= mat_list.length
          UI.stop_timer(timer) if timer
          next
        end
        part = (mat_list[i, chunk] || []).map(&:to_h)
        i += chunk
        dialog.execute_script("SketchUp.appendMaterialList(#{JSON.generate(part)});")
      rescue
        UI.stop_timer(timer) if timer
      end
    end
  end

  # Opens the settings dialog.  Allows users to adjust library paths and
  # preferences.  Settings are persisted via the SettingsManager.
  def self.open_settings_dialog
    if !defined?(@settings_dialog) || @settings_dialog.nil?
      @settings_dialog = UI::HtmlDialog.new(
        dialog_title:    'Armend Component Finder – Settings',
        preferences_key: 'ArmendComponentFinderSettings',
        scrollable:      true,
        resizable:       false,
        width:           760,
        height:          620,
        style:           UI::HtmlDialog::STYLE_DIALOG
      )
      @settings_dialog.set_file(File.join(UI_DIR, 'settings.html'))
      @settings_dialog.set_on_closed do
        @settings_dialog = nil
      end
      # When ready, populate form fields with current settings.
      @settings_dialog.add_action_callback('ready') do |_ctx|
        payload = @settings.to_h.merge('admin_unlocked' => admin_unlocked?, 'current_version' => host_plugin_version)
        @settings_dialog.execute_script("SketchUp.applySettings(#{JSON.generate(payload)});")
      end

      @settings_dialog.add_action_callback('set_admin_pin') do |_ctx, pin|
        pin = pin.to_s.strip
        if pin.length < 4
          @settings_dialog.execute_script("SketchUp.adminResult(#{JSON.generate({ ok: false, message: 'PIN duhet të ketë së paku 4 karaktere.' })});")
          next
        end
        @settings.update({ 'admin_pin_hash' => Digest::SHA256.hexdigest(pin), 'admin_mode_enabled' => true })
        @settings.save
        @admin_unlocked = true
        @settings_dialog.execute_script("SketchUp.adminResult(#{JSON.generate({ ok: true, unlocked: true, message: 'Admin Mode u aktivizua dhe u zhbllokua.' })});")
      end

      @settings_dialog.add_action_callback('unlock_admin') do |_ctx, pin|
        expected = @settings.to_h['admin_pin_hash'].to_s
        ok = !expected.empty? && Digest::SHA256.hexdigest(pin.to_s) == expected
        @admin_unlocked = ok
        @settings_dialog.execute_script("SketchUp.adminResult(#{JSON.generate({ ok: ok, unlocked: ok, message: ok ? 'Admin Mode u zhbllokua.' : 'PIN i gabuar.' })});")
      end

      @settings_dialog.add_action_callback('lock_admin') do |_ctx|
        @admin_unlocked = false
        @settings_dialog.execute_script("SketchUp.adminResult(#{JSON.generate({ ok: true, unlocked: false, message: 'Admin Mode u bllokua.' })});")
      end

      @settings_dialog.add_action_callback('health_check') do |_ctx|
        result = @advanced_manager.health_check
        @settings_dialog.execute_script("SketchUp.healthResult(#{JSON.generate(result)});")
      end

      @settings_dialog.add_action_callback('rollback_library') do |_ctx, local_path|
        begin
          result = @advanced_manager.rollback_last(local_path.to_s)
          refresh_component_index!
          @material_manager.scan_libraries
          @settings_dialog.execute_script("SketchUp.rollbackResult(#{JSON.generate(result)});")
        rescue => e
          @settings_dialog.execute_script("SketchUp.rollbackResult(#{JSON.generate({ ok: false, message: e.message })});")
        end
      end

      @settings_dialog.add_action_callback('check_plugin_update') do |_ctx, source_url|
        begin
          result = @update_manager.inspect_plugin_update(source_url.to_s, current_version: host_plugin_version)
          @settings_dialog.execute_script("SketchUp.pluginCheckResult(#{JSON.generate(result)});")
        rescue => e
          @settings_dialog.execute_script("SketchUp.pluginCheckResult(#{JSON.generate({ ok: false, message: e.message })});")
        end
      end
      # Add or remove library paths.  The front‑end sends a JSON string
      # representing the new settings.  After updating we refresh the
      # component list and persist the configuration.
      @settings_dialog.add_action_callback('save_settings') do |_ctx, settings_json|
        begin
          new_settings = JSON.parse(settings_json)
          if admin_lock_enabled? && !admin_unlocked?
            new_settings.delete('library_update_urls')
            new_settings.delete('plugin_update_url')
            new_settings.delete('license_control_url')
            new_settings.delete('license_check_hours')
            new_settings.delete('license_offline_grace_hours')
            new_settings.delete('admin_pin_hash')
            new_settings.delete('admin_mode_enabled')
          end
          @settings.update(new_settings)
          # Persist immediately
          @settings.save
          # Reset caches; libraries will be scanned only when the user clicks load.
          @component_manager = ComponentManager.new(@settings, THUMB_DIR, COMPONENT_CACHE_FILE)
          @material_manager  = MaterialManager.new(@settings, MAT_THUMB_DIR, MATERIAL_CACHE_FILE)
          @advanced_manager.component_manager = @component_manager if @advanced_manager
          @advanced_manager.material_manager = @material_manager if @advanced_manager
          if defined?(@dialog) && !@dialog.nil?
            favs = @favorites_manager.list
            @dialog.execute_script("SketchUp.setComponentList([], #{JSON.generate(favs)});SketchUp.setMaterialList([], #{JSON.generate(favs)});")
            send_ui_prefs
          end
        rescue => e
          UI.messagebox("Gabim gjatë ruajtjes së konfigurimit:\n#{e.message}")
        end
      end

      # Let the user pick a folder using SketchUp’s native directory picker.
      # When the selection is complete the result is sent back to the
      # front‑end via ``SketchUp.addLibraryPath``.
      @settings_dialog.add_action_callback('select_directory') do |_ctx|
        options = {
          title: 'Zgjidhni një folder për bibliotekën e komponentëve',
          select_multiple: false
        }
        selected = UI.select_directory(options)
        if selected && !selected.empty?
          safe_path = selected.gsub('\\', '\\\\')
          @settings_dialog.execute_script("SketchUp.addLibraryPath('#{safe_path}');")
        end
      end

      @settings_dialog.add_action_callback('update_library') do |_ctx, local_path, source_url, index|
        begin
          urls = (@settings.to_h['library_update_urls'] || {}).dup
          if admin_lock_enabled? && !admin_unlocked?
            saved_url = urls[local_path.to_s].to_s.strip
            if saved_url.empty?
              result = { ok: false, message: 'Nuk ka URL master të ruajtur për këtë folder. Admini duhet ta konfigurojë një herë.' }
              @settings_dialog.execute_script("SketchUp.updateResult(#{JSON.generate(index.to_s)}, #{JSON.generate(result)});")
              next
            end
            source_url = saved_url
          else
            urls[local_path.to_s] = source_url.to_s
            @settings.update({ 'library_update_urls' => urls })
            @settings.save
          end

          # Network/file update runs outside the UI thread so SketchUp does not
          # look frozen while a large Drive library is downloading. Progress is
          # stored by the worker thread and rendered safely from a UI timer.
          job = { done: false, result: nil, progress: { percent: 0, message: 'Duke filluar update-in…' }, progress_seq: 0 }
          job_mutex = Mutex.new
          turbo_enabled = @settings.to_h.fetch('turbo_update', true) != false
          turbo_workers = turbo_enabled ? [[@settings.to_h.fetch('turbo_workers', 6).to_i, 1].max, 10].min : 1
          manager = UpdateManager.new(workers: turbo_workers, smart_sync: turbo_enabled) do |progress|
            mapped = progress.dup
            if @settings.to_h['backup_before_update'] != false
              mapped[:percent] = 12 + ((mapped[:percent].to_i * 88) / 100)
            end
            job_mutex.synchronize do
              job[:progress] = mapped
              job[:progress_seq] += 1
            end
          end

          Thread.new do
            begin
              if @settings.to_h['backup_before_update'] != false && File.directory?(local_path.to_s)
                job_mutex.synchronize do
                  job[:progress] = { percent: 1, message: 'Po krijohet backup para update-it…' }
                  job[:progress_seq] += 1
                end
                backup_result = @advanced_manager.create_library_backup(local_path.to_s) do |cur, total, file|
                  pct = total.to_i > 0 ? 1 + ((cur.to_f / total) * 10).round : 10
                  job_mutex.synchronize do
                    job[:progress] = { percent: pct, message: "FAST Backup #{cur}/#{total}: #{file}", current: cur, total: total, file: file }
                    job[:progress_seq] += 1
                  end
                end
                job_mutex.synchronize do
                  job[:progress] = { percent: 11, message: backup_result[:message].to_s }
                  job[:progress_seq] += 1
                end
              end
              job[:result] = manager.update_library(local_path.to_s, source_url.to_s)
            rescue => e
              job[:result] = { ok: false, message: "Update dështoi: #{e.message}" }
            ensure
              job_mutex.synchronize { job[:done] = true }
            end
          end

          timer = nil
          last_progress_seq = -1
          timer = UI.start_timer(0.15, true) do
            snapshot = job_mutex.synchronize do
              {
                done: job[:done],
                result: job[:result],
                progress: job[:progress],
                progress_seq: job[:progress_seq]
              }
            end

            if snapshot[:progress_seq] != last_progress_seq && @settings_dialog
              begin
                @settings_dialog.execute_script(
                  "SketchUp.updateProgress(#{JSON.generate(index.to_s)}, #{JSON.generate(snapshot[:progress] || {})});"
                )
                last_progress_seq = snapshot[:progress_seq]
              rescue
              end
            end

            next unless snapshot[:done]
            UI.stop_timer(timer) if timer
            result = snapshot[:result] || { ok: false, message: 'Update dështoi pa përgjigje.' }

            if result[:ok]
              begin
                if @settings_dialog
                  @settings_dialog.execute_script(
                    "SketchUp.updateProgress(#{JSON.generate(index.to_s)}, #{JSON.generate({ percent: 99, message: 'Po rifreskohet biblioteka në SketchUp…' })});"
                  )
                end

                @component_manager = ComponentManager.new(@settings, THUMB_DIR, COMPONENT_CACHE_FILE)
                @material_manager  = MaterialManager.new(@settings, MAT_THUMB_DIR, MATERIAL_CACHE_FILE)
                @advanced_manager.component_manager = @component_manager if @advanced_manager
                @advanced_manager.material_manager = @material_manager if @advanced_manager
                refresh_component_index!
                @material_manager.scan_libraries
                if defined?(@dialogs) && @dialogs
                  @dialogs.each do |mode_key, dlg|
                    begin
                      mode_key.to_s == 'materials' ? send_material_data(dialog: dlg, reset: true) : send_component_data(dialog: dlg, reset: true)
                    rescue
                    end
                  end
                end
              rescue => refresh_error
                result[:message] = "#{result[:message]} Biblioteka u shkarkua, por rifreskimi dha gabim: #{refresh_error.message}"
              end
            end

            if @settings_dialog
              @settings_dialog.execute_script("SketchUp.updateResult(#{JSON.generate(index.to_s)}, #{JSON.generate(result)});")
            end
          end
        rescue => e
          result = { ok: false, message: "Update dështoi: #{e.message}" }
          @settings_dialog.execute_script("SketchUp.updateResult(#{JSON.generate(index.to_s)}, #{JSON.generate(result)});") if @settings_dialog
        end
      end

      @settings_dialog.add_action_callback('update_plugin') do |_ctx, source_url|
        begin
          if admin_lock_enabled? && !admin_unlocked?
            saved_url = @settings.to_h['plugin_update_url'].to_s.strip
            if saved_url.empty?
              result = { ok: false, message: 'URL master e plugin-it nuk është konfiguruar.' }
              @settings_dialog.execute_script("SketchUp.pluginUpdateResult(#{JSON.generate(result)});")
              next
            end
            source_url = saved_url
          else
            @settings.update({ 'plugin_update_url' => source_url.to_s })
            @settings.save
          end

          # v5.6.12: RBZ update runs download/check work outside the UI thread.
          # Sketchup.install_from_archive remains on the UI thread, while a timer
          # continuously renders real progress in Settings.
          job = {
            done: false, ready_install: false, install_started: false,
            result: nil, rbz_path: nil, temp_dir: nil, info: nil,
            progress: { percent: 1, message: 'Po kontrollohet versioni dhe burimi…' }, progress_seq: 1
          }
          job_mutex = Mutex.new
          manager = UpdateManager.new do |progress|
            job_mutex.synchronize do
              job[:progress] = progress
              job[:progress_seq] += 1
            end
          end

          Thread.new do
            begin
              check = manager.inspect_plugin_update(source_url.to_s, current_version: host_plugin_version)
              if check[:ok] && check.key?(:update_available) && !check[:update_available]
                job_mutex.synchronize do
                  job[:progress] = { percent: 100, message: check[:message].to_s }
                  job[:progress_seq] += 1
                  job[:result] = { ok: true, no_update: true, update_available: false, message: check[:message].to_s, info: check }
                  job[:done] = true
                end
                next
              end

              rbz_path, temp_dir = manager.download_plugin_rbz(source_url.to_s)
              job_mutex.synchronize do
                job[:rbz_path] = rbz_path
                job[:temp_dir] = temp_dir
                job[:info] = manager.last_plugin_info || {}
                job[:progress] = { percent: 94, message: 'RBZ u shkarkua dhe u verifikua. Po instalohet në SketchUp…' }
                job[:progress_seq] += 1
                job[:ready_install] = true
              end
            rescue => e
              job_mutex.synchronize do
                job[:result] = { ok: false, message: "Update RBZ dështoi: #{e.message}" }
                job[:done] = true
              end
            end
          end

          timer = nil
          last_seq = -1
          timer = UI.start_timer(0.12, true) do
            snapshot = job_mutex.synchronize do
              {
                done: job[:done], ready_install: job[:ready_install], install_started: job[:install_started],
                result: job[:result], progress: job[:progress], progress_seq: job[:progress_seq],
                rbz_path: job[:rbz_path], temp_dir: job[:temp_dir], info: job[:info]
              }
            end

            if snapshot[:progress_seq] != last_seq && @settings_dialog
              begin
                @settings_dialog.execute_script("SketchUp.pluginUpdateProgress(#{JSON.generate(snapshot[:progress] || {})});")
                last_seq = snapshot[:progress_seq]
              rescue
              end
            end

            if snapshot[:ready_install] && !snapshot[:install_started]
              job_mutex.synchronize { job[:install_started] = true }
              begin
                @settings_dialog.execute_script("SketchUp.pluginUpdateProgress(#{JSON.generate({ percent: 96, message: 'Po instalohet paketa RBZ…' })});") if @settings_dialog
                installed = Sketchup.install_from_archive(snapshot[:rbz_path], false)
                info = snapshot[:info] || {}
                checksum = info[:sha256].to_s
                if installed
                  msg = 'UPDATE RBZ u instalua me sukses. Rinis SketchUp që versioni i ri të ngarkohet pastër.'
                  msg += " SHA256: #{checksum[0,16]}…" unless checksum.empty?
                  result = { ok: true, message: msg, info: info }
                  progress = { percent: 100, message: '100% — Instalimi përfundoi me sukses.' }
                else
                  result = { ok: false, message: 'SketchUp nuk e instaloi paketën RBZ.' }
                  progress = { percent: 96, message: 'Instalimi dështoi.' }
                end
              rescue => e
                result = { ok: false, message: "Instalimi RBZ dështoi: #{e.message}" }
                progress = { percent: 96, message: 'Instalimi dështoi.' }
              ensure
                FileUtils.rm_rf(snapshot[:temp_dir]) if snapshot[:temp_dir] && Dir.exist?(snapshot[:temp_dir])
              end
              job_mutex.synchronize do
                job[:result] = result
                job[:progress] = progress
                job[:progress_seq] += 1
                job[:done] = true
              end
            end

            final = job_mutex.synchronize { job[:done] ? job[:result] : nil }
            next unless final
            UI.stop_timer(timer) if timer
            if @settings_dialog
              begin
                latest_progress = job_mutex.synchronize { job[:progress] }
                @settings_dialog.execute_script("SketchUp.pluginUpdateProgress(#{JSON.generate(latest_progress || {})});")
                @settings_dialog.execute_script("SketchUp.pluginUpdateResult(#{JSON.generate(final)});")
              rescue
              end
            end
          end
        rescue => e
          result = { ok: false, message: "Update RBZ dështoi: #{e.message}" }
          @settings_dialog.execute_script("SketchUp.pluginUpdateResult(#{JSON.generate(result)});") if @settings_dialog
        end
      end

      # Close the settings dialog without saving when the user clicks cancel.
      @settings_dialog.add_action_callback('cancel_settings') do |_ctx|
        @settings_dialog.close
      end
    end
    @settings_dialog.show
  end

  def self.admin_lock_enabled?
    !!(@settings && @settings.to_h['admin_mode_enabled']) && !@settings.to_h['admin_pin_hash'].to_s.empty?
  end

  def self.admin_unlocked?
    !admin_lock_enabled? || @admin_unlocked == true
  end

  def self.install_plugin_update(source_url)
    rbz_path = nil
    temp_dir = nil
    begin
      # Safety gate: edhe kur instalimi thirret direkt nga Settings, mos e
      # riinstalo të njëjtin/older version nga një Google Drive folder.
      check = @update_manager.inspect_plugin_update(source_url.to_s, current_version: host_plugin_version)
      if check[:ok] && check.key?(:update_available) && !check[:update_available]
        latest = check[:online_version].to_s
        latest = host_plugin_version if latest.empty?
        return {
          ok: true, no_update: true, update_available: false,
          message: "NUK KA VERSION TË RI. Versioni aktiv v#{host_plugin_version}; më i riu në folder v#{latest}.",
          info: check
        }
      end

      rbz_path, temp_dir = @update_manager.download_plugin_rbz(source_url)
      installed = Sketchup.install_from_archive(rbz_path, false)
      if installed
        info = @update_manager.last_plugin_info || {}
        checksum = info[:sha256].to_s
        msg = 'UPDATE RBZ u instalua me sukses. Rinis SketchUp që versioni i ri të ngarkohet pastër.'
        msg += " SHA256: #{checksum[0, 16]}…" unless checksum.empty?
        { ok: true, message: msg, info: info }
      else
        { ok: false, message: 'SketchUp nuk e instaloi paketën RBZ.' }
      end
    rescue Interrupt
      { ok: false, message: 'Update u anulua.' }
    ensure
      FileUtils.rm_rf(temp_dir) if temp_dir && Dir.exist?(temp_dir)
    end
  end

  def self.update_plugin_from_saved_url
    source_url = (@settings && @settings.to_h['plugin_update_url']).to_s.strip
    if source_url.empty?
      UI.messagebox('Së pari vendose dhe ruaje URL-në e RBZ-së te Settings > UPDATE I PLUGIN-IT.')
      open_settings_dialog
      return
    end

    current = host_plugin_version
    check = @update_manager.inspect_plugin_update(source_url, current_version: current)
    unless check[:ok]
      UI.messagebox(check[:message].to_s.empty? ? 'Kontrolli i update-it dështoi.' : check[:message].to_s)
      return
    end

    unless check[:update_available]
      online = check[:online_version].to_s
      online = current if online.empty?
      UI.messagebox("NUK KA VERSION TË RI.\n\nVersioni aktiv: v#{current}\nVersioni më i ri në folder: v#{online}")
      return
    end

    online = check[:online_version].to_s
    file = check[:filename].to_s
    detail = online.empty? ? 'URL direkte e update-it' : "Version i ri: v#{online}\nFajlli: #{file}"
    answer = UI.messagebox("KEMI UPDATE TË RI.\n\nVersioni aktiv: v#{current}\n#{detail}\n\nTë shkarkohet dhe instalohet tani?", MB_YESNO)
    return unless answer == IDYES

    result = install_plugin_update(source_url)
    UI.messagebox(result[:message])
  rescue => e
    UI.messagebox("Update RBZ dështoi:\n#{e.message}")
  end

  # Immediately activate the extension when this file is loaded.  This call
  # occurs as part of the extension registration.  We wrap it in a begin
  # block to avoid exceptions during SketchUp startup from preventing the
  # extension from loading.
  begin
    activate
  rescue => e
    UI.messagebox("Armend Component Finder: gabim gjatë aktivizimit:\n#{e.message}")
  end
end