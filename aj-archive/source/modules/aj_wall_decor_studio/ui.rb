# frozen_string_literal: true
require 'json'

module AJ
  module WallDecorStudio
    module UIController
      module_function

      def show
        @dialog ||= build_dialog
        @dialog.show
        push_library
        sync_selection
      end

      def build_dialog
        dlg = UI::HtmlDialog.new(
          dialog_title: 'AJ WALL DECOR STUDIO PRO',
          preferences_key: 'AJ_WALL_DECOR_STUDIO_PRO',
          scrollable: true,
          resizable: true,
          width: 1180,
          height: 760,
          style: UI::HtmlDialog::STYLE_DIALOG
        )
        dlg.set_file(File.join(ASSETS_DIR, 'index.html'))

        dlg.add_action_callback('ready') { |_ctx| push_library; sync_selection }
        dlg.add_action_callback('select_surface') { |_ctx| select_surface }
        dlg.add_action_callback('preview') { |_ctx, json| preview(json) }
        dlg.add_action_callback('apply') { |_ctx, json| apply(json) }
        dlg.add_action_callback('cancel_preview') { |_ctx| Geometry.clear_preview }
        dlg.add_action_callback('load_selected_decor') { |_ctx| load_selected_decor }
        dlg.add_action_callback('cutlist') { |_ctx| cutlist }
        dlg.add_action_callback('report') { |_ctx| report }
        dlg.add_action_callback('pick_decor') { |_ctx| load_selected_decor }
        dlg.add_action_callback('copy_style') { |_ctx| copy_style }
        dlg.add_action_callback('paste_style') { |_ctx| paste_style }
        dlg.set_on_closed { Geometry.clear_preview; @dialog = nil }
        dlg
      end

      def push_library
        return unless @dialog
        payload = JSON.generate(Library.all)
        @dialog.execute_script("window.AJWallDecorUI && AJWallDecorUI.setLibrary(#{payload});")
      end

      def sync_selection
        return unless @dialog
        face = Core.selected_face
        decor = Core.selected_decor
        state = { face: !!face, decor: !!decor }
        if face
          frame = Core.face_frame(face)
          b = Core.face_bounds_uv(face, frame)
          state[:face_pid] = face.persistent_id
          state[:width_mm] = ((b[:max_x]-b[:min_x]).to_f * 25.4).round(1)
          state[:height_mm] = ((b[:max_y]-b[:min_y]).to_f * 25.4).round(1)
        end
        @dialog.execute_script("AJWallDecorUI.setSelection(#{JSON.generate(state)});")
      end

      def select_surface
        face = Core.selected_face
        unless face
          UI.messagebox('Select a Face in SketchUp, then click ZGJIDH SIPËRFAQEN again.')
          return
        end
        @face_pid = face.persistent_id
        sync_selection
      end

      def parse_config(json)
        cfg = JSON.parse(json.to_s)
        cfg['face_pid'] ||= @face_pid
        cfg
      end

      def preview(json)
        cfg = parse_config(json)
        face = Core.face_by_pid(cfg['face_pid']) || Core.selected_face
        return UI.messagebox('Select a valid wall Face first.') unless face
        Geometry.clear_preview
        group, metrics = Geometry.build(face, cfg, preview: true)
        @dialog.execute_script("AJWallDecorUI.setMetrics(#{JSON.generate(metrics)});") if @dialog
      rescue StandardError => e
        UI.messagebox("Preview error: #{e.message}")
      end

      def apply(json)
        cfg = parse_config(json)
        face = Core.face_by_pid(cfg['face_pid']) || Core.selected_face
        return UI.messagebox('Select a valid wall Face first.') unless face
        Geometry.clear_preview
        replace = nil
        if cfg['edit_pid']
          replace = Sketchup.active_model.find_entity_by_persistent_id(cfg['edit_pid'].to_i) rescue nil
        end
        group, metrics = Geometry.build(face, cfg, preview: false, replace: replace)
        Sketchup.active_model.selection.clear
        Sketchup.active_model.selection.add(group)
        @dialog.execute_script("AJWallDecorUI.setMetrics(#{JSON.generate(metrics)});") if @dialog
      rescue StandardError => e
        UI.messagebox("Apply error: #{e.message}\n#{e.backtrace.first(3).join("\n")}")
      end

      def load_selected_decor
        ent = Core.selected_decor
        return UI.messagebox('Select an AJ Wall Decor group first.') unless ent
        cfg, met = Core.read_metadata(ent)
        cfg['edit_pid'] = ent.persistent_id
        @face_pid = cfg['face_pid']
        @dialog.execute_script("AJWallDecorUI.loadConfig(#{JSON.generate(cfg)}, #{JSON.generate(met)});") if @dialog
      end

      def cutlist
        ent = Core.selected_decor
        return UI.messagebox('Select an AJ Wall Decor group first.') unless ent
        Report.save_cutlist(ent)
      end

      def report
        ent = Core.selected_decor
        return UI.messagebox('Select an AJ Wall Decor group first.') unless ent
        Report.save_html(ent)
      end

      def copy_style
        ent = Core.selected_decor
        return UI.messagebox('Select an AJ Wall Decor group first.') unless ent
        @copied_style, = Core.read_metadata(ent)
        UI.messagebox('Decor style copied.')
      end

      def paste_style
        face = Core.selected_face
        return UI.messagebox('Select a target Face first.') unless face
        return UI.messagebox('Copy a decor style first.') unless @copied_style
        cfg = Marshal.load(Marshal.dump(@copied_style))
        cfg['face_pid'] = face.persistent_id
        cfg.delete('edit_pid')
        Geometry.clear_preview
        group, = Geometry.build(face, cfg, preview: false)
        Sketchup.active_model.selection.clear
        Sketchup.active_model.selection.add(group)
      end
    end
  end
end
