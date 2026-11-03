# frozen_string_literal: true

#=============================================================================
# MaterialPaintTool
#
# A SketchUp tool that allows the user to paint individual faces with a
# specified material.  When activated the tool uses the provided image
# file to create or reuse a material in the current model.  Clicking on a
# face applies the material to both the front and back of that face.  The
# tool exits when the user presses the Escape key or selects another tool.
#=============================================================================

require 'sketchup'
require 'pathname'

module ArmendComponentFinder
  class MaterialPaintTool
    # Virtual key code for the Escape key.  SketchUp passes ASCII codes
    # directly to ``onKeyDown``.  27 represents the Escape key.
    VK_ESCAPE = 27
    # Initialize with a reference to the material manager and the path of
    # the image file to use as the material texture.
    #
    # @param material_manager [MaterialManager]
    # @param path [String] absolute file path to the texture image
    def initialize(material_manager, path)
      @material_manager = material_manager
      @path = path
      @material_name = File.basename(path, File.extname(path))
      @cursor_id = nil
    end

    # Called by SketchUp when the tool is activated.  Sets a custom
    # cursor if available.
    def activate
      # Use SketchUp’s built‑in paint bucket cursor if available, else
      # fallback to default.  Cursor constants vary by platform.  We
      # attempt to set the cursor only once.
      unless @cursor_id
        begin
          # ID 632 is the paint bucket cursor in Windows; this may vary
          @cursor_id = UI.create_cursor(File.join(__dir__, '../icons/armend_cf.png'), 1, 1)
        rescue
          @cursor_id = 0
        end
      end
    end

    # SketchUp queries the tool for a custom cursor id.  Returning 0
    # instructs SketchUp to use the default cursor.
    def getCursorID
      @cursor_id || 0
    end

    # Called when the user clicks the left mouse button.  Performs a
    # raypick to identify the clicked entity and applies the material to
    # faces.  If the pick fails or the entity is not a face nothing
    # happens.
    def onLButtonDown(flags, x, y, view)
      ph = view.pick_helper
      ph.do_pick(x, y)
      best = ph.best_picked
      return unless best.is_a?(Sketchup::Face)
      apply_to_face(best)
    end

    # Handles Escape key to cancel the tool.
    def onKeyDown(key, repeat, flags, view)
      if key == VK_ESCAPE
        Sketchup.active_model.tools.pop_tool
      end
    end

    private

    # Applies the configured material to the given face.  Reuses an
    # existing material with the same name or creates a new one and sets
    # its texture.  Faces are wrapped in an operation for undo support.
    #
    # @param face [Sketchup::Face]
    def apply_to_face(face)
      model = Sketchup.active_model
      materials = model.materials
      mat = materials[@material_name] || materials.add(@material_name)
      mat.texture = @path
      model.start_operation('Paint Face', true)
      face.material = mat
      face.back_material = mat
      model.commit_operation
    end
  end
end