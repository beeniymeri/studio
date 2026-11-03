# frozen_string_literal: true

module AJ
  module FloorStudioPro
    module Controller
      extend self

      DIALOG_KEY = 'AJ_FLOOR_STUDIO_PRO_DIALOG'

      class FloorTool
        def activate
          Sketchup.status_text = 'AJ FLOOR STUDIO PRO — kliko Face, Edge ose pikën sipas komandës aktive.'
        end

        def onLButtonDown(_flags, x, y, view)
          Controller.handle_tool_click(x, y, view)
        end

        def draw(view)
          polys = Controller.preview_polygons
          return if polys.nil? || polys.empty?
          begin
            view.line_width = 1
            view.drawing_color = Sketchup::Color.new(224, 172, 52)
            polys.each do |poly|
              world_poly = Controller.model_space_points(poly)
              view.draw(GL_LINE_LOOP, world_poly) if world_poly.length >= 3
            end
          rescue StandardError
            nil
          end
        end

        def onCancel(_reason, view)
          Controller.clear_preview
          view.invalidate
        end
      end


      class SkirtingTool
        ENTER_KEY = 13
        BACKSPACE_KEY = 8
        DELETE_KEY = 46

        attr_reader :points

        def initialize(params, up_vector = nil, plane_origin = nil)
          @params = params
          @up = up_vector && up_vector.length > 1.0e-9 ? up_vector.clone : Geom::Vector3d.new(0, 0, 1)
          @up.normalize!
          @plane_origin = plane_origin && plane_origin.clone
          @points = []
          @hover = nil
          @input = Sketchup::InputPoint.new
        end

        def activate
          Sketchup.status_text = 'LLAJSNE MURI — kliko pikat e murit. Double-click ose ENTER = përfundo, BACKSPACE = hiq pikën, ESC = anulo.'
          Controller.skirting_tool_state(@points.length)
        end

        def onMouseMove(_flags, x, y, view)
          @input.pick(view, x, y)
          @hover = project_point(Controller.active_space_point(@input.position))
          view.tooltip = @input.tooltip if @input.valid?
          view.invalidate
        rescue StandardError
          @hover = nil
        end

        def onLButtonDown(_flags, x, y, view)
          @input.pick(view, x, y)
          return unless @input.valid?
          point = project_point(Controller.active_space_point(@input.position))
          if @points.empty? || @points.last.distance(point) >= SkirtingBuilder::MIN_SEGMENT
            @points << point
            Controller.skirting_tool_state(@points.length)
          end
          @hover = point
          view.invalidate
        end

        def onLButtonDoubleClick(_flags, _x, _y, _view)
          finish
        end

        def onKeyDown(key, _repeat, _flags, view)
          case key
          when ENTER_KEY
            finish
          when BACKSPACE_KEY, DELETE_KEY
            undo_point
            view.invalidate
          end
        end

        def draw(view)
          pts = @points.dup
          pts << @hover if @hover && (pts.empty? || pts.last.distance(@hover) >= SkirtingBuilder::MIN_SEGMENT)
          return if pts.empty?
          begin
            view.line_width = 3
            view.drawing_color = Sketchup::Color.new(232, 180, 61)
            draw_pts = Controller.model_space_points(pts)
            view.draw(GL_LINE_STRIP, draw_pts) if draw_pts.length >= 2
            view.draw_points(Controller.model_space_points(@points), 9, 3, Sketchup::Color.new(255, 215, 112)) unless @points.empty?
            view.draw_points(Controller.model_space_points([@hover]), 7, 1, Sketchup::Color.new(93, 207, 146)) if @hover
          rescue StandardError
            nil
          end
        end

        def onCancel(_reason, view)
          cancel
          view.invalidate
        end

        def undo_point
          @points.pop
          Controller.skirting_tool_state(@points.length)
        end

        def finish
          Controller.finish_skirting_tool(self)
        end

        def cancel
          Controller.cancel_skirting_tool(self)
        end

        def params
          @params
        end

        def up_vector
          @up
        end

        private

        def project_point(point)
          return point.clone unless @plane_origin
          v = point - @plane_origin
          d = v.dot(@up)
          point.offset(@up, -d)
        rescue StandardError
          point.clone
        end
      end

      class FourPointTool
        BACKSPACE_KEY = 8
        DELETE_KEY = 46

        attr_reader :points

        def initialize
          @points = []
          @hover = nil
          @input = Sketchup::InputPoint.new
          @plane_origin = nil
          @plane_normal = nil
        end

        def activate
          Sketchup.status_text = 'AJ FLOOR — 4 PIKA: kliko 4 cepat e zonës. Pika e katërt mbyll formën automatikisht. BACKSPACE = kthe, ESC = anulo.'
          Controller.four_point_tool_state(@points.length)
        end

        def onMouseMove(_flags, x, y, view)
          @input.pick(view, x, y)
          @hover = @input.valid? ? project_to_plane(Controller.active_space_point(@input.position)) : nil
          view.tooltip = @input.tooltip if @input.valid?
          view.invalidate
        rescue StandardError
          @hover = nil
        end

        def onLButtonDown(_flags, x, y, view)
          @input.pick(view, x, y)
          return unless @input.valid?
          point = Controller.active_space_point(@input.position)
          if @points.empty?
            plane = Controller.plane_from_pick(x, y, view)
            @plane_origin, @plane_normal = plane if plane
            @plane_origin ||= point.clone
            @plane_normal ||= Geom::Vector3d.new(0, 0, 1)
            @plane_normal.normalize!
          end
          point = project_to_plane(point)
          return if @points.any? && @points.last.distance(point) < 0.5.mm.to_f
          @points << point
          Controller.four_point_tool_state(@points.length)
          @hover = nil
          view.invalidate
          finish if @points.length >= 4
        end

        def onKeyDown(key, _repeat, _flags, view)
          case key
          when BACKSPACE_KEY, DELETE_KEY
            @points.pop
            Controller.four_point_tool_state(@points.length)
            view.invalidate
          end
        end

        def draw(view)
          pts = @points.dup
          pts << @hover if @hover && pts.length < 4
          return if pts.empty?
          begin
            view.line_width = 3
            view.drawing_color = Sketchup::Color.new(241, 185, 55)
            draw_pts = Controller.model_space_points(pts)
            view.draw(GL_LINE_STRIP, draw_pts) if draw_pts.length >= 2
            if @points.length >= 3
              closing = @hover || @points.last
              view.draw(GL_LINES, Controller.model_space_points([closing, @points.first])) if closing
            end
            view.draw_points(Controller.model_space_points(@points), 10, 3, Sketchup::Color.new(255, 220, 120)) unless @points.empty?
            view.draw_points(Controller.model_space_points([@hover]), 8, 1, Sketchup::Color.new(86, 214, 157)) if @hover
          rescue StandardError
            nil
          end
        end

        def onCancel(_reason, view)
          Controller.cancel_four_point_tool(self)
          view.invalidate
        end

        def finish
          Controller.finish_four_point_tool(self)
        end

        private

        def project_to_plane(point)
          return point.clone unless @plane_origin && @plane_normal
          d = (point - @plane_origin).dot(@plane_normal)
          point.offset(@plane_normal, -d)
        rescue StandardError
          point.clone
        end
      end

      def register
        return if @registered
        @registered = true

        cmd = UI::Command.new('AJ FLOOR STUDIO PRO') { open_dialog }
        small = File.join(ROOT, 'assets', 'icons', 'floor_24.png')
        large = File.join(ROOT, 'assets', 'icons', 'floor_32.png')
        cmd.small_icon = small if File.exist?(small)
        cmd.large_icon = large if File.exist?(large)
        cmd.tooltip = 'AJ FLOOR STUDIO PRO'
        cmd.status_bar_text = 'Gjenerim profesional i dyshemeve parametrike.'

        cmd4 = UI::Command.new('AJ FLOOR — 4 PIKA') do
          open_dialog
          start_four_point_boundary
        end
        small4 = File.join(ROOT, 'assets', 'icons', 'floor4_24.png')
        large4 = File.join(ROOT, 'assets', 'icons', 'floor4_32.png')
        cmd4.small_icon = small4 if File.exist?(small4)
        cmd4.large_icon = large4 if File.exist?(large4)
        cmd4.tooltip = 'AJ FLOOR — CAKTO 4 PIKA'
        cmd4.status_bar_text = 'Krijo zonë dyshemeje me 4 pika dhe apliko laminat/pllaka brenda saj.'

        menu = UI.menu('Extensions')
        menu.add_item(cmd)
        menu.add_item(cmd4)
        toolbar = ::AJStudioPro.module_toolbar('AJ FLOOR STUDIO PRO')
        toolbar.add_item(cmd)
        toolbar.add_item(cmd4)
        toolbar.restore
      end

      def open_dialog
        # UI::HtmlDialog instances cannot be safely reused after the user closes
        # them. SketchUp may keep the Ruby wrapper alive while Chromium and the
        # JS context are already destroyed. Reusing that stale object makes the
        # window reopen without receiving the material library.
        if @dialog
          begin
            if @dialog.visible?
              @dialog.bring_to_front
              return
            end
          rescue StandardError
            # Treat an invalid/stale HtmlDialog exactly like a closed dialog.
          end
          @dialog = nil
        end

        @dialog = create_dialog
        @dialog.show
        activate_tool(:face)
      end

      def create_dialog
        d = UI::HtmlDialog.new(
          dialog_title: 'AJ FLOOR STUDIO PRO',
          preferences_key: DIALOG_KEY,
          scrollable: true,
          resizable: true,
          width: 1240,
          height: 780,
          min_width: 980,
          min_height: 640,
          style: UI::HtmlDialog::STYLE_DIALOG
        )
        # Bind Ruby callbacks before Chromium loads the page so the JS `ready`
        # handshake is always available, including after repeated close/reopen.
        bind_callbacks(d)
        d.set_file(File.join(ROOT, 'ui', 'index.html'))
        d.set_on_closed do
          clear_preview(false)
          Sketchup.active_model.select_tool(nil)
          # A closed HtmlDialog must be discarded. Only clear the reference when
          # this callback belongs to the currently registered dialog instance.
          @dialog = nil if @dialog.equal?(d)
        end
        d
      end

      def bind_callbacks(d)
        d.add_action_callback('ready') { |_ctx| Library.reload!; send_library; send_skirting_library; send_selection_state }
        d.add_action_callback('select_face') { |_ctx| activate_tool(:face) }
        d.add_action_callback('use_selection') { |_ctx| use_selection }
        d.add_action_callback('align_edge') { |_ctx| activate_tool(:edge) }
        d.add_action_callback('set_start_point') { |_ctx| activate_tool(:start_point) }
        d.add_action_callback('four_point') { |_ctx| start_four_point_boundary }
        d.add_action_callback('preview') { |_ctx, payload| update_preview(payload) }
        d.add_action_callback('apply') { |_ctx, payload| apply(payload) }
        d.add_action_callback('edit_selected') { |_ctx| edit_selected }
        d.add_action_callback('copy_style') { |_ctx| copy_style }
        d.add_action_callback('paste_style') { |_ctx| paste_style }
        d.add_action_callback('optimize') { |_ctx, payload| optimize(payload) }
        d.add_action_callback('report') { |_ctx| report }
        d.add_action_callback('flip_side') { |_ctx| flip_side }
        d.add_action_callback('cancel_preview') { |_ctx| clear_preview }
        d.add_action_callback('import_material') { |_ctx| import_material }
        d.add_action_callback('save_preset') { |_ctx, payload| save_preset(payload) }
        d.add_action_callback('start_skirting') { |_ctx, payload| start_skirting(payload) }
        d.add_action_callback('finish_skirting') { |_ctx| finish_skirting }
        d.add_action_callback('undo_skirting_point') { |_ctx| undo_skirting_point }
        d.add_action_callback('cancel_skirting') { |_ctx| cancel_skirting }
      end

      def send_library
        rows = Library.presets.map do |p|
          q = p.dup
          if p['custom']
            path = Library.texture_path(p)
            q['thumb'] = path ? "file:///#{path.tr('\\', '/')}" : nil
          else
            q['thumb'] = "../assets/textures/#{p['texture']}"
          end
          q
        end
        js('AJ.receiveLibrary', rows)
      end

      def use_selection
        model = Sketchup.active_model
        faces = model.selection.grep(Sketchup::Face)
        if faces.empty?
          floor = selected_floor_group
          if floor
            load_floor_for_edit(floor)
            return
          end
          status('Zgjidh një ose disa Face në SketchUp, pastaj kliko “Përdor selektimin”.', 'warn')
          return
        end
        @face_data = faces.map { |face| FaceData.capture(face) }
        @editing_group = nil
        clear_preview(false)
        send_selection_state
        status("U zgjodhën #{@face_data.length} sipërfaqe. Sipërfaqja totale: #{total_area_m2.round(3)} m².", 'ok')
      rescue StandardError => e
        status("Selektimi dështoi: #{e.message}", 'error')
      end

      def activate_tool(mode)
        @pick_mode = mode
        Sketchup.active_model.select_tool(@tool ||= FloorTool.new)
        text = case mode
               when :edge then 'Kliko Edge-in që do të përdoret si drejtim i pattern-it.'
               when :start_point then 'Kliko pikën e fillimit të shtrimit.'
               else 'Kliko Face-in e dyshemesë.'
               end
        status(text, 'info')
      end

      def handle_tool_click(x, y, view)
        case @pick_mode
        when :edge
          pick_edge(x, y, view)
        when :start_point
          pick_start_point(x, y, view)
        else
          pick_face(x, y, view)
        end
      end

      def pick_face(x, y, view)
        ph = view.pick_helper
        ph.do_pick(x, y)
        path = ph.path_at(0)
        entity = path && path.reverse.find { |e| e.is_a?(Sketchup::Face) }
        unless entity
          status('Nuk u gjet Face. Kliko direkt sipërfaqen e dyshemesë.', 'warn')
          return
        end
        tr = pick_transform_to_active(ph, 0)
        @face_data = [FaceData.capture(entity, transform: tr)]
        @editing_group = nil
        clear_preview(false)
        send_selection_state
        status("Sipërfaqja u zgjodh: #{total_area_m2.round(3)} m².", 'ok')
      rescue StandardError => e
        status("Face nuk mund të lexohet: #{e.message}", 'error')
      end

      def pick_edge(x, y, view)
        unless current_face_data
          status('Së pari zgjidh sipërfaqen.', 'warn')
          activate_tool(:face)
          return
        end
        ph = view.pick_helper
        ph.do_pick(x, y)
        path = ph.path_at(0)
        edge = path && path.reverse.find { |e| e.is_a?(Sketchup::Edge) }
        unless edge
          status('Nuk u gjet Edge.', 'warn')
          return
        end
        tr = pick_transform_to_active(ph, 0)
        inv = current_face_data.axes.inverse
        a = edge.start.position.transform(tr).transform(inv)
        b = edge.end.position.transform(tr).transform(inv)
        angle = Math.atan2(b.y - a.y, b.x - a.x) * 180.0 / Math::PI
        js('AJ.setRotation', angle.round(3))
        @pick_mode = :face
        status("Pattern u rreshtua me Edge: #{angle.round(2)}°.", 'ok')
      rescue StandardError => e
        status("Align to Edge dështoi: #{e.message}", 'error')
      end

      def pick_start_point(x, y, view)
        fd = current_face_data
        unless fd
          status('Së pari zgjidh sipërfaqen.', 'warn')
          activate_tool(:face)
          return
        end
        ip = Sketchup::InputPoint.new
        ip.pick(view, x, y)
        p = active_space_point(ip.position)
        lp = p.transform(fd.axes.inverse)
        js('AJ.setStartPoint', { 'x_mm' => lp.x.to_f * 25.4, 'y_mm' => lp.y.to_f * 25.4 })
        @pick_mode = :face
        status('Starting point u vendos.', 'ok')
      rescue StandardError => e
        status("Starting point dështoi: #{e.message}", 'error')
      end

      def update_preview(payload)
        fd = current_face_data
        return unless fd
        raw = parse_payload(payload)
        preset = Library.find(raw['preset_id'])
        @preview_polygons = FloorBuilder.preview_polygons(fd, raw, preset)
        Sketchup.active_model.active_view.invalidate
        status("Live preview: #{@preview_polygons.length} segmente të klipuara.", 'info', quiet: true)
      rescue StandardError => e
        clear_preview(false)
        status("Preview dështoi: #{e.message}", 'error')
      end

      def preview_polygons
        @preview_polygons || []
      end

      def clear_preview(notify = true)
        @preview_polygons = []
        Sketchup.active_model.active_view.invalidate rescue nil
        status('Preview u pastrua.', 'info', quiet: true) if notify
      end

      def apply(payload)
        raw = parse_payload(payload)
        preset = Library.find(raw['preset_id'])
        model = Sketchup.active_model

        if @editing_group && @editing_group.valid?
          data = FloorBuilder.data_from_group(@editing_group)
          unless data
            status('Objekti i editimit nuk është më valid.', 'error')
            return
          end
          Utils.operation(model, 'AJ Floor — Edit') do
            @editing_group.entities.erase_entities(@editing_group.entities.to_a)
            stats = FloorBuilder.build(@editing_group, data['face_data'], raw, preset)
            model.selection.clear
            model.selection.add(@editing_group)
            js('AJ.receiveStats', stats)
          end
          @face_data = [data['face_data']]
          clear_preview(false)
          status('Dyshemeja u rigjenerua pa ndryshuar Face-in origjinal.', 'ok')
          return
        end

        if @face_data.nil? || @face_data.empty?
          use_selection
          return if @face_data.nil? || @face_data.empty?
        end

        created = []
        all_stats = []
        Utils.operation(model, 'AJ Floor — Apply') do
          @face_data.each_with_index do |fd, idx|
            group = model.active_entities.add_group
            per_room = raw.dup
            if @face_data.length > 1
              per_room['room_name'] = "#{raw['room_name']} #{format('%02d', idx + 1)}"
            end
            stats = FloorBuilder.build(group, fd, per_room, preset)
            created << group
            all_stats << stats
          end
        end
        model.selection.clear
        created.each { |g| model.selection.add(g) }
        clear_preview(false)
        js('AJ.receiveStats', all_stats.first || {})
        status("U krijuan #{created.length} Floor Object(s). CTRL+Z e kthen komplet veprimin.", 'ok')
      rescue StandardError => e
        status("Apply dështoi: #{e.message}", 'error')
        UI.messagebox("AJ FLOOR STUDIO PRO\n\nApply dështoi:\n#{e.message}\n\n#{e.backtrace.first(5).join("\n")}")
      end

      def edit_selected
        floor = selected_floor_group
        unless floor
          status('Zgjidh një AJ Floor Group dhe kliko EDIT FLOOR.', 'warn')
          return
        end
        load_floor_for_edit(floor)
      end

      def load_floor_for_edit(floor)
        data = FloorBuilder.data_from_group(floor)
        unless data
          status('Objekti nuk përmban metadata valide AJ_FLOOR.', 'error')
          return
        end
        @editing_group = floor
        @face_data = [data['face_data']]
        js('AJ.loadParams', data['params'])
        js('AJ.receiveStats', data['stats'])
        send_selection_state
        status('EDIT FLOOR aktiv. Ndrysho parametrat dhe kliko APPLY.', 'ok')
      end

      def copy_style
        floor = selected_floor_group
        unless floor
          status('Zgjidh një AJ Floor Group për COPY STYLE.', 'warn')
          return
        end
        data = FloorBuilder.data_from_group(floor)
        @copied_style = data && data['params']
        status(@copied_style ? 'Floor style u kopjua.' : 'Copy style dështoi.', @copied_style ? 'ok' : 'error')
      end

      def paste_style
        unless @copied_style
          status('Nuk ka style të kopjuar.', 'warn')
          return
        end
        faces = Sketchup.active_model.selection.grep(Sketchup::Face)
        if faces.empty?
          js('AJ.loadParams', @copied_style)
          status('Style u ngarkua në panel. Zgjidh Face dhe kliko APPLY.', 'info')
          return
        end
        @face_data = faces.map { |f| FaceData.capture(f) }
        @editing_group = nil
        js('AJ.loadParams', @copied_style)
        apply(JSON.generate(@copied_style))
      rescue StandardError => e
        status("Paste style dështoi: #{e.message}", 'error')
      end

      def optimize(payload)
        fd = current_face_data
        unless fd
          status('Zgjidh sipërfaqen para Optimize Layout.', 'warn')
          return
        end
        raw = parse_payload(payload)
        preset = Library.find(raw['preset_id'])
        options = FloorBuilder.evaluate_layout(fd, raw, preset)
        js('AJ.receiveOptimize', options)
        status('Optimizer gjeneroi 3 variantet më të mira sipas waste dhe minimum edge.', 'ok')
      rescue StandardError => e
        status("Optimize dështoi: #{e.message}", 'error')
      end

      def report
        floor = selected_floor_group
        unless floor
          status('Zgjidh një AJ Floor Group për raport.', 'warn')
          return
        end
        path = Reporter.save_for(floor)
        status("Raporti u ruajt: #{path}", 'ok') if path
      end

      def flip_side
        return unless current_face_data
        @face_data[0] = current_face_data.with_flip
        send_selection_state
        status('Normalja e dyshemesë u kthye (FLIP SIDE).', 'ok')
      end

      def import_material
        texture = Library.import_custom_material
        return unless texture
        js('AJ.receiveImportedMaterial', { 'texture' => texture, 'thumb' => "file:///#{File.join(Library::CUSTOM_TEXTURES, texture).tr('\\', '/')}" })
        status('Materiali u importua. Plotëso dimensionet reale dhe ruaje si My Floor.', 'ok')
      end

      def save_preset(payload)
        data = parse_payload(payload)
        record = Library.save_custom_preset(data)
        send_library
        js('AJ.selectPresetById', record['id'])
        status("Preset u ruajt: #{record['name']}", 'ok')
      rescue StandardError => e
        status("Ruajtja e preset-it dështoi: #{e.message}", 'error')
      end


      def start_four_point_boundary
        clear_preview(false)
        @editing_group = nil
        @four_point_tool = FourPointTool.new
        Sketchup.active_model.select_tool(@four_point_tool)
        js('AJ.receiveFourPointState', { 'active' => true, 'points' => 0 })
        status('CAKTO 4 PIKA: kliko 4 cepat e zonës. Të katër pikat do të projektohen në një plan unik.', 'info')
      rescue StandardError => e
        status("4-Pika dështoi: #{e.message}", 'error')
      end

      def finish_four_point_tool(tool)
        return unless tool && tool.equal?(@four_point_tool)
        if tool.points.length < 4
          status('Duhen saktësisht 4 pika për këtë mënyrë.', 'warn')
          return
        end
        fd = FaceData.from_polygon(tool.points.first(4), source_kind: 'four_point')
        @face_data = [fd]
        @editing_group = nil
        @four_point_tool = nil
        @pick_mode = :face
        Sketchup.active_model.select_tool(@tool ||= FloorTool.new)
        clear_preview(false)
        send_selection_state
        js('AJ.receiveFourPointState', { 'active' => false, 'points' => 4, 'ready' => true })
        js('AJ.refreshPreview', {})
        status("Zona me 4 pika u krijua: #{total_area_m2.round(3)} m². Zgjidh modelin dhe kliko APPLY.", 'ok')
      rescue StandardError => e
        @four_point_tool = nil
        Sketchup.active_model.select_tool(@tool ||= FloorTool.new)
        status("Forma me 4 pika dështoi: #{e.message}", 'error')
      end

      def cancel_four_point_tool(tool)
        return unless tool && tool.equal?(@four_point_tool)
        @four_point_tool = nil
        Sketchup.active_model.select_tool(@tool ||= FloorTool.new)
        js('AJ.receiveFourPointState', { 'active' => false, 'points' => 0 })
        status('Krijimi me 4 pika u anulua.', 'info')
      end

      def four_point_tool_state(point_count)
        js('AJ.receiveFourPointState', { 'active' => true, 'points' => point_count.to_i })
      end

      # InputPoint positions are returned in model coordinates. AJ Floor creates
      # geometry in model.active_entities, so convert through edit_transform when
      # the user is editing inside a group/component.
      def active_space_point(point)
        model = Sketchup.active_model
        tr = model.respond_to?(:edit_transform) ? model.edit_transform : Geom::Transformation.new
        point.transform(tr.inverse)
      rescue StandardError
        point.clone
      end

      def plane_from_pick(x, y, view)
        ph = view.pick_helper
        ph.do_pick(x, y)
        path = ph.path_at(0)
        face = path && path.reverse.find { |e| e.is_a?(Sketchup::Face) }
        return nil unless face
        fd = FaceData.capture(face, transform: pick_transform_to_active(ph, 0))
        [fd.origin.clone, fd.normal.clone]
      rescue StandardError
        nil
      end

      def model_space_point(point)
        model = Sketchup.active_model
        tr = model.respond_to?(:edit_transform) ? model.edit_transform : Geom::Transformation.new
        point.transform(tr)
      rescue StandardError
        point.clone
      end

      def model_space_points(points)
        Array(points).compact.map { |p| model_space_point(p) }
      end

      def pick_transform_to_active(pick_helper, index)
        picked = if pick_helper.respond_to?(:transformation_at)
                   pick_helper.transformation_at(index)
                 else
                   Geom::Transformation.new
                 end
        model = Sketchup.active_model
        edit = model.respond_to?(:edit_transform) ? model.edit_transform : Geom::Transformation.new
        edit.inverse * picked
      rescue StandardError
        Geom::Transformation.new
      end

      def send_skirting_library
        js('AJ.receiveSkirtingLibrary', SkirtingBuilder.models_for_ui)
      end

      def start_skirting(payload)
        raw = parse_payload(payload)
        params = SkirtingBuilder.normalize_params(raw)
        clear_preview(false)
        fd = current_face_data
        world_up = Geom::Vector3d.new(0, 0, 1)
        use_floor_plane = fd && fd.normal.dot(world_up).abs >= 0.5
        up = use_floor_plane ? fd.normal.clone : world_up
        up.reverse! if up.dot(world_up) < 0
        origin = use_floor_plane ? fd.origin : nil
        @skirting_tool = SkirtingTool.new(params, up, origin)
        Sketchup.active_model.select_tool(@skirting_tool)
        status('LLAJSNE MURI: kliko pikën e parë, pastaj pikat përgjatë murit. Double-click/ENTER për përfundim.', 'info')
      rescue StandardError => e
        status("Nisja e llajsnes dështoi: #{e.message}", 'error')
      end

      def finish_skirting
        unless @skirting_tool
          status('Aktivizo së pari VENDOS LLAJSNE.', 'warn')
          return
        end
        finish_skirting_tool(@skirting_tool)
      end

      def finish_skirting_tool(tool)
        return unless tool && tool.equal?(@skirting_tool)
        if tool.points.length < 2
          status('Duhen së paku 2 pika. Kliko pikat e murit dhe pastaj PËRFUNDO.', 'warn')
          return
        end
        model = Sketchup.active_model
        group = nil
        stats = nil
        Utils.operation(model, 'AJ Floor — Skirting') do
          group = model.active_entities.add_group
          stats = SkirtingBuilder.build(group, tool.points, tool.params, tool.up_vector)
        end
        model.selection.clear
        model.selection.add(group) if group && group.valid?
        @skirting_tool = nil
        model.select_tool(nil)
        js('AJ.receiveSkirtingStats', stats || {})
        status("Llajsne u krijua: #{stats['length_m']} m · #{stats['segments']} segmente · lartësi #{stats['height_mm']} mm.", 'ok')
      rescue StandardError => e
        status("Krijimi i llajsnes dështoi: #{e.message}", 'error')
        UI.messagebox("AJ FLOOR STUDIO PRO — LLAJSNE MURI

Krijimi dështoi:
#{e.message}

#{e.backtrace.first(6).join("
")}")
      end

      def undo_skirting_point
        unless @skirting_tool
          status('Nuk ka path aktiv të llajsnes.', 'warn')
          return
        end
        @skirting_tool.undo_point
        Sketchup.active_model.active_view.invalidate
      end

      def cancel_skirting
        cancel_skirting_tool(@skirting_tool) if @skirting_tool
      end

      def cancel_skirting_tool(tool)
        return unless tool && tool.equal?(@skirting_tool)
        @skirting_tool = nil
        Sketchup.active_model.select_tool(nil)
        js('AJ.receiveSkirtingState', { 'active' => false, 'points' => 0 })
        status('Vendosja e llajsnes u anulua.', 'info')
      end

      def skirting_tool_state(point_count)
        js('AJ.receiveSkirtingState', { 'active' => true, 'points' => point_count.to_i })
      end

      def selected_floor_group
        Sketchup.active_model.selection.find do |e|
          e.is_a?(Sketchup::Group) && FloorBuilder.floor_group?(e)
        end
      end

      def current_face_data
        @face_data && @face_data.first
      end

      def total_area_m2
        (@face_data || []).sum { |fd| fd.area_mm2 } / 1_000_000.0
      end

      def send_selection_state
        fd = current_face_data
        state = if fd
                  { 'selected' => true, 'count' => @face_data.length, 'area_m2' => total_area_m2.round(3), 'editing' => !!(@editing_group && @editing_group.valid?), 'source_kind' => fd.source_kind }
                else
                  { 'selected' => false, 'count' => 0, 'area_m2' => 0.0, 'editing' => false }
                end
        js('AJ.receiveSelection', state)
      end

      def parse_payload(payload)
        payload.is_a?(Hash) ? payload : Utils.parse_json(payload.to_s, {})
      end

      def status(message, type = 'info', quiet: false)
        Sketchup.status_text = message.to_s unless quiet
        js('AJ.status', { 'message' => message.to_s, 'type' => type }) if @dialog && @dialog.visible?
      rescue StandardError
        nil
      end

      def js(function_name, data)
        return unless @dialog
        @dialog.execute_script("#{function_name}(#{JSON.generate(data)})")
      rescue StandardError => e
        puts("AJ Floor JS bridge: #{e.message}")
      end
    end
  end
end
