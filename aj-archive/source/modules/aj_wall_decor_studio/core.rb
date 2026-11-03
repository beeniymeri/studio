# frozen_string_literal: true
require 'json'

module AJ
  module WallDecorStudio
    DICT = 'AJ_WALL_DECOR'.freeze
    KEY_FLAG = 'AJ_WALL_DECOR'.freeze

    module Core
      module_function

      def mm(v)
        v.to_f.mm
      end

      # SketchUp's Geom::Vector3d#* is not scalar multiplication in all supported
      # SketchUp/Ruby API versions. Keep every scalar-vector operation explicit.
      def scale_vector(vector, scalar)
        s = scalar.to_f
        Geom::Vector3d.new(vector.x * s, vector.y * s, vector.z * s)
      end

      def combine_vectors(a, a_scale, b, b_scale)
        av = scale_vector(a, a_scale)
        bv = scale_vector(b, b_scale)
        Geom::Vector3d.new(av.x + bv.x, av.y + bv.y, av.z + bv.z)
      end

      def offset_point(point, *vector_scalar_pairs)
        x = point.x.to_f
        y = point.y.to_f
        z = point.z.to_f
        vector_scalar_pairs.each_slice(2) do |vector, scalar|
          next unless vector
          s = scalar.to_f
          x += vector.x * s
          y += vector.y * s
          z += vector.z * s
        end
        Geom::Point3d.new(x, y, z)
      end

      # Sketchup::Entities is iterable, but it does not implement Ruby's Array#empty?
      # consistently across SketchUp versions. Use only the API-guaranteed #each path.
      def entities_empty?(entities)
        entities.each { |_entity| return false }
        true
      end

      def selected_face(model = Sketchup.active_model)
        entity = model.selection.find { |e| e.is_a?(Sketchup::Face) }
        return entity if entity
        nil
      end

      def selected_decor(model = Sketchup.active_model)
        model.selection.find do |e|
          (e.is_a?(Sketchup::Group) || e.is_a?(Sketchup::ComponentInstance)) &&
            e.get_attribute(DICT, KEY_FLAG, false)
        end
      end

      def face_by_pid(pid, model = Sketchup.active_model)
        return nil unless pid
        model.find_entity_by_persistent_id(pid.to_i)
      rescue StandardError
        nil
      end

      def face_frame(face)
        n = face.normal.normalize
        world_z = Geom::Vector3d.new(0, 0, 1)
        # Wall-like face: vertical axis is projected global Z.
        if n.dot(world_z).abs < 0.95
          projection = scale_vector(n, world_z.dot(n))
          v = Geom::Vector3d.new(world_z.x - projection.x, world_z.y - projection.y, world_z.z - projection.z)
          v.normalize!
          u = v.cross(n)
          u.normalize!
        else
          # Ceiling / floor: use longest outer-loop edge as local X.
          edge = face.outer_loop.edges.max_by(&:length)
          u = edge ? edge.line[1].normalize : Geom::Vector3d.new(1, 0, 0)
          v = n.cross(u)
          v.normalize!
        end
        origin = face.outer_loop.vertices.first.position
        { origin: origin, u: u, v: v, n: n }
      end

      def point_to_uv(point, frame)
        vec = point - frame[:origin]
        [vec.dot(frame[:u]), vec.dot(frame[:v])]
      end

      def uv_to_point(x, y, frame, offset = 0.0)
        offset_point(frame[:origin], frame[:u], x, frame[:v], y, frame[:n], offset)
      end

      def face_bounds_uv(face, frame)
        pts = face.outer_loop.vertices.map { |v| point_to_uv(v.position, frame) }
        xs = pts.map(&:first)
        ys = pts.map(&:last)
        holes = face.loops.reject(&:outer?).map { |lp| lp.vertices.map { |v| point_to_uv(v.position, frame) } }
        { min_x: xs.min, max_x: xs.max, min_y: ys.min, max_y: ys.max, polygon: pts, holes: holes }
      end

      def polygon_area(poly)
        return 0.0 if poly.length < 3
        sum = 0.0
        poly.each_with_index do |(x1, y1), i|
          x2, y2 = poly[(i + 1) % poly.length]
          sum += x1 * y2 - x2 * y1
        end
        sum.abs * 0.5
      end

      def rotate2d(point, angle_rad, cx = 0.0, cy = 0.0)
        x, y = point
        dx = x - cx
        dy = y - cy
        c = Math.cos(angle_rad)
        s = Math.sin(angle_rad)
        [cx + dx * c - dy * s, cy + dx * s + dy * c]
      end

      # Clips subject polygon against an axis-aligned rectangle.
      # Works well for the wall polygons typically used by this module.
      def clip_polygon_rect(poly, xmin, ymin, xmax, ymax)
        out = poly
        out = clip_edge(out, ->(p) { p[0] >= xmin }, ->(a, b) { intersect_x(a, b, xmin) })
        out = clip_edge(out, ->(p) { p[0] <= xmax }, ->(a, b) { intersect_x(a, b, xmax) })
        out = clip_edge(out, ->(p) { p[1] >= ymin }, ->(a, b) { intersect_y(a, b, ymin) })
        out = clip_edge(out, ->(p) { p[1] <= ymax }, ->(a, b) { intersect_y(a, b, ymax) })
        out
      end

      def clip_edge(poly, inside, intersect)
        return [] if poly.empty?
        result = []
        prev = poly[-1]
        prev_in = inside.call(prev)
        poly.each do |curr|
          curr_in = inside.call(curr)
          if curr_in
            result << intersect.call(prev, curr) unless prev_in
            result << curr
          elsif prev_in
            result << intersect.call(prev, curr)
          end
          prev = curr
          prev_in = curr_in
        end
        result
      end

      def intersect_x(a, b, x)
        dx = b[0] - a[0]
        return [x, a[1]] if dx.abs < 1.0e-9
        t = (x - a[0]) / dx
        [x, a[1] + t * (b[1] - a[1])]
      end

      def intersect_y(a, b, y)
        dy = b[1] - a[1]
        return [a[0], y] if dy.abs < 1.0e-9
        t = (y - a[1]) / dy
        [a[0] + t * (b[0] - a[0]), y]
      end

      def safe_name(text)
        text.to_s.gsub(/[^0-9A-Za-z_\-]+/, '_')
      end

      def store_metadata(entity, config, metrics = {})
        entity.set_attribute(DICT, KEY_FLAG, true)
        entity.set_attribute(DICT, 'version', AJ::WallDecorStudio::EXTENSION_VERSION) if AJ::WallDecorStudio.const_defined?(:EXTENSION_VERSION)
        entity.set_attribute(DICT, 'config_json', JSON.generate(config))
        entity.set_attribute(DICT, 'metrics_json', JSON.generate(metrics))
        entity.set_attribute(DICT, 'model_id', config['model_id'])
        entity.set_attribute(DICT, 'pattern', config['pattern'])
        entity.set_attribute(DICT, 'material_id', config['material'])
        entity.set_attribute(DICT, 'source_face_pid', config['face_pid'])
      end

      def read_metadata(entity)
        cfg = JSON.parse(entity.get_attribute(DICT, 'config_json', '{}')) rescue {}
        met = JSON.parse(entity.get_attribute(DICT, 'metrics_json', '{}')) rescue {}
        [cfg, met]
      end
    end
  end
end
