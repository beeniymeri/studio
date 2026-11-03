# frozen_string_literal: true

#=============================================================================
# Armend Component Finder for SketchUp
#
# This script registers the Armend Component Finder extension with SketchUp.
# The primary loader for the extension lives in the ``armend_component_finder``
# sub‑directory.  The extension metadata is defined here along with the
# registration routine.  Separating the loader from this file allows you to
# zip up the entire extension folder into an RBZ for easy installation.
#
# Author: Armend Jetishi
# Version: 3.0.0 (Library Studio PRO 3.0.0)
# Description: Plugin për kërkimin, organizimin dhe futjen e komponentëve /
#   modeleve 3D në SketchUp, i personalizuar për nevojat e një interior
#   designeri.  Lejon kërkim, filtrimin sipas kategorive dhe vendosjen e
#   komponentëve direkt në skenë.
#
# NOTE: Do not rename this file.  SketchUp uses the filename to determine
# whether the file has been loaded.  If you rename this file then the
# ``file_loaded?`` guard at the bottom will no longer work.
#=============================================================================

require 'sketchup'

module ArmendComponentFinder
  # Only run the registration once. SketchUp loads files multiple times and
  # calling ``file_loaded`` prevents duplicate registration.
  unless file_loaded?(__FILE__)
    # Path to the extension loader.  We use ``__dir__`` to ensure the path
    # resolves correctly regardless of where the extension is installed.
    loader = File.join(__dir__, 'armend_component_finder', 'loader.rb')
    # Create an instance of ``SketchupExtension`` with a human readable name
    # and the path to the loader file.  The loader file will be evaluated
    # when the extension is enabled by the user.
    extension = SketchupExtension.new('Armend Component Finder', loader)
    extension.version = '3.0.0'
    extension.creator     = 'Armend Jetishi'
    extension.description = 'Library Studio PRO 2.4 me HOME Dashboard, Smart Search/Collections, Preview 3D, Project Library, Favorites/Recent/Most Used, Duplicate Detector, Material Manager PRO, backup/rollback, Health Check, Admin Mode dhe Update Center.'
    # Register the extension with SketchUp.  The second argument, set to true,
    # indicates that the extension should be loaded on SketchUp start by default.
    Sketchup.register_extension(extension, true)
    # Mark this file as loaded so it doesn’t run again.  This is a standard
    # pattern in SketchUp extensions to prevent duplicate registration.
    file_loaded(__FILE__)
  end
end