# frozen_string_literal: true
require 'sketchup.rb'
require_relative 'license_manager'
require_relative 'vendor_loader'

module ArmendiEditionDizajni3D
  module Toolbar
    def self.build_once
      return if @built
      @built = true

      tb = ::AJStudioPro.module_toolbar('Armendi Edition Dizajni 3D')

      cmd_home = UI::Command.new('ARMENDI LIBRARY STUDIO – HOME') do
        next unless LicenseManager.ensure_active!
        VendorLoader.load_component_finder
        ::ArmendComponentFinder.open_main_dialog if defined?(::ArmendComponentFinder)
      end
      cmd_home.tooltip = 'HOME / Dashboard qendror'
      cmd_home.small_icon = File.join(__dir__, 'assets', 'pro_icons', 'home.svg')
      cmd_home.large_icon = File.join(__dir__, 'assets', 'pro_icons', 'home.svg')
      tb.add_item(cmd_home)
      tb.add_separator

      # ------------------------------------------------------------------
      # 1) Armendi Component Finder - Split Modules
      # ------------------------------------------------------------------
      cmd1 = UI::Command.new('Armendi Components') do
        next unless LicenseManager.ensure_active!
        VendorLoader.load_component_finder
        ::ArmendComponentFinder.open_components_dialog if defined?(::ArmendComponentFinder)
      end
      cmd1.tooltip = 'Armendi Components'
      cmd1.small_icon = File.join(__dir__, 'assets', 'pro_icons', 'components.svg')
      cmd1.large_icon = File.join(__dir__, 'assets', 'pro_icons', 'components.svg')
      tb.add_item(cmd1)

      cmd1m = UI::Command.new('Armendi Materials') do
        next unless LicenseManager.ensure_active!
        VendorLoader.load_component_finder
        ::ArmendComponentFinder.open_materials_dialog if defined?(::ArmendComponentFinder)
      end
      cmd1m.tooltip = 'Armendi Materials'
      cmd1m.small_icon = File.join(__dir__, 'assets', 'pro_icons', 'materials.svg')
      cmd1m.large_icon = File.join(__dir__, 'assets', 'pro_icons', 'materials.svg')
      tb.add_item(cmd1m)

      # Settings (Component Finder)
      cmd1s = UI::Command.new('Component Finder – Settings') do
        next unless LicenseManager.ensure_active!
        VendorLoader.load_component_finder
        if defined?(::ArmendComponentFinder) && ::ArmendComponentFinder.respond_to?(:open_settings_dialog)
          ::ArmendComponentFinder.open_settings_dialog
        else
          UI.messagebox('Settings nuk u gjet në Component Finder.')
        end
      end
      cmd1s.tooltip = 'Component Finder – Settings'
      cmd1s.small_icon = File.join(__dir__, 'assets', 'pro_icons', 'settings.svg')
      cmd1s.large_icon = File.join(__dir__, 'assets', 'pro_icons', 'settings.svg')
      tb.add_item(cmd1s)

      cmd1u = UI::Command.new('UPDATE ARMENDI LIBRARY STUDIO') do
        next unless LicenseManager.ensure_active!
        VendorLoader.load_component_finder
        if defined?(::ArmendComponentFinder) && ::ArmendComponentFinder.respond_to?(:update_plugin_from_saved_url)
          ::ArmendComponentFinder.update_plugin_from_saved_url
        else
          UI.messagebox('Moduli i update-it nuk u gjet.')
        end
      end
      cmd1u.tooltip = 'UPDATE Plugin / RBZ'
      cmd1u.small_icon = File.join(__dir__, 'assets', 'pro_icons', 'update.svg')
      cmd1u.large_icon = File.join(__dir__, 'assets', 'pro_icons', 'update.svg')
      tb.add_item(cmd1u)

      tb.add_separator

      # ------------------------------------------------------------------
      # 2) REDAKTO KOMPONENTEN
      # ------------------------------------------------------------------
      cmd2 = UI::Command.new('COMPONENT EDITOR PRO 3D') do
        next unless LicenseManager.ensure_active!
        VendorLoader.load_redakto
        if defined?(::ArmendJetishi) && defined?(::ArmendJetishi::RedaktoKomponenten)
          mod = ::ArmendJetishi::RedaktoKomponenten
          target = mod.pick_target
          mod.open_dialog(target)
        end
      end
      cmd2.tooltip = 'COMPONENT EDITOR PRO 3D – selekto dhe edito vetëm pjesën që dëshiron'
      cmd2.small_icon = File.join(__dir__, 'assets', 'pro_icons', 'edit_component.svg')
      cmd2.large_icon = File.join(__dir__, 'assets', 'pro_icons', 'edit_component.svg')
      tb.add_item(cmd2)

      tb.add_separator

      # ------------------------------------------------------------------
      # 3) ROOM BUILDER PRO (me opsionet shtesë: Edit, Openings, Settings)
      # ------------------------------------------------------------------
      cmd3 = UI::Command.new('ROOM BUILDER PRO – Create') do
        next unless LicenseManager.ensure_active!
        VendorLoader.load_room_builder
        if defined?(::AJE) && defined?(::AJE::RoomBuilderProV3) && ::AJE::RoomBuilderProV3.respond_to?(:ui_create_room)
          ::AJE::RoomBuilderProV3.ui_create_room
        else
          UI.messagebox('Room Builder Pro nuk u ngarkua saktë.')
        end
      end
      cmd3.tooltip = 'Room Builder Pro – Create Room'
      cmd3.small_icon = File.join(__dir__, 'assets', 'pro_icons', 'room.svg')
      cmd3.large_icon = File.join(__dir__, 'assets', 'pro_icons', 'room.svg')
      tb.add_item(cmd3)

      cmd3e = UI::Command.new('ROOM BUILDER PRO – Edit') do
        next unless LicenseManager.ensure_active!
        VendorLoader.load_room_builder
        if defined?(::AJE) && defined?(::AJE::RoomBuilderProV3) && ::AJE::RoomBuilderProV3.respond_to?(:ui_edit_room)
          ::AJE::RoomBuilderProV3.ui_edit_room
        else
          UI.messagebox('Edit Room nuk u gjet.')
        end
      end
      cmd3e.tooltip = 'Room Builder Pro – Edit Room'
      cmd3e.small_icon = File.join(__dir__, 'assets', 'pro_icons', 'room_edit.svg')
      cmd3e.large_icon = File.join(__dir__, 'assets', 'pro_icons', 'room_edit.svg')
      tb.add_item(cmd3e)

      cmd3o = UI::Command.new('ROOM BUILDER PRO – Openings (Dyer/Dritare)') do
        next unless LicenseManager.ensure_active!
        VendorLoader.load_room_builder
        if defined?(::AJE) && defined?(::AJE::RoomBuilderProV3) && ::AJE::RoomBuilderProV3.respond_to?(:activate_opening_tool)
          ::AJE::RoomBuilderProV3.activate_opening_tool
        else
          UI.messagebox('Opening tool nuk u gjet.')
        end
      end
      cmd3o.tooltip = 'Room Builder Pro – Dyer/Dritare (Openings)'
      cmd3o.small_icon = File.join(__dir__, 'assets', 'pro_icons', 'opening.svg')
      cmd3o.large_icon = File.join(__dir__, 'assets', 'pro_icons', 'opening.svg')
      tb.add_item(cmd3o)

      cmd3s = UI::Command.new('ROOM BUILDER PRO – Settings') do
        next unless LicenseManager.ensure_active!
        VendorLoader.load_room_builder
        if defined?(::AJE) && defined?(::AJE::RoomBuilderProV3) && ::AJE::RoomBuilderProV3.respond_to?(:ui_settings)
          ::AJE::RoomBuilderProV3.ui_settings
        else
          UI.messagebox('Settings nuk u gjet.')
        end
      end
      cmd3s.tooltip = 'Room Builder Pro – Settings'
      cmd3s.small_icon = File.join(__dir__, 'assets', 'pro_icons', 'room_settings.svg')
      cmd3s.large_icon = File.join(__dir__, 'assets', 'pro_icons', 'room_settings.svg')
      tb.add_item(cmd3s)

      tb.add_separator

      # ------------------------------------------------------------------
      # 4) ARMENDI OFFER PRO (zëvendëson Kalkulatorin e Ofertës)
      # ------------------------------------------------------------------
      cmd4 = UI::Command.new('ARMENDI OFFER PRO') do
        next unless LicenseManager.ensure_active!
        VendorLoader.load_offer_pro
        if defined?(::ArmendiEditionDizajni3D::OfferPro) && ::ArmendiEditionDizajni3D::OfferPro.respond_to?(:open_dialog)
          ::ArmendiEditionDizajni3D::OfferPro.open_dialog
        else
          UI.messagebox('ARMENDI OFFER PRO nuk u ngarkua saktë.')
        end
      end
      cmd4.tooltip = 'ARMENDI OFFER PRO – Oferta profesionale nga SketchUp'
      offer_icon_24 = File.join(__dir__, 'vendor', 'armendi_offer_pro', 'assets', 'icon_24.png')
      offer_icon_32 = File.join(__dir__, 'vendor', 'armendi_offer_pro', 'assets', 'icon_32.png')
      cmd4.small_icon = offer_icon_24 if File.exist?(offer_icon_24)
      cmd4.large_icon = offer_icon_32 if File.exist?(offer_icon_32)
      tb.add_item(cmd4)

      tb.show
    end
  end
end
