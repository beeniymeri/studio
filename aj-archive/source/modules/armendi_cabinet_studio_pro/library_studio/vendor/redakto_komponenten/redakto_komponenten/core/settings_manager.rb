# frozen_string_literal: true
module ArmendJetishi
  module RedaktoKomponenten
    module Settings
      DEFAULTS = {
        'auto_open' => false,
        'panel_thickness_cm' => 1.8,
        'soklla_cm' => 10.0,
        'feet_cm' => 10.0,
        'use_world_axes' => false,
        'smart_cabinet_resize' => true,
        'force_standard_panel_thickness' => true,
        'preserve_hardware_size' => true,
        'smart_anchor' => 'min'
      }.freeze

      def self.get(key, default=nil)
        default = DEFAULTS[key] if default.nil?
        Sketchup.read_default(PLUGIN_ID, key, default)
      end

      def self.set(key, value)
        Sketchup.write_default(PLUGIN_ID, key, value)
      end
    end
  end
end
