# encoding: UTF-8
require 'sketchup.rb'
require 'json'
require 'cgi'

module ArmendiCabinetStudioPro
  # AJ UNDER STAIRS STUDIO PRO
  # Production-oriented under-stair transformation engine for existing AJ cabinets.
  # The module keeps a source definition for non-destructive re-edit/reset and writes
  # authoritative production metadata for Cut List / Nesting / technical reports.
  module UnderStairsStudioPro
    extend self

    VERSION = '1.0.4'.freeze
    DICT = 'AJ_UNDER_STAIRS_PRO'.freeze
    PART_DICT = 'AJ_CABINET_PART'.freeze
    EPS_MM = 0.05
    MIN_PANEL_MM = 1.0
    DEFAULT_LOW_MM = 500.0
    DEFAULT_CLEARANCE_MM = 10.0

    PANEL_ROLE_RE = /(front|door|der[eë]|drawerfront|side|ana|divider|ndar|back|shpin|shelf|raft|bottom|fund|top|tavan|panel|filler|travers|stretcher|crossbar)/i.freeze
    SKIP_ROLE_RE = /(hardware|hinge|handle|mechanism|gola|profile|glass|xham|led|foot|leg|accessory|drawer(system|rail)|cncdecoration)/i.freeze

    def aj
      ::AJCabinetProductionSystem
    end

    def pid(entity)
      return entity.persistent_id if entity.respond_to?(:persistent_id)
      entity.entityID
    rescue StandardError
      nil
    end

    def model
      Sketchup.active_model
    end

    def cabinet_instance?(entity)
      return false unless entity.is_a?(Sketchup::ComponentInstance) && entity.valid?
      d = entity.definition
      return true if d.get_attribute(aj::DICT, 'width_mm', 0).to_f > 0
      return true if d.get_attribute(DICT, 'enabled', false)
      text = [d.name, d.get_attribute(aj::DICT, 'name', ''), d.get_attribute(aj::DICT, 'category', '')].join(' ').downcase
      text.match?(/cabinet|korpus|garderob|wardrobe|kuzhin|corner|k[eë]nd/)
    rescue StandardError
      false
    end

    def selected_cabinets
      model.selection.grep(Sketchup::ComponentInstance).select { |e| cabinet_instance?(e) }
    end

    def find_by_pid(id)
      return nil unless id.to_i > 0
      if model.respond_to?(:find_entity_by_persistent_id)
        entity = model.find_entity_by_persistent_id(id.to_i) rescue nil
        return entity if entity.is_a?(Sketchup::ComponentInstance) && entity.valid?
      end
      nil
    end

    def instances_from_pids(ids)
      Array(ids).map { |id| find_by_pid(id) }.compact.uniq
    end

    def selection_for_dialog
      instances = selected_cabinets
      if instances.empty? && @selection_pids
        instances = instances_from_pids(@selection_pids)
      end
      @selection_pids = instances.map { |i| pid(i) }
      instances
    end

    def transform_point(tr, point)
      tr * point
    end

    def reference_envelope(instances)
      return nil if instances.empty?
      ref = instances.first
      inv = ref.transformation.inverse
      pts = []
      instances.each do |inst|
        bb = inst.bounds
        8.times { |i| pts << transform_point(inv, bb.corner(i)) }
      end
      xs = pts.map { |p| p.x.to_mm }
      ys = pts.map { |p| p.y.to_mm }
      zs = pts.map { |p| p.z.to_mm }
      {
        'ref_pid' => pid(ref),
        'xmin' => xs.min.to_f, 'xmax' => xs.max.to_f,
        'ymin' => ys.min.to_f, 'ymax' => ys.max.to_f,
        'zmin' => zs.min.to_f, 'zmax' => zs.max.to_f,
        'width' => (xs.max.to_f - xs.min.to_f).abs,
        'depth' => (ys.max.to_f - ys.min.to_f).abs,
        'height' => (zs.max.to_f - zs.min.to_f).abs
      }
    rescue StandardError
      nil
    end

    def payload
      instances = selection_for_dialog
      env = reference_envelope(instances)
      picked = @picked_points_world && @picked_points_world.length == 2 ? picked_payload(instances) : nil
      {
        'version' => VERSION,
        'count' => instances.length,
        'pids' => instances.map { |i| pid(i) },
        'names' => instances.map { |i| i.definition.get_attribute(aj::DICT, 'name', i.definition.name).to_s },
        'envelope' => env,
        'picked' => picked,
        'defaults' => {
          'low_height' => env ? [DEFAULT_LOW_MM, [env['height'] * 0.45, 150.0].max].min.round(2) : DEFAULT_LOW_MM,
          'high_height' => env ? env['height'].round(2) : 1900.0,
          'clearance' => DEFAULT_CLEARANCE_MM,
          'high_side' => 'right'
        }
      }
    end

    def picked_payload(instances = selection_for_dialog)
      return nil unless @picked_points_world && @picked_points_world.length == 2 && !instances.empty?
      ref = instances.first
      inv = ref.transformation.inverse
      p1 = inv * @picked_points_world[0]
      p2 = inv * @picked_points_world[1]
      dx = p2.x.to_mm - p1.x.to_mm
      dz = p2.z.to_mm - p1.z.to_mm
      angle = Math.atan2(dz.abs, dx.abs) * 180.0 / Math::PI
      {
        'p1' => [p1.x.to_mm.round(3), p1.y.to_mm.round(3), p1.z.to_mm.round(3)],
        'p2' => [p2.x.to_mm.round(3), p2.y.to_mm.round(3), p2.z.to_mm.round(3)],
        'run' => dx.abs.round(3), 'rise' => dz.abs.round(3),
        'angle' => angle.round(3),
        'high_side' => dz >= 0 ? 'right' : 'left'
      }
    rescue StandardError
      nil
    end

    def html_path
      File.join(__dir__, 'aj_cabinet', 'ui', 'under_stairs_studio_pro.html')
    end

    def show
      unless selected_cabinets.any?
        UI.messagebox('Selekto një ose më shumë korpuse AJ në SketchUp dhe pastaj hape AJ Under Stairs Studio PRO.')
        return
      end
      @selection_pids = selected_cabinets.map { |i| pid(i) }
      if @dialog && @dialog.visible?
        @dialog.bring_to_front
        push
        return
      end
      @dialog = UI::HtmlDialog.new(
        dialog_title: 'AJ UNDER STAIRS STUDIO PRO',
        preferences_key: 'AJ_UNDER_STAIRS_STUDIO_PRO_V104',
        scrollable: true,
        resizable: true,
        width: 1120,
        height: 820,
        min_width: 900,
        min_height: 650,
        style: UI::HtmlDialog::STYLE_DIALOG
      )
      @dialog.set_file(html_path)
      @dialog.add_action_callback('usReady') { |_ctx, _| push }
      @dialog.add_action_callback('usRefresh') do |_ctx, _|
        @selection_pids = selected_cabinets.map { |i| pid(i) }
        push
      end
      @dialog.add_action_callback('usPick2') do |_ctx, _|
        instances = selection_for_dialog
        raise 'Selekto korpusin/korpuset para se të caktosh pikat.' if instances.empty?
        model.select_tool(TwoPointSlopeTool.new do |p1, p2|
          @picked_points_world = [p1, p2]
          push
        end)
      rescue StandardError => e
        js_error(e.message)
      end
      @dialog.add_action_callback('usUseSelectedEdge') do |_ctx, _|
        begin
          edge = model.selection.grep(Sketchup::Edge).first
          raise 'Selekto një Edge të vijës poshtë shkallës dhe kliko përsëri.' unless edge
          et = model.respond_to?(:edit_transform) ? model.edit_transform : Geom::Transformation.new
          @picked_points_world = [et * edge.start.position, et * edge.end.position]
          push
        rescue StandardError => e
          js_error(e.message)
        end
      end
      @dialog.add_action_callback('usClearPicked') do |_ctx, _|
        @picked_points_world = nil
        push
      end
      @dialog.add_action_callback('usApply') do |_ctx, raw|
        begin
          req = JSON.parse(raw.to_s)
          result = apply(req)
          @selection_pids = Array(result['pids'])
          js_result(result.merge('bootstrap' => payload))
        rescue StandardError => e
          js_error(e.message)
        end
      end
      @dialog.add_action_callback('usReset') do |_ctx, raw|
        begin
          req = JSON.parse(raw.to_s) rescue {}
          result = reset(Array(req['pids']))
          @selection_pids = Array(result['pids'])
          js_result(result.merge('bootstrap' => payload))
        rescue StandardError => e
          js_error(e.message)
        end
      end
      @dialog.add_action_callback('usOpenCutList') do |_ctx, _|
        begin
          aj.show_dialog('cutlist')
        rescue StandardError => e
          js_error(e.message)
        end
      end
      @dialog.add_action_callback('usOpenAngleReport') do |_ctx, _|
        begin
          instances = selection_for_dialog
          raise 'Nuk ka korpuse AJ të zgjedhura për raportin e prerjeve në kënd.' if instances.empty?
          path = print_angle_cut_report(instances)
          js_result('ok' => true, 'message' => path ? 'Raporti teknik i prerjeve në kënd u gjenerua.' : 'Nuk u gjetën panele me prerje në kënd.')
        rescue StandardError => e
          js_error(e.message)
        end
      end
      @dialog.show
    rescue StandardError => e
      UI.messagebox("AJ Under Stairs Studio PRO nuk u hap.\n\n#{e.message}")
    end

    def push
      return unless @dialog
      @dialog.execute_script("window.UnderStairs.boot(#{JSON.generate(payload)})")
    rescue StandardError
      nil
    end

    def js_result(hash)
      @dialog.execute_script("window.UnderStairs.result(#{JSON.generate(hash)})") if @dialog
    rescue StandardError
      nil
    end

    def js_error(message)
      @dialog.execute_script("window.UnderStairs.error(#{JSON.generate(message.to_s)})") if @dialog
    rescue StandardError
      nil
    end

    def line_from_request(req, instances)
      mode = req['mode'].to_s
      clearance = [[req['clearance_mm'].to_f, 0.0].max, 300.0].min
      if mode == 'picked'
        raise 'Nuk janë caktuar ende 2 pikat e pjerrësisë.' unless @picked_points_world && @picked_points_world.length == 2
        p1 = @picked_points_world[0]
        p2 = @picked_points_world[1]
        # Clearance is vertical in SketchUp world Z: predictable for cabinetry installed level.
        shift = Geom::Vector3d.new(0, 0, -clearance.mm)
        return [p1 + shift, p2 + shift]
      end

      env = reference_envelope(instances)
      raise 'Nuk u llogarit dot envelope e korpuseve.' unless env
      low = req['low_height_mm'].to_f
      high = req['high_height_mm'].to_f
      raise 'H1 dhe H2 duhet të jenë më të mëdha se 0 mm.' if low <= 0 || high <= 0
      high_side = req['high_side'].to_s == 'left' ? 'left' : 'right'
      ref = instances.first
      floor = env['zmin']
      left_h = high_side == 'left' ? high : low
      right_h = high_side == 'left' ? low : high
      p1_local = Geom::Point3d.new(env['xmin'].mm, 0, (floor + left_h - clearance).mm)
      p2_local = Geom::Point3d.new(env['xmax'].mm, 0, (floor + right_h - clearance).mm)
      [ref.transformation * p1_local, ref.transformation * p2_local]
    end

    def line_in_cabinet(inst, world_line)
      inv = inst.transformation.inverse
      p1 = inv * world_line[0]
      p2 = inv * world_line[1]
      x1 = p1.x.to_mm
      x2 = p2.x.to_mm
      z1 = p1.z.to_mm
      z2 = p2.z.to_mm
      dx = x2 - x1
      raise 'Pikat e pjerrësisë kanë run horizontal pothuajse 0. Zgjidh dy pika përgjatë shkallës.' if dx.abs < 0.5
      a = (z2 - z1) / dx
      b = z1 - a * x1
      angle = Math.atan2((z2 - z1).abs, dx.abs) * 180.0 / Math::PI
      {
        'a' => a, 'b' => b,
        'x1' => x1, 'z1' => z1, 'x2' => x2, 'z2' => z2,
        'angle' => angle,
        'side' => (z2 >= z1 ? 'right' : 'left'),
        'run' => dx.abs,
        'rise' => (z2 - z1).abs
      }
    end

    def z_on_line(line, x)
      line['a'].to_f * x.to_f + line['b'].to_f
    end

    def definition_guid(definition)
      definition.respond_to?(:guid) ? definition.guid.to_s : ''
    rescue StandardError
      ''
    end

    def find_definition_by_guid_or_name(guid, name)
      defs = model.definitions
      unless guid.to_s.empty?
        found = defs.find { |d| definition_guid(d) == guid.to_s }
        return found if found
      end
      defs[name.to_s] rescue nil
    end

    def enabled_definition?(definition)
      !!definition.get_attribute(DICT, 'enabled', false)
    rescue StandardError
      false
    end

    def with_disabled(definition)
      old = definition.get_attribute(DICT, 'enabled', false) rescue false
      definition.set_attribute(DICT, 'enabled', false) rescue nil
      yield
    ensure
      definition.set_attribute(DICT, 'enabled', old) rescue nil
    end

    def restore_source_instance(inst)
      d = inst.definition
      return inst unless enabled_definition?(d)
      guid = d.get_attribute(DICT, 'backup_definition_guid', '').to_s
      name = d.get_attribute(DICT, 'backup_definition_name', '').to_s
      source = find_definition_by_guid_or_name(guid, name)
      raise 'Definition-i origjinal i korpusit nuk u gjet. Mos bëj Purge Unused para RESET/ri-editimit.' unless source
      tr = inst.transformation
      replacement = model.active_entities.add_instance(source, tr)
      replacement.name = inst.name if replacement.respond_to?(:name=)
      inst.erase!
      replacement
    end

    def make_source_copy(inst)
      original = inst.definition
      original_guid = definition_guid(original)
      original_name = original.name.to_s
      inst.make_unique
      d = inst.definition
      d.name = "#{original_name} — AJ Under Stairs #{Time.now.strftime('%H%M%S')}" rescue nil
      d.set_attribute(DICT, 'backup_definition_guid', original_guid)
      d.set_attribute(DICT, 'backup_definition_name', original_name)
      d
    end

    def deep_make_unique!(container, seen = {})
      entities = container.respond_to?(:definition) ? container.definition.entities : container.entities
      entities.grep(Sketchup::ComponentInstance).each do |child|
        next unless child.valid?
        begin
          child.make_unique
        rescue StandardError
          nil
        end
        key = child.definition.object_id
        next if seen[key]
        seen[key] = true
        deep_make_unique!(child, seen)
      end
      entities.grep(Sketchup::Group).each do |group|
        next unless group.valid?
        begin
          group.make_unique if group.respond_to?(:make_unique)
        rescue StandardError
          nil
        end
        key = group.object_id
        next if seen[key]
        seen[key] = true
        deep_make_unique!(group, seen)
      end
    rescue StandardError
      nil
    end

    def attr(entity, key, default = nil)
      value = entity.get_attribute(PART_DICT, key, nil) rescue nil
      if value.nil? && entity.respond_to?(:definition)
        value = entity.definition.get_attribute(PART_DICT, key, nil) rescue nil
      end
      value.nil? ? default : value
    end

    def part_candidate?(entity)
      role = attr(entity, 'role', '').to_s
      code = attr(entity, 'code', '').to_s
      return false if role.empty? && code.empty?
      return false if role.match?(SKIP_ROLE_RE)
      nestable = attr(entity, 'nestable', true)
      return false if nestable == false
      return true if role.match?(PANEL_ROLE_RE)
      t = attr(entity, 'cut_thickness_mm', 0).to_f
      t > 0.5
    rescue StandardError
      false
    end

    def container_entities(entity)
      return entity.definition.entities if entity.is_a?(Sketchup::ComponentInstance)
      return entity.entities if entity.is_a?(Sketchup::Group)
      nil
    end

    def local_bounds_for(entity)
      if entity.respond_to?(:definition)
        entity.definition.bounds
      elsif entity.respond_to?(:local_bounds)
        entity.local_bounds
      else
        entity.bounds
      end
    end

    def collect_parts(entities, parent_tr = Geom::Transformation.new, out = [])
      entities.each do |entity|
        next unless entity.valid?
        next unless entity.is_a?(Sketchup::ComponentInstance) || entity.is_a?(Sketchup::Group)
        current_tr = parent_tr * entity.transformation
        if part_candidate?(entity)
          bb = local_bounds_for(entity)
          points = 8.times.map { |i| current_tr * bb.corner(i) }
          xs = points.map { |p| p.x.to_mm }
          ys = points.map { |p| p.y.to_mm }
          zs = points.map { |p| p.z.to_mm }
          out << {
            'entity' => entity,
            'parent_entities' => entities,
            'xmin' => xs.min.to_f, 'xmax' => xs.max.to_f,
            'ymin' => ys.min.to_f, 'ymax' => ys.max.to_f,
            'zmin' => zs.min.to_f, 'zmax' => zs.max.to_f,
            'role' => attr(entity, 'role', '').to_s,
            'code' => attr(entity, 'code', '').to_s,
            'name' => attr(entity, 'name', '').to_s,
            'material_name' => attr(entity, 'material', '').to_s,
            'decor' => attr(entity, 'decor', '').to_s,
            'grain' => attr(entity, 'grain', 'auto').to_s,
            'edge_json' => attr(entity, 'edge_json', '{}').to_s,
            'source_cut_length' => attr(entity, 'cut_length_mm', 0).to_f,
            'source_cut_width' => attr(entity, 'cut_width_mm', 0).to_f,
            'source_cut_thickness' => attr(entity, 'cut_thickness_mm', 0).to_f,
            'material' => representative_material(entity)
          }
        else
          child_entities = container_entities(entity)
          collect_parts(child_entities, current_tr, out) if child_entities
        end
      end
      out
    end

    def representative_material(entity)
      mat = entity.material rescue nil
      return mat if mat
      entities = container_entities(entity)
      return nil unless entities
      face = entities.grep(Sketchup::Face).find { |f| f.material || f.back_material }
      return face.material || face.back_material if face
      entities.each do |child|
        next unless child.is_a?(Sketchup::ComponentInstance) || child.is_a?(Sketchup::Group)
        m = representative_material(child)
        return m if m
      end
      nil
    rescue StandardError
      nil
    end

    def material_fallback(role)
      color = role.to_s.match?(/front|door|der[eë]/i) ? '#F2EEE5' : '#D7DADF'
      aj.material_for(model, "AJ_US_#{role.to_s.gsub(/\W+/, '_')}", color)
    end

    def clipped_polygon_upper(poly, line)
      input = Array(poly).map { |p| [p[0].to_f, p[1].to_f] }
      return [] if input.length < 3
      output = []
      input.each_with_index do |curr, idx|
        prev = input[(idx - 1) % input.length]
        curr_in = curr[1] <= z_on_line(line, curr[0]) + EPS_MM
        prev_in = prev[1] <= z_on_line(line, prev[0]) + EPS_MM
        if curr_in
          output << segment_line_intersection(prev, curr, line) unless prev_in
          output << curr
        elsif prev_in
          output << segment_line_intersection(prev, curr, line)
        end
      end
      dedupe_polygon(output.compact)
    end

    def segment_line_intersection(p1, p2, line)
      x1, z1 = p1.map(&:to_f)
      x2, z2 = p2.map(&:to_f)
      dx = x2 - x1
      dz = z2 - z1
      # z1 + t*dz = a*(x1+t*dx)+b
      den = dz - line['a'].to_f * dx
      return [x1, z1] if den.abs < 1.0e-9
      t = (line['a'].to_f * x1 + line['b'].to_f - z1) / den
      t = [[t, 0.0].max, 1.0].min
      [x1 + dx * t, z1 + dz * t]
    end

    def dedupe_polygon(poly)
      out = []
      poly.each do |p|
        next if out.any? && ((out[-1][0] - p[0]).abs < EPS_MM && (out[-1][1] - p[1]).abs < EPS_MM)
        out << p
      end
      if out.length > 2 && (out.first[0] - out.last[0]).abs < EPS_MM && (out.first[1] - out.last[1]).abs < EPS_MM
        out.pop
      end
      out
    end

    def polygon_area(poly)
      return 0.0 if poly.length < 3
      poly.each_with_index.sum do |p, i|
        q = poly[(i + 1) % poly.length]
        p[0] * q[1] - q[0] * p[1]
      end.abs / 2.0
    end

    def shape_for(poly, line = nil)
      return 'TRIANGLE' if poly.length == 3
      if poly.length == 4 && line
        top = poly.select { |p| (p[1] - z_on_line(line, p[0])).abs < 0.5 }
        return 'TRAPEZOID' if top.length >= 2
      end
      poly.length == 4 ? 'RECT' : 'POLYGON'
    end

    def copy_meta(record)
      {
        'code' => record['code'], 'name' => record['name'], 'role' => record['role'],
        'material' => record['material_name'], 'decor' => record['decor'], 'grain' => record['grain'],
        'edge_json' => record['edge_json'], 'nestable' => true,
        'source' => 'under_stairs_studio_pro', 'under_stairs' => true,
        'under_stairs_version' => VERSION
      }
    end

    def set_meta(entity, meta)
      meta.each { |k, v| entity.set_attribute(PART_DICT, k, v) rescue nil }
      entity.set_attribute(DICT, 'generated', true) rescue nil
      entity.set_attribute(DICT, 'version', VERSION) rescue nil
      if entity.is_a?(Sketchup::ComponentInstance)
        meta.each { |k, v| entity.definition.set_attribute(PART_DICT, k, v) rescue nil }
        entity.definition.set_attribute(DICT, 'generated_definition', true) rescue nil
      end
      entity
    end

    def add_polygon_prism_y(definition, poly_xz, y0, y1, material, meta)
      poly = dedupe_polygon(poly_xz)
      raise 'Poligoni i panelit është i pavlefshëm.' if poly.length < 3 || polygon_area(poly) < 0.5
      g = definition.entities.add_group
      p0 = poly.map { |x, z| Geom::Point3d.new(x.mm, y0.to_f.mm, z.mm) }
      p1 = poly.map { |x, z| Geom::Point3d.new(x.mm, y1.to_f.mm, z.mm) }
      faces = []
      f = g.entities.add_face(p0); faces << f if f
      f = g.entities.add_face(p1.reverse); faces << f if f
      poly.length.times do |i|
        j = (i + 1) % poly.length
        f = g.entities.add_face(p0[i], p0[j], p1[j], p1[i]); faces << f if f
      end
      mat = material || material_fallback(meta['role'])
      faces.compact.each do |face|
        face.material = mat
        face.back_material = mat rescue nil
      end
      inst = g.to_component
      inst.name = meta['name'].to_s unless meta['name'].to_s.empty?
      inst.definition.name = "AJ US #{meta['code']} #{Time.now.to_i}"
      set_meta(inst, meta)
    end

    def add_box(definition, xmin, ymin, zmin, dx, dy, dz, material, meta)
      raise 'Dimension invalid për panel.' if [dx, dy, dz].any? { |v| v.to_f <= MIN_PANEL_MM }
      mat = material || material_fallback(meta['role'])
      g = aj.add_poly_box(definition.entities, aj.box_vertices_mm(xmin, ymin, zmin, dx, dy, dz), mat, meta)
      inst = g.respond_to?(:to_component) ? g.to_component : g
      inst.name = meta['name'].to_s if inst.respond_to?(:name=) && !meta['name'].to_s.empty?
      inst.definition.name = "AJ US #{meta['code']} #{Time.now.to_i}" if inst.is_a?(Sketchup::ComponentInstance)
      set_meta(inst, meta)
    end

    def in_plane_cut_dims(extent_a, extent_b, thickness)
      pair = [extent_a.to_f.abs, extent_b.to_f.abs].sort.reverse
      [pair[0], pair[1], thickness.to_f.abs]
    end

    def normalized_polygon(poly)
      return [] if poly.empty?
      xmin = poly.map { |p| p[0] }.min
      zmin = poly.map { |p| p[1] }.min
      poly.map { |x, z| [(x - xmin).round(3), (z - zmin).round(3)] }
    end

    def thickness_axis(record)
      role = record['role'].to_s
      return :y if role.match?(/front|door|der[eë]|back|shpin/i)
      return :x if role.match?(/side|ana|divider|ndar/i)
      return :z if role.match?(/shelf|raft|bottom|fund|top|tavan|travers|stretcher|crossbar/i)
      dims = {
        x: record['xmax'] - record['xmin'],
        y: record['ymax'] - record['ymin'],
        z: record['zmax'] - record['zmin']
      }
      dims.min_by { |_k, v| v.abs }.first
    end

    def source_thickness(record, axis)
      t = record['source_cut_thickness'].to_f
      return t if t > 0.5
      case axis
      when :x then record['xmax'] - record['xmin']
      when :y then record['ymax'] - record['ymin']
      else record['zmax'] - record['zmin']
      end.abs
    end

    def interval_under_line(xmin, xmax, required_z, line)
      z1 = z_on_line(line, xmin)
      z2 = z_on_line(line, xmax)
      ok1 = z1 >= required_z - EPS_MM
      ok2 = z2 >= required_z - EPS_MM
      return [xmin, xmax] if ok1 && ok2
      return nil unless ok1 || ok2
      a = line['a'].to_f
      return nil if a.abs < 1.0e-9
      cross = (required_z.to_f - line['b'].to_f) / a
      cross = [[cross, xmin].max, xmax].min
      ok1 ? [xmin, cross] : [cross, xmax]
    end

    def offset_line_downward(line, offset_mm)
      a = line['a'].to_f
      shift = offset_mm.to_f.abs * Math.sqrt(1.0 + a * a)
      out = line.dup
      out['b'] = line['b'].to_f - shift
      out
    end

    def capped_trapezoid_under_line(xmin, xmax, zmin, zmax, line)
      top_left = [z_on_line(line, xmin), zmax].min
      top_right = [z_on_line(line, xmax), zmax].min
      return nil if [top_left, top_right].max <= zmin + MIN_PANEL_MM
      top_left = [top_left, zmin].max
      top_right = [top_right, zmin].max
      poly = [[xmin, zmin], [xmax, zmin], [xmax, top_right], [xmin, top_left]]
      poly = dedupe_polygon(poly)
      return nil if poly.length < 3 || polygon_area(poly) < 1.0
      [poly, top_left, top_right]
    end

    def vertical_intersections_with_polygon(poly, x)
      values = []
      pts = Array(poly)
      return values if pts.length < 3
      pts.each_with_index do |p1, i|
        p2 = pts[(i + 1) % pts.length]
        x1, z1 = p1.map(&:to_f)
        x2, z2 = p2.map(&:to_f)
        if (x2 - x1).abs < 1.0e-9
          if (x - x1).abs <= EPS_MM
            values << z1 << z2
          end
          next
        end
        lo, hi = [x1, x2].minmax
        next if x < lo - EPS_MM || x > hi + EPS_MM
        u = (x - x1) / (x2 - x1)
        next if u < -1.0e-6 || u > 1.0 + 1.0e-6
        values << (z1 + (z2 - z1) * u)
      end
      values.uniq { |v| (v * 1000.0).round }
    end

    def top_strip_context(record, line)
      xmin = record['xmin'].to_f; xmax = record['xmax'].to_f
      zmax = record['zmax'].to_f
      zl = z_on_line(line, xmin); zr = z_on_line(line, xmax)
      active = !(zl >= zmax - EPS_MM && zr >= zmax - EPS_MM)
      return nil unless active
      t = source_thickness(record, :z)
      top_l = [zl, zmax].min
      top_r = [zr, zmax].min
      run = xmax - xmin
      rise = top_r - top_l
      len = Math.sqrt(run * run + rise * rise)
      return nil if len < MIN_PANEL_MM
      # Keep the sloped top inside the original cabinet X-range. The underside is a
      # true parallel line spaced by the real board thickness, but the end faces stay
      # square in X so we do not create spear-like wedges or overhangs at the joints.
      shift = t * Math.sqrt(1.0 + line['a'].to_f * line['a'].to_f)
      under_l = top_l - shift
      under_r = top_r - shift
      poly = [[xmin, top_l], [xmax, top_r], [xmax, under_r], [xmin, under_l]]
      poly = dedupe_polygon(poly)
      return nil if poly.length < 3 || polygon_area(poly) < 1.0
      {
        'record' => record, 'poly' => poly, 'thickness_mm' => t,
        'xmin' => xmin, 'xmax' => xmax,
        'ymin' => record['ymin'].to_f, 'ymax' => record['ymax'].to_f,
        'outer_xmin' => xmin, 'outer_xmax' => xmax,
        'cut_length_mm' => len,
        'under_left_mm' => under_l, 'under_right_mm' => under_r
      }
    end

    def build_top_contexts(parts, line)
      Array(parts).filter_map do |record|
        next unless record['role'].to_s.match?(/top|tavan/i)
        top_strip_context(record, line)
      end
    end

    def best_top_context(record, contexts)
      rx0 = record['xmin'].to_f; rx1 = record['xmax'].to_f
      ry0 = record['ymin'].to_f; ry1 = record['ymax'].to_f
      Array(contexts).map do |ctx|
        ox = [[rx1, ctx['xmax']].min - [rx0, ctx['xmin']].max, 0.0].max
        oy = [[ry1, ctx['ymax']].min - [ry0, ctx['ymin']].max, 0.0].max
        [ctx, ox * [oy, 1.0].max]
      end.select { |_ctx, score| score > 0.0 }.max_by { |_ctx, score| score }&.first
    end

    def side_profile_under_top(record, top_ctx, fallback_line)
      xmin = record['xmin'].to_f; xmax = record['xmax'].to_f
      zmin = record['zmin'].to_f; zmax = record['zmax'].to_f
      if top_ctx
        strip = top_ctx['poly']
        xs = [xmin, xmax]
        strip.each { |p| xs << p[0].to_f if p[0].to_f > xmin + EPS_MM && p[0].to_f < xmax - EPS_MM }
        xs = xs.sort.uniq { |v| (v * 1000.0).round }
        upper = xs.map do |x|
          zs = vertical_intersections_with_polygon(strip, x)
          z = zs.empty? ? z_on_line(fallback_line, x) : zs.min
          [x, [z, zmax].min]
        end
      else
        upper = [[xmin, [z_on_line(fallback_line, xmin), zmax].min], [xmax, [z_on_line(fallback_line, xmax), zmax].min]]
      end
      upper.map! { |x, z| [x, [z, zmin].max] }
      return nil if upper.map { |p| p[1] }.max <= zmin + MIN_PANEL_MM
      poly = [[xmin, zmin], [xmax, zmin]] + upper.reverse
      poly = dedupe_polygon(poly)
      return nil if poly.length < 3 || polygon_area(poly) < 1.0
      [poly, upper]
    end

    def polygon_top_height(poly, x, zmin)
      vals = vertical_intersections_with_polygon(poly, x)
      return 0.0 if vals.empty?
      [vals.max - zmin.to_f, 0.0].max
    end

    def replacement_for(record, line, definition, index, top_contexts = [])
      xmin = record['xmin']; xmax = record['xmax']
      ymin = record['ymin']; ymax = record['ymax']
      zmin = record['zmin']; zmax = record['zmax']
      dx = xmax - xmin; dy = ymax - ymin; dz = zmax - zmin
      axis = thickness_axis(record)
      t = source_thickness(record, axis)
      meta = copy_meta(record)
      meta['code'] = "US-PART-#{index + 1}" if meta['code'].to_s.empty?
      meta['name'] = "Panel nën shkall #{index + 1}" if meta['name'].to_s.empty?
      angle = line['angle'].to_f
      role = record['role'].to_s

      if axis == :y
        # Leave completely unaffected vertical panels untouched; this preserves any
        # existing CNC/front detail when the stair line is safely above the part.
        if z_on_line(line, xmin) >= zmax - EPS_MM && z_on_line(line, xmax) >= zmax - EPS_MM
          return [:unchanged, nil]
        end
        poly = clipped_polygon_upper([[xmin, zmin], [xmax, zmin], [xmax, zmax], [xmin, zmax]], line)
        return [:removed, meta] if poly.length < 3 || polygon_area(poly) < 1.0
        xr = poly.map { |p| p[0] }.max - poly.map { |p| p[0] }.min
        zr = poly.map { |p| p[1] }.max - poly.map { |p| p[1] }.min
        dims = in_plane_cut_dims(xr, zr, dy)
        h_left = polygon_top_height(poly, xmin, zmin)
        h_right = polygon_top_height(poly, xmax, zmin)
        slope_edge_len = Math.sqrt((xmax - xmin) ** 2 + (h_right - h_left) ** 2)
        meta.merge!(
          'shape' => shape_for(poly, line),
          'cut_length_mm' => dims[0].round(3), 'cut_width_mm' => dims[1].round(3), 'cut_thickness_mm' => dims[2].round(3),
          'cut_angle_deg' => angle.round(3), 'cut_angle_edge' => 'TOP_SLOPE', 'slope_side' => line['side'],
          'polygon_points_mm' => JSON.generate(normalized_polygon(poly)), 'polygon_plane' => 'XZ',
          'cut_angle_from_horizontal_deg' => angle.round(3), 'cut_angle_from_square_deg' => (90.0 - angle).abs.round(3),
          'slope_run_mm' => line['run'].round(3), 'slope_rise_mm' => line['rise'].round(3),
          'low_height_mm' => [[h_left, h_right].min, 0.0].max.round(3), 'high_height_mm' => [[h_left, h_right].max, 0.0].max.round(3),
          'left_height_mm' => h_left.round(3), 'right_height_mm' => h_right.round(3),
          'slope_edge_length_mm' => slope_edge_len.round(3), 'technical_mode' => 'OUTLINE_TRAPEZOID',
          'technical_shape' => shape_for(poly, line)
        )
        return [:replaced, add_polygon_prism_y(definition, poly, ymin, ymax, record['material'], meta)]
      end

      if axis == :x
        # Side/divider joint: derive the cut from the ACTUAL underside/end-face of
        # the sloped top panel. This removes the small triangular gap/protrusion at
        # cabinet boundaries while keeping the real normal thickness of the top.
        top_ctx = best_top_context(record, top_contexts)
        fallback_line = top_ctx ? offset_line_downward(line, top_ctx['thickness_mm']) : line
        profile = side_profile_under_top(record, top_ctx, fallback_line)
        return [:removed, meta] unless profile
        poly, upper = profile
        # If all top profile points are effectively at the original height, preserve
        # the source side including existing machining.
        if upper.all? { |_x, z| (z - zmax).abs < EPS_MM }
          return [:unchanged, nil]
        end
        xr = poly.map { |p| p[0] }.max - poly.map { |p| p[0] }.min
        h_left = polygon_top_height(poly, xmin, zmin)
        h_right = polygon_top_height(poly, xmax, zmin)
        cut_height = [h_left, h_right].max
        ndims = in_plane_cut_dims(dy, cut_height, dx)
        profile_len = Math.sqrt((xmax - xmin) ** 2 + (h_right - h_left) ** 2)
        shape = poly.length > 4 ? 'RECT_BEVEL_COMPOUND' : 'RECT_BEVEL'
        meta.merge!(
          'shape' => shape,
          'cut_length_mm' => ndims[0].round(3), 'cut_width_mm' => ndims[1].round(3), 'cut_thickness_mm' => ndims[2].round(3),
          'cut_angle_deg' => angle.round(3), 'cut_angle_edge' => 'TOP_BEVEL', 'slope_side' => line['side'],
          'polygon_points_mm' => JSON.generate(normalized_polygon(poly)), 'polygon_plane' => 'THICKNESS_XZ',
          'cut_angle_from_horizontal_deg' => angle.round(3), 'cut_angle_from_square_deg' => (90.0 - angle).abs.round(3),
          'slope_run_mm' => xr.round(3), 'slope_rise_mm' => (h_right - h_left).abs.round(3),
          'low_height_mm' => [h_left, h_right].min.round(3), 'high_height_mm' => [h_left, h_right].max.round(3),
          'left_height_mm' => h_left.round(3), 'right_height_mm' => h_right.round(3),
          'slope_edge_length_mm' => profile_len.round(3),
          'top_limit_mm' => [h_left, h_right].max.round(3), 'technical_shape' => shape,
          'technical_mode' => 'TOP_BEVEL',
          'support_offset_mm' => (top_ctx ? top_ctx['thickness_mm'] : 0.0).round(3),
          'panel_depth_mm' => dy.round(3), 'bevel_run_thickness_mm' => dx.round(3)
        )
        return [:replaced, add_polygon_prism_y(definition, poly, ymin, ymax, record['material'], meta)]
      end

      # Horizontal panels: Top becomes a true sloped strip; shelves/bottom are shortened
      # to the region that remains fully below the stair line.
      if role.match?(/top|tavan/i)
        top_ctx = top_strip_context(record, line)
        return [:unchanged, nil] unless top_ctx
        poly = top_ctx['poly']
        len = top_ctx['cut_length_mm'].to_f
        rise = poly[1][1].to_f - poly[0][1].to_f
        run = poly[1][0].to_f - poly[0][0].to_f
        meta.merge!(
          'shape' => 'SLOPED_STRIP', 'cut_length_mm' => len.round(3), 'cut_width_mm' => dy.round(3), 'cut_thickness_mm' => t.round(3),
          'cut_angle_deg' => Math.atan2(rise.abs, run.abs) * 180.0 / Math::PI,
          'cut_angle_edge' => 'TOP_SLOPE', 'slope_side' => line['side'],
          'polygon_points_mm' => JSON.generate(normalized_polygon(poly)), 'polygon_plane' => 'XZ',
          'cut_angle_from_horizontal_deg' => angle.round(3), 'cut_angle_from_square_deg' => (90.0 - angle).abs.round(3),
          'slope_edge_length_mm' => len.round(3), 'technical_mode' => 'SLOPED_TOP',
          'technical_shape' => 'SLOPED_STRIP'
        )
        return [:replaced, add_polygon_prism_y(definition, poly, ymin, ymax, record['material'], meta)]
      end

      interval = interval_under_line(xmin, xmax, zmax, line)
      return [:removed, meta] unless interval
      nx0, nx1 = interval
      return [:unchanged, nil] if (nx0 - xmin).abs < EPS_MM && (nx1 - xmax).abs < EPS_MM
      ndx = nx1 - nx0
      return [:removed, meta] if ndx <= MIN_PANEL_MM
      ndims = in_plane_cut_dims(ndx, dy, dz)
      meta.merge!(
        'shape' => 'RECT',
        'cut_length_mm' => ndims[0].round(3), 'cut_width_mm' => ndims[1].round(3), 'cut_thickness_mm' => ndims[2].round(3),
        'cut_angle_deg' => 0.0, 'cut_angle_edge' => '', 'slope_side' => line['side'],
        'technical_shape' => 'RECT'
      )
      [:replaced, add_box(definition, nx0, ymin, zmin, ndx, dy, dz, record['material'], meta)]
    end

    def erase_record_entity(record)
      entity = record['entity']
      entity.erase! if entity && entity.valid?
    rescue StandardError
      nil
    end

    def transform_instance!(inst, world_line, req)
      # Re-edit always starts from the pristine source definition.
      inst = restore_source_instance(inst) if enabled_definition?(inst.definition)
      source_name = inst.definition.name.to_s
      source_guid = definition_guid(inst.definition)
      d = make_source_copy(inst)
      deep_make_unique!(inst)
      line = line_in_cabinet(inst, world_line)
      parts = collect_parts(d.entities)
      raise 'Nuk u gjetën panele prodhimi në këtë korpus. Sigurohu që është korpus i AJ Cabinet Studio.' if parts.empty?
      top_contexts = build_top_contexts(parts, line)

      changed = []
      removed = []
      warnings = []
      parts.each_with_index do |record, idx|
        begin
          state, replacement = replacement_for(record, line, d, idx, top_contexts)
          case state
          when :replaced
            erase_record_entity(record)
            changed << attr(replacement, 'code', record['code']).to_s
          when :removed
            erase_record_entity(record)
            removed << record['code'].to_s unless record['code'].to_s.empty?
          end
        rescue StandardError => e
          warnings << "#{record['code']} #{record['role']}: #{e.message}"
        end
      end

      settings = {
        'version' => VERSION,
        'mode' => req['mode'].to_s,
        'low_height_mm' => req['low_height_mm'].to_f,
        'high_height_mm' => req['high_height_mm'].to_f,
        'high_side' => req['high_side'].to_s,
        'clearance_mm' => req['clearance_mm'].to_f,
        'line' => line,
        'changed_codes' => changed,
        'removed_codes' => removed,
        'warnings' => warnings
      }
      d.set_attribute(DICT, 'enabled', true)
      d.set_attribute(DICT, 'version', VERSION)
      d.set_attribute(DICT, 'settings_json', JSON.generate(settings))
      d.set_attribute(DICT, 'changed_codes_json', JSON.generate(changed))
      d.set_attribute(DICT, 'removed_codes_json', JSON.generate(removed))
      d.set_attribute(DICT, 'backup_definition_guid', source_guid)
      d.set_attribute(DICT, 'backup_definition_name', source_name)
      d.set_attribute(aj::DICT, 'under_stairs', true)
      d.set_attribute(aj::DICT, 'under_stairs_pro', true)
      d.set_attribute(aj::DICT, 'cut_angle_deg', line['angle'].round(3))
      d.set_attribute(aj::DICT, 'slope_side', line['side'])
      d.set_attribute(aj::DICT, 'source', d.get_attribute(aj::DICT, 'source', 'catalog'))
      [inst, changed.length, removed.length, warnings]
    end

    def apply(req)
      instances = instances_from_pids(req['pids'])
      instances = selection_for_dialog if instances.empty?
      raise 'Selekto të paktën një korpus AJ.' if instances.empty?
      world_line = line_from_request(req, instances)
      # Validate slope angle early.
      ref_line = line_in_cabinet(instances.first, world_line)
      raise 'Këndi i pjerrësisë është pothuajse 0°. Cakto H1/H2 të ndryshme ose dy pika reale.' if ref_line['angle'] < 0.1
      raise 'Këndi është tepër afër vertikales për një kabinet nën shkallë.' if ref_line['angle'] > 89.0

      model.start_operation('AJ Under Stairs Studio PRO — Apliko', true)
      new_instances = []
      total_changed = 0
      total_removed = 0
      warnings = []
      instances.each do |inst|
        next unless inst.valid?
        ni, changed, removed, warns = transform_instance!(inst, world_line, req)
        new_instances << ni
        total_changed += changed
        total_removed += removed
        warnings.concat(warns)
      end
      model.selection.clear
      new_instances.each { |i| model.selection.add(i) if i.valid? }
      model.commit_operation
      model.active_view.invalidate
      aj.refresh_ui rescue nil
      {
        'ok' => true,
        'pids' => new_instances.map { |i| pid(i) },
        'changed' => total_changed,
        'removed' => total_removed,
        'warnings' => warnings.first(20),
        'angle' => ref_line['angle'].round(3),
        'message' => "Nën shkallë u aplikua në #{new_instances.length} korpus(e). Panele të transformuara: #{total_changed}; të hequra jashtë profilit: #{total_removed}; këndi: #{ref_line['angle'].round(2)}°."
      }
    rescue StandardError => e
      model.abort_operation rescue nil
      raise e
    end

    def reset(ids = [])
      instances = instances_from_pids(ids)
      instances = selected_cabinets if instances.empty?
      targets = instances.select { |i| enabled_definition?(i.definition) }
      raise 'Nuk ka korpus të selektuar me AJ Under Stairs aktiv.' if targets.empty?
      model.start_operation('AJ Under Stairs Studio PRO — Rikthe origjinalin', true)
      restored = targets.map { |inst| restore_source_instance(inst) }
      model.selection.clear
      restored.each { |i| model.selection.add(i) if i.valid? }
      model.commit_operation
      model.active_view.invalidate
      aj.refresh_ui rescue nil
      {
        'ok' => true,
        'pids' => restored.map { |i| pid(i) },
        'message' => "U rikthye definition-i origjinal për #{restored.length} korpus(e)."
      }
    rescue StandardError => e
      model.abort_operation rescue nil
      raise e
    end

    def generated_rows(definition)
      rows = []
      seen = {}
      walk = lambda do |entities|
        entities.each do |e|
          next unless e.valid?
          next unless e.is_a?(Sketchup::ComponentInstance) || e.is_a?(Sketchup::Group)
          if (e.get_attribute(DICT, 'generated', false) rescue false)
            code = attr(e, 'code', '').to_s
            key = [code, pid(e)]
            next if seen[key]
            seen[key] = true
            edge = JSON.parse(attr(e, 'edge_json', '{}').to_s) rescue {}
            angle = attr(e, 'cut_angle_deg', 0).to_f
            shape = attr(e, 'shape', 'RECT').to_s
            note = 'AJ Under Stairs Studio PRO'
            if angle.abs > 0.01
              note += " — #{shape}; skaji #{attr(e, 'cut_angle_edge', 'TOP_SLOPE')} #{angle.round(2)}° ndaj horizontales / #{(90.0-angle).abs.round(2)}° nga 90°"
            end
            rows << {
              'code' => code,
              'name' => attr(e, 'name', 'Panel nën shkall').to_s,
              'role' => attr(e, 'role', 'Panel').to_s,
              'length' => attr(e, 'cut_length_mm', 0).to_f,
              'width' => attr(e, 'cut_width_mm', 0).to_f,
              'thickness' => attr(e, 'cut_thickness_mm', 0).to_f,
              'quantity' => 1,
              'material' => attr(e, 'material', '').to_s,
              'decor' => attr(e, 'decor', '').to_s,
              'grain' => attr(e, 'grain', 'auto').to_s,
              'edge' => edge,
              'category' => 'Panel',
              'notes' => note,
              'ops' => [],
              'nestable' => true,
              'shape' => shape,
              'cut_angle_deg' => angle,
              'cut_angle_edge' => attr(e, 'cut_angle_edge', '').to_s,
              'slope_side' => attr(e, 'slope_side', '').to_s,
              'polygon_points_mm' => attr(e, 'polygon_points_mm', '').to_s,
              'polygon_plane' => attr(e, 'polygon_plane', '').to_s,
              'technical_shape' => attr(e, 'technical_shape', shape).to_s,
              'technical_mode' => attr(e, 'technical_mode', '').to_s,
              'left_height_mm' => attr(e, 'left_height_mm', 0).to_f,
              'right_height_mm' => attr(e, 'right_height_mm', 0).to_f,
              'low_height_mm' => attr(e, 'low_height_mm', 0).to_f,
              'high_height_mm' => attr(e, 'high_height_mm', 0).to_f,
              'slope_edge_length_mm' => attr(e, 'slope_edge_length_mm', 0).to_f,
              'cut_angle_from_square_deg' => attr(e, 'cut_angle_from_square_deg', (90.0-angle).abs).to_f,
              'panel_depth_mm' => attr(e, 'panel_depth_mm', 0).to_f,
              'bevel_run_thickness_mm' => attr(e, 'bevel_run_thickness_mm', 0).to_f,
              'support_offset_mm' => attr(e, 'support_offset_mm', 0).to_f,
              'source' => 'under_stairs_studio_pro'
            }
          else
            child = container_entities(e)
            walk.call(child) if child
          end
        end
      end
      walk.call(definition.entities)
      rows
    end

    def fmt_mm(value)
      v = value.to_f
      v.abs < 0.005 ? '0' : format('%.1f', v)
    end

    def esc(value)
      CGI.escapeHTML(value.to_s)
    end

    def report_outline_svg(row)
      left = row['left_height_mm'].to_f
      right = row['right_height_mm'].to_f
      width = begin
        pts = JSON.parse(row['polygon_points_mm'].to_s)
        xs = Array(pts).map { |p| p[0].to_f }
        xs.empty? ? row['length'].to_f : xs.max - xs.min
      rescue StandardError
        row['length'].to_f
      end
      width = [width, 1.0].max
      max_h = [[left, right].max, 1.0].max
      sx = 360.0 / width
      sy = 230.0 / max_h
      scale = [sx, sy].min
      draw_w = width * scale
      hl = left * scale
      hr = right * scale
      x0 = 80.0; base = 290.0
      x1 = x0 + draw_w
      y_l = base - hl; y_r = base - hr
      slope_len = row['slope_edge_length_mm'].to_f
      slope_len = Math.sqrt(width * width + (right-left) ** 2) if slope_len <= 0
      <<~SVG
      <svg viewBox="0 0 540 350" class="angle-svg" xmlns="http://www.w3.org/2000/svg">
        <defs><marker id="arr" markerWidth="8" markerHeight="8" refX="4" refY="4" orient="auto"><path d="M8 0 L0 4 L8 8" fill="none" stroke="#44576b"/></marker></defs>
        <polygon points="#{x0},#{base} #{x1},#{base} #{x1},#{y_r} #{x0},#{y_l}" class="panel"/>
        <line x1="#{x0}" y1="#{base+28}" x2="#{x1}" y2="#{base+28}" class="dim" marker-start="url(#arr)" marker-end="url(#arr)"/>
        <text x="#{(x0+x1)/2}" y="#{base+22}" class="dtxt">Gjerësia #{fmt_mm(width)} mm</text>
        <line x1="#{x0-30}" y1="#{base}" x2="#{x0-30}" y2="#{y_l}" class="dim" marker-start="url(#arr)" marker-end="url(#arr)"/>
        <text x="#{x0-38}" y="#{(base+y_l)/2}" transform="rotate(-90 #{x0-38} #{(base+y_l)/2})" class="dtxt">Majtas #{fmt_mm(left)} mm</text>
        <line x1="#{x1+30}" y1="#{base}" x2="#{x1+30}" y2="#{y_r}" class="dim" marker-start="url(#arr)" marker-end="url(#arr)"/>
        <text x="#{x1+38}" y="#{(base+y_r)/2}" transform="rotate(-90 #{x1+38} #{(base+y_r)/2})" class="dtxt">Djathtas #{fmt_mm(right)} mm</text>
        <line x1="#{x0}" y1="#{y_l-18}" x2="#{x1}" y2="#{y_r-18}" class="dim" marker-start="url(#arr)" marker-end="url(#arr)"/>
        <text x="#{(x0+x1)/2}" y="#{[y_l,y_r].min-28}" class="dtxt">Skaji i pjerrët #{fmt_mm(slope_len)} mm</text>
      </svg>
      SVG
    end

    def report_bevel_svg(row)
      depth = row['panel_depth_mm'].to_f
      depth = row['length'].to_f if depth <= 0
      height = row['high_height_mm'].to_f
      height = row['width'].to_f if height <= 0
      t = row['thickness'].to_f
      l = row['left_height_mm'].to_f
      r = row['right_height_mm'].to_f
      diff = (r-l).abs
      angle = row['cut_angle_deg'].to_f.abs
      profile = begin
        Array(JSON.parse(row['polygon_points_mm'].to_s)).map { |p| [p[0].to_f, p[1].to_f] }
      rescue StandardError
        []
      end
      if profile.length >= 3
        xs = profile.map(&:first); zs = profile.map(&:last)
        minx,maxx = xs.minmax; minz,maxz = zs.minmax
        pw = [maxx-minx,1.0].max; ph = [maxz-minz,1.0].max
        scale = [175.0/pw, 105.0/ph].min
        profile_points = profile.map do |x,z|
          px = 10 + (x-minx)*scale
          py = 155 - (z-minz)*scale
          "#{format('%.2f',px)},#{format('%.2f',py)}"
        end.join(' ')
      else
        profile_points = '10,155 185,155 185,95 10,105'
      end
      compound = row['technical_shape'].to_s.include?('COMPOUND')
      <<~SVG
      <svg viewBox="0 0 540 350" class="angle-svg" xmlns="http://www.w3.org/2000/svg">
        <rect x="55" y="65" width="210" height="210" class="panel"/>
        <text x="160" y="42" class="vtitle">PAMJA E ANSORËS / NDARËSES</text>
        <text x="160" y="300" class="dtxt">Thellësia #{fmt_mm(depth)} mm</text>
        <text x="35" y="170" transform="rotate(-90 35 170)" class="dtxt">Lartësia blank #{fmt_mm(height)} mm</text>
        <g transform="translate(310,85)">
          <text x="95" y="-22" class="vtitle">DETAJI REAL I PRERJES NË TRASHËSI</text>
          <polygon points="#{profile_points}" class="panel"/>
          <text x="98" y="185" class="dtxt">Trashësia #{fmt_mm(t)} mm • Δ #{fmt_mm(diff)} mm</text>
          <text x="98" y="212" class="angletext">KËNDI #{format('%.2f',angle)}° ndaj horizontales</text>
          <text x="98" y="235" class="angletext">#{format('%.2f',(90.0-angle).abs)}° nga 90°</text>
          <text x="98" y="260" class="dtxt">#{compound ? 'Profil compound në fund të panelit — ndiq konturin' : 'Bevel i drejtë në skajin e sipërm'}</text>
          <text x="98" y="282" class="dtxt">H skaji X-min #{fmt_mm(l)} mm • H skaji X-max #{fmt_mm(r)} mm</text>
        </g>
      </svg>
      SVG
    end

    def angle_report_card(row, index, cabinet_name)
      mode = row['technical_mode'].to_s
      svg = mode == 'TOP_BEVEL' ? report_bevel_svg(row) : report_outline_svg(row)
      angle = row['cut_angle_deg'].to_f.abs
      left = row['left_height_mm'].to_f
      right = row['right_height_mm'].to_f
      material = [row['material'], row['decor']].map(&:to_s).reject(&:empty?).join(' / ')
      dims = "#{fmt_mm(row['length'])} × #{fmt_mm(row['width'])} × #{fmt_mm(row['thickness'])} mm"
      <<~HTML
      <section class="angle-card">
        <div class="card-head"><div><b>#{index}. #{esc(row['code'])} — #{esc(row['name'])}</b><small>#{esc(cabinet_name)} • #{esc(row['role'])}</small></div><div class="angle-badge">#{format('%.2f',angle)}°</div></div>
        <div class="drawing">#{svg}</div>
        <div class="spec-grid">
          <div><small>DIMENSIONI BLANK</small><b>#{dims}</b></div>
          <div><small>LARTËSIA MAJTAS</small><b>#{fmt_mm(left)} mm</b></div>
          <div><small>LARTËSIA DJATHTAS</small><b>#{fmt_mm(right)} mm</b></div>
          <div><small>SKAJI I PJERRËT</small><b>#{fmt_mm(row['slope_edge_length_mm'])} mm</b></div>
          <div><small>KËNDI NDAJ HORIZONTALES</small><b>#{format('%.2f',angle)}°</b></div>
          <div><small>KËNDI NGA 90°</small><b>#{format('%.2f',(90.0-angle).abs)}°</b></div>
          <div><small>MATERIALI</small><b>#{esc(material.empty? ? '—' : material)}</b></div>
          <div><small>TRASHËSIA</small><b>#{fmt_mm(row['thickness'])} mm</b></div>
        </div>
        <div class="cut-note"><b>PRERJA:</b> #{mode == 'TOP_BEVEL' ? 'Ansore/ndarëse — bevel në skajin e sipërm sipas profilit teknik.' : 'Panel trapezoidal — shëno H majtas, H djathtas dhe lidh pikat me prerje të pjerrët.'} Kontrollo orientimin MAJTAS/DJATHTAS para prerjes.</div>
      </section>
      HTML
    end

    def print_angle_cut_report(instances = nil)
      cabinets = Array(instances).compact.select { |i| i && i.valid? && enabled_definition?(i.definition) }
      return nil if cabinets.empty?
      cards = []
      index = 0
      cabinets.each do |inst|
        name = inst.definition.get_attribute(aj::DICT, 'name', inst.definition.name).to_s
        generated_rows(inst.definition).each do |row|
          next unless row['cut_angle_deg'].to_f.abs > 0.01
          next if row['role'].to_s.match?(/top|tavan/i) && row['technical_mode'].to_s == 'SLOPED_TOP'
          index += 1
          cards << angle_report_card(row, index, name)
        end
      end
      return UI.messagebox('Nuk u gjetën panele me prerje në kënd në korpuset e zgjedhura.') if cards.empty?
      css = <<~CSS
      <style>
      @page{size:A4 landscape;margin:8mm}.angle-card{break-inside:avoid;page-break-inside:avoid;border:1.5px solid #1d3a55;border-radius:8px;margin:0 0 8mm;padding:5mm;background:#fff}.card-head{display:flex;justify-content:space-between;align-items:center;border-bottom:1px solid #bcc8d2;padding-bottom:3mm}.card-head b{font-size:13pt;color:#173b63}.card-head small{display:block;margin-top:1mm;color:#66798a}.angle-badge{font-size:18pt;font-weight:900;color:#a45b1f;border:1.5px solid #c78b55;border-radius:8px;padding:2mm 4mm}.drawing{height:92mm;display:flex;align-items:center;justify-content:center}.angle-svg{width:100%;height:100%}.panel{fill:#eef2f5;stroke:#172b3f;stroke-width:2}.dim{stroke:#44576b;stroke-width:1.2;fill:none}.dtxt{font-size:13px;fill:#263b50;text-anchor:middle}.vtitle{font-size:13px;font-weight:800;fill:#173b63;text-anchor:middle}.angletext{font-size:14px;font-weight:900;fill:#a45b1f;text-anchor:middle}.spec-grid{display:grid;grid-template-columns:repeat(4,1fr);border:1px solid #cad3db}.spec-grid>div{padding:2.2mm;border-right:1px solid #d7dfe6;border-bottom:1px solid #d7dfe6}.spec-grid small{display:block;font-size:6.5pt;color:#66798a}.spec-grid b{display:block;font-size:8.5pt;margin-top:.8mm}.cut-note{margin-top:3mm;padding:2.5mm;background:#fff7ea;border:1px solid #e2bd82;font-size:8pt;line-height:1.35}@media print{body{-webkit-print-color-adjust:exact;print-color-adjust:exact}.angle-card{page-break-after:always}.angle-card:last-child{page-break-after:auto}}
      </style>
      CSS
      body = css + '<h2>RAPORT TEKNIK — PRERJA E PANELEVE NË KËND</h2><p class="small">Dimensionet gjenerohen nga gjeometria reale e AJ Under Stairs Studio PRO. Të gjitha vlerat janë në mm.</p>' + cards.join
      aj.open_print_report('Raport Teknik — Prerja e Paneleve në Kënd', "AJ_Under_Stairs_Angle_Cut_Report_#{Time.now.strftime('%Y%m%d_%H%M%S')}.html", body, 'Pamje teknike individuale për panelet trapezoidale dhe bevel-in e ansoreve/ndarëseve.')
    rescue StandardError => e
      UI.messagebox("Gabim gjatë raportit të prerjeve në kënd:\n#{e.message}")
      nil
    end

    def merge_rows(inst, base_rows)
      d = inst.definition
      changed = JSON.parse(d.get_attribute(DICT, 'changed_codes_json', '[]').to_s) rescue []
      removed = JSON.parse(d.get_attribute(DICT, 'removed_codes_json', '[]').to_s) rescue []
      replacements = generated_rows(d)
      replacement_codes = replacements.map { |r| r['code'].to_s }.reject(&:empty?)
      reject_codes = (Array(changed) + Array(removed) + replacement_codes).map(&:to_s).uniq
      rows = Array(base_rows).reject { |r| reject_codes.include?(r['code'].to_s) }
      rows.concat(replacements)
      rows
    end

    class TwoPointSlopeTool
      def initialize(&callback)
        @callback = callback
        @ip = Sketchup::InputPoint.new
        @first = nil
        @hover = nil
      end

      def activate
        Sketchup.set_status_text('AJ Under Stairs: kliko pikën e parë të vijës poshtë shkallës.', SB_PROMPT)
      end

      def onMouseMove(_flags, x, y, view)
        @ip.pick(view, x, y)
        @hover = @ip.position if @ip.valid?
        view.invalidate
      end

      def onLButtonDown(_flags, x, y, view)
        @ip.pick(view, x, y)
        return unless @ip.valid?
        if @first.nil?
          @first = @ip.position
          Sketchup.set_status_text('AJ Under Stairs: kliko pikën e dytë të vijës së pjerrësisë.', SB_PROMPT)
        else
          second = @ip.position
          if @first.distance(second) < 1.mm
            UI.beep
            return
          end
          @callback.call(@first, second) if @callback
          Sketchup.active_model.select_tool(nil)
        end
        view.invalidate
      end

      def onCancel(_reason, _view)
        Sketchup.active_model.select_tool(nil)
      end

      def draw(view)
        @ip.draw(view) if @ip.valid?
        point = @hover
        return unless @first && point
        view.line_width = 3
        view.drawing_color = Sketchup::Color.new(212, 175, 55)
        view.draw(GL_LINES, @first, point)
        view.draw_points([@first, point], 10, 3, Sketchup::Color.new(245, 245, 245))
        v = point - @first
        run = Math.sqrt(v.x.to_f * v.x.to_f + v.y.to_f * v.y.to_f)
        angle = Math.atan2(v.z.to_f.abs, run.abs) * 180.0 / Math::PI
        mid = Geom.linear_combination(0.5, @first, 0.5, point)
        view.draw_text(mid, format('  %.2f°', angle)) rescue nil
      rescue StandardError
        nil
      end

      def getExtents
        bb = Geom::BoundingBox.new
        bb.add(@first) if @first
        bb.add(@hover) if @hover
        bb
      end
    end
  end
end
