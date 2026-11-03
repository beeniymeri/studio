# frozen_string_literal: true

# ==================================================
# ROOM BUILDER PRO – Armend Jetishi Edition | 2025
# Author: Armend Jetishi – Ferizaj, Kosovë
# ==================================================
#
# Kjo është file-i "loader" (në rrënjë të Plugins), që SketchUp ta
# identifikojë si Extension dhe ta shfaqë në Extension Manager.
#
# NOTE:
# - Mos e vendosni kodin kryesor këtu.
# - Këtu bëhet vetëm register + load_path.

require 'sketchup.rb'
require 'extensions.rb'

module AJE
  module RoomBuilderProV3
    EXT_ID   = 'aje.room_builder_pro'
    EXT_NAME = 'ROOM BUILDER PRO – Armend Jetishi Edition'
    EXT_VER  = '3.0.0'

    unless defined?(@_loaded_root)
      @_loaded_root = true

      begin
        ext = SketchupExtension.new(EXT_NAME, File.join(__dir__, 'room_builder_pro_v3', 'bootstrap.rb'))
        ext.description = 'Mjet profesional për krijim dhome (mure/tavan/dysheme), hapje dere/dritare dhe redaktim.'
        ext.version     = EXT_VER
        ext.creator     = 'Armend Jetishi – Ferizaj, Kosovë (2025)'
        ext.copyright   = '© 2025 Armend Jetishi'

        Sketchup.register_extension(ext, true)
      rescue Exception => e
        msg = "ROOM BUILDER PRO – Gabim ngarkimi (loader):\n#{e.class}: #{e.message}\n\nHape Window → Ruby Console për detaje."
        UI.messagebox(msg) rescue nil
        puts msg
        puts e.backtrace.join("\n")
      end
    end
  end
end
