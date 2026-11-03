# frozen_string_literal: true
require 'sketchup.rb'
require 'json'
require_relative 'core'
require_relative 'library'
require_relative 'geometry'
require_relative 'report'
require_relative 'ui'

module AJ
  module WallDecorStudio
    PLUGIN_DIR = File.dirname(__FILE__) unless const_defined?(:PLUGIN_DIR)
    ASSETS_DIR = File.join(PLUGIN_DIR, 'assets') unless const_defined?(:ASSETS_DIR)

    def self.show
      UIController.show
    end

    unless file_loaded?(__FILE__)
      cmd = UI::Command.new('AJ Wall Decor Studio PRO') { show }
      cmd.tooltip = 'AJ Wall Decor Studio PRO'
      cmd.status_bar_text = 'Create and edit parametric wall decor.'
      icons_dir = File.join(ASSETS_DIR, 'icons')
      cmd.small_icon = File.join(icons_dir, 'aj_wall_decor_24.png')
      cmd.large_icon = File.join(icons_dir, 'aj_wall_decor_32.png')

      menu = UI.menu('Extensions')
      menu.add_item(cmd)

      toolbar = ::AJStudioPro.module_toolbar('AJ Wall Decor')
      toolbar.add_item(cmd)
      toolbar.restore

      file_loaded(__FILE__)
    end
  end
end
