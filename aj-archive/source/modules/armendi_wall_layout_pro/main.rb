# frozen_string_literal: true
require 'sketchup.rb'
require 'json'

module Armendi
  module WallLayoutPro
    extend self

    PLUGIN_NAME = 'Armendi Wall Layout PRO'.freeze
    VERSION = '0.2.1'.freeze
    DICT = 'armendi_wall_layout_pro'.freeze
    MODEL_WALL_PID = 'wall_pid'.freeze
    SETTINGS_KEY = 'settings'.freeze
    LIVE_DIM_KEY = 'live_dimensions'.freeze
    OVERLAY_ID = 'armendi.wall_layout_pro.live_dimensions'.freeze

    DEFAULT_SETTINGS = {
      'scan_depth_mm' => 1200.0,
      'snap_gap_mm' => 0.0,
      'minimum_filler_mm' => 30.0,
      'live_refresh_ms' => 350
    }.freeze

    class << self
      attr_accessor :dialog, :timer_id, :overlay_instances, :fallback_signature
    end

    def mm(value)
      value.to_f.mm
    end

    def to_mm(length)
      length.to_f * 25.4
    end

    # Geometry scalar values returned by Point3d/Vector math are in SketchUp's
    # internal inches. Never display them directly as millimetres.
    def fmt_length_mm(internal_inches)
      n = to_mm(internal_inches)
      (n.round(1) % 1.0).zero? ? n.round.to_i : n.round(1)
    end

    def fmt_number(value)
      n = value.to_f
      (n.round(1) % 1.0).zero? ? n.round.to_i : n.round(1)
    end

    def point_scalar(point, axis)
      point.x * axis.x + point.y * axis.y + point.z * axis.z
    end

    def normalize(vec)
      v = Geom::Vector3d.new(vec.x, vec.y, vec.z)
      return nil if v.length < 1.0e-9
      v.normalize
    end

    def bbox_corners(bb)
      (0..7).map { |i| bb.corner(i) }
    end

    def projections(points, axis)
      vals = points.map { |p| point_scalar(p, axis) }
      [vals.min, vals.max]
    end

    def settings(model = Sketchup.active_model)
      raw = model.get_attribute(DICT, SETTINGS_KEY)
      parsed = raw.is_a?(String) ? (JSON.parse(raw) rescue {}) : {}
      DEFAULT_SETTINGS.merge(parsed)
    end

    def save_settings(new_settings, model = Sketchup.active_model)
      merged = settings(model).merge(new_settings)
      model.set_attribute(DICT, SETTINGS_KEY, JSON.generate(merged))
      merged
    end

    def entity_by_pid(model, pid)
      return nil if pid.nil?
      model.find_entity_by_persistent_id(pid.to_i)
    rescue StandardError
      nil
    end

    def wall_entity(model = Sketchup.active_model)
      pid = model.get_attribute(DICT, MODEL_WALL_PID)
      ent = entity_by_pid(model, pid)
      return nil unless ent&.valid?
      ent
    end

    def wall_candidate?(entity)
      entity.is_a?(Sketchup::Face) || entity.is_a?(Sketchup::Group) || entity.is_a?(Sketchup::ComponentInstance)
    end

    def likely_wall?(entity)
      frame = wall_frame(entity)
      return false unless frame
      return true if entity.is_a?(Sketchup::Face)
      width_mm = to_mm(frame[:width])
      height_mm = to_mm(frame[:height])
      thickness_mm = to_mm(frame[:thickness])
      width_mm >= 800 && height_mm >= 1200 && thickness_mm <= 600
    end

    def auto_detect_wall
      model = Sketchup.active_model
      return wall_entity(model) if wall_entity(model)

      selected = model.selection.find { |e| wall_candidate?(e) && likely_wall?(e) }
      candidate = selected
      unless candidate
        named = model.active_entities.select { |e| wall_candidate?(e) }.find do |e|
          n = entity_name(e).downcase
          (n.include?('wall') || n.include?('mur')) && likely_wall?(e)
        end
        candidate = named
      end
      if candidate
        model.set_attribute(DICT, MODEL_WALL_PID, candidate.persistent_id)
        candidate.set_attribute(DICT, 'is_wall', true) if candidate.respond_to?(:set_attribute)
      end
      candidate
    end

    def set_wall_from_selection
      model = Sketchup.active_model
      ent = model.selection.find { |e| wall_candidate?(e) }
      unless ent
        UI.messagebox('Selekto murin (Face, Group ose Component) dhe provo përsëri.')
        return false
      end

      frame = wall_frame(ent)
      unless frame
        UI.messagebox('Objekti i zgjedhur nuk duket si mur vertikal. Zgjidh një mur tjetër.')
        return false
      end

      model.set_attribute(DICT, MODEL_WALL_PID, ent.persistent_id)
      ent.set_attribute(DICT, 'is_wall', true) if ent.respond_to?(:set_attribute)
      refresh_dialog
      true
    end

    def wall_frame(entity)
      if entity.is_a?(Sketchup::Face)
        frame_from_face(entity)
      elsif entity.is_a?(Sketchup::Group) || entity.is_a?(Sketchup::ComponentInstance)
        frame_from_instance(entity)
      end
    rescue StandardError => e
      puts "#{PLUGIN_NAME} wall_frame error: #{e.message}\n#{e.backtrace.join("\n")}" 
      nil
    end

    def frame_from_face(face)
      n = normalize(face.normal)
      return nil unless n
      z = Geom::Vector3d.new(0, 0, 1)
      return nil if n.dot(z).abs > 0.35

      u = normalize(z.cross(n))
      v = z
      points = face.vertices.map(&:position)
      umin, umax = projections(points, u)
      vmin, vmax = projections(points, v)
      nmin, nmax = projections(points, n)
      return nil if (umax - umin) < mm(50) || (vmax - vmin) < mm(50)

      {
        entity: face, u: u, v: v, n: n,
        umin: umin, umax: umax, vmin: vmin, vmax: vmax,
        nmin: nmin, nmax: nmax,
        width: umax - umin, height: vmax - vmin, thickness: 0.0
      }
    end

    def local_bounds_for_instance(entity)
      if entity.respond_to?(:definition) && entity.definition
        entity.definition.bounds
      elsif entity.respond_to?(:local_bounds)
        entity.local_bounds
      else
        entity.bounds
      end
    end

    def frame_from_instance(entity)
      tr = entity.transformation
      bb = local_bounds_for_instance(entity)
      # SketchUp BoundingBox: width=X, height=Y, depth=Z.
      dx = bb.width
      dy = bb.height
      dz = bb.depth
      return nil if dz < mm(50)

      x_world = tr.xaxis
      y_world = tr.yaxis
      z_world = tr.zaxis
      x_len = x_world.length * dx
      y_len = y_world.length * dy

      if x_len >= y_len
        u = normalize(x_world)
        n = normalize(y_world)
      else
        u = normalize(y_world)
        n = normalize(x_world)
      end
      v = normalize(z_world)
      return nil unless u && n && v
      return nil if v.dot(Geom::Vector3d.new(0, 0, 1)).abs < 0.5

      pts = bbox_corners(bb).map { |p| p.transform(tr) }
      umin, umax = projections(pts, u)
      vmin, vmax = projections(pts, v)
      nmin, nmax = projections(pts, n)
      width = umax - umin
      height = vmax - vmin
      thickness = nmax - nmin
      return nil if width < mm(50) || height < mm(50)

      {
        entity: entity, u: u, v: v, n: n,
        umin: umin, umax: umax, vmin: vmin, vmax: vmax,
        nmin: nmin, nmax: nmax,
        width: width, height: height, thickness: thickness
      }
    end

    def structural_entity?(entity)
      return true if entity.respond_to?(:get_attribute) && entity.get_attribute(DICT, 'is_wall', false)

      name = entity_name(entity).downcase
      furniture_tokens = %w[
        cabinet korpus carcass frigorifer fridge drawer sirtar dollap element
        kuzhin kitchen wardrobe base upper tall gola
      ]
      return false if furniture_tokens.any? { |token| name.include?(token) }

      structural_tokens = [
        'aj mur', ' mur', 'mur ', 'wall',
        'tavan', 'ceiling', 'plafon',
        'dysheme', 'floor', 'slab'
      ]
      structural_tokens.any? { |token| name == token.strip || name.include?(token) }
    end

    def relevant_entities(model, wall)
      model.active_entities.select do |e|
        next false if e == wall
        next false unless e.is_a?(Sketchup::Group) || e.is_a?(Sketchup::ComponentInstance)
        next false if e.deleted? || !e.visible?
        next false if structural_entity?(e)
        true
      end
    end

    def entity_corners(entity)
      if entity.is_a?(Sketchup::Group) || entity.is_a?(Sketchup::ComponentInstance)
        bb = local_bounds_for_instance(entity)
        tr = entity.transformation
        bbox_corners(bb).map { |p| p.transform(tr) }
      else
        bbox_corners(entity.bounds)
      end
    end

    def bounds_projected(entity, frame)
      # Project the entity's own oriented local bounding box, not the global
      # axis-aligned box. This keeps dimensions correct on rotated walls.
      pts = entity_corners(entity)
      umin, umax = projections(pts, frame[:u])
      vmin, vmax = projections(pts, frame[:v])
      nmin, nmax = projections(pts, frame[:n])
      { umin: umin, umax: umax, vmin: vmin, vmax: vmax, nmin: nmin, nmax: nmax }
    end

    def intervals_overlap?(a0, a1, b0, b1, tolerance = 0.0)
      a1 >= b0 - tolerance && b1 >= a0 - tolerance
    end

    def distance_between_intervals(a0, a1, b0, b1)
      return 0.0 if intervals_overlap?(a0, a1, b0, b1)
      a1 < b0 ? b0 - a1 : a0 - b1
    end

    def components_on_wall(model, frame)
      scan = mm(settings(model)['scan_depth_mm'])
      relevant_entities(model, frame[:entity]).filter_map do |e|
        p = bounds_projected(e, frame)
        u_overlap = intervals_overlap?(p[:umin], p[:umax], frame[:umin], frame[:umax], mm(2))
        v_overlap = intervals_overlap?(p[:vmin], p[:vmax], frame[:vmin], frame[:vmax], mm(2))
        n_dist = distance_between_intervals(p[:nmin], p[:nmax], frame[:nmin], frame[:nmax])
        next nil unless u_overlap && v_overlap && n_dist <= scan

        clipped_umin = [[p[:umin], frame[:umin]].max, frame[:umax]].min
        clipped_umax = [[p[:umax], frame[:umin]].max, frame[:umax]].min
        clipped_vmin = [[p[:vmin], frame[:vmin]].max, frame[:vmax]].min
        clipped_vmax = [[p[:vmax], frame[:vmin]].max, frame[:vmax]].min
        {
          entity: e,
          pid: e.persistent_id,
          name: entity_name(e),
          umin: p[:umin], umax: p[:umax], vmin: p[:vmin], vmax: p[:vmax],
          clipped_umin: clipped_umin, clipped_umax: clipped_umax,
          clipped_vmin: clipped_vmin, clipped_vmax: clipped_vmax,
          width: p[:umax] - p[:umin], height: p[:vmax] - p[:vmin],
          outside_left: [frame[:umin] - p[:umin], 0].max,
          outside_right: [p[:umax] - frame[:umax], 0].max,
          outside_bottom: [frame[:vmin] - p[:vmin], 0].max,
          outside_top: [p[:vmax] - frame[:vmax], 0].max
        }
      end.sort_by { |h| h[:umin] }
    end

    def entity_name(entity)
      if entity.respond_to?(:name) && !entity.name.to_s.strip.empty?
        entity.name.to_s
      elsif entity.respond_to?(:definition) && !entity.definition.name.to_s.strip.empty?
        entity.definition.name.to_s
      else
        "Component #{entity.persistent_id}"
      end
    end

    def merge_intervals(intervals, min_v, max_v)
      items = intervals.map { |a, b| [[a, min_v].max, [b, max_v].min] }
                       .select { |a, b| b > a }
                       .sort_by(&:first)
      merged = []
      items.each do |a, b|
        if merged.empty? || a > merged[-1][1]
          merged << [a, b]
        else
          merged[-1][1] = [merged[-1][1], b].max
        end
      end
      merged
    end

    def gaps_from_components(frame, comps)
      merged = merge_intervals(comps.map { |c| [c[:clipped_umin], c[:clipped_umax]] }, frame[:umin], frame[:umax])
      gaps = []
      cursor = frame[:umin]
      merged.each do |a, b|
        gaps << [cursor, a] if a > cursor
        cursor = [cursor, b].max
      end
      gaps << [cursor, frame[:umax]] if cursor < frame[:umax]
      gaps
    end

    def collisions(comps)
      pairs = []
      comps.combination(2) do |a, b|
        u = [a[:umax], b[:umax]].min - [a[:umin], b[:umin]].max
        v = [a[:vmax], b[:vmax]].min - [a[:vmin], b[:vmin]].max
        if u > mm(1) && v > mm(1)
          pairs << { a: a[:pid], b: b[:pid], overlap_u_mm: fmt_length_mm(u), overlap_v_mm: fmt_length_mm(v) }
        end
      end
      pairs
    end

    def selected_component(model, wall = nil)
      model.selection.find do |e|
        (e.is_a?(Sketchup::Group) || e.is_a?(Sketchup::ComponentInstance)) && e != wall
      end
    end

    def selected_clearances(frame, selected, comps)
      tol = mm(1)
      others = comps.reject { |c| c[:pid] == selected[:pid] }

      horizontal_peers = others.select do |c|
        intervals_overlap?(c[:vmin], c[:vmax], selected[:vmin], selected[:vmax], tol)
      end
      left_candidates = horizontal_peers.select { |c| c[:umax] <= selected[:umin] + tol }
      right_candidates = horizontal_peers.select { |c| c[:umin] >= selected[:umax] - tol }

      left_bound = left_candidates.empty? ? frame[:umin] : left_candidates.map { |c| c[:umax] }.max
      right_bound = right_candidates.empty? ? frame[:umax] : right_candidates.map { |c| c[:umin] }.min

      vertical_peers = others.select do |c|
        intervals_overlap?(c[:umin], c[:umax], selected[:umin], selected[:umax], tol)
      end
      bottom_candidates = vertical_peers.select { |c| c[:vmax] <= selected[:vmin] + tol }
      top_candidates = vertical_peers.select { |c| c[:vmin] >= selected[:vmax] - tol }

      bottom_bound = bottom_candidates.empty? ? frame[:vmin] : bottom_candidates.map { |c| c[:vmax] }.max
      top_bound = top_candidates.empty? ? frame[:vmax] : top_candidates.map { |c| c[:vmin] }.min

      {
        left: [selected[:umin] - left_bound, 0.0].max,
        right: [right_bound - selected[:umax], 0.0].max,
        bottom: [selected[:vmin] - bottom_bound, 0.0].max,
        top: [top_bound - selected[:vmax], 0.0].max
      }
    end

    def snapshot
      model = Sketchup.active_model
      wall = wall_entity(model)
      return { ok: false, message: 'Selekto murin dhe kliko “Vendos si mur”.' } unless wall

      frame = wall_frame(wall)
      return { ok: false, message: 'Muri i ruajtur nuk mund të analizohet.' } unless frame

      comps = components_on_wall(model, frame)
      selected = selected_component(model, wall)
      selected_pid = selected&.persistent_id
      selected_data = comps.find { |c| c[:pid] == selected_pid }

      # Horizontal free-space is calculated in the vertical band of the
      # selected component. This means an upper cabinet/window does not
      # incorrectly consume the free width available for base cabinets.
      band_comps = if selected_data
                     comps.select do |c|
                       intervals_overlap?(c[:vmin], c[:vmax], selected_data[:vmin], selected_data[:vmax], mm(1))
                     end
                   else
                     comps
                   end
      gaps = gaps_from_components(frame, band_comps)
      occupied = merge_intervals(band_comps.map { |c| [c[:clipped_umin], c[:clipped_umax]] }, frame[:umin], frame[:umax])
      used = occupied.sum { |a, b| b - a }
      free = frame[:width] - used
      min_fill = settings(model)['minimum_filler_mm'].to_f
      clearances = selected_data ? selected_clearances(frame, selected_data, comps) : nil

      {
        ok: true,
        version: VERSION,
        wall: {
          pid: wall.persistent_id,
          name: entity_name(wall),
          width_mm: fmt_length_mm(frame[:width]),
          height_mm: fmt_length_mm(frame[:height]),
          thickness_mm: fmt_length_mm(frame[:thickness]),
          umin: frame[:umin], umax: frame[:umax], vmin: frame[:vmin], vmax: frame[:vmax]
        },
        components: comps.map do |c|
          {
            pid: c[:pid], name: c[:name],
            x_mm: fmt_length_mm(c[:clipped_umin] - frame[:umin]),
            y_mm: fmt_length_mm(c[:clipped_vmin] - frame[:vmin]),
            width_mm: fmt_length_mm(c[:clipped_umax] - c[:clipped_umin]),
            height_mm: fmt_length_mm(c[:clipped_vmax] - c[:clipped_vmin]),
            real_width_mm: fmt_length_mm(c[:width]), real_height_mm: fmt_length_mm(c[:height]),
            selected: c[:pid] == selected_pid,
            outside_mm: fmt_length_mm(c[:outside_left] + c[:outside_right] + c[:outside_top] + c[:outside_bottom])
          }
        end,
        gaps: gaps.map.with_index do |(a, b), i|
          {
            index: i + 1,
            x_mm: fmt_length_mm(a - frame[:umin]),
            width_mm: fmt_length_mm(b - a),
            warning: fmt_length_mm(b - a).to_f > 0 && fmt_length_mm(b - a).to_f < min_fill
          }
        end,
        totals: {
          used_mm: fmt_length_mm(used),
          free_mm: fmt_length_mm(free),
          count: comps.length
        },
        selected: selected_data && {
          pid: selected_data[:pid], name: selected_data[:name],
          width_mm: fmt_length_mm(selected_data[:width]),
          height_mm: fmt_length_mm(selected_data[:height]),
          left_mm: fmt_length_mm(clearances[:left]),
          right_mm: fmt_length_mm(clearances[:right]),
          bottom_mm: fmt_length_mm(clearances[:bottom]),
          top_mm: fmt_length_mm(clearances[:top])
        },
        collisions: collisions(comps),
        live_dimensions: live_dimensions_enabled?(model),
        settings: settings(model)
      }
    end

    def translate_entity_along(entity, axis, delta, model, label)
      return if delta.abs < 1.0e-7
      model.start_operation(label, true)
      vec = axis.clone
      vec.length = delta.abs
      vec.reverse! if delta < 0
      entity.transform!(Geom::Transformation.translation(vec))
      model.commit_operation
    rescue StandardError
      model.abort_operation
      raise
    end

    def move_selected(mode)
      model = Sketchup.active_model
      wall = wall_entity(model)
      frame = wall && wall_frame(wall)
      ent = selected_component(model, wall)
      unless frame && ent
        UI.messagebox('Selekto një komponent mbi mur.')
        return
      end
      p = bounds_projected(ent, frame)
      gap = mm(settings(model)['snap_gap_mm'])
      delta = case mode
              when :left then frame[:umin] + gap - p[:umin]
              when :right then frame[:umax] - gap - p[:umax]
              when :center then ((frame[:umin] + frame[:umax]) / 2.0) - ((p[:umin] + p[:umax]) / 2.0)
              when :floor then frame[:vmin] - p[:vmin]
              when :ceiling then frame[:vmax] - p[:vmax]
              when :after_last
                others = components_on_wall(model, frame).reject { |c| c[:pid] == ent.persistent_id }
                target = others.empty? ? frame[:umin] + gap : [others.map { |c| c[:umax] }.max + gap, frame[:umax]].min
                target - p[:umin]
              else 0.0
              end
      translate_entity_along(ent, [:floor, :ceiling].include?(mode) ? frame[:v] : frame[:u], delta, model, "#{PLUGIN_NAME}: #{mode}")
      refresh_dialog
    end

    def distribute_selected
      model = Sketchup.active_model
      wall = wall_entity(model)
      frame = wall && wall_frame(wall)
      ents = model.selection.select { |e| (e.is_a?(Sketchup::Group) || e.is_a?(Sketchup::ComponentInstance)) && e != wall }
      if !frame || ents.length < 2
        UI.messagebox('Selekto së paku 2 komponentë për shpërndarje.')
        return
      end

      items = ents.map { |e| [e, bounds_projected(e, frame)] }.sort_by { |_, p| p[:umin] }
      widths = items.map { |_, p| p[:umax] - p[:umin] }
      total_width = widths.sum
      gap = (frame[:width] - total_width) / (items.length - 1).to_f
      if gap < 0
        UI.messagebox('Komponentët janë më të gjerë se muri. Nuk mund të shpërndahen pa mbivendosje.')
        return
      end

      model.start_operation("#{PLUGIN_NAME}: Distribute", true)
      cursor = frame[:umin]
      items.each_with_index do |(e, p), i|
        delta = cursor - p[:umin]
        vec = frame[:u].clone
        vec.length = delta.abs
        vec.reverse! if delta < 0
        e.transform!(Geom::Transformation.translation(vec)) if delta.abs > 1.0e-7
        cursor += widths[i] + gap
      end
      model.commit_operation
      refresh_dialog
    rescue StandardError => e
      model.abort_operation
      UI.messagebox("Gabim gjatë shpërndarjes: #{e.message}")
    end

    def fill_suggestions
      data = snapshot
      return [] unless data[:ok]
      standards = [150, 200, 250, 300, 350, 400, 450, 500, 600, 700, 800, 900, 1000, 1200]
      data[:gaps].map do |gap|
        width = gap[:width_mm].to_f
        combos = []
        standards.reverse_each do |a|
          next if a > width + 0.1
          remaining = width - a
          if remaining.abs <= 1.0
            combos << [a]
          else
            b = standards.min_by { |x| (x - remaining).abs }
            combos << [a, b] if (a + b - width).abs <= 10
          end
          break if combos.length >= 3
        end
        { index: gap[:index], width_mm: width.round(1), suggestions: combos.uniq.first(3) }
      end
    end

    def select_pid(pid)
      model = Sketchup.active_model
      ent = entity_by_pid(model, pid)
      return unless ent&.valid?
      model.selection.clear
      model.selection.add(ent)
      model.active_view.invalidate
      refresh_dialog
    end

    def update_settings_from_json(json)
      incoming = JSON.parse(json.to_s)
      allowed = {}
      %w[scan_depth_mm snap_gap_mm minimum_filler_mm].each do |k|
        allowed[k] = incoming[k].to_f if incoming.key?(k)
      end
      save_settings(allowed)
      refresh_dialog
    rescue JSON::ParserError
      nil
    end


    def live_dimensions_enabled?(model = Sketchup.active_model)
      model.get_attribute(DICT, LIVE_DIM_KEY, false) == true
    end

    def overlay_supported?
      defined?(Sketchup::Overlay) && Sketchup.active_model.respond_to?(:overlays)
    end

    def overlay_instances
      @overlay_instances ||= {}
    end

    def ensure_overlay(model = Sketchup.active_model)
      return nil unless defined?(Sketchup::Overlay) && model.respond_to?(:overlays)

      key = model.object_id
      cached = overlay_instances[key]
      return cached if cached && (!cached.respond_to?(:valid?) || cached.valid?)

      found = nil
      model.overlays.each do |overlay|
        if overlay.respond_to?(:overlay_id) && overlay.overlay_id == OVERLAY_ID
          found = overlay
          break
        end
      end
      unless found
        found = LiveDimensionOverlay.new
        model.overlays.add(found)
      end
      overlay_instances[key] = found
      found
    rescue StandardError => e
      puts "#{PLUGIN_NAME} overlay registration error: #{e.message}"
      nil
    end

    def sync_live_dimensions_backend(model = Sketchup.active_model)
      enabled = live_dimensions_enabled?(model)
      if defined?(Sketchup::Overlay) && model.respond_to?(:overlays)
        overlay = ensure_overlay(model)
        overlay.enabled = enabled if overlay
      elsif enabled
        rebuild_fallback_dimensions(model)
      else
        hide_fallback_dimensions(model)
      end
      model.active_view.invalidate
      enabled
    rescue StandardError => e
      puts "#{PLUGIN_NAME} live dimensions sync error: #{e.message}"
      false
    end

    def set_live_dimensions(enabled)
      model = Sketchup.active_model
      if enabled
        wall = wall_entity(model) || auto_detect_wall
        unless wall
          UI.messagebox('Së pari selekto murin dhe kliko “Vendos si mur”.')
          return false
        end
      end

      model.set_attribute(DICT, LIVE_DIM_KEY, !!enabled)
      @fallback_signature = nil
      sync_live_dimensions_backend(model)
      manage_timer
      refresh_dialog
      !!enabled
    end

    def toggle_live_dimensions
      set_live_dimensions(!live_dimensions_enabled?)
    end

    def offset_point(point, axis, distance)
      return point.clone if distance.abs < 1.0e-9
      vec = axis.clone
      vec.length = distance.abs
      vec.reverse! if distance < 0
      point.offset(vec)
    end

    def frame_point(frame, u_scalar, v_scalar, n_scalar)
      p = Geom::Point3d.new(0, 0, 0)
      p = offset_point(p, frame[:u], u_scalar)
      p = offset_point(p, frame[:v], v_scalar)
      offset_point(p, frame[:n], n_scalar)
    end

    def midpoint(a, b)
      Geom::Point3d.new(
        (a.x + b.x) / 2.0,
        (a.y + b.y) / 2.0,
        (a.z + b.z) / 2.0
      )
    end

    def camera_side_n(view, frame)
      mid_n = (frame[:nmin] + frame[:nmax]) / 2.0
      eye_n = point_scalar(view.camera.eye, frame[:n])
      eye_n >= mid_n ? frame[:nmax] + mm(35) : frame[:nmin] - mm(35)
    end

    def draw_dim_line(view, p1, p2, tick_axis, label, color)
      view.drawing_color = color
      view.line_width = 2
      view.line_stipple = ''
      view.draw(GL_LINES, [p1, p2])

      tick_len = mm(24)
      [p1, p2].each do |p|
        ta = offset_point(p, tick_axis, tick_len)
        tb = offset_point(p, tick_axis, -tick_len)
        view.draw(GL_LINES, [ta, tb])
      end

      text_pt = midpoint(p1, p2)
      text_pt = offset_point(text_pt, tick_axis, mm(30))
      view.draw_text(
        text_pt,
        label.to_s,
        size: 14,
        bold: true,
        color: color
      )
    end

    def live_raw_data(model = Sketchup.active_model)
      wall = wall_entity(model)
      return nil unless wall
      frame = wall_frame(wall)
      return nil unless frame

      comps = components_on_wall(model, frame)
      selected = selected_component(model, wall)
      selected_data = selected && comps.find { |c| c[:pid] == selected.persistent_id }
      band_comps = if selected_data
                     comps.select do |c|
                       intervals_overlap?(
                         c[:vmin], c[:vmax],
                         selected_data[:vmin], selected_data[:vmax],
                         mm(1)
                       )
                     end
                   else
                     comps
                   end
      gaps = gaps_from_components(frame, band_comps)
      {
        wall: wall,
        frame: frame,
        comps: comps,
        selected: selected_data,
        band_comps: band_comps,
        gaps: gaps
      }
    end

    def draw_live_dimensions(view)
      model = Sketchup.active_model
      return unless live_dimensions_enabled?(model)

      data = live_raw_data(model)
      return unless data
      frame = data[:frame]
      selected = data[:selected]
      n = camera_side_n(view, frame)

      total_color = Sketchup::Color.new(33, 91, 220)
      free_color = Sketchup::Color.new(12, 145, 99)
      selected_color = Sketchup::Color.new(229, 126, 34)

      # Total wall width: close to the top edge of the wall.
      total_y = frame[:vmax] - mm(90)
      p1 = frame_point(frame, frame[:umin], total_y, n)
      p2 = frame_point(frame, frame[:umax], total_y, n)
      draw_dim_line(
        view, p1, p2, frame[:v],
        "MURI  #{fmt_length_mm(frame[:width])} mm",
        total_color
      )

      # Total wall height: close to the left edge.
      total_x = frame[:umin] + mm(90)
      h1 = frame_point(frame, total_x, frame[:vmin], n)
      h2 = frame_point(frame, total_x, frame[:vmax], n)
      draw_dim_line(
        view, h1, h2, frame[:u],
        "LARTËSIA  #{fmt_length_mm(frame[:height])} mm",
        total_color
      )

      # Remaining free widths in the same vertical band as the selected item.
      chain_y = if selected
                  proposed = selected[:vmax] + mm(130)
                  [proposed, frame[:vmax] - mm(240)].min
                else
                  frame[:vmin] + mm(230)
                end
      chain_y = [chain_y, frame[:vmin] + mm(130)].max

      data[:gaps].first(14).each do |a, b|
        width = b - a
        next if width < mm(3)
        g1 = frame_point(frame, a, chain_y, n)
        g2 = frame_point(frame, b, chain_y, n)
        draw_dim_line(
          view, g1, g2, frame[:v],
          "LIRË  #{fmt_length_mm(width)} mm",
          free_color
        )
      end

      return unless selected

      # Selected component width and height.
      sel_y = [selected[:vmax] + mm(55), frame[:vmax] - mm(150)].min
      sel_y = [sel_y, frame[:vmin] + mm(80)].max
      s1 = frame_point(frame, selected[:umin], sel_y, n)
      s2 = frame_point(frame, selected[:umax], sel_y, n)
      draw_dim_line(
        view, s1, s2, frame[:v],
        "W  #{fmt_length_mm(selected[:width])} mm",
        selected_color
      )

      sel_x = [selected[:umax] + mm(70), frame[:umax] - mm(80)].min
      sel_x = [sel_x, frame[:umin] + mm(80)].max
      sh1 = frame_point(frame, sel_x, selected[:vmin], n)
      sh2 = frame_point(frame, sel_x, selected[:vmax], n)
      draw_dim_line(
        view, sh1, sh2, frame[:u],
        "H  #{fmt_length_mm(selected[:height])} mm",
        selected_color
      )
    rescue StandardError => e
      puts "#{PLUGIN_NAME} overlay draw error: #{e.message}"
    end

    def live_extents
      model = Sketchup.active_model
      bb = Geom::BoundingBox.new
      mb = model.bounds
      bbox_corners(mb).each { |p| bb.add(p) } if mb.valid?
      data = live_raw_data(model)
      return bb unless data

      frame = data[:frame]
      n_mid = (frame[:nmin] + frame[:nmax]) / 2.0
      pad = mm(350)
      [
        [frame[:umin] - pad, frame[:vmin] - pad],
        [frame[:umax] + pad, frame[:vmin] - pad],
        [frame[:umax] + pad, frame[:vmax] + pad],
        [frame[:umin] - pad, frame[:vmax] + pad]
      ].each do |u, v|
        bb.add(frame_point(frame, u, v, n_mid))
      end
      bb
    rescue StandardError
      Sketchup.active_model.bounds
    end

    def fallback_dimension_group(model = Sketchup.active_model, create = false)
      group = model.entities.grep(Sketchup::Group).find do |g|
        g.valid? && g.get_attribute(DICT, 'live_dimension_group', false)
      end
      if !group && create
        group = model.entities.add_group
        group.name = 'AJ LIVE WALL DIMENSIONS'
        group.set_attribute(DICT, 'live_dimension_group', true)
        group.locked = true
      end
      group
    end

    def hide_fallback_dimensions(model = Sketchup.active_model)
      group = fallback_dimension_group(model, false)
      group.hidden = true if group&.valid?
    rescue StandardError
      nil
    end

    def add_fallback_dim(entities, p1, p2, offset_axis, offset_distance)
      vec = offset_axis.clone
      vec.length = offset_distance.abs
      vec.reverse! if offset_distance < 0
      entities.add_dimension_linear(p1, p2, vec)
    end

    def rebuild_fallback_dimensions(model = Sketchup.active_model)
      return if defined?(Sketchup::Overlay) && model.respond_to?(:overlays)
      return hide_fallback_dimensions(model) unless live_dimensions_enabled?(model)

      data = live_raw_data(model)
      return unless data
      frame = data[:frame]
      selected = data[:selected]
      signature = [
        frame[:entity].persistent_id,
        frame[:width].round(6), frame[:height].round(6),
        selected && selected[:pid],
        data[:band_comps].map { |c| [c[:pid], c[:umin].round(6), c[:umax].round(6), c[:vmin].round(6), c[:vmax].round(6)] }
      ].inspect
      return if signature == @fallback_signature

      group = fallback_dimension_group(model, true)
      group.locked = false
      model.start_operation("#{PLUGIN_NAME}: Live Dimensions", true)
      group.entities.erase_entities(group.entities.to_a) if group.entities.length > 0

      n_mid = (frame[:nmin] + frame[:nmax]) / 2.0
      # Total width.
      p1 = frame_point(frame, frame[:umin], frame[:vmax], n_mid)
      p2 = frame_point(frame, frame[:umax], frame[:vmax], n_mid)
      add_fallback_dim(group.entities, p1, p2, frame[:v], mm(-140))

      # Total height.
      h1 = frame_point(frame, frame[:umin], frame[:vmin], n_mid)
      h2 = frame_point(frame, frame[:umin], frame[:vmax], n_mid)
      add_fallback_dim(group.entities, h1, h2, frame[:u], mm(140))

      if selected
        chain_y = [selected[:vmax] + mm(120), frame[:vmax] - mm(160)].min
        data[:gaps].first(12).each do |a, b|
          next if b - a < mm(3)
          g1 = frame_point(frame, a, chain_y, n_mid)
          g2 = frame_point(frame, b, chain_y, n_mid)
          add_fallback_dim(group.entities, g1, g2, frame[:v], mm(60))
        end
      end

      group.hidden = false
      group.locked = true
      model.commit_operation
      @fallback_signature = signature
      model.active_view.invalidate
    rescue StandardError => e
      model.abort_operation rescue nil
      puts "#{PLUGIN_NAME} fallback dimensions error: #{e.message}"
    ensure
      group.locked = true if defined?(group) && group&.valid?
    end

    def dialog_visible?
      @dialog && @dialog.visible?
    rescue StandardError
      false
    end

    def timer_needed?
      dialog_visible? || live_dimensions_enabled?
    end

    def timer_tick
      refresh_dialog if dialog_visible?
      if live_dimensions_enabled?
        if defined?(Sketchup::Overlay) && Sketchup.active_model.respond_to?(:overlays)
          Sketchup.active_model.active_view.invalidate
        else
          rebuild_fallback_dimensions
        end
      end
    rescue StandardError => e
      puts "#{PLUGIN_NAME} timer error: #{e.message}"
    end

    def manage_timer
      if timer_needed?
        start_timer unless @timer_id
      else
        stop_timer
      end
    end

    def dialog_html_path
      File.join(__dir__, 'ui', 'panel.html')
    end

    def show_dialog
      auto_detect_wall
      sync_live_dimensions_backend
      if @dialog && @dialog.visible?
        @dialog.bring_to_front
        refresh_dialog
        manage_timer
        return
      end

      @dialog = UI::HtmlDialog.new(
        dialog_title: PLUGIN_NAME,
        preferences_key: 'armendi_wall_layout_pro_panel',
        scrollable: true,
        resizable: true,
        width: 900,
        height: 780,
        min_width: 600,
        min_height: 560,
        style: UI::HtmlDialog::STYLE_DIALOG
      )
      @dialog.set_file(dialog_html_path)
      bind_callbacks(@dialog)
      @dialog.set_on_closed do
        @dialog = nil
        manage_timer
      end
      @dialog.show
      manage_timer
    end

    def bind_callbacks(dlg)
      dlg.add_action_callback('setWall') { |_ctx| set_wall_from_selection }
      dlg.add_action_callback('refresh') { |_ctx| refresh_dialog }
      dlg.add_action_callback('alignLeft') { |_ctx| move_selected(:left) }
      dlg.add_action_callback('alignRight') { |_ctx| move_selected(:right) }
      dlg.add_action_callback('alignCenter') { |_ctx| move_selected(:center) }
      dlg.add_action_callback('alignFloor') { |_ctx| move_selected(:floor) }
      dlg.add_action_callback('alignCeiling') { |_ctx| move_selected(:ceiling) }
      dlg.add_action_callback('afterLast') { |_ctx| move_selected(:after_last) }
      dlg.add_action_callback('distribute') { |_ctx| distribute_selected }
      dlg.add_action_callback('selectEntity') { |_ctx, pid| select_pid(pid) }
      dlg.add_action_callback('saveSettings') { |_ctx, json| update_settings_from_json(json) }
      dlg.add_action_callback('toggleLiveDimensions') { |_ctx| toggle_live_dimensions }
      dlg.add_action_callback('fillSuggestions') do |_ctx|
        payload = JSON.generate(fill_suggestions)
        dlg.execute_script("window.AJWL && AJWL.showFillSuggestions(#{payload});")
      end
    end

    def refresh_dialog
      return unless @dialog && @dialog.visible?
      payload = JSON.generate(snapshot)
      @dialog.execute_script("window.AJWL && AJWL.update(#{payload});")
    rescue StandardError => e
      puts "#{PLUGIN_NAME} refresh error: #{e.message}"
    end

    def start_timer
      return if @timer_id
      interval = [settings['live_refresh_ms'].to_i / 1000.0, 0.2].max
      @timer_id = UI.start_timer(interval, true) { timer_tick }
    end

    def stop_timer
      if @timer_id
        UI.stop_timer(@timer_id)
        @timer_id = nil
      end
    rescue StandardError
      @timer_id = nil
    end

    def create_toolbar
      toolbar = ::AJStudioPro.module_toolbar(PLUGIN_NAME)
      icon_dir = File.join(__dir__, 'icons')

      panel_cmd = UI::Command.new('Wall Layout Panel') { show_dialog }
      panel_cmd.tooltip = 'Hap Armendi Wall Layout PRO'
      panel_cmd.status_bar_text = 'Preview live i murit dhe hapësirave.'
      panel_cmd.small_icon = File.join(icon_dir, 'wall_24.png')
      panel_cmd.large_icon = File.join(icon_dir, 'wall_48.png')
      toolbar.add_item(panel_cmd)

      set_cmd = UI::Command.new('Vendos si mur') { set_wall_from_selection }
      set_cmd.tooltip = 'Vendos objektin e selektuar si muri aktiv'
      set_cmd.small_icon = File.join(icon_dir, 'setwall_24.png')
      set_cmd.large_icon = File.join(icon_dir, 'setwall_48.png')
      toolbar.add_item(set_cmd)

      live_cmd = UI::Command.new('Dimensionet LIVE') { toggle_live_dimensions }
      live_cmd.tooltip = 'Shfaq/Fsheh dimensionet LIVE direkt mbi mur'
      live_cmd.status_bar_text = 'Dimensionet e murit dhe hapësirat e mbetura ndryshojnë live.'
      live_cmd.small_icon = File.join(icon_dir, 'live_24.png')
      live_cmd.large_icon = File.join(icon_dir, 'live_48.png')
      toolbar.add_item(live_cmd)

      toolbar.show
      [panel_cmd, set_cmd, live_cmd]
    end

    def create_menu(panel_cmd, set_cmd, live_cmd)
      menu = UI.menu('Extensions').add_submenu(PLUGIN_NAME)
      menu.add_item(panel_cmd)
      menu.add_item(set_cmd)
      menu.add_item(live_cmd)
      menu.add_separator
      menu.add_item('Rifresko preview') { refresh_dialog }
    end

    if defined?(Sketchup::Overlay)
      class LiveDimensionOverlay < Sketchup::Overlay
        def initialize
          super(
            Armendi::WallLayoutPro::OVERLAY_ID,
            'Armendi Wall Layout LIVE',
            description: 'Dimensionet live të murit, komponentit dhe hapësirave të mbetura.'
          )
        end

        def draw(view)
          Armendi::WallLayoutPro.draw_live_dimensions(view)
        end

        def getExtents
          Armendi::WallLayoutPro.live_extents
        end
      end
    end

    unless file_loaded?(__FILE__)
      commands = create_toolbar
      create_menu(*commands)
      file_loaded(__FILE__)
    end
  end
end
