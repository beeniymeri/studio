# frozen_string_literal: true

module AJ
  module FloorStudioPro
    module Clipper
      extend self

      EPS = 1.0e-9

      def ensure_ccw(poly)
        Utils.signed_polygon_area(poly) < 0 ? poly.reverse : poly
      end

      # Sutherland-Hodgman clipping. The clip polygon must be convex.
      def clip_convex(subject, clip_poly)
        output = subject.map { |p| [p[0].to_f, p[1].to_f] }
        clip = ensure_ccw(clip_poly)
        return [] if output.length < 3 || clip.length < 3

        clip.each_with_index do |a, i|
          b = clip[(i + 1) % clip.length]
          input = output
          output = []
          break if input.empty?
          s = input[-1]
          input.each do |e|
            e_inside = inside?(e, a, b)
            s_inside = inside?(s, a, b)
            if e_inside
              output << intersection(s, e, a, b) unless s_inside
              output << e
            elsif s_inside
              output << intersection(s, e, a, b)
            end
            s = e
          end
        end
        dedupe(output)
      end

      def inside?(p, a, b)
        ((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0])) >= -EPS
      end

      def intersection(s, e, a, b)
        x1, y1 = s
        x2, y2 = e
        x3, y3 = a
        x4, y4 = b
        den = (x1 - x2) * (y3 - y4) - (y1 - y2) * (x3 - x4)
        return e if den.abs < EPS
        det1 = x1 * y2 - y1 * x2
        det2 = x3 * y4 - y3 * x4
        px = (det1 * (x3 - x4) - (x1 - x2) * det2) / den
        py = (det1 * (y3 - y4) - (y1 - y2) * det2) / den
        [px, py]
      end

      def dedupe(poly)
        out = []
        poly.each do |p|
          next if out.any? && dist2(out[-1], p) < EPS * EPS
          out << p
        end
        out.pop if out.length > 2 && dist2(out[0], out[-1]) < EPS * EPS
        out
      end

      def dist2(a, b)
        (a[0] - b[0])**2 + (a[1] - b[1])**2
      end

      def intersections_for(unit_poly, triangles)
        ub = Utils.bbox2(unit_poly)
        pieces = []
        total = 0.0
        triangles.each do |tri|
          next unless Utils.bbox_overlap?(ub, Utils.bbox2(tri))
          clipped = clip_convex(unit_poly, tri)
          next if clipped.length < 3
          area = Utils.polygon_area(clipped)
          next if area < 1.0e-8
          pieces << clipped
          total += area
        end
        [pieces, total]
      end
    end
  end
end
