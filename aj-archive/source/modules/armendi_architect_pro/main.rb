# frozen_string_literal: true

require 'sketchup.rb'
require 'json'

module Armendi
  module ArchitectPro
    extend self

    PLUGIN_DIR = File.expand_path(__dir__).freeze unless const_defined?(:PLUGIN_DIR)
    UI_DIR = File.join(PLUGIN_DIR, 'ui').freeze unless const_defined?(:UI_DIR)
    ICON_DIR = File.join(PLUGIN_DIR, 'icons').freeze unless const_defined?(:ICON_DIR)
    DEFAULT_LIBRARY_DIR = File.join(PLUGIN_DIR, 'library').freeze unless const_defined?(:DEFAULT_LIBRARY_DIR)
    PREF_SECTION = 'ArmendiArchitectPro'.freeze unless const_defined?(:PREF_SECTION)
    ATTR_DICT = 'ArmendiArchitectPro'.freeze unless const_defined?(:ATTR_DICT)
    EPS = 1.0e-6 unless const_defined?(:EPS)

    def mm(value)
      value.to_f.mm
    end

    def default_library_dir(kind)
      folder = kind.to_s == 'door' ? 'doors' : 'windows'
      File.join(DEFAULT_LIBRARY_DIR, folder)
    end

    def library_dir(kind)
      key = kind.to_s == 'door' ? 'doors_dir' : 'windows_dir'
      fallback = default_library_dir(kind)
      path = Sketchup.read_default(PREF_SECTION, key, fallback)
      path = fallback if path.nil? || path.to_s.empty? || !File.directory?(path.to_s)
      path.to_s
    end

    def set_library_dir(kind, path)
      return unless path && File.directory?(path)
      key = kind.to_s == 'door' ? 'doors_dir' : 'windows_dir'
      Sketchup.write_default(PREF_SECTION, key, path.to_s)
    end

    def ensure_library_dirs
      ['door', 'window'].each do |kind|
        path = default_library_dir(kind)
        Dir.mkdir(path) unless File.directory?(path)
      rescue StandardError
        nil
      end
    end

    def scan_library(kind)
      ensure_library_dirs
      root = library_dir(kind)
      return [] unless File.directory?(root)
      patterns = [File.join(root, '**', '*.skp'), File.join(root, '**', '*.SKP')]
      patterns.flat_map { |pattern| Dir.glob(pattern) }.uniq.sort.map do |path|
        relative = path.sub(/^#{Regexp.escape(root)}[\\\/]?/, '')
        label = relative.sub(/\.[sS][kK][pP]\z/, '').gsub('\\', ' / ')
        { name: label, path: path }
      end
    end

    def dialog_payload
      {
        doors_dir: library_dir('door'),
        windows_dir: library_dir('window'),
        doors: scan_library('door'),
        windows: scan_library('window'),
        defaults: {
          wall_height: Sketchup.read_default(PREF_SECTION, 'wall_height', 2800).to_f,
          wall_thickness: Sketchup.read_default(PREF_SECTION, 'wall_thickness', 180).to_f,
          wall_side: Sketchup.read_default(PREF_SECTION, 'wall_side', 'left').to_s,
          floor_thickness: Sketchup.read_default(PREF_SECTION, 'floor_thickness', 120).to_f,
          ceiling_thickness: Sketchup.read_default(PREF_SECTION, 'ceiling_thickness', 120).to_f,
          ceiling_level: Sketchup.read_default(PREF_SECTION, 'ceiling_level', 2800).to_f,
          opening_width: Sketchup.read_default(PREF_SECTION, 'opening_width', 900).to_f,
          opening_height: Sketchup.read_default(PREF_SECTION, 'opening_height', 2100).to_f,
          sill_height: Sketchup.read_default(PREF_SECTION, 'sill_height', 900).to_f
        }
      }
    end

    def show_dialog
      if @dialog && @dialog.visible?
        @dialog.bring_to_front
        refresh_dialog
        return
      end

      @dialog = UI::HtmlDialog.new(
        dialog_title: 'ARMENDI ARCHITECT PRO',
        preferences_key: 'armendi.architect.pro.main',
        scrollable: true,
        resizable: true,
        width: 420,
        height: 760,
        min_width: 360,
        min_height: 580,
        style: UI::HtmlDialog::STYLE_DIALOG
      )
      @dialog.set_file(File.join(UI_DIR, 'index.html'))

      @dialog.add_action_callback('ready') { |_ctx| refresh_dialog }
      @dialog.add_action_callback('refreshLibrary') { |_ctx| refresh_dialog }
      @dialog.add_action_callback('chooseLibrary') do |_ctx, kind|
        category = kind.to_s == 'window' ? 'window' : 'door'
        title = category == 'door' ? 'Zgjidh folderin e dyerve' : 'Zgjidh folderin e dritareve'
        selected = UI.select_directory(title: title, directory: library_dir(category))
        if selected
          set_library_dir(category, selected)
          refresh_dialog
        end
      end
      @dialog.add_action_callback('openLibrary') do |_ctx, kind|
        category = kind.to_s == 'window' ? 'window' : 'door'
        path = library_dir(category)
        UI.openURL("file:///#{path.tr('\\', '/')}")
      end
      @dialog.add_action_callback('drawWall') do |_ctx, json|
        opts = parse_json(json)
        start_wall_tool(opts)
      end
      @dialog.add_action_callback('drawSlab') do |_ctx, json|
        opts = parse_json(json)
        start_slab_tool(opts)
      end
      @dialog.add_action_callback('placeOpening') do |_ctx, json|
        opts = parse_json(json)
        start_opening_tool(opts)
      end
      @dialog.add_action_callback('updateDefaults') do |_ctx, json|
        save_defaults(parse_json(json))
      end
      @dialog.set_on_closed { @dialog = nil }
      @dialog.show
    end

    def parse_json(json)
      JSON.parse(json.to_s)
    rescue JSON::ParserError
      {}
    end

    def refresh_dialog
      return unless @dialog
      payload = JSON.generate(dialog_payload)
      @dialog.execute_script("window.AJArchitect && window.AJArchitect.loadData(#{payload});")
    end

    def save_defaults(opts)
      mapping = {
        'wall_height' => 'wall_height',
        'wall_thickness' => 'wall_thickness',
        'floor_thickness' => 'floor_thickness',
        'ceiling_thickness' => 'ceiling_thickness',
        'ceiling_level' => 'ceiling_level',
        'width' => 'opening_width',
        'height' => 'opening_height',
        'sill' => 'sill_height'
      }
      mapping.each do |key, pref|
        value = opts[key]
        Sketchup.write_default(PREF_SECTION, pref, value.to_f) unless value.nil?
      end
    end

    def start_wall_tool(opts = {})
      height = positive_number(opts['height'], 2800.0)
      thickness = positive_number(opts['thickness'], 180.0)
      Sketchup.write_default(PREF_SECTION, 'wall_height', height)
      side_mode = opts['side'].to_s == 'right' ? 'right' : 'left'
      Sketchup.write_default(PREF_SECTION, 'wall_thickness', thickness)
      Sketchup.write_default(PREF_SECTION, 'wall_side', side_mode)
      Sketchup.active_model.select_tool(WallTool.new(height, thickness, side_mode))
    end

    def start_slab_tool(opts = {})
      kind = opts['kind'].to_s == 'ceiling' ? :ceiling : :floor
      thickness = positive_number(opts['thickness'], 120.0)
      level = opts['level'].to_f
      Sketchup.write_default(PREF_SECTION, kind == :floor ? 'floor_thickness' : 'ceiling_thickness', thickness)
      Sketchup.write_default(PREF_SECTION, 'ceiling_level', level) if kind == :ceiling
      Sketchup.active_model.select_tool(RectSlabTool.new(kind, thickness, level))
    end

    def start_opening_tool(opts = {})
      kind = opts['kind'].to_s == 'window' ? :window : :door
      path = opts['path'].to_s
      unless File.file?(path)
        UI.messagebox('Modeli .SKP nuk u gjet. Kopjo modelin ne folderin doors/windows dhe kliko Rifresko.')
        return
      end
      width = positive_number(opts['width'], kind == :door ? 900.0 : 1200.0)
      height = positive_number(opts['height'], kind == :door ? 2100.0 : 1200.0)
      sill = kind == :door ? 0.0 : [opts['sill'].to_f, 0.0].max
      flip = opts['flip'] == true || opts['flip'].to_s == 'true'
      reverse = opts['reverse'] == true || opts['reverse'].to_s == 'true'
      axis_mode = opts['axis_mode'].to_s
      axis_mode = 'auto' if axis_mode.empty?
      fit_depth = opts['fit_depth'] == true || opts['fit_depth'].to_s == 'true'
      save_defaults('width' => width, 'height' => height, 'sill' => sill)
      Sketchup.active_model.select_tool(OpeningTool.new(kind, path, width, height, sill, flip, reverse, axis_mode, fit_depth))
    end

    def positive_number(value, fallback)
      number = value.to_f
      number > 0 ? number : fallback
    end

    def create_wall(p1, p2, height_mm, thickness_mm, side_mode = 'left')
      model = Sketchup.active_model
      entities = model.active_entities
      ref_start = Geom::Point3d.new(p1.x, p1.y, p1.z)
      ref_end = Geom::Point3d.new(p2.x, p2.y, p1.z)
      vec = ref_end - ref_start
      vec.z = 0
      return nil if vec.length < 1.mm

      dir = vec.normalize
      offset = Z_AXIS * dir
      offset.length = mm(thickness_mm)
      offset.reverse! if side_mode.to_s == 'right'

      # The clicked line is the REAL reference edge of the room. The full wall
      # thickness grows only to the selected side, never half/half around the line.
      half = offset.clone
      half.length = offset.length / 2.0
      center_start = ref_start + half
      center_end = ref_end + half

      model.start_operation('Krijo mur', true)
      group = entities.add_group
      group.name = 'AJ Mur'
      write_wall_attributes(group, center_start, center_end, height_mm, thickness_mm, ref_start, ref_end, side_mode)
      write_wall_openings(group, [])
      unless rebuild_wall_geometry(group, wall_data(group), [])
        group.erase! if group.valid?
        model.abort_operation
        return nil
      end
      model.commit_operation
      group
    rescue StandardError => e
      model.abort_operation rescue nil
      UI.messagebox("Gabim gjate krijimit te murit:\n#{e.message}")
      nil
    end

    def write_wall_attributes(group, p1, p2, height_mm, thickness_mm, ref_p1 = nil, ref_p2 = nil, side_mode = nil)
      group.set_attribute(ATTR_DICT, 'type', 'wall')
      group.set_attribute(ATTR_DICT, 'p1', [p1.x.to_f, p1.y.to_f, p1.z.to_f])
      group.set_attribute(ATTR_DICT, 'p2', [p2.x.to_f, p2.y.to_f, p2.z.to_f])
      group.set_attribute(ATTR_DICT, 'height_mm', height_mm.to_f)
      group.set_attribute(ATTR_DICT, 'thickness_mm', thickness_mm.to_f)
      if ref_p1 && ref_p2
        group.set_attribute(ATTR_DICT, 'ref_p1', [ref_p1.x.to_f, ref_p1.y.to_f, ref_p1.z.to_f])
        group.set_attribute(ATTR_DICT, 'ref_p2', [ref_p2.x.to_f, ref_p2.y.to_f, ref_p2.z.to_f])
        group.set_attribute(ATTR_DICT, 'side_mode', side_mode.to_s == 'right' ? 'right' : 'left')
      end
    end

    def wall_data(group)
      return nil unless group.is_a?(Sketchup::Group)
      return nil unless group.get_attribute(ATTR_DICT, 'type') == 'wall'
      p1a = group.get_attribute(ATTR_DICT, 'p1')
      p2a = group.get_attribute(ATTR_DICT, 'p2')
      return nil unless p1a && p2a
      ref1a = group.get_attribute(ATTR_DICT, 'ref_p1')
      ref2a = group.get_attribute(ATTR_DICT, 'ref_p2')
      {
        p1: Geom::Point3d.new(*p1a),
        p2: Geom::Point3d.new(*p2a),
        ref_p1: ref1a ? Geom::Point3d.new(*ref1a) : nil,
        ref_p2: ref2a ? Geom::Point3d.new(*ref2a) : nil,
        side_mode: group.get_attribute(ATTR_DICT, 'side_mode', 'center').to_s,
        height_mm: group.get_attribute(ATTR_DICT, 'height_mm').to_f,
        thickness_mm: group.get_attribute(ATTR_DICT, 'thickness_mm').to_f
      }
    end

    def wall_endpoints(group)
      data = wall_data(group)
      return [] unless data
      dir = data[:p2] - data[:p1]
      dir.z = 0
      return [data[:p1], data[:p2]] if dir.length < 1.mm
      dir.normalize!
      normal = Z_AXIS * dir

      if data[:ref_p1] && data[:ref_p2]
        offset = normal.clone
        offset.length = mm(data[:thickness_mm])
        offset.reverse! if data[:side_mode] == 'right'
        return [data[:ref_p1], data[:ref_p2], data[:ref_p1] + offset, data[:ref_p2] + offset]
      end

      # Legacy v0.1/v0.2 walls were created around the centerline.
      half = normal.clone
      half.length = mm(data[:thickness_mm]) / 2.0
      [data[:p1] + half, data[:p2] + half, data[:p1] - half, data[:p2] - half]
    end

    def nearest_wall_endpoint(view, x, y, max_pixels = 18.0)
      wall = wall_group_at(view, x, y)
      return nil unless wall
      mouse = Geom::Point3d.new(x.to_f, y.to_f, 0)
      best = nil
      best_dist = nil
      wall_endpoints(wall).each do |point|
        screen = view.screen_coords(point)
        dist = Math.sqrt((screen.x - mouse.x)**2 + (screen.y - mouse.y)**2)
        if best_dist.nil? || dist < best_dist
          best = point
          best_dist = dist
        end
      end
      best_dist && best_dist <= max_pixels ? best : nil
    end

    def read_wall_openings(group)
      raw = group.get_attribute(ATTR_DICT, 'openings_json', '[]').to_s
      data = JSON.parse(raw)
      data.is_a?(Array) ? data : []
    rescue JSON::ParserError, TypeError
      []
    end

    def write_wall_openings(group, openings)
      group.set_attribute(ATTR_DICT, 'openings_json', JSON.generate(openings || []))
    end

    def wall_reference_geometry(data)
      dir = data[:p2] - data[:p1]
      dir.z = 0
      return nil if dir.length < 1.mm
      dir.normalize!
      normal = Z_AXIS * dir
      normal.normalize!
      thickness = mm(data[:thickness_mm])

      if data[:ref_p1] && data[:ref_p2]
        ref_start = data[:ref_p1]
        ref_end = data[:ref_p2]
        depth_dir = normal.clone
        depth_dir.reverse! if data[:side_mode] == 'right'
      else
        # Compatibility for walls created by v0.1/v0.2 around a center line.
        depth_dir = normal.clone
        half = depth_dir.clone
        half.length = thickness / 2.0
        ref_start = data[:p1] - half
        ref_end = data[:p2] - half
      end

      depth_dir.normalize!
      {
        ref_start: Geom::Point3d.new(ref_start.x, ref_start.y, ref_start.z),
        ref_end: Geom::Point3d.new(ref_end.x, ref_end.y, ref_start.z),
        dir: dir,
        depth_dir: depth_dir,
        length: ref_start.distance(ref_end),
        thickness: thickness,
        height: mm(data[:height_mm])
      }
    end

    def unique_sorted_lengths(values, epsilon = 0.01.mm)
      result = []
      values.compact.sort.each do |value|
        result << value if result.empty? || (value - result[-1]).abs > epsilon
      end
      result
    end

    def add_wall_cell(parent_entities, geom, x0, x1, z0, z1)
      return nil if x1 - x0 < 0.1.mm || z1 - z0 < 0.1.mm
      cell = parent_entities.add_group
      cell.name = 'AJ Wall Cell'
      o = geom[:ref_start]
      dir = geom[:dir]
      depth_dir = geom[:depth_dir]

      vx0 = dir.clone
      vx0.length = x0
      vx1 = dir.clone
      vx1.length = x1
      vz0 = Geom::Vector3d.new(0, 0, z0)
      vz1 = Geom::Vector3d.new(0, 0, z1)

      a = o + vx0 + vz0
      b = o + vx1 + vz0
      c = o + vx1 + vz1
      d = o + vx0 + vz1
      face = cell.entities.add_face(a, b, c, d)
      unless face
        cell.erase! if cell.valid?
        return nil
      end
      face.reverse! if face.normal.dot(depth_dir) < 0
      face.pushpull(geom[:thickness])
      cell
    end

    def rebuild_wall_geometry(group, data = nil, openings = nil)
      data ||= wall_data(group)
      return false unless data
      geom = wall_reference_geometry(data)
      return false unless geom
      openings ||= read_wall_openings(group)

      valid = openings.map do |op|
        center = mm(op['center_mm'].to_f)
        width = mm(op['width_mm'].to_f)
        sill = mm(op['sill_mm'].to_f)
        height = mm(op['height_mm'].to_f)
        left = [center - width / 2.0, 0.0].max
        right = [center + width / 2.0, geom[:length]].min
        bottom = [sill, 0.0].max
        top = [sill + height, geom[:height]].min
        next nil if right - left < 0.1.mm || top - bottom < 0.1.mm
        { left: left, right: right, bottom: bottom, top: top }
      end.compact

      xcuts = unique_sorted_lengths([0.0, geom[:length]] + valid.flat_map { |op| [op[:left], op[:right]] })
      zcuts = unique_sorted_lengths([0.0, geom[:height]] + valid.flat_map { |op| [op[:bottom], op[:top]] })

      group.entities.clear!
      cells = 0
      xcuts.each_cons(2) do |x0, x1|
        zcuts.each_cons(2) do |z0, z1|
          mx = (x0 + x1) / 2.0
          mz = (z0 + z1) / 2.0
          inside_opening = valid.any? do |op|
            mx > op[:left] + EPS && mx < op[:right] - EPS &&
              mz > op[:bottom] + EPS && mz < op[:top] - EPS
          end
          next if inside_opening
          cell = add_wall_cell(group.entities, geom, x0, x1, z0, z1)
          cells += 1 if cell
        end
      end
      cells > 0
    end

    def opening_overlaps_existing?(openings, center_mm, width_mm, sill_mm, height_mm)
      left = center_mm.to_f - width_mm.to_f / 2.0
      right = center_mm.to_f + width_mm.to_f / 2.0
      bottom = sill_mm.to_f
      top = bottom + height_mm.to_f
      openings.any? do |op|
        ocenter = op['center_mm'].to_f
        oleft = ocenter - op['width_mm'].to_f / 2.0
        oright = ocenter + op['width_mm'].to_f / 2.0
        obottom = op['sill_mm'].to_f
        otop = obottom + op['height_mm'].to_f
        left < oright - 0.5 && right > oleft + 0.5 && bottom < otop - 0.5 && top > obottom + 0.5
      end
    end

    def create_rect_slab(p1, p2, kind, thickness_mm, level_mm)
      model = Sketchup.active_model
      entities = model.active_entities
      z = kind == :ceiling ? p1.z + mm(level_mm) : p1.z
      a = Geom::Point3d.new(p1.x, p1.y, z)
      b = Geom::Point3d.new(p2.x, p1.y, z)
      c = Geom::Point3d.new(p2.x, p2.y, z)
      d = Geom::Point3d.new(p1.x, p2.y, z)
      return nil if a.distance(b) < 1.mm || b.distance(c) < 1.mm

      model.start_operation(kind == :ceiling ? 'Krijo tavan' : 'Krijo dysheme', true)
      group = entities.add_group
      face = group.entities.add_face(a, b, c, d)
      unless face
        group.erase! if group.valid?
        model.abort_operation
        return nil
      end
      face.reverse! if face.normal.z < 0
      distance = kind == :ceiling ? -mm(thickness_mm) : -mm(thickness_mm)
      face.pushpull(distance)
      group.name = kind == :ceiling ? 'AJ Tavan' : 'AJ Dysheme'
      group.set_attribute(ATTR_DICT, 'type', kind.to_s)
      group.set_attribute(ATTR_DICT, 'thickness_mm', thickness_mm.to_f)
      model.commit_operation
      group
    rescue StandardError => e
      model.abort_operation rescue nil
      UI.messagebox("Gabim gjate krijimit:\n#{e.message}")
      nil
    end

    def wall_group_at(view, x, y)
      ph = view.pick_helper
      ph.do_pick(x, y)
      picked = ph.best_picked
      return picked if picked.is_a?(Sketchup::Group) && wall_data(picked)

      # Search the pick paths for a wall group, from the leaf toward the root.
      ph.count.times do |index|
        path = ph.path_at(index)
        next unless path
        path.reverse_each do |entity|
          return entity if entity.is_a?(Sketchup::Group) && wall_data(entity)
        end
      end
      nil
    end

    def project_to_wall(point, data)
      p1 = data[:p1]
      p2 = data[:p2]
      dir = p2 - p1
      dir.z = 0
      length = dir.length
      return p1 if length < EPS
      dir.normalize!
      v = point - p1
      distance = v.dot(dir)
      distance = 0.0 if distance < 0.0
      distance = length if distance > length
      p1 + dir.clone.tap { |d| d.length = distance }
    end

    def place_opening(wall, click_point, kind, skp_path, width_mm, height_mm, sill_mm, flip = false, reverse = false, axis_mode = 'auto', fit_depth = false)
      data = wall_data(wall)
      return unless data

      p1 = data[:p1]
      p2 = data[:p2]
      wall_dir = p2 - p1
      wall_dir.z = 0
      return if wall_dir.length < 1.mm
      wall_dir.normalize!
      geom = wall_reference_geometry(data)
      return unless geom
      side = geom[:depth_dir].clone
      side.normalize!

      center_line_pt = project_to_wall(click_point, data)
      base_z = p1.z + mm(sill_mm)
      insertion = Geom::Point3d.new(center_line_pt.x, center_line_pt.y, base_z)

      half_width = mm(width_mm) / 2.0
      opening_height = mm(height_mm)

      # Prevent openings from extending beyond wall ends or above wall top.
      wall_length = data[:p1].distance(data[:p2])
      along_pos = (center_line_pt - p1).dot(wall_dir)
      if along_pos - half_width < 1.mm || along_pos + half_width > wall_length - 1.mm
        UI.messagebox('Hapja del jashte skajit te murit. Zgjidh nje pike me larg skajit ose zvogelo gjeresine.')
        return
      end
      wall_top = p1.z + mm(data[:height_mm])
      if base_z < p1.z - EPS || base_z + opening_height > wall_top + EPS
        UI.messagebox('Lartesia e deres/dritares del jashte murit. Kontrollo lartesine ose pragun.')
        return
      end

      model = Sketchup.active_model
      entities = model.active_entities

      # Load and prepare the model BEFORE touching the wall. If a model is invalid,
      # the wall remains exactly as it was.
      begin
        definition = model.definitions.load(skp_path, allow_newer: true)
      rescue ArgumentError
        definition = model.definitions.load(skp_path)
      end
      unless definition
        UI.messagebox('Modeli SKP nuk mund te ngarkohet. Muri nuk u ndryshua.')
        return
      end

      transform = opening_transform(
        definition,
        insertion,
        wall_dir,
        side,
        width_mm,
        height_mm,
        flip,
        reverse,
        axis_mode,
        fit_depth,
        data[:thickness_mm]
      )

      openings = read_wall_openings(wall)
      center_mm = along_pos.to_f * 25.4
      if opening_overlaps_existing?(openings, center_mm, width_mm, sill_mm, height_mm)
        UI.messagebox('Kjo hapje mbivendoset me nje dere/dritare ekzistuese ne kete mur. Zgjidh nje pozite tjeter.')
        return
      end

      model.start_operation(kind == :door ? 'Vendos dere' : 'Vendos dritare', true)

      # Safe wall-cut system: keep the SAME wall group and rebuild only its internal
      # geometry around rectangular openings. No destructive solid subtract is used.
      new_opening = {
        'kind' => kind.to_s,
        'center_mm' => center_mm,
        'width_mm' => width_mm.to_f,
        'height_mm' => height_mm.to_f,
        'sill_mm' => sill_mm.to_f
      }
      new_openings = openings + [new_opening]
      write_wall_openings(wall, new_openings)
      unless rebuild_wall_geometry(wall, data, new_openings)
        model.abort_operation
        UI.messagebox('Hapja nuk u krijua. Operacioni u anulua dhe muri mbeti i paprekur.')
        return
      end

      instance = entities.add_instance(definition, transform)
      unless instance
        model.abort_operation
        UI.messagebox('Modeli i deres/dritares nuk u vendos. Operacioni u anulua.')
        return
      end
      instance.name = kind == :door ? 'AJ Dere' : 'AJ Dritare'
      instance.set_attribute(ATTR_DICT, 'type', kind.to_s)
      instance.set_attribute(ATTR_DICT, 'source_path', skp_path)
      instance.set_attribute(ATTR_DICT, 'width_mm', width_mm.to_f)
      instance.set_attribute(ATTR_DICT, 'height_mm', height_mm.to_f)
      instance.set_attribute(ATTR_DICT, 'sill_mm', sill_mm.to_f)
      instance.set_attribute(ATTR_DICT, 'flip', flip ? 1 : 0)
      instance.set_attribute(ATTR_DICT, 'reverse', reverse ? 1 : 0)
      instance.set_attribute(ATTR_DICT, 'axis_mode', axis_mode.to_s)
      instance.set_attribute(ATTR_DICT, 'fit_depth', fit_depth ? 1 : 0)

      model.selection.clear
      model.selection.add(instance)
      model.commit_operation
      instance
    rescue StandardError => e
      model.abort_operation rescue nil
      UI.messagebox("Gabim gjate vendosjes se hapjes:\n#{e.message}")
      nil
    end

    def configure_cut_behavior(_definition)
      # Intentionally unused in v0.2.0. The wall is cut with a solid boolean, so imported
      # models keep their original Glue To / Cuts Opening behavior unchanged.
      nil
    end

    def opening_axis_profile(definition, width_mm, height_mm, axis_mode = 'auto')
      bounds = definition.bounds
      dims = { x: bounds.width.to_f, y: bounds.depth.to_f, z: bounds.height.to_f }
      axes = [:x, :y, :z]
      mode = axis_mode.to_s.downcase
      if mode.match?(/\A[xyz]{3}\z/) && mode.chars.uniq.length == 3
        chars = mode.chars.map(&:to_sym)
        return { width: chars[0], depth: chars[1], height: chars[2], score: 0.0, dims: dims }
      end

      # Architectural auto-orientation:
      # 1) the thinnest local dimension is treated as frame depth;
      # 2) the two remaining axes are tested as width/height against requested size.
      # This strongly prevents a door/window from being laid flat on the floor.
      positive_axes = axes.select { |axis| dims[axis] > EPS }
      depth_axis = if positive_axes.empty?
                     :y
                   else
                     positive_axes.min_by { |axis| dims[axis] }
                   end
      remaining = axes - [depth_axis]
      target_ratio = [mm(width_mm).to_f / [mm(height_mm).to_f, EPS].max, EPS].max

      candidates = remaining.permutation(2).map do |width_axis, height_axis|
        dw = [dims[width_axis], EPS].max
        dh = [dims[height_axis], EPS].max
        natural_ratio = dw / dh
        ratio_penalty = (Math.log([natural_ratio / target_ratio, EPS].max)).abs
        # Prefer an existing Z-up model only when both choices are otherwise close.
        z_bonus = height_axis == :z ? -0.05 : 0.0
        {
          width: width_axis,
          height: height_axis,
          depth: depth_axis,
          score: ratio_penalty + z_bonus,
          dims: dims
        }
      end
      candidates.min_by { |item| item[:score] }
    end

    def opening_transform(definition, insertion, wall_dir, side, width_mm, height_mm, flip = false, reverse = false, axis_mode = 'auto', fit_depth = false, wall_thickness_mm = 0.0)
      bounds = definition.bounds
      profile = opening_axis_profile(definition, width_mm, height_mm, axis_mode)
      dims = profile[:dims]
      width_axis = profile[:width]
      height_axis = profile[:height]
      depth_axis = profile[:depth]

      scale_by_axis = { x: 1.0, y: 1.0, z: 1.0 }
      scale_by_axis[width_axis] = mm(width_mm).to_f / [dims[width_axis], EPS].max
      scale_by_axis[height_axis] = mm(height_mm).to_f / [dims[height_axis], EPS].max
      if fit_depth && wall_thickness_mm.to_f > 0.0
        scale_by_axis[depth_axis] = mm(wall_thickness_mm).to_f / [dims[depth_axis], EPS].max
      end

      world_width = wall_dir.clone
      world_depth = side.clone
      world_height = Z_AXIS.clone
      if reverse
        world_width.reverse!
        world_depth.reverse!
      end
      world_depth.reverse! if flip

      semantic_world = { width: world_width, depth: world_depth, height: world_height }
      basis = {}
      { width_axis => :width, height_axis => :height, depth_axis => :depth }.each do |local_axis, semantic|
        vector = semantic_world[semantic].clone
        vector.length = scale_by_axis[local_axis]
        basis[local_axis] = vector
      end

      mins = { x: bounds.min.x, y: bounds.min.y, z: bounds.min.z }
      maxs = { x: bounds.max.x, y: bounds.max.y, z: bounds.max.z }
      coords = {}
      [:x, :y, :z].each do |axis|
        coords[axis] = axis == height_axis ? mins[axis] : (mins[axis] + maxs[axis]) / 2.0
      end
      local_anchor = Geom::Point3d.new(coords[:x], coords[:y], coords[:z])
      to_anchor = Geom::Transformation.translation(ORIGIN - local_anchor)

      # Maps whichever local axis is width/depth/height onto the wall basis. This makes
      # models from different folders work even when their component axes are not X/Y/Z standard.
      orient_scale = Geom::Transformation.new(basis[:x], basis[:y], basis[:z], insertion)
      orient_scale * to_anchor
    end

    class WallTool
      ENDPOINT_PIXELS = 18.0

      def initialize(height_mm, thickness_mm, side_mode = 'left')
        @height_mm = height_mm
        @thickness_mm = thickness_mm
        @side_mode = side_mode.to_s == 'right' ? 'right' : 'left'
        @ip = Sketchup::InputPoint.new
        @start_point = nil
        @current_point = nil
        @endpoint_snap = false
        @state = 0
      end

      def activate
        Sketchup.set_status_text('MUR: kliko piken fillestare. Ne mure ekzistuese pranohet vetem ENDPOINT.', SB_PROMPT)
      end

      def pick_effective_point(view, x, y)
        @ip.pick(view, x, y)
        endpoint = Armendi::ArchitectPro.nearest_wall_endpoint(view, x, y, ENDPOINT_PIXELS)
        if endpoint
          @endpoint_snap = true
          return endpoint
        end
        @endpoint_snap = false
        @ip.valid? ? @ip.position : nil
      end

      def wall_under_cursor(view, x, y)
        Armendi::ArchitectPro.wall_group_at(view, x, y)
      end

      def horizontal_point(point)
        return nil unless point
        z = @start_point ? @start_point.z : point.z
        Geom::Point3d.new(point.x, point.y, z)
      end

      def onMouseMove(_flags, x, y, view)
        @current_point = pick_effective_point(view, x, y)
        @current_point = horizontal_point(@current_point) if @state == 1
        view.invalidate
        if @state == 1 && @current_point
          length = @start_point.distance(@current_point)
          Sketchup.set_status_text(length.to_l.to_s, SB_VCB_VALUE)
          msg = @endpoint_snap ? 'MUR: ENDPOINT i kapur. Kliko per drejtim/gjatesi.' : 'MUR: jep drejtimin; ne mur ekzistues kap vetem endpoint.'
          Sketchup.set_status_text(msg, SB_PROMPT)
        end
      end

      def finish_wall_with_length(length_mm, view)
        return unless @start_point && @current_point
        guide = horizontal_point(@current_point)
        dir = guide - @start_point
        dir.z = 0
        if dir.length < 1.mm || length_mm.to_f <= 0.0
          UI.beep
          return
        end
        dir.normalize!
        dir.length = length_mm.to_f.mm
        exact_end = @start_point + dir
        Armendi::ArchitectPro.create_wall(@start_point, exact_end, @height_mm, @thickness_mm, @side_mode)
        @start_point = nil
        @current_point = nil
        @state = 0
        Sketchup.set_status_text('MUR: kliko endpoint-in per murin tjeter ose nje pike te lire.', SB_PROMPT)
        Sketchup.set_status_text('', SB_VCB_VALUE)
        view.invalidate
      end

      def validate_wall_click(view, x, y)
        wall = wall_under_cursor(view, x, y)
        return true unless wall
        return true if Armendi::ArchitectPro.nearest_wall_endpoint(view, x, y, ENDPOINT_PIXELS)
        UI.beep
        Sketchup.set_status_text('ENDPOINT LOCK: mos kliko midpoint/facen e murit; kliko skajin e murit.', SB_PROMPT)
        false
      end

      def onLButtonDown(_flags, x, y, view)
        return unless validate_wall_click(view, x, y)
        point = pick_effective_point(view, x, y)
        return unless point
        point = horizontal_point(point) if @state == 1
        if @state == 0
          @start_point = point
          @current_point = point
          @state = 1
          Sketchup.set_status_text('MUR: jep drejtimin me maus. Kliko endpoint ose pike te lire; pastaj jep gjatesine ekzakte.', SB_PROMPT)
        else
          @current_point = point
          measured = @start_point.distance(@current_point)
          measured_mm = (measured.to_f * 25.4).round(1)
          values = UI.inputbox(
            ['Gjatesia e murit (mm):'],
            [measured_mm],
            'Gjatesia ekzakte e murit'
          )
          finish_wall_with_length(values[0].to_f, view) if values
        end
      end

      def onUserText(text, view)
        return unless @state == 1 && @current_point
        begin
          length = text.to_l
          finish_wall_with_length(length.to_f * 25.4, view) if length.to_f > 0.0
        rescue StandardError
          UI.beep
        end
      end

      def draw(view)
        @ip.draw(view) if @ip.valid? && !@endpoint_snap
        if @endpoint_snap && @current_point
          view.draw_points([@current_point], 12, 1, 'red')
        end
        return unless @state == 1 && @start_point && @current_point
        p1 = @start_point
        p2 = horizontal_point(@current_point)
        vec = p2 - p1
        return if vec.length < 1.mm
        dir = vec.normalize
        offset = Z_AXIS * dir
        offset.length = @thickness_mm.mm
        offset.reverse! if @side_mode == 'right'
        points = [p1, p2, p2 + offset, p1 + offset, p1]
        view.line_width = 2
        view.draw(GL_LINE_STRIP, points)
        z = Geom::Vector3d.new(0, 0, @height_mm.mm)
        top = points.map { |pt| pt + z }
        view.draw(GL_LINE_STRIP, top)
        4.times { |i| view.draw(GL_LINES, [points[i], top[i]]) }
        view.draw(GL_LINES, [p1, p2])
      end

      def onCancel(_reason, view)
        if @state == 1
          @state = 0
          @start_point = nil
          @current_point = nil
          view.invalidate
          Sketchup.set_status_text('MUR: kliko piken fillestare.', SB_PROMPT)
        else
          Sketchup.active_model.select_tool(nil)
        end
      end

      def getExtents
        bb = Geom::BoundingBox.new
        bb.add(@start_point) if @start_point
        bb.add(@current_point) if @current_point
        bb
      end
    end

    class RectSlabTool
      def initialize(kind, thickness_mm, level_mm)
        @kind = kind
        @thickness_mm = thickness_mm
        @level_mm = level_mm
        @ip = Sketchup::InputPoint.new
        @start_ip = Sketchup::InputPoint.new
        @state = 0
      end

      def activate
        label = @kind == :ceiling ? 'TAVAN' : 'DYSHEME'
        Sketchup.set_status_text("#{label}: kliko kendin e pare te drejtkendeshit.", SB_PROMPT)
      end

      def onMouseMove(_flags, x, y, view)
        @ip.pick(view, x, y, @state == 1 ? @start_ip : nil)
        view.invalidate
      end

      def onLButtonDown(_flags, x, y, view)
        @ip.pick(view, x, y, @state == 1 ? @start_ip : nil)
        return unless @ip.valid?
        if @state == 0
          @start_ip.copy!(@ip)
          @state = 1
        else
          Armendi::ArchitectPro.create_rect_slab(@start_ip.position, @ip.position, @kind, @thickness_mm, @level_mm)
          @start_ip.clear
          @state = 0
          view.invalidate
        end
      end

      def draw(view)
        @ip.draw(view) if @ip.valid?
        return unless @state == 1 && @ip.valid?
        p1 = @start_ip.position
        p2 = @ip.position
        z = @kind == :ceiling ? p1.z + @level_mm.mm : p1.z
        pts = [
          Geom::Point3d.new(p1.x, p1.y, z),
          Geom::Point3d.new(p2.x, p1.y, z),
          Geom::Point3d.new(p2.x, p2.y, z),
          Geom::Point3d.new(p1.x, p2.y, z),
          Geom::Point3d.new(p1.x, p1.y, z)
        ]
        view.line_width = 2
        view.draw(GL_LINE_STRIP, pts)
      end

      def onCancel(_reason, view)
        if @state == 1
          @state = 0
          @start_ip.clear
          view.invalidate
        else
          Sketchup.active_model.select_tool(nil)
        end
      end
    end

    class OpeningTool
      def initialize(kind, path, width_mm, height_mm, sill_mm, flip = false, reverse = false, axis_mode = 'auto', fit_depth = false)
        @kind = kind
        @path = path
        @width_mm = width_mm
        @height_mm = height_mm
        @sill_mm = sill_mm
        @flip = flip
        @reverse = reverse
        @axis_mode = axis_mode
        @fit_depth = fit_depth
        @ip = Sketchup::InputPoint.new
        @wall = nil
      end

      def activate
        label = @kind == :door ? 'DERE' : 'DRITARE'
        Sketchup.set_status_text("#{label}: leviz mbi nje mur AJ dhe kliko poziten.", SB_PROMPT)
      end

      def onMouseMove(_flags, x, y, view)
        @ip.pick(view, x, y)
        @wall = Armendi::ArchitectPro.wall_group_at(view, x, y)
        view.invalidate
      end

      def onLButtonDown(_flags, x, y, view)
        @ip.pick(view, x, y)
        wall = Armendi::ArchitectPro.wall_group_at(view, x, y)
        unless wall
          UI.beep
          Sketchup.set_status_text('Kliko mbi nje mur te krijuar nga ARMENDI ARCHITECT PRO.', SB_PROMPT)
          return
        end
        point = @ip.valid? ? @ip.position : wall.bounds.center
        Armendi::ArchitectPro.place_opening(wall, point, @kind, @path, @width_mm, @height_mm, @sill_mm, @flip, @reverse, @axis_mode, @fit_depth)
        Sketchup.set_status_text('Mund ta vendosesh nje tjeter; ESC per dalje.', SB_PROMPT)
      end

      def draw(view)
        @ip.draw(view) if @ip.valid?
        return unless @wall && @ip.valid?
        data = Armendi::ArchitectPro.wall_data(@wall)
        return unless data
        center = Armendi::ArchitectPro.project_to_wall(@ip.position, data)
        dir = data[:p2] - data[:p1]
        dir.z = 0
        return if dir.length < 1.mm
        dir.normalize!
        half = dir.clone
        half.length = @width_mm.mm / 2.0
        z0 = data[:p1].z + @sill_mm.mm
        z1 = z0 + @height_mm.mm
        c0 = Geom::Point3d.new(center.x, center.y, z0)
        c1 = Geom::Point3d.new(center.x, center.y, z1)
        pts = [c0 - half, c0 + half, c1 + half, c1 - half, c0 - half]
        view.line_width = 3
        view.draw(GL_LINE_STRIP, pts)
      end

      def onCancel(_reason, _view)
        Sketchup.active_model.select_tool(nil)
      end
    end

    def create_toolbar
      toolbar = ::AJStudioPro.module_toolbar('ARMENDI ARCHITECT PRO')

      main_cmd = UI::Command.new('ARMENDI ARCHITECT PRO') { show_dialog }
      main_cmd.tooltip = 'Hap ARMENDI ARCHITECT PRO'
      main_cmd.status_bar_text = 'Mure, dysheme, tavane, dyer dhe dritare.'
      main_cmd.small_icon = File.join(ICON_DIR, 'architect.svg')
      main_cmd.large_icon = File.join(ICON_DIR, 'architect.svg')
      toolbar.add_item(main_cmd)

      wall_cmd = UI::Command.new('Krijo Mur') do
        default_height = Sketchup.read_default(PREF_SECTION, 'wall_height', 2800).to_f
        default_thickness = Sketchup.read_default(PREF_SECTION, 'wall_thickness', 180).to_f
        values = UI.inputbox(
          ['Lartesia e murit (mm):', 'Trashesia e murit (mm):'],
          [default_height, default_thickness],
          'Krijo Mur - ARMENDI ARCHITECT PRO'
        )
        if values
          start_wall_tool('height' => values[0].to_f, 'thickness' => values[1].to_f)
        end
      end
      wall_cmd.tooltip = 'Krijo mur me maus'
      wall_cmd.small_icon = File.join(ICON_DIR, 'wall.svg')
      wall_cmd.large_icon = File.join(ICON_DIR, 'wall.svg')
      toolbar.add_item(wall_cmd)

      toolbar.show
      @toolbar = toolbar
    end

    unless file_loaded?(__FILE__)
      UI.menu('Extensions').add_item('ARMENDI ARCHITECT PRO') { show_dialog }
      create_toolbar
      file_loaded(__FILE__)
    end
  end
end
