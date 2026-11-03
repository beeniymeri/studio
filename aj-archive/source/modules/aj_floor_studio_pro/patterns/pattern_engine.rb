# frozen_string_literal: true

module AJ
  module FloorStudioPro
    module PatternEngine
      extend self

      SUPPORTED_PATTERNS = %w[
        straight stagger_50 stagger_33 stagger_25 running_bond random_stagger
        diagonal_45 diagonal_30 diagonal_60 checkerboard quarter_turn ashlar
        herringbone double_herringbone chevron_30 chevron_45 chevron_60
        mosaic_grid hexagon modular basket_weave pinwheel windmill diamond
        european_fan bookmatch random
      ].freeze

      def placements(bounds, params, limit: nil)
        pattern = params['pattern'].to_s
        pattern = 'straight' if pattern.empty?
        case pattern
        when 'hexagon'
          hex_placements(bounds, params, limit)
        when 'herringbone', 'double_herringbone'
          herringbone_placements(bounds, params, limit)
        when 'chevron_30', 'chevron_45', 'chevron_60'
          chevron_placements(bounds, params, limit)
        when 'modular'
          modular_placements(bounds, params, limit)
        when 'basket_weave', 'pinwheel', 'windmill', 'european_fan'
          special_placements(bounds, params, limit)
        else
          grid_placements(bounds, params, limit)
        end
      end

      def grid_placements(bounds, params, limit)
        w = params['width'].to_f
        h = params['height'].to_f
        gap = [params['gap'].to_f, 0.0].max
        return [] if w <= 0 || h <= 0
        pattern = params['pattern'].to_s
        angle = params['rotation_rad'].to_f
        angle += case pattern
                 when 'diagonal_45', 'diamond' then Math::PI / 4.0
                 when 'diagonal_30' then Math::PI / 6.0
                 when 'diagonal_60' then Math::PI / 3.0
                 else 0.0
                 end

        # Rotate the room bbox corners into pattern space so enough cells are generated.
        corners = [[bounds[0], bounds[1]], [bounds[2], bounds[1]], [bounds[2], bounds[3]], [bounds[0], bounds[3]]]
        inv = -angle
        rc = corners.map { |p| Utils.rotate_xy(p[0], p[1], inv) }
        rb = Utils.bbox2(rc)
        sx = w + gap
        sy = h + gap
        margin = [w, h].max * 2.0 + gap
        min_x = rb[0] - margin
        max_x = rb[2] + margin
        min_y = rb[1] - margin
        max_y = rb[3] + margin

        start_x = min_x - ((min_x - params['start_x'].to_f) % sx)
        start_y = min_y - ((min_y - params['start_y'].to_f) % sy)
        rng = Random.new(params['seed'].to_i)
        out = []
        row = 0
        y = start_y
        while y <= max_y
          offset = case pattern
                   when 'stagger_50', 'running_bond', 'ashlar' then (row.odd? ? sx * 0.5 : 0.0)
                   when 'stagger_33' then (row % 3) * sx / 3.0
                   when 'stagger_25' then (row % 4) * sx / 4.0
                   when 'random_stagger', 'random' then rng.rand * sx
                   else 0.0
                   end
          x = start_x - offset
          col = 0
          while x <= max_x
            local_angle = angle
            pw = w
            ph = h
            if pattern == 'checkerboard' && (row + col).odd? && (w - h).abs > 1.0e-8
              local_angle += Math::PI / 2.0
              pw, ph = h, w
            elsif pattern == 'quarter_turn' && (row + col).odd?
              local_angle += Math::PI / 2.0
              pw, ph = h, w
            elsif pattern == 'bookmatch' && col.odd?
              local_angle += Math::PI
            end
            poly = rotated_rect(x, y, pw, ph, local_angle)
            out << placement(poly, pw, ph, local_angle, "r#{row}c#{col}", 'rect')
            return out if limit && out.length >= limit
            x += sx
            col += 1
          end
          y += sy
          row += 1
        end
        out
      end

      def herringbone_placements(bounds, params, limit)
        l = params['width'].to_f
        w = params['height'].to_f
        gap = [params['gap'].to_f, 0.0].max
        l, w = [l, w].max, [l, w].min
        return [] if l <= 0 || w <= 0
        base = params['rotation_rad'].to_f
        c = Math.sqrt(0.5)
        pitch = (l + w + gap) * c
        margin = l * 2.0
        min_x, min_y, max_x, max_y = bounds
        out = []
        i0 = ((min_x - margin) / pitch).floor - 2
        i1 = ((max_x + margin) / pitch).ceil + 2
        j0 = ((min_y - margin) / pitch).floor - 2
        j1 = ((max_y + margin) / pitch).ceil + 2
        key = 0
        (j0..j1).each do |j|
          (i0..i1).each do |i|
            ox = i * pitch
            oy = j * pitch
            a1 = base + Math::PI / 4.0
            p1 = rotated_rect(ox, oy, l, w, a1)
            out << placement(p1, l, w, a1, "h#{key}a", 'rect')
            return out if limit && out.length >= limit
            ex = ox + Math.cos(a1) * (l + gap)
            ey = oy + Math.sin(a1) * (l + gap)
            a2 = base + 3.0 * Math::PI / 4.0
            p2 = rotated_rect(ex, ey, l, w, a2)
            out << placement(p2, l, w, a2, "h#{key}b", 'rect')
            return out if limit && out.length >= limit
            if params['pattern'].to_s == 'double_herringbone'
              shiftx = Math.cos(a1 + Math::PI / 2.0) * (w + gap)
              shifty = Math.sin(a1 + Math::PI / 2.0) * (w + gap)
              out << placement(rotated_rect(ox + shiftx, oy + shifty, l, w, a1), l, w, a1, "h#{key}c", 'rect')
              return out if limit && out.length >= limit
            end
            key += 1
          end
        end
        out
      end

      def chevron_placements(bounds, params, limit)
        l = params['width'].to_f
        w = params['height'].to_f
        l, w = [l, w].max, [l, w].min
        return [] if l <= 0 || w <= 0
        pattern = params['pattern'].to_s
        deg = pattern[/\d+/].to_f
        deg = 45.0 if deg <= 0
        a = deg * Math::PI / 180.0
        base = params['rotation_rad'].to_f
        dx = [l * Math.cos(a), w].max
        dy = [w / [Math.cos(a), 0.2].max, w].max
        margin = l * 2.0
        min_x, min_y, max_x, max_y = bounds
        out = []
        row = 0
        y = min_y - margin
        key = 0
        while y <= max_y + margin
          x = min_x - margin
          while x <= max_x + margin
            a1 = base + a
            a2 = base - a
            p1 = rotated_rect(x, y, l, w, a1)
            tipx = x + Math.cos(a1) * l
            tipy = y + Math.sin(a1) * l
            p2 = rotated_rect(tipx, tipy, l, w, Math::PI + a2)
            out << placement(p1, l, w, a1, "c#{key}a", 'rect')
            return out if limit && out.length >= limit
            out << placement(p2, l, w, Math::PI + a2, "c#{key}b", 'rect')
            return out if limit && out.length >= limit
            x += dx * 2.0 + w
            key += 1
          end
          row += 1
          y += dy * 2.0
        end
        out
      end

      def hex_placements(bounds, params, limit)
        width = params['width'].to_f
        gap = [params['gap'].to_f, 0.0].max
        radius = [width - gap, width * 0.1].max / 2.0
        return [] if radius <= 0
        step_x = 1.5 * (radius + gap * 0.5)
        step_y = Math.sqrt(3.0) * (radius + gap * 0.5)
        angle = params['rotation_rad'].to_f
        margin = width * 2.0
        min_x, min_y, max_x, max_y = bounds
        out = []
        col = 0
        x = min_x - margin
        while x <= max_x + margin
          y = min_y - margin + (col.odd? ? step_y * 0.5 : 0.0)
          row = 0
          while y <= max_y + margin
            poly = 6.times.map do |i|
              aa = angle + i * Math::PI / 3.0
              [x + radius * Math.cos(aa), y + radius * Math.sin(aa)]
            end
            out << placement(poly, width, width, angle, "x#{col}y#{row}", 'hex')
            return out if limit && out.length >= limit
            y += step_y
            row += 1
          end
          x += step_x
          col += 1
        end
        out
      end

      def modular_placements(bounds, params, limit)
        # Repeating 4-unit module: A full, B half-width, C half-height, D quarter.
        w = params['width'].to_f
        h = params['height'].to_f
        gap = [params['gap'].to_f, 0.0].max
        angle = params['rotation_rad'].to_f
        return [] if w <= 0 || h <= 0
        module_w = w * 1.5 + gap * 2
        module_h = h * 1.5 + gap * 2
        min_x, min_y, max_x, max_y = bounds
        out = []
        y = min_y - module_h * 2
        key = 0
        while y <= max_y + module_h * 2
          x = min_x - module_w * 2
          while x <= max_x + module_w * 2
            units = [
              [x, y, w, h],
              [x + w + gap, y, w * 0.5, h],
              [x, y + h + gap, w, h * 0.5],
              [x + w + gap, y + h + gap, w * 0.5, h * 0.5]
            ]
            units.each_with_index do |u, i|
              poly = rotated_rect(u[0], u[1], u[2], u[3], angle)
              out << placement(poly, u[2], u[3], angle, "m#{key}_#{i}", 'rect')
              return out if limit && out.length >= limit
            end
            key += 1
            x += module_w
          end
          y += module_h
        end
        out
      end

      def special_placements(bounds, params, limit)
        # Geometry-safe decorative approximation using alternating orthogonal rectangles.
        p = params.merge('pattern' => 'quarter_turn')
        grid_placements(bounds, p, limit)
      end

      def rotated_rect(x, y, w, h, angle)
        c = Math.cos(angle)
        s = Math.sin(angle)
        ux = [c, s]
        uy = [-s, c]
        [
          [x, y],
          [x + ux[0] * w, y + ux[1] * w],
          [x + ux[0] * w + uy[0] * h, y + ux[1] * w + uy[1] * h],
          [x + uy[0] * h, y + uy[1] * h]
        ]
      end

      def placement(poly, w, h, angle, key, kind)
        {
          'polygon' => poly,
          'width' => w,
          'height' => h,
          'angle' => angle,
          'key' => key,
          'kind' => kind,
          'unit_area' => Utils.polygon_area(poly)
        }
      end
    end
  end
end
