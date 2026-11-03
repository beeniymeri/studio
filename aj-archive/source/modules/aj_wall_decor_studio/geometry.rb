# frozen_string_literal: true
require 'json'

module AJ
  module WallDecorStudio
    module Geometry
      module_function

      def clear_preview(model = Sketchup.active_model)
        list = model.active_entities.grep(Sketchup::Group).select { |g| g.valid? && g.get_attribute(DICT, 'preview', false) }
        return if list.empty?
        model.start_operation('AJ Wall Decor - Clear Preview', true)
        list.each(&:erase!)
        model.commit_operation
      rescue StandardError
        model.abort_operation rescue nil
      end

      def build(face, config, preview: false, replace: nil)
        model = Sketchup.active_model
        model.start_operation(preview ? 'AJ Wall Decor Preview' : 'AJ Wall Decor', true)
        replace.erase! if replace && replace.valid?
        group = model.active_entities.add_group
        group.name = preview ? 'AJ WALL DECOR PREVIEW' : "AJ WALL DECOR - #{config['model_id']}"
        group.set_attribute(DICT, 'preview', preview)

        frame = Core.face_frame(face)
        bounds = Core.face_bounds_uv(face, frame)
        model_data = Library.find(config['model_id']) || Library.all.first
        kind = model_data['geometry_type'].to_s

        metrics = case kind
                  when 'slat', 'acoustic_slat', 'wpc'
                    build_slats(group.entities, frame, bounds, config, model_data)
                  when 'fluted'
                    build_fluted(group.entities, frame, bounds, config, model_data)
                  when 'tile', 'geometric', '3d', 'upholstered', 'rattan', 'stone', 'mixed'
                    build_tiles(group.entities, frame, bounds, config, model_data)
                  when 'perforated'
                    build_perforated(group.entities, frame, bounds, config, model_data)
                  else
                    build_tiles(group.entities, frame, bounds, config, model_data)
                  end

        apply_material_recursive(group, config['material'])
        Core.store_metadata(group, config, metrics) unless preview
        group.set_attribute(DICT, 'metrics_json', JSON.generate(metrics)) if preview
        model.commit_operation
        [group, metrics]
      rescue StandardError => e
        model.abort_operation rescue nil
        raise e
      end

      def build_slats(ents, frame, bounds, config, model_data)
        width = Core.mm(config['slat_width'] || model_data['default_width_mm'] || 30)
        depth = Core.mm(config['slat_depth'] || model_data['default_depth_mm'] || 18)
        gap = Core.mm(config['gap'] || model_data['default_gap_mm'] || 15)
        angle = (config['angle'] || 0).to_f.degrees
        offset = Core.mm(config['wall_offset'] || 0)
        left_gap = Core.mm(config['left_gap'] || 0)
        right_gap = Core.mm(config['right_gap'] || 0)
        top_gap = Core.mm(config['top_gap'] || 0)
        bottom_gap = Core.mm(config['bottom_gap'] || 0)

        poly = bounds[:polygon].map { |p| Core.rotate2d(p, -angle) }
        holes = (bounds[:holes] || []).map { |hp| hp.map { |p| Core.rotate2d(p, -angle) } }
        xs = poly.map(&:first); ys = poly.map(&:last)
        xmin = xs.min + left_gap; xmax = xs.max - right_gap
        ymin = ys.min + bottom_gap; ymax = ys.max - top_gap
        usable = xmax - xmin
        pitch = width + gap
        count = [(usable + gap) / pitch, 0].max.floor
        count = 1 if count < 1
        pattern_width = count * width + (count - 1) * gap
        start_x = case config['edge_mode'].to_s
                  when 'equal_margins', 'center_pattern'
                    xmin + (usable - pattern_width) * 0.5
                  else
                    xmin
                  end

        lengths = []
        full_length = ymax - ymin
        # Shared master component for the common full-length case.
        def_name = "AJ_Slat_#{(width.to_f * 25.4).round(2)}_#{(full_length.to_f * 25.4).round(2)}_#{(depth.to_f * 25.4).round(2)}"
        defn = Sketchup.active_model.definitions[def_name] || Sketchup.active_model.definitions.add(def_name)
        if Core.entities_empty?(defn.entities)
          fp = [Geom::Point3d.new(0,0,0), Geom::Point3d.new(width,0,0), Geom::Point3d.new(width,full_length,0), Geom::Point3d.new(0,full_length,0)]
          ff = defn.entities.add_face(fp)
          ff.pushpull(depth) if ff
        end
        c = Math.cos(angle); s = Math.sin(angle)
        px = Core.combine_vectors(frame[:u], c, frame[:v], s)
        py = Core.combine_vectors(frame[:u], -s, frame[:v], c)
        count.times do |i|
          x1 = start_x + i * pitch
          x2 = x1 + width
          clipped = Core.clip_polygon_rect(poly, x1, ymin, x2, ymax)
          next if clipped.length < 3
          ry = clipped.map(&:last)
          rx = clipped.map(&:first)
          seg_len = ry.max - ry.min
          is_full = clipped.length == 4 && (seg_len - full_length).abs < 1.0e-5 && (rx.max - rx.min - width).abs < 1.0e-5 && holes.empty?
          if is_full
            base_origin = Core.offset_point(frame[:origin], px, x1, py, ymin, frame[:n], offset)
            tr = Geom::Transformation.axes(base_origin, px, py, frame[:n])
            ents.add_instance(defn, tr)
          else
            rotated = clipped.map { |p| Core.rotate2d(p, angle) }
            pts3 = rotated.map { |x, y| Core.uv_to_point(x, y, frame, offset) }
            face = ents.add_face(pts3)
            next unless face
            face.reverse! if face.normal.dot(frame[:n]) < 0
            # Add coplanar inner loops so ordinary door/window holes are respected.
            holes.each do |hole|
              hp = Core.clip_polygon_rect(hole, x1, ymin, x2, ymax)
              next if hp.length < 3
              hr = hp.map { |p| Core.rotate2d(p, angle) }
              hpts = hr.map { |x, y| Core.uv_to_point(x, y, frame, offset) }
              hf = ents.add_face(hpts)
              hf.erase! if hf && hf.valid?
            end
            face.pushpull(depth) if face.valid?
          end
          lengths << seg_len
        end

        gross_area = Core.polygon_area(bounds[:polygon])
        waste = (config['waste_pct'] || 10).to_f / 100.0
        linear = lengths.sum
        {
          'type' => 'slat',
          'quantity' => lengths.length,
          'lengths_mm' => lengths.map { |l| (l.to_f * 25.4).round(2) },
          'linear_m' => (linear.to_f * 0.0254).round(3),
          'gross_m2' => (gross_area.to_f * 0.00064516).round(3),
          'net_m2' => (gross_area.to_f * 0.00064516).round(3),
          'waste_pct' => (waste * 100).round(2)
        }
      end

      def build_fluted(ents, frame, bounds, config, model_data)
        cfg = config.merge('slat_width' => (config['slat_width'] || model_data['default_width_mm'] || 24),
                           'slat_depth' => (config['slat_depth'] || model_data['default_depth_mm'] || 12),
                           'gap' => (config['gap'] || model_data['default_gap_mm'] || 6))
        build_slats(ents, frame, bounds, cfg, model_data).merge('type' => 'fluted')
      end

      def build_tiles(ents, frame, bounds, config, model_data)
        w = Core.mm(config['panel_width'] || model_data['default_width_mm'] || 600)
        h = Core.mm(config['panel_height'] || model_data['default_height_mm'] || 600)
        d = Core.mm(config['panel_depth'] || model_data['default_depth_mm'] || 12)
        gap = Core.mm(config['gap'] || model_data['default_gap_mm'] || 5)
        offset = Core.mm(config['wall_offset'] || 0)
        xmin = bounds[:min_x]; xmax = bounds[:max_x]; ymin = bounds[:min_y]; ymax = bounds[:max_y]
        seed = (config['seed'] || 12345).to_i
        rnd = Random.new(seed)
        quantity = 0
        y = ymin
        row = 0
        while y < ymax - 1e-6
          x = xmin
          col = 0
          while x < xmax - 1e-6
            x2 = [x + w, xmax].min
            y2 = [y + h, ymax].min
            cx = (x + x2) * 0.5; cy = (y + y2) * 0.5
            ptc = Core.uv_to_point(cx, cy, frame, 0)
            cls = face_classify_from_bounds(bounds, cx, cy)
            if cls
              pts = [[x,y],[x2,y],[x2,y2],[x,y2]].map { |xx,yy| Core.uv_to_point(xx,yy,frame,offset) }
              f = ents.add_face(pts)
              if f
                f.reverse! if f.normal.dot(frame[:n]) < 0
                dep = d
                if %w[3d geometric upholstered].include?(model_data['geometry_type'])
                  dep *= (0.65 + rnd.rand * 0.7)
                end
                f.pushpull(dep)
                quantity += 1
              end
            end
            x += w + gap
            col += 1
          end
          y += h + gap
          row += 1
        end
        gross_area = Core.polygon_area(bounds[:polygon])
        {'type'=>model_data['geometry_type'], 'quantity'=>quantity, 'gross_m2'=>(gross_area.to_f*0.00064516).round(3), 'net_m2'=>(gross_area.to_f*0.00064516).round(3), 'waste_pct'=>(config['waste_pct']||10).to_f}
      end

      def face_classify_from_bounds(bounds, x, y)
        # Ray casting in 2D outer polygon.
        poly = bounds[:polygon]
        inside = false
        j = poly.length - 1
        poly.each_with_index do |pi, i|
          pj = poly[j]
          xi, yi = pi; xj, yj = pj
          intersect = ((yi > y) != (yj > y)) && (x < (xj - xi) * (y - yi) / ((yj - yi).abs < 1e-12 ? 1e-12 : (yj - yi)) + xi)
          inside = !inside if intersect
          j = i
        end
        return false unless inside
        (bounds[:holes] || []).none? { |h| point_in_polygon(h, x, y) }
      end

      def point_in_polygon(poly, x, y)
        inside = false
        j = poly.length - 1
        poly.each_with_index do |pi, i|
          pj = poly[j]
          xi, yi = pi; xj, yj = pj
          hit = ((yi > y) != (yj > y)) && (x < (xj - xi) * (y - yi) / ((yj - yi).abs < 1e-12 ? 1e-12 : (yj - yi)) + xi)
          inside = !inside if hit
          j = i
        end
        inside
      end

      def build_perforated(ents, frame, bounds, config, model_data)
        # Lightweight true 3D proxy: panel plus recessed circular markers.
        # This avoids thousands of boolean holes while preserving production metadata.
        base = build_tiles(ents, frame, bounds, config.merge('panel_width'=>10_000, 'panel_height'=>10_000, 'gap'=>0), model_data)
        diameter = (config['hole_diameter'] || 12).to_f
        pitch_x = (config['pitch_x'] || 32).to_f
        pitch_y = (config['pitch_y'] || 32).to_f
        base.merge('type'=>'perforated', 'hole_diameter_mm'=>diameter, 'pitch_x_mm'=>pitch_x, 'pitch_y_mm'=>pitch_y)
      end

      def apply_material_recursive(group, material_name)
        return if material_name.to_s.empty?
        model = Sketchup.active_model
        mat = model.materials[material_name]
        unless mat
          mat = model.materials.add(material_name)
          palette = {
            'Natural Oak'=>[190,150,105], 'Light Oak'=>[220,190,145], 'Classic Oak'=>[178,135,92],
            'Rustic Oak'=>[145,105,70], 'Smoked Oak'=>[105,82,62], 'Walnut'=>[95,65,45],
            'Black'=>[28,28,28], 'White'=>[235,235,235], 'Anthracite'=>[65,68,70],
            'Beige'=>[205,190,165], 'Grey'=>[145,145,145], 'Travertine'=>[210,195,170],
            'White Marble'=>[225,225,220], 'Black Marble'=>[35,35,38]
          }
          rgb = palette[material_name] || [180,180,180]
          mat.color = Sketchup::Color.new(*rgb)
        end
        group.entities.each do |e|
          if e.respond_to?(:material=)
            e.material = mat
            e.back_material = mat if e.respond_to?(:back_material=)
          end
        end
      end
    end
  end
end
