# frozen_string_literal: true
require 'sketchup.rb'
require 'extensions.rb'

module ArmendJetishi
  module RedaktoKomponenten
    PLUGIN_ID   = 'armendjetishi_redakto_komponenten'
    PLUGIN_NAME = 'REDAKTO KOMPONENTEN'
    VERSION     = '4.0.1'

    ext = SketchupExtension.new(PLUGIN_NAME, 'redakto_komponenten/loader')
    ext.version = VERSION
    ext.creator = 'Armend Jetishi'
    ext.description = 'Component Editor PRO 3D CAD 4.0.1: GOLA NATIVE RESIZE + SMART CABINET RESIZE ruan trashësinë e paneleve/derës/shpinës, lartësinë e këmbëve/sokllës dhe ndryshon vetëm dimensionet që duhet.'
    ext.copyright = '© 2025 Armend Jetishi'
    Sketchup.register_extension(ext, true)
  end
end
