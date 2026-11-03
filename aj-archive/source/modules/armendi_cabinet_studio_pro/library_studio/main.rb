# frozen_string_literal: true
require 'sketchup.rb'
require_relative 'license_manager'
require_relative 'toolbar'
require_relative 'vendor_loader'

module ArmendiEditionDizajni3D
  def self.install_menu
    menu = UI.menu('Extensions').add_submenu('Armendi Edition Dizajni 3D')
    menu.add_item('Aktivizo Licencën Offline (PC ID)') { LicenseManager.activate_dialog }
    menu.add_item('Shfaq PC ID') { LicenseManager.show_pc_id }
    menu.add_item('Statusi i Licencës') { UI.messagebox(LicenseManager.status_text) }
    menu.add_separator
    menu.add_item('HOME / Dashboard') do
      next unless LicenseManager.ensure_active!
      VendorLoader.load_component_finder
      ::ArmendComponentFinder.open_main_dialog if defined?(::ArmendComponentFinder)
    end
    menu.add_item('Components') do
      next unless LicenseManager.ensure_active!
      VendorLoader.load_component_finder
      ::ArmendComponentFinder.open_components_dialog if defined?(::ArmendComponentFinder)
    end
    menu.add_item('Materials') do
      next unless LicenseManager.ensure_active!
      VendorLoader.load_component_finder
      ::ArmendComponentFinder.open_materials_dialog if defined?(::ArmendComponentFinder)
    end
    menu.add_item('Component Finder – Settings') do
      next unless LicenseManager.ensure_active!
      VendorLoader.load_component_finder
      ::ArmendComponentFinder.open_settings_dialog if defined?(::ArmendComponentFinder)
    end
    menu.add_item('UPDATE Plugin / RBZ') do
      next unless LicenseManager.ensure_active!
      VendorLoader.load_component_finder
      ::ArmendComponentFinder.update_plugin_from_saved_url if defined?(::ArmendComponentFinder)
    end
    menu.add_item('Room Builder Pro – Settings') do
      next unless LicenseManager.ensure_active!
      VendorLoader.load_room_builder
      ::AJE::RoomBuilderProV3.ui_settings if defined?(::AJE) && defined?(::AJE::RoomBuilderProV3)
    end
    menu.add_separator
    menu.add_item('COMPONENT EDITOR PRO 3D') do
      next unless LicenseManager.ensure_active!
      VendorLoader.load_redakto
      if defined?(::ArmendJetishi) && defined?(::ArmendJetishi::RedaktoKomponenten)
        ::ArmendJetishi::RedaktoKomponenten.open_dialog(::ArmendJetishi::RedaktoKomponenten.pick_target)
      end
    end
    menu.add_item('ARMENDI OFFER PRO') do
      next unless LicenseManager.ensure_active!
      VendorLoader.load_offer_pro
      if defined?(::ArmendiEditionDizajni3D::OfferPro) && ::ArmendiEditionDizajni3D::OfferPro.respond_to?(:open_dialog)
        ::ArmendiEditionDizajni3D::OfferPro.open_dialog
      else
        UI.messagebox('ARMENDI OFFER PRO nuk u ngarkua saktë.')
      end
    end
  end

  def self.start
    install_menu
    LicenseManager.ensure_active!(interactive: true)
    Toolbar.build_once if LicenseManager.valid?
  end
end

ArmendiEditionDizajni3D.start
