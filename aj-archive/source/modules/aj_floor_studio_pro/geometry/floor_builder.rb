# frozen_string_literal: true

module AJ
  module FloorStudioPro
    module FloorBuilder
      extend self

      MAX_REAL_UNITS = 5000
      MAX_PREVIEW_UNITS = 1200
      DICT = 'AJ_FLOOR_STUDIO_PRO'

      def normalize_params(raw, preset = nil)
        p = raw.dup
        p['preset_id'] ||= preset && preset['id']
        p['name'] ||= preset && preset['name']
        p['width_mm'] = positive(p['width_mm'], preset && preset['width_mm'], 600.0)
        p['height_mm'] = positive(p['height_mm'], preset && preset['height_mm'], 600.0)
        p['thickness_mm'] = positive(p['thickness_mm'], preset && preset['thickness_mm'], 10.0)
        p['gap_mm'] = [Utils.safe_float(p['gap_mm'], 2.0), 0.0].max
        p['rotation_deg'] = Utils.safe_float(p['rotation_deg'], 0.0) % 360.0
        p['pattern'] = p['pattern'].to_s.empty? ? (preset && preset['default_pattern']).to_s : p['pattern'].to_s
        p['pattern'] = 'straight' if p['pattern'].empty?
        p['start_x_mm'] = Utils.safe_float(p['start_x_mm'], 0.0)
        p['start_y_mm'] = Utils.safe_float(p['start_y_mm'], 0.0)
        p['seed'] = Utils.safe_int(p['seed'], 12345)
        p['waste_manual_pct'] = [Utils.safe_float(p['waste_manual_pct'], 0.0), 0.0].max
        p['price'] = Utils.safe_float(p['price'], preset && preset['price'] || 0.0)
        p['price_unit'] = (p['price_unit'] || preset && preset['price_unit'] || 'm2').to_s
        p['pieces_per_box'] = [Utils.safe_int(p['pieces_per_box'], preset && preset['pieces_per_box'] || 1), 1].max
        p['area_per_box'] = [Utils.safe_float(p['area_per_box'], preset && preset['area_per_box'] || 0.0), 0.0].max
        p['installation_per_m2'] = [Utils.safe_float(p['installation_per_m2'], 0.0), 0.0].max
        p['grout_color'] = (p['grout_color'] || 'grey').to_s
        p['quality'] = (p['quality'] || 'balanced').to_s
        p['geometry_mode'] = (p['geometry_mode'] || '3d').to_s
        p['z_offset_mm'] = Utils.safe_float(p['z_offset_mm'], 0.0)
        # One common source plane for every generated unit. This is deliberately
        # locked so a rotated/staggered plank can never receive its own Z value.
        p['level_lock'] = true
        p['room_name'] = p['room_name'].to_s.empty? ? 'Room' : p['room_name'].to_s
        p['minimum_edge_mm'] = [Utils.safe_float(p['minimum_edge_mm'], 0.0), 0.0].max
        p['expansion_gap_mm'] = [Utils.safe_float(p['expansion_gap_mm'], 0.0), 0.0].max
        p['underlay'] = (p['underlay'] || 'none').to_s
        p['mode'] = (p['mode'] || 'design').to_s
        p
      end

      def internal_params(params)
        {
          'width' => params['width_mm'].to_f.mm.to_f,
          'height' => params['height_mm'].to_f.mm.to_f,
          'gap' => params['gap_mm'].to_f.mm.to_f,
          'rotation_rad' => params['rotation_deg'].to_f * Math::PI / 180.0,
          'pattern' => params['pattern'],
          'start_x' => params['start_x_mm'].to_f.mm.to_f,
          'start_y' => params['start_y_mm'].to_f.mm.to_f,
          'seed' => params['seed'].to_i
        }
      end

      def build(group, face_data, raw_params, preset = nil)
        params = normalize_params(raw_params, preset)
        ip = internal_params(params)
        bounds = face_data.bounds
        placements = PatternEngine.placements(bounds, ip, limit: MAX_REAL_UNITS + 1)
        if placements.length > MAX_REAL_UNITS
          return build_proxy(group, face_data, params, preset, placements.length)
        end

        model = Sketchup.active_model
        entities = group.entities
        floor_mat = MaterialManager.floor_material(model, preset, params)
        grout_mat = MaterialManager.grout_material(model, params['grout_color'])
        z = params['z_offset_mm'].to_f.mm.to_f
        thickness = params['geometry_mode'] == '3d' ? params['thickness_mm'].to_f.mm.to_f : 0.0

        # The grout plane is independent from plank placement. Every plank/tile uses
        # the exact same +z+ base plane; no row/rotation dependent elevation.
        grout_z = thickness > 0.0 ? z + 0.01.mm.to_f : z - 0.001.mm.to_f
        add_grout_base(entities, face_data, grout_mat, grout_z) if params['gap_mm'].to_f > 0.0

        rect_def_cache = {}
        full_count = 0
        cut_count = 0
        touched_count = 0
        nominal_area_in2 = 0.0
        covered_area_in2 = 0.0
        cut_map = Hash.new(0)

        placements.each do |pl|
          pieces, area = Clipper.intersections_for(pl['polygon'], face_data.triangles)
          next if area <= 1.0e-8
          touched_count += 1
          nominal_area_in2 += pl['unit_area'].to_f
          covered_area_in2 += area
          full = (area / [pl['unit_area'].to_f, 1.0e-9].max) >= 0.9995
          if full && pl['kind'] == 'rect'
            defn = rectangle_definition(model, rect_def_cache, pl['width'], pl['height'], thickness, floor_mat, params, preset)
            transform = rect_world_transform(face_data, pl['polygon'], z)
            inst = entities.add_instance(defn, transform)
            inst.set_attribute(DICT, 'unit_key', pl['key'])
            full_count += 1
          elsif full && pl['kind'] == 'hex' && thickness <= 0.0
            add_polygon_face(entities, face_data, pl['polygon'], z, floor_mat)
            full_count += 1
          else
            cut_count += 1
            dims = cut_dimensions(pl, pieces)
            cut_map["#{dims[0].round}×#{dims[1].round}"] += 1
            add_cut_piece(entities, face_data, pieces, z, thickness, floor_mat, pl['key'])
          end
        end

        stats = stats_hash(face_data, params, preset, touched_count, full_count, cut_count, nominal_area_in2, covered_area_in2, cut_map, false)
        persist(group, face_data, params, stats)
        stats
      end

      def build_proxy(group, face_data, params, preset, estimated_units)
        model = Sketchup.active_model
        mat = MaterialManager.floor_material(model, preset, params)
        z = params['z_offset_mm'].to_f.mm.to_f
        face_data.triangles.each { |tri| add_polygon_face(group.entities, face_data, tri, z, mat) }
        net = face_data.area_mm2 / 1_000_000.0
        manual = params['waste_manual_pct'].to_f
        stats = {
          'room_name' => params['room_name'],
          'net_area_m2' => net.round(3),
          'full_pieces' => 0,
          'cut_pieces' => 0,
          'touched_pieces' => estimated_units,
          'auto_waste_pct' => nil,
          'waste_pct' => manual,
          'required_m2' => (net * (1.0 + manual / 100.0)).round(3),
          'boxes' => boxes_for(net * (1.0 + manual / 100.0), params['area_per_box']),
          'purchased_m2' => purchased_area(net * (1.0 + manual / 100.0), params['area_per_box']),
          'material_cost' => material_cost(net * (1.0 + manual / 100.0), params),
          'labor_cost' => (net * params['installation_per_m2'].to_f).round(2),
          'cut_list' => {},
          'proxy' => true,
          'warning' => "Proxy mode activated because estimated unit count exceeds #{MAX_REAL_UNITS}."
        }
        stats['total_cost'] = (stats['material_cost'].to_f + stats['labor_cost'].to_f).round(2)
        persist(group, face_data, params, stats)
        stats
      end

      def preview_polygons(face_data, raw_params, preset = nil)
        params = normalize_params(raw_params, preset)
        ip = internal_params(params)
        placements = PatternEngine.placements(face_data.bounds, ip, limit: MAX_PREVIEW_UNITS)
        z = [params['z_offset_mm'].to_f, 0.5].max.mm.to_f
        out = []
        placements.each do |pl|
          pieces, area = Clipper.intersections_for(pl['polygon'], face_data.triangles)
          next if area <= 1.0e-8
          pieces.each do |poly|
            out << poly.map { |p| face_data.point_world(p[0], p[1], z) }
            return out if out.length >= MAX_PREVIEW_UNITS
          end
        end
        out
      end

      def evaluate_layout(face_data, raw_params, preset = nil)
        params = normalize_params(raw_params, preset)
        ip = internal_params(params)
        w = ip['width'] + ip['gap']
        h = ip['height'] + ip['gap']
        candidates = [
          [ip['start_x'], ip['start_y']],
          [ip['start_x'] + w * 0.5, ip['start_y'] + h * 0.5],
          [ip['start_x'] + w * 0.25, ip['start_y'] + h * 0.25],
          [ip['start_x'] + w * 0.5, ip['start_y']],
          [ip['start_x'], ip['start_y'] + h * 0.5]
        ]
        results = candidates.map.with_index do |(sx, sy), idx|
          test = ip.merge('start_x' => sx, 'start_y' => sy)
          pls = PatternEngine.placements(face_data.bounds, test, limit: 3500)
          touched = 0
          nominal = 0.0
          min_cut = nil
          pls.each do |pl|
            pieces, area = Clipper.intersections_for(pl['polygon'], face_data.triangles)
            next if area <= 1.0e-8
            touched += 1
            nominal += pl['unit_area']
            ratio = area / [pl['unit_area'], 1.0e-9].max
            if ratio < 0.9995
              dims = cut_dimensions(pl, pieces)
              smallest = dims.min
              min_cut = smallest if min_cut.nil? || smallest < min_cut
            end
          end
          net_in2 = face_data.area_mm2 / (25.4 * 25.4)
          waste = net_in2 > 0 ? [((nominal - net_in2) / net_in2) * 100.0, 0.0].max : 0.0
          {
            'option' => ('A'.ord + idx).chr,
            'start_x_mm' => sx * 25.4,
            'start_y_mm' => sy * 25.4,
            'waste_pct' => waste.round(2),
            'minimum_edge_mm' => (min_cut ? min_cut * 25.4 : 0.0).round(1),
            'touched_pieces' => touched
          }
        end
        results.sort_by { |r| [r['waste_pct'], -r['minimum_edge_mm']] }.first(3)
      end

      def persist(group, face_data, params, stats)
        group.name = "AJ Floor — #{params['room_name']} — #{params['name']}"
        group.set_attribute(DICT, 'AJ_FLOOR', true)
        group.set_attribute(DICT, 'floor_id', group.get_attribute(DICT, 'floor_id') || SecureRandom.uuid)
        group.set_attribute(DICT, 'version', VERSION)
        group.set_attribute(DICT, 'source_json', JSON.generate(face_data.to_h))
        group.set_attribute(DICT, 'params_json', JSON.generate(params))
        group.set_attribute(DICT, 'stats_json', JSON.generate(stats))
      end

      def floor_group?(entity)
        entity.respond_to?(:get_attribute) && entity.get_attribute(DICT, 'AJ_FLOOR') == true
      end

      def data_from_group(group)
        return nil unless floor_group?(group)
        {
          'face_data' => FaceData.new(Utils.parse_json(group.get_attribute(DICT, 'source_json'), {})),
          'params' => Utils.parse_json(group.get_attribute(DICT, 'params_json'), {}),
          'stats' => Utils.parse_json(group.get_attribute(DICT, 'stats_json'), {})
        }
      rescue StandardError
        nil
      end

      private

      def positive(value, fallback, default)
        v = Utils.safe_float(value, fallback || default)
        v > 0 ? v : default.to_f
      end

      def add_grout_base(entities, face_data, material, z)
        face_data.triangles.each { |tri| add_polygon_face(entities, face_data, tri, z, material) }
      end

      def add_polygon_face(entities, face_data, poly, z, material)
        points = poly.map { |p| face_data.point_world(p[0], p[1], z) }
        face = entities.add_face(points)
        return nil unless face
        face.material = material
        face.back_material = material
        face
      rescue StandardError
        nil
      end

      def add_cut_piece(entities, face_data, pieces, z, thickness, material, key)
        cut_group = entities.add_group
        cut_group.name = "Cut #{key}"
        pieces.each do |poly|
          if thickness > 0.0
            add_world_prism(cut_group.entities, face_data, poly, z, thickness, material)
          else
            add_polygon_face(cut_group.entities, face_data, poly, z, material)
          end
        end
        cut_group.set_attribute(DICT, 'cut_piece', true)
        cut_group.set_attribute(DICT, 'base_level_in', z)
        cut_group.set_attribute(DICT, 'top_level_in', z + thickness)
        cut_group
      end

      # Explicit prism construction is used instead of Face#pushpull. Push/pull
      # direction depends on face winding; on clipped pieces that can result in
      # alternating extrusion sides. Here bottom and top planes are numerically
      # fixed, guaranteeing a perfectly even finished floor.
      def add_world_prism(entities, face_data, poly, z, thickness, material)
        bottom = poly.map { |p| face_data.point_world(p[0], p[1], z) }
        top = poly.map { |p| face_data.point_world(p[0], p[1], z + thickness) }
        add_prism_faces(entities, bottom, top, material)
      end

      def add_prism_faces(entities, bottom, top, material)
        return if bottom.length < 3 || top.length != bottom.length
        faces = []
        bf = entities.add_face(bottom.reverse)
        tf = entities.add_face(top)
        faces << bf if bf
        faces << tf if tf
        bottom.length.times do |i|
          j = (i + 1) % bottom.length
          sf = entities.add_face([bottom[i], bottom[j], top[j], top[i]])
          faces << sf if sf
        end
        faces.compact.each do |f|
          f.material = material
          f.back_material = material
        end
        faces
      rescue StandardError
        []
      end

      def rectangle_definition(model, cache, w, h, thickness, material, params, preset)
        sig = [VERSION, 'LEVEL_LOCK', preset && preset['id'], (w * 10000).round, (h * 10000).round, (thickness * 10000).round, params['geometry_mode']].join('_')
        return cache[sig] if cache[sig]
        name = "AJF_UNIT_#{Utils.slug(sig)}"
        defs = model.definitions
        defn = defs[name] || defs.add(name)
        if defn.entities.length == 0
          if thickness > 0.0
            bottom = [
              Geom::Point3d.new(0, 0, 0),
              Geom::Point3d.new(w, 0, 0),
              Geom::Point3d.new(w, h, 0),
              Geom::Point3d.new(0, h, 0)
            ]
            top = bottom.map { |pt| Geom::Point3d.new(pt.x, pt.y, thickness) }
            add_prism_faces(defn.entities, bottom, top, material)
          else
            pts = [[0, 0, 0], [w, 0, 0], [w, h, 0], [0, h, 0]].map { |a| Geom::Point3d.new(a) }
            f = defn.entities.add_face(pts)
            if f
              f.material = material
              f.back_material = material
            end
          end
        end
        defn.entities.grep(Sketchup::Face).each do |face|
          face.material = material
          face.back_material = material
        end
        cache[sig] = defn
      end

      def rect_world_transform(face_data, poly, z)
        p0, p1, _p2, p3 = poly
        ux = Geom::Vector3d.new(p1[0] - p0[0], p1[1] - p0[1], 0)
        uy = Geom::Vector3d.new(p3[0] - p0[0], p3[1] - p0[1], 0)
        ux.normalize!
        uy.normalize!
        local = Geom::Transformation.axes(Geom::Point3d.new(p0[0], p0[1], z), ux, uy, Geom::Vector3d.new(0, 0, 1))
        face_data.axes * local
      end

      def cut_dimensions(pl, pieces)
        poly = pl['polygon']
        p0, p1, _p2, p3 = poly
        ux = [p1[0] - p0[0], p1[1] - p0[1]]
        uy = [p3[0] - p0[0], p3[1] - p0[1]]
        ul = Math.sqrt(ux[0]**2 + ux[1]**2)
        vl = Math.sqrt(uy[0]**2 + uy[1]**2)
        return [0.0, 0.0] if ul <= 1.0e-12 || vl <= 1.0e-12
        ux = [ux[0] / ul, ux[1] / ul]
        uy = [uy[0] / vl, uy[1] / vl]
        coords = pieces.flatten(1).map do |q|
          dx = q[0] - p0[0]
          dy = q[1] - p0[1]
          [dx * ux[0] + dy * ux[1], dx * uy[0] + dy * uy[1]]
        end
        xs = coords.map(&:first)
        ys = coords.map(&:last)
        [(xs.max - xs.min) * 25.4, (ys.max - ys.min) * 25.4]
      end

      def stats_hash(face_data, params, preset, touched, full, cuts, nominal_area_in2, covered_area_in2, cut_map, proxy)
        net = face_data.area_mm2 / 1_000_000.0
        auto_waste = net > 0 ? [((nominal_area_in2 * 25.4 * 25.4 / 1_000_000.0 - net) / net) * 100.0, 0.0].max : 0.0
        waste = [auto_waste, params['waste_manual_pct'].to_f].max
        required = net * (1.0 + waste / 100.0)
        boxes = boxes_for(required, params['area_per_box'])
        purchased = purchased_area(required, params['area_per_box'])
        material_basis = purchased > 0 ? purchased : required
        mat_cost = material_cost(material_basis, params)
        labor = net * params['installation_per_m2'].to_f
        {
          'room_name' => params['room_name'],
          'floor_model' => params['name'] || (preset && preset['name']),
          'pattern' => params['pattern'],
          'dimension_mm' => "#{params['width_mm']}×#{params['height_mm']}×#{params['thickness_mm']}",
          'grout_mm' => params['gap_mm'],
          'angle_deg' => params['rotation_deg'],
          'base_level_mm' => params['z_offset_mm'].to_f.round(3),
          'top_level_mm' => (params['z_offset_mm'].to_f + (params['geometry_mode'] == '3d' ? params['thickness_mm'].to_f : 0.0)).round(3),
          'level_lock' => true,
          'net_area_m2' => net.round(3),
          'covered_area_m2' => (covered_area_in2 * 25.4 * 25.4 / 1_000_000.0).round(3),
          'full_pieces' => full,
          'cut_pieces' => cuts,
          'touched_pieces' => touched,
          'auto_waste_pct' => auto_waste.round(2),
          'waste_pct' => waste.round(2),
          'required_m2' => required.round(3),
          'boxes' => boxes,
          'purchased_m2' => purchased,
          'material_cost' => mat_cost.round(2),
          'labor_cost' => labor.round(2),
          'total_cost' => (mat_cost + labor).round(2),
          'cut_list' => cut_map.sort.to_h,
          'proxy' => proxy,
          'underlay' => params['underlay'],
          'mode' => params['mode']
        }
      end

      def boxes_for(required, area_per_box)
        apb = area_per_box.to_f
        return 0 if apb <= 0.0
        (required.to_f / apb).ceil
      end

      def purchased_area(required, area_per_box)
        boxes = boxes_for(required, area_per_box)
        boxes > 0 ? (boxes * area_per_box.to_f).round(3) : required.to_f.round(3)
      end

      def material_cost(quantity_m2, params)
        price = params['price'].to_f
        case params['price_unit'].to_s
        when 'piece'
          unit_area = params['width_mm'].to_f * params['height_mm'].to_f / 1_000_000.0
          unit_area > 0 ? (quantity_m2 / unit_area).ceil * price : 0.0
        when 'box'
          boxes_for(quantity_m2, params['area_per_box']) * price
        else
          quantity_m2.to_f * price
        end
      end
    end
  end
end
