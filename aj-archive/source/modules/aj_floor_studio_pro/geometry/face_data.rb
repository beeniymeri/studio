# frozen_string_literal: true

module AJ
  module FloorStudioPro
    class FaceData
      EPS = 1.0e-9

      attr_reader :origin, :xaxis, :yaxis, :normal, :axes, :triangles, :loops,
                  :area_mm2, :source_pid, :source_kind

      def initialize(hash)
        @origin = Geom::Point3d.new(hash.fetch('origin'))
        @xaxis = Geom::Vector3d.new(hash.fetch('xaxis')).normalize
        @yaxis = Geom::Vector3d.new(hash.fetch('yaxis')).normalize
        @normal = Geom::Vector3d.new(hash.fetch('normal')).normalize
        @axes = Geom::Transformation.axes(@origin, @xaxis, @yaxis, @normal)
        @triangles = hash.fetch('triangles', [])
        @loops = hash.fetch('loops', [])
        @area_mm2 = hash.fetch('area_mm2', 0.0).to_f
        @source_pid = hash['source_pid']
        @source_kind = (hash['source_kind'] || 'face').to_s
      end

      # Capture a SketchUp face into the coordinate space in which AJ Floor will
      # create geometry. +transform+ maps the Face's local coordinates into that
      # target space. This makes picking faces inside transformed groups/components
      # reliable instead of assuming that every Face is already in model axes.
      def self.capture(face, flip: false, transform: nil)
        raise ArgumentError, 'Face required' unless face.is_a?(Sketchup::Face)

        tr = transform || Geom::Transformation.new
        outer_world = face.outer_loop.vertices.map { |v| v.position.transform(tr) }
        raise ArgumentError, 'Face boundary is invalid.' if outer_world.length < 3

        normal = polygon_normal(outer_world)
        if normal.length < EPS
          normal = face.normal.clone
          normal.transform!(tr) if normal.respond_to?(:transform!)
        end
        raise ArgumentError, 'Face normal is invalid.' if normal.length < EPS
        normal.normalize!
        normal.reverse! if flip

        xaxis = longest_projected_edge(outer_world, normal)
        yaxis = normal.cross(xaxis)
        yaxis.normalize!

        origin = outer_world.first
        axes = Geom::Transformation.axes(origin, xaxis, yaxis, normal)
        inv = axes.inverse

        loops = face.loops.map do |loop|
          {
            'outer' => loop.outer?,
            'points' => loop.vertices.map do |v|
              p = v.position.transform(tr).transform(inv)
              [p.x.to_f, p.y.to_f]
            end
          }
        end

        mesh = face.mesh(0)
        triangles = []
        mesh.polygons.each do |poly_indices|
          pts = poly_indices.map do |idx|
            p = mesh.point_at(idx.abs).transform(tr).transform(inv)
            [p.x.to_f, p.y.to_f]
          end
          next if pts.length < 3
          if pts.length == 3
            triangles << pts
          else
            (1...(pts.length - 1)).each { |i| triangles << [pts[0], pts[i], pts[i + 1]] }
          end
        end

        area_in2 = triangles.sum { |tri| polygon_area_2d(tri) }
        new(
          'origin' => origin.to_a,
          'xaxis' => xaxis.to_a,
          'yaxis' => yaxis.to_a,
          'normal' => normal.to_a,
          'triangles' => triangles,
          'loops' => loops,
          'area_mm2' => area_in2 * 25.4 * 25.4,
          'source_pid' => (face.persistent_id if face.respond_to?(:persistent_id)),
          'source_kind' => 'face'
        )
      end

      # Creates a virtual floor boundary from points clicked by the user. The
      # points are projected to ONE plane before triangulation so every generated
      # laminate/tile starts at exactly the same elevation.
      def self.from_polygon(points, preferred_normal: nil, source_kind: 'four_point')
        pts = dedupe_points(points)
        raise ArgumentError, 'Duhen së paku 3 pika të ndryshme.' if pts.length < 3

        normal = polygon_normal(pts)
        raise ArgumentError, 'Pikat nuk formojnë një plan valid.' if normal.length < EPS
        normal.normalize!

        if preferred_normal && preferred_normal.length > EPS
          pref = preferred_normal.clone
          pref.normalize!
          normal.reverse! if normal.dot(pref) < 0
        elsif normal.z.abs >= 0.35 && normal.z < 0
          # For typical floor drawing keep the finished side upward.
          normal.reverse!
        end

        origin = pts.first.clone
        projected = pts.map do |p|
          q = p.clone
          d = (q - origin).dot(normal)
          q.offset(normal, -d)
        end

        xaxis = longest_projected_edge(projected, normal)
        yaxis = normal.cross(xaxis)
        yaxis.normalize!
        axes = Geom::Transformation.axes(origin, xaxis, yaxis, normal)
        inv = axes.inverse
        local = projected.map do |p|
          q = p.transform(inv)
          [q.x.to_f, q.y.to_f]
        end

        if signed_polygon_area_2d(local) < 0
          local.reverse!
          projected.reverse!
        end

        triangles = triangulate_2d(local)
        raise ArgumentError, 'Forma me 4 pika është e kryqëzuar ose jo valide.' if triangles.empty?
        area_in2 = triangles.sum { |tri| polygon_area_2d(tri) }
        raise ArgumentError, 'Sipërfaqja e formës është shumë e vogël.' if area_in2 <= EPS

        new(
          'origin' => origin.to_a,
          'xaxis' => xaxis.to_a,
          'yaxis' => yaxis.to_a,
          'normal' => normal.to_a,
          'triangles' => triangles,
          'loops' => [{ 'outer' => true, 'points' => local }],
          'area_mm2' => area_in2 * 25.4 * 25.4,
          'source_pid' => nil,
          'source_kind' => source_kind
        )
      end

      def to_h
        {
          'origin' => @origin.to_a,
          'xaxis' => @xaxis.to_a,
          'yaxis' => @yaxis.to_a,
          'normal' => @normal.to_a,
          'triangles' => @triangles,
          'loops' => @loops,
          'area_mm2' => @area_mm2,
          'source_pid' => @source_pid,
          'source_kind' => @source_kind
        }
      end

      def bounds
        pts = @triangles.flatten(1)
        return [0.0, 0.0, 0.0, 0.0] if pts.empty?
        xs = pts.map { |p| p[0] }
        ys = pts.map { |p| p[1] }
        [xs.min, ys.min, xs.max, ys.max]
      end

      def point_world(x, y, z = 0.0)
        Geom::Point3d.new(x, y, z).transform(@axes)
      end

      def with_flip
        h = to_h
        n = @normal.clone
        n.reverse!
        y = @yaxis.clone
        y.reverse!
        h['normal'] = n.to_a
        h['yaxis'] = y.to_a
        # Keep the same real-world boundary while switching finished side.
        h['triangles'] = @triangles.map { |tri| tri.map { |p| [p[0], -p[1]] } }
        h['loops'] = @loops.map do |loop|
          { 'outer' => loop['outer'], 'points' => loop['points'].map { |p| [p[0], -p[1]] } }
        end
        self.class.new(h)
      end

      class << self
        def polygon_normal(points)
          # Newell method: stable for arbitrary planar polygons.
          nx = ny = nz = 0.0
          points.each_with_index do |p, i|
            q = points[(i + 1) % points.length]
            nx += (p.y - q.y) * (p.z + q.z)
            ny += (p.z - q.z) * (p.x + q.x)
            nz += (p.x - q.x) * (p.y + q.y)
          end
          Geom::Vector3d.new(nx, ny, nz)
        end

        def longest_projected_edge(points, normal)
          vectors = points.each_with_index.map do |p, i|
            q = points[(i + 1) % points.length]
            q - p
          end
          v = vectors.max_by(&:length) || Geom::Vector3d.new(1, 0, 0)
          dot = v.dot(normal)
          v = v - Geom::Vector3d.new(normal.x * dot, normal.y * dot, normal.z * dot)
          if v.length < EPS
            helper = normal.parallel?(Geom::Vector3d.new(1, 0, 0)) ? Geom::Vector3d.new(0, 1, 0) : Geom::Vector3d.new(1, 0, 0)
            hdot = helper.dot(normal)
            v = helper - Geom::Vector3d.new(normal.x * hdot, normal.y * hdot, normal.z * hdot)
          end
          v.normalize!
          v
        end

        def dedupe_points(points)
          out = []
          Array(points).each do |p|
            q = p.is_a?(Geom::Point3d) ? p.clone : Geom::Point3d.new(p)
            next if out.any? && out.last.distance(q) < 1.0e-6
            out << q
          end
          out.pop if out.length > 2 && out.first.distance(out.last) < 1.0e-6
          out
        end

        def signed_polygon_area_2d(poly)
          sum = 0.0
          poly.each_with_index do |p, i|
            q = poly[(i + 1) % poly.length]
            sum += p[0] * q[1] - q[0] * p[1]
          end
          sum * 0.5
        end

        def polygon_area_2d(poly)
          signed_polygon_area_2d(poly).abs
        end

        def point_in_triangle?(p, a, b, c)
          cross = lambda { |u, v, w| (v[0] - u[0]) * (w[1] - u[1]) - (v[1] - u[1]) * (w[0] - u[0]) }
          c1 = cross.call(a, b, p)
          c2 = cross.call(b, c, p)
          c3 = cross.call(c, a, p)
          has_neg = c1 < -EPS || c2 < -EPS || c3 < -EPS
          has_pos = c1 > EPS || c2 > EPS || c3 > EPS
          !(has_neg && has_pos)
        end

        def triangulate_2d(poly)
          return [poly] if poly.length == 3
          work = poly.map { |p| [p[0].to_f, p[1].to_f] }
          work.reverse! if signed_polygon_area_2d(work) < 0
          indices = (0...work.length).to_a
          result = []
          guard = 0
          while indices.length > 3 && guard < 1000
            ear_found = false
            indices.each_with_index do |idx, pos|
              prev = indices[(pos - 1) % indices.length]
              nxt = indices[(pos + 1) % indices.length]
              a = work[prev]
              b = work[idx]
              c = work[nxt]
              cross = (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0])
              next if cross <= EPS
              contains = indices.any? do |test|
                next false if test == prev || test == idx || test == nxt
                point_in_triangle?(work[test], a, b, c)
              end
              next if contains
              result << [a, b, c]
              indices.delete_at(pos)
              ear_found = true
              break
            end
            break unless ear_found
            guard += 1
          end
          result << indices.map { |i| work[i] } if indices.length == 3
          result
        end
      end
    end
  end
end
