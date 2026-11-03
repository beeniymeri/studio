# frozen_string_literal: true

require 'sketchup.rb'
require 'json'
require 'base64'
require 'digest/sha1'
require 'fileutils'

module ArmendiJetishi
  module AJLavamanPro
    extend self

    PLUGIN_ID = 'armendi_jetishi_aj_lavaman_pro'
    PLUGIN_NAME = 'AJ Lavaman PRO'
    ROOT = File.dirname(__FILE__)
    UI_FILE = File.join(ROOT, 'ui', 'index.html')
    ICON = File.join(ROOT, 'icons', 'sink.svg')
    CUTOUT_NAME = 'AJ_CUTOUT'
    DEFAULT_MARGIN_MM = 20.0
    CUTTER_HALF_DEPTH_MM = 5000.0
    EPS = 0.1.mm

    def library_folder
      Sketchup.read_default(PLUGIN_ID, 'library_folder', '').to_s
    end

    def library_folder=(path)
      Sketchup.write_default(PLUGIN_ID, 'library_folder', path.to_s)
    end

    def auto_cut?
      value = Sketchup.read_default(PLUGIN_ID, 'auto_cut', true)
      value == true || value.to_s == 'true'
    end

    def auto_cut=(value)
      Sketchup.write_default(PLUGIN_ID, 'auto_cut', !!value)
    end

    def fallback_margin_mm
      value = Sketchup.read_default(PLUGIN_ID, 'fallback_margin_mm', DEFAULT_MARGIN_MM)
      number = value.to_f
      number = DEFAULT_MARGIN_MM unless number.finite?
      [[number, 0.0].max, 300.0].min
    end

    def fallback_margin_mm=(value)
      number = value.to_f
      number = DEFAULT_MARGIN_MM unless number.finite?
      Sketchup.write_default(PLUGIN_ID, 'fallback_margin_mm', [[number, 0.0].max, 300.0].min)
    end

    def show_dialog
      if @dialog && @dialog.visible?
        @dialog.bring_to_front
        send_state
        return
      end

      @dialog = UI::HtmlDialog.new(
        dialog_title: PLUGIN_NAME,
        preferences_key: PLUGIN_ID,
        scrollable: true,
        resizable: true,
        width: 520,
        height: 760,
        min_width: 420,
        min_height: 540,
        style: UI::HtmlDialog::STYLE_DIALOG
      )
      @dialog.set_file(UI_FILE)
      attach_callbacks(@dialog)
      @dialog.set_on_closed { @dialog = nil }
      @dialog.show
    end

    def attach_callbacks(dialog)
      dialog.add_action_callback('ready') { |_ctx| send_state }

      dialog.add_action_callback('choose_folder') do |_ctx|
        options = { title: 'Zgjidh folderin me lavamana (.skp)' }
        current = library_folder
        options[:directory] = current if !current.empty? && File.directory?(current)
        selected = UI.select_directory(options)
        if selected
          self.library_folder = selected
          send_state
        end
      end

      dialog.add_action_callback('refresh') { |_ctx| send_state }

      dialog.add_action_callback('save_settings') do |_ctx, payload|
        begin
          data = JSON.parse(payload.to_s)
          self.auto_cut = data['auto_cut'] == true
          self.fallback_margin_mm = data['fallback_margin_mm']
          send_state
        rescue StandardError => e
          warn("AJ Lavaman PRO settings: #{e.message}")
        end
      end

      dialog.add_action_callback('model_info') do |_ctx, path|
        send_model_info(path.to_s)
      end

      dialog.add_action_callback('insert_model') do |_ctx, payload|
        insert_model(payload)
      end
    end

    def send_state
      return unless @dialog
      state = {
        folder: library_folder,
        auto_cut: auto_cut?,
        fallback_margin_mm: fallback_margin_mm,
        models: scan_library
      }
      @dialog.execute_script("window.AJLavaman && window.AJLavaman.setState(#{JSON.generate(state)})")
    rescue StandardError => e
      warn("AJ Lavaman PRO UI: #{e.message}")
    end

    def scan_library
      folder = library_folder
      return [] unless File.directory?(folder)

      paths = Dir.glob(File.join(folder, '**', '*')).select { |p| File.file?(p) && File.extname(p).downcase == '.skp' }
      paths.sort_by! { |p| File.basename(p).downcase }
      paths.first(500).map do |path|
        relative = path.sub(/^#{Regexp.escape(folder)}[\\\/]?/, '')
        category = File.dirname(relative)
        category = '' if category == '.'
        preview_path = find_preview(path) || cached_skp_thumbnail(path)
        {
          name: File.basename(path, File.extname(path)),
          path: path,
          category: category,
          preview: preview_path ? image_data_url(preview_path) : nil,
          has_cutout_hint: File.basename(path).upcase.include?('CUTOUT')
        }
      end
    rescue StandardError => e
      warn("AJ Lavaman PRO scan: #{e.message}")
      []
    end

    def find_preview(skp_path)
      dir = File.dirname(skp_path)
      base = File.basename(skp_path, File.extname(skp_path))
      preview_dirs = [dir, File.join(dir, 'previews'), File.join(dir, 'preview')]
      extensions = %w[.png .jpg .jpeg .webp]
      preview_dirs.each do |pdir|
        extensions.each do |ext|
          candidate = File.join(pdir, base + ext)
          return candidate if File.file?(candidate)
          candidate_upper = File.join(pdir, base + ext.upcase)
          return candidate_upper if File.file?(candidate_upper)
        end
      end
      nil
    end

    def cached_skp_thumbnail(skp_path)
      cache_dir = File.join(Sketchup.temp_dir, 'AJ_LAVAMAN_PRO_THUMBNAILS')
      FileUtils.mkdir_p(cache_dir) unless File.directory?(cache_dir)
      stamp = "#{File.expand_path(skp_path)}|#{File.mtime(skp_path).to_i}|#{File.size(skp_path)}"
      key = Digest::SHA1.hexdigest(stamp)
      output = File.join(cache_dir, "#{key}.png")
      return output if File.file?(output) && File.size(output) > 0

      ok = Sketchup.save_thumbnail(skp_path, output)
      ok && File.file?(output) ? output : nil
    rescue StandardError => e
      warn("AJ Lavaman PRO thumbnail: #{e.message}")
      nil
    end

    def image_data_url(path)
      return nil if File.size(path) > 2_500_000
      ext = File.extname(path).downcase
      mime = case ext
             when '.png' then 'image/png'
             when '.webp' then 'image/webp'
             else 'image/jpeg'
             end
      "data:#{mime};base64,#{Base64.strict_encode64(File.binread(path))}"
    rescue StandardError
      nil
    end

    def definition_dimensions_mm(definition)
      b = definition.bounds
      {
        x: (b.max.x - b.min.x).to_mm.to_f,
        y: (b.max.y - b.min.y).to_mm.to_f,
        z: (b.max.z - b.min.z).to_mm.to_f
      }
    end

    def send_model_info(path)
      unless File.file?(path) && File.extname(path).downcase == '.skp'
        @dialog.execute_script("window.AJLavaman && window.AJLavaman.modelInfoError('Modeli .SKP nuk u gjet.')") if @dialog
        return
      end

      model = Sketchup.active_model
      definition = model.definitions.load(path)
      if definition.nil? || definition.entities.length.zero?
        @dialog.execute_script("window.AJLavaman && window.AJLavaman.modelInfoError('Modeli është bosh ose nuk mund të ngarkohet.')") if @dialog
        return
      end

      data = {
        path: path,
        name: File.basename(path, File.extname(path)),
        dimensions: definition_dimensions_mm(definition)
      }
      @dialog.execute_script("window.AJLavaman && window.AJLavaman.receiveModelInfo(#{JSON.generate(data)})") if @dialog
    rescue StandardError => e
      message = "Nuk u lexuan dimensionet: #{e.message}"
      @dialog.execute_script("window.AJLavaman && window.AJLavaman.modelInfoError(#{JSON.generate(message)})") if @dialog
    end

    def normalize_requested_dimensions(requested, original)
      result = {}
      %i[x y z].each do |axis|
        raw = requested && (requested[axis.to_s] || requested[axis])
        value = raw.to_f
        value = original[axis].to_f unless value.finite? && value > 0.0
        result[axis] = [[value, 1.0].max, 10_000.0].min
      end
      result
    end

    def insert_model(payload)
      data = nil
      if payload.is_a?(Hash)
        data = payload
      else
        raw = payload.to_s
        begin
          parsed = JSON.parse(raw)
          data = parsed if parsed.is_a?(Hash)
        rescue JSON::ParserError
          data = nil
        end
        data ||= { 'path' => raw }
      end

      path = data['path'].to_s
      unless File.file?(path) && File.extname(path).downcase == '.skp'
        UI.messagebox('Modeli .SKP nuk u gjet. Rifresko bibliotekën dhe provo përsëri.')
        return
      end

      model = Sketchup.active_model
      definition = model.definitions.load(path)
      if definition.nil? || definition.entities.length.zero?
        UI.messagebox('Modeli i lavamanit është bosh ose nuk mund të ngarkohet.')
        return
      end

      original = definition_dimensions_mm(definition)
      requested = normalize_requested_dimensions(data['dimensions'], original)
      scales = {}
      %i[x y z].each do |axis|
        base = original[axis].to_f
        scales[axis] = base.abs > 0.001 ? (requested[axis] / base) : 1.0
        scales[axis] = 1.0 unless scales[axis].finite? && scales[axis] > 0.0
      end

      model.select_tool(
        PlacementTool.new(
          definition,
          path,
          auto_cut?,
          fallback_margin_mm,
          scales,
          original,
          requested
        )
      )
    rescue StandardError => e
      UI.messagebox("Nuk u ngarkua lavamani:\n#{e.message}")
    end

    def normalized_name(entity)
      names = []
      names << entity.name.to_s if entity.respond_to?(:name)
      names << entity.definition.name.to_s if entity.respond_to?(:definition)
      names.map { |n| n.strip.upcase }
    end

    def find_cutout_points(definition)
      result = find_cutout_in_entities(definition.entities, Geom::Transformation.new)
      return result if result && result.length >= 3
      nil
    end

    def find_cutout_in_entities(entities, parent_transform)
      entities.each do |entity|
        next unless entity.is_a?(Sketchup::Group) || entity.is_a?(Sketchup::ComponentInstance)
        local_transform = parent_transform * entity.transformation
        child_entities = entity.is_a?(Sketchup::Group) ? entity.entities : entity.definition.entities

        if normalized_name(entity).include?(CUTOUT_NAME)
          face = largest_face(child_entities)
          if face
            return face.outer_loop.vertices.map { |v| v.position.transform(local_transform) }
          end
        end

        nested = find_cutout_in_entities(child_entities, local_transform)
        return nested if nested
      end
      nil
    end

    def largest_face(entities)
      faces = entities.grep(Sketchup::Face)
      faces.max_by(&:area)
    end

    # -------------------------------------------------------------------------
    # AUTO MOUNT PLANE
    # The old version anchored the sink at definition.bounds.max.z. That is wrong
    # for sinks with a faucet: the faucet top was placed on the worktop and the
    # whole sink went hundreds of millimetres below the board. V1.0.2 finds the
    # broad horizontal sink/rim plane instead (AJ_CUTOUT wins when present).
    # -------------------------------------------------------------------------
    def horizontal_face_candidates(entities, parent_transform = Geom::Transformation.new, out = [])
      entities.each do |entity|
        case entity
        when Sketchup::Face
          pts = entity.outer_loop.vertices.map { |v| v.position.transform(parent_transform) }
          next if pts.length < 3
          normal = entity.normal.transform(parent_transform)
          next if normal.length < 0.000001
          normal.normalize!
          next unless normal.z.abs >= 0.90

          xs = pts.map(&:x)
          ys = pts.map(&:y)
          zs = pts.map(&:z)
          width = xs.max - xs.min
          depth = ys.max - ys.min
          footprint = width.abs * depth.abs
          next if footprint <= 1.mm * 1.mm

          area2 = 0.0
          pts.each_with_index do |a, i|
            b = pts[(i + 1) % pts.length]
            area2 += (a.x * b.y) - (b.x * a.y)
          end
          projected_area = area2.abs * 0.5

          out << {
            z: zs.sum / zs.length.to_f,
            min_x: xs.min,
            max_x: xs.max,
            min_y: ys.min,
            max_y: ys.max,
            footprint: footprint,
            projected_area: projected_area
          }
        when Sketchup::Group
          horizontal_face_candidates(entity.entities, parent_transform * entity.transformation, out)
        when Sketchup::ComponentInstance
          horizontal_face_candidates(entity.definition.entities, parent_transform * entity.transformation, out)
        end
      end
      out
    rescue StandardError => e
      warn("AJ Lavaman PRO mount scan: #{e.message}")
      out
    end

    def best_mount_candidate(definition)
      candidates = horizontal_face_candidates(definition.entities)
      return nil if candidates.empty?

      b = definition.bounds
      overall_x = (b.max.x - b.min.x).abs
      overall_y = (b.max.y - b.min.y).abs
      z_tol = 2.0.mm
      clusters = []

      candidates.sort_by { |c| c[:z] }.each do |c|
        cluster = clusters.find { |g| (g[:z] - c[:z]).abs <= z_tol }
        unless cluster
          cluster = {
            z: c[:z], rows: [], min_x: c[:min_x], max_x: c[:max_x],
            min_y: c[:min_y], max_y: c[:max_y], area: 0.0
          }
          clusters << cluster
        end
        cluster[:rows] << c
        n = cluster[:rows].length.to_f
        cluster[:z] = ((cluster[:z] * (n - 1.0)) + c[:z]) / n
        cluster[:min_x] = [cluster[:min_x], c[:min_x]].min
        cluster[:max_x] = [cluster[:max_x], c[:max_x]].max
        cluster[:min_y] = [cluster[:min_y], c[:min_y]].min
        cluster[:max_y] = [cluster[:max_y], c[:max_y]].max
        cluster[:area] += c[:projected_area].to_f
      end

      broad = clusters.select do |g|
        sx = (g[:max_x] - g[:min_x]).abs
        sy = (g[:max_y] - g[:min_y]).abs
        x_ok = overall_x <= 1.mm || sx >= overall_x * 0.52
        y_ok = overall_y <= 1.mm || sy >= overall_y * 0.52
        x_ok && y_ok
      end

      chosen = broad.max_by { |g| g[:z] }
      if chosen
        return {
          z: chosen[:z], min_x: chosen[:min_x], max_x: chosen[:max_x],
          min_y: chosen[:min_y], max_y: chosen[:max_y],
          footprint: (chosen[:max_x] - chosen[:min_x]).abs * (chosen[:max_y] - chosen[:min_y]).abs,
          projected_area: chosen[:area]
        }
      end

      max_footprint = candidates.map { |c| c[:footprint] }.max
      fallback = candidates.select { |c| c[:footprint] >= max_footprint * 0.55 }
      fallback.max_by { |c| c[:z] }
    end

    # -------------------------------------------------------------------------
    # SMART SINK GEOMETRY ANALYSIS v1.5.3
    # Imported sink libraries are not authored with one common axis convention.
    # We therefore infer both the cutout and the local FRONT direction from the
    # actual geometry instead of assuming local -Y for every SKP.
    # -------------------------------------------------------------------------
    def inner_loop_cutout_points(definition)
      mount = best_mount_candidate(definition)
      mount_z = mount ? mount[:z].to_f : nil
      loops = []
      collect_inner_loops(definition.entities, Geom::Transformation.new, mount_z, loops, 0)
      return nil if loops.empty?
      # Prefer the largest inner loop near the rim/mount plane. This normally is
      # the real sink opening and is much safer than cutting by outer bounds.
      best = loops.max_by { |row| row[:area].to_f }
      best && best[:points].length >= 3 ? best[:points] : nil
    rescue StandardError => e
      warn("AJ Lavaman PRO inner-loop scan: #{e.message}")
      nil
    end

    def collect_inner_loops(entities, parent_tr, mount_z, out, depth)
      return if depth > 12
      entities.each do |entity|
        case entity
        when Sketchup::Face
          normal = entity.normal.transform(parent_tr)
          next if normal.length < 0.000001
          normal.normalize!
          next unless normal.z.abs >= 0.88
          face_pts = entity.outer_loop.vertices.map { |v| v.position.transform(parent_tr) }
          next if face_pts.empty?
          z = face_pts.sum(&:z) / face_pts.length.to_f
          next if mount_z && (z - mount_z).abs > 12.mm
          entity.loops.each do |loop|
            next if loop.outer?
            pts = loop.vertices.map { |v| v.position.transform(parent_tr) }
            next if pts.length < 3
            # Approximate projected XY area; sufficient for selecting the main opening.
            area2 = 0.0
            pts.each_with_index do |a, i|
              b = pts[(i + 1) % pts.length]
              area2 += (a.x * b.y) - (b.x * a.y)
            end
            area = area2.abs * 0.5
            next if area < (40.mm * 40.mm)
            out << { points: pts, area: area, z: z }
          end
        when Sketchup::Group
          collect_inner_loops(entity.entities, parent_tr * entity.transformation, mount_z, out, depth + 1)
        when Sketchup::ComponentInstance
          collect_inner_loops(entity.definition.entities, parent_tr * entity.transformation, mount_z, out, depth + 1)
        end
      end
    rescue StandardError
      nil
    end

    def smart_cutout_points(definition, margin_mm, scale_x = 1.0, scale_y = 1.0)
      explicit = find_cutout_points(definition)
      return [explicit, 'AJ_CUTOUT'] if explicit && explicit.length >= 3

      inferred = inner_loop_cutout_points(definition)
      return [inferred, 'AUTO_INNER_LOOP'] if inferred && inferred.length >= 3

      [fallback_cutout_points(definition, margin_mm, scale_x, scale_y), 'AUTO_RIM_BOUNDS']
    end

    def collect_high_geometry_points(entities, parent_tr, mount_z, out, depth)
      return if depth > 12
      entities.each do |entity|
        case entity
        when Sketchup::Face
          entity.vertices.each do |v|
            p = v.position.transform(parent_tr)
            out << p if p.z > mount_z + 25.mm
          end
        when Sketchup::Group
          collect_high_geometry_points(entity.entities, parent_tr * entity.transformation, mount_z, out, depth + 1)
        when Sketchup::ComponentInstance
          collect_high_geometry_points(entity.definition.entities, parent_tr * entity.transformation, mount_z, out, depth + 1)
        end
      end
    rescue StandardError
      nil
    end

    # Returns the sink's local FRONT vector. Many library models use different
    # axes. The short footprint axis is treated as front/back; when a faucet or
    # raised rear geometry exists, FRONT is chosen opposite that raised geometry.
    def inferred_local_front_vector(definition)
      footprint = placement_footprint_points(definition)
      return Geom::Vector3d.new(0, -1, 0) unless footprint && footprint.length >= 3
      xs = footprint.map(&:x); ys = footprint.map(&:y)
      cx = (xs.min + xs.max) * 0.5
      cy = (ys.min + ys.max) * 0.5
      dx = (xs.max - xs.min).abs
      dy = (ys.max - ys.min).abs
      # Front/back axis is normally the depth (shorter footprint dimension).
      axis = dx <= dy ? Geom::Vector3d.new(1, 0, 0) : Geom::Vector3d.new(0, 1, 0)

      mount = best_mount_candidate(definition)
      mount_z = mount ? mount[:z].to_f : placement_anchor(definition).z.to_f
      high = []
      collect_high_geometry_points(definition.entities, Geom::Transformation.new, mount_z, high, 0)
      if high.length >= 3
        hx = high.sum(&:x) / high.length.to_f
        hy = high.sum(&:y) / high.length.to_f
        offset = Geom::Vector3d.new(hx - cx, hy - cy, 0.0)
        if offset.length > 20.mm
          # Faucet/high rear geometry indicates BACK, therefore FRONT is opposite.
          if axis.x.abs > 0.5
            axis = Geom::Vector3d.new(offset.x >= 0 ? -1 : 1, 0, 0)
          else
            axis = Geom::Vector3d.new(0, offset.y >= 0 ? -1 : 1, 0)
          end
        else
          axis.reverse! if axis.y > 0 # stable fallback
        end
      else
        # Stable fallback preserving the historical convention whenever possible.
        axis = Geom::Vector3d.new(0, -1, 0) if dy <= dx
        axis = Geom::Vector3d.new(-1, 0, 0) if dx < dy
      end
      axis.normalize!
      axis
    rescue StandardError => e
      warn("AJ Lavaman PRO front inference: #{e.message}")
      Geom::Vector3d.new(0, -1, 0)
    end

    def placement_anchor(definition)
      mount = best_mount_candidate(definition)
      explicit = find_cutout_points(definition)
      inferred = explicit || inner_loop_cutout_points(definition)

      if inferred && inferred.length >= 3
        xs = inferred.map(&:x)
        ys = inferred.map(&:y)
        z = mount ? mount[:z] : inferred.map(&:z).sum / inferred.length.to_f
        return Geom::Point3d.new((xs.min + xs.max) * 0.5, (ys.min + ys.max) * 0.5, z)
      end

      if mount
        return Geom::Point3d.new(
          (mount[:min_x] + mount[:max_x]) * 0.5,
          (mount[:min_y] + mount[:max_y]) * 0.5,
          mount[:z]
        )
      end

      b = definition.bounds
      z = 0.0
      z = b.min.z if z < b.min.z
      z = b.max.z if z > b.max.z
      Geom::Point3d.new(b.center.x, b.center.y, z)
    end

    def placement_footprint_points(definition)
      candidate = best_mount_candidate(definition)
      if candidate
        z = candidate[:z]
        return [
          Geom::Point3d.new(candidate[:min_x], candidate[:min_y], z),
          Geom::Point3d.new(candidate[:max_x], candidate[:min_y], z),
          Geom::Point3d.new(candidate[:max_x], candidate[:max_y], z),
          Geom::Point3d.new(candidate[:min_x], candidate[:max_y], z)
        ]
      end

      cutout = find_cutout_points(definition)
      return cutout if cutout && cutout.length >= 3

      b = definition.bounds
      z = placement_anchor(definition).z
      [
        Geom::Point3d.new(b.min.x, b.min.y, z),
        Geom::Point3d.new(b.max.x, b.min.y, z),
        Geom::Point3d.new(b.max.x, b.max.y, z),
        Geom::Point3d.new(b.min.x, b.max.y, z)
      ]
    end

    def fallback_cutout_points(definition, margin_mm, scale_x = 1.0, scale_y = 1.0)
      base = placement_footprint_points(definition)
      xs = base.map(&:x)
      ys = base.map(&:y)
      z = base.map(&:z).sum / base.length.to_f
      sx = scale_x.to_f.abs
      sy = scale_y.to_f.abs
      sx = 1.0 if sx < 0.000001
      sy = 1.0 if sy < 0.000001
      # Keep the requested fallback margin constant in the final model even
      # when the sink is resized non-uniformly.
      margin_x = margin_mm.mm / sx
      margin_y = margin_mm.mm / sy
      width = xs.max - xs.min
      depth = ys.max - ys.min
      safe_margin_x = [margin_x, width * 0.45].min
      safe_margin_y = [margin_y, depth * 0.45].min
      [
        Geom::Point3d.new(xs.min + safe_margin_x, ys.min + safe_margin_y, z),
        Geom::Point3d.new(xs.max - safe_margin_x, ys.min + safe_margin_y, z),
        Geom::Point3d.new(xs.max - safe_margin_x, ys.max - safe_margin_y, z),
        Geom::Point3d.new(xs.min + safe_margin_x, ys.max - safe_margin_y, z)
      ]
    end

    def build_cutter(entities, local_points, sink_transform)
      return nil if local_points.nil? || local_points.length < 3
      avg_z = local_points.sum { |p| p.z.to_f } / local_points.length.to_f
      half = CUTTER_HALF_DEPTH_MM.mm
      base_points = local_points.map { |p| Geom::Point3d.new(p.x, p.y, avg_z - half) }

      group = entities.add_group
      face = group.entities.add_face(base_points)
      unless face
        group.erase! if group.valid?
        return nil
      end
      face.reverse! if face.normal.z < 0
      face.pushpull(half * 2.0)
      group.transform!(sink_transform)
      group.name = 'AJ_LAVAMAN_TEMP_CUTTER'
      group
    rescue StandardError => e
      warn("AJ Lavaman PRO cutter: #{e.message}")
      group.erase! if group && group.valid?
      nil
    end

    def solid_target?(entity)
      return false unless entity.is_a?(Sketchup::Group) || entity.is_a?(Sketchup::ComponentInstance)
      return false if entity.locked?
      entity.respond_to?(:manifold?) ? entity.manifold? : (entity.respond_to?(:volume) && entity.volume.to_f.abs > 0.0)
    rescue StandardError
      false
    end

    def project_point_to_plane(point, plane)
      a, b, c, d = plane
      denom = (a * a) + (b * b) + (c * c)
      return point.clone if denom.abs < 1.0e-12
      t = ((a * point.x) + (b * point.y) + (c * point.z) + d) / denom
      Geom::Point3d.new(point.x - (a * t), point.y - (b * t), point.z - (c * t))
    end

    def point_on_or_in_face?(face, point)
      status = face.classify_point(point)
      status == Sketchup::Face::PointInside ||
        status == Sketchup::Face::PointOnFace ||
        status == Sketchup::Face::PointOnEdge ||
        status == Sketchup::Face::PointOnVertex
    rescue StandardError
      false
    end

    def target_entities(target, model)
      case target
      when Sketchup::Group
        target.entities
      when Sketchup::ComponentInstance
        target.definition.entities
      else
        model.active_entities
      end
    end

    def re_find_face(entities, local_hit, normal_hint = nil)
      faces = entities.grep(Sketchup::Face)
      matches = faces.select { |f| point_on_or_in_face?(f, local_hit) }
      if normal_hint && !matches.empty?
        normal_matches = matches.select do |f|
          n = f.normal
          n.parallel?(normal_hint)
        rescue StandardError
          false
        end
        matches = normal_matches unless normal_matches.empty?
      end
      matches.max_by(&:area)
    end

    def opposite_face_and_distance(entities, face, reference_point)
      normal = face.normal.clone
      return [nil, nil] if normal.length < 0.000001
      normal.normalize!
      best_face = nil
      best_t = nil

      entities.grep(Sketchup::Face).each do |candidate|
        next if candidate == face
        n2 = candidate.normal.clone
        next if n2.length < 0.000001
        n2.normalize!
        dot = normal.dot(n2)
        next unless dot.abs >= 0.995

        p0 = candidate.vertices.first.position
        denom = normal.dot(n2)
        next if denom.abs < 0.000001
        t = (p0 - reference_point).dot(n2) / denom
        next if t.abs <= EPS

        vec = Geom::Vector3d.new(normal.x * t, normal.y * t, normal.z * t)
        hit = reference_point + vec
        next unless point_on_or_in_face?(candidate, hit)

        if best_t.nil? || t.abs < best_t.abs
          best_face = candidate
          best_t = t
        end
      end
      [best_face, best_t]
    rescue StandardError => e
      warn("AJ Lavaman PRO opposite face: #{e.message}")
      [nil, nil]
    end

    # Direct face cut does NOT require SketchUp Solid Tools or a manifold target.
    # It draws the sink opening on the clicked top face, finds the opposite face,
    # and push/pulls exactly through the real board thickness.
    def cut_face_through(target, picked_face, face_transform, local_cutout_points, sink_transform)
      return [false, 'Nuk u gjet faqja e sipërme e pllakës.'] unless picked_face && picked_face.valid?
      return [false, 'Pllaka është e kyçur (Locked).'] if target && target.respond_to?(:locked?) && target.locked?

      model = Sketchup.active_model
      transform_to_world = face_transform || Geom::Transformation.new
      transform_to_local = transform_to_world.inverse

      # The sink instance and picked face live in model coordinates in normal use.
      world_points = local_cutout_points.map { |p| p.transform(sink_transform) }
      local_points = world_points.map { |p| p.transform(transform_to_local) }
      local_points = local_points.map { |p| project_point_to_plane(p, picked_face.plane) }

      center = Geom::Point3d.new(
        local_points.sum(&:x) / local_points.length.to_f,
        local_points.sum(&:y) / local_points.length.to_f,
        local_points.sum(&:z) / local_points.length.to_f
      )

      # If the selected worktop is a reused component, make only this instance unique.
      face = picked_face
      entities = target_entities(target, model)
      if target.is_a?(Sketchup::ComponentInstance) && target.definition.instances.length > 1
        normal_hint = face.normal.clone
        target.make_unique
        entities = target.definition.entities
        face = re_find_face(entities, center, normal_hint)
        return [false, 'Nuk munda ta gjej faqen e pllakës pas Make Unique.'] unless face
        local_points = local_points.map { |p| project_point_to_plane(p, face.plane) }
        center = project_point_to_plane(center, face.plane)
      end

      # Every cutout corner must be inside the clicked worktop face.
      unless local_points.all? { |p| point_on_or_in_face?(face, p) }
        return [false, 'Kontura e prerjes del jashtë pllakës. Zhvendose lavamanin më brenda dhe provo përsëri.']
      end

      _opposite, thickness_signed = opposite_face_and_distance(entities, face, center)
      unless thickness_signed && thickness_signed.abs > EPS
        return [false, 'Nuk u gjet faqja e poshtme e pllakës. Pllaka duhet të ketë trashësi reale me faqe sipër + poshtë.']
      end

      # Clean duplicate consecutive points. Some imported SKP cutouts contain
      # the first vertex twice; that can prevent SketchUp from closing a face.
      clean_points = []
      local_points.each do |pt|
        next if clean_points.any? && clean_points.last.distance(pt) <= EPS
        clean_points << pt
      end
      clean_points.pop if clean_points.length > 3 && clean_points.first.distance(clean_points.last) <= EPS
      return [false, 'Kontura e prerjes nuk ka mjaft pika valide.'] if clean_points.length < 3

      center = Geom::Point3d.new(
        clean_points.sum(&:x) / clean_points.length.to_f,
        clean_points.sum(&:y) / clean_points.length.to_f,
        clean_points.sum(&:z) / clean_points.length.to_f
      )
      center = project_point_to_plane(center, face.plane)

      base_area = face.area.abs
      closed = clean_points + [clean_points.first]
      edges = entities.add_edges(*closed)
      return [false, 'Nuk u krijua kontura e prerjes mbi pllakë.'] if edges.nil? || edges.empty?

      # IMPORTANT: Entities#add_edges does not always generate a new inner Face
      # on imported/grouped geometry. Edge#find_faces explicitly asks SketchUp
      # to build all planar faces bounded by the newly-created contour.
      edges.each do |edge|
        begin
          edge.find_faces if edge.valid? && edge.respond_to?(:find_faces)
        rescue StandardError
          nil
        end
      end

      normal_hint = face.valid? ? face.normal.clone : nil
      candidate_faces = edges.flat_map { |e| e.valid? ? e.faces : [] }.uniq.select(&:valid?)

      # Some SketchUp versions attach the newly-generated face through an
      # existing edge rather than returning it directly in every new edge's
      # face list. Scan local entities as a robust fallback.
      if candidate_faces.empty? || candidate_faces.none? { |f| point_on_or_in_face?(f, center) }
        candidate_faces.concat(entities.grep(Sketchup::Face))
        candidate_faces.uniq!
      end

      inner_candidates = candidate_faces.select do |f|
        next false unless f.valid?
        next false unless point_on_or_in_face?(f, center)
        if normal_hint
          begin
            next false unless f.normal.parallel?(normal_hint)
          rescue StandardError
            next false
          end
        end
        # Reject the large surrounding worktop face; the sink opening is the
        # smallest coplanar face containing the cutout centre.
        f.area.abs < (base_area * 0.999999)
      end

      inner = inner_candidates.min_by { |f| f.area.abs }

      # Last face-building fallback for unusual imported geometry.
      unless inner
        begin
          made = entities.add_face(clean_points)
          if made && made.valid? && point_on_or_in_face?(made, center)
            inner = made
          else
            made.erase! if made && made.valid?
          end
        rescue StandardError
          nil
        end
      end

      unless inner
        return [false, 'Kontura u krijua, por SketchUp nuk arriti ta mbyllë Face-in e prerjes.']
      end

      base_normal = face.valid? ? face.normal : inner.normal
      same_direction = inner.normal.dot(base_normal) >= 0.0
      push_distance = same_direction ? thickness_signed : -thickness_signed
      inner.pushpull(push_distance, false)

      # On some imported/non-solid worktops PushPull reaches the opposite plane
      # but leaves a small cap face. Remove only the cap inside the cutout; this
      # converts the recess into a true through-hole without requiring Solid Tools.
      begin
        direction = base_normal.clone
        direction.normalize!
        bottom_center = center + Geom::Vector3d.new(
          direction.x * thickness_signed,
          direction.y * thickness_signed,
          direction.z * thickness_signed
        )
        cap_faces = entities.grep(Sketchup::Face).select do |f|
          next false unless f.valid?
          n = f.normal.clone
          next false if n.length < 0.000001
          n.normalize!
          next false unless n.parallel?(base_normal)
          point_on_or_in_face?(f, bottom_center)
        end
        cap = cap_faces.min_by { |f| f.area.abs }
        # Only erase a face much smaller than the original board face. This avoids
        # accidentally deleting the entire lower surface.
        cap.erase! if cap && cap.valid? && cap.area.abs < (base_area * 0.90)
      rescue StandardError
        nil
      end

      [true, nil]
    rescue StandardError => e
      [false, "Gabim gjatë prerjes direkte: #{e.message}"]
    end

    def cut_worktop_boolean(target, cutter)
      return [false, 'Nuk ka objekt SOLID për prerje boolean.'] unless solid_target?(target)
      return [false, 'Nuk u krijua prerësi i lavamanit.'] unless cutter && cutter.valid?
      return [false, 'Ky lloj objekti nuk mbështet subtract.'] unless target.respond_to?(:subtract)

      old_name = target.respond_to?(:name) ? target.name.to_s : ''
      old_material = target.respond_to?(:material) ? target.material : nil
      old_layer = target.respond_to?(:layer) ? target.layer : nil
      result = target.subtract(cutter)
      unless result && result.valid?
        cutter.erase! if cutter.valid?
        return [false, 'Prerja boolean dështoi.']
      end
      result.name = old_name unless old_name.empty?
      result.material = old_material if old_material
      result.layer = old_layer if old_layer
      result.set_attribute(PLUGIN_ID, 'cut_by', 'AJ Lavaman PRO')
      [true, nil]
    rescue StandardError => e
      cutter.erase! if cutter && cutter.valid?
      [false, "Gabim boolean: #{e.message}"]
    end

    def cut_worktop_smart(target, picked_face, face_transform, local_points, sink_transform, active_entities)
      # First choice: direct face cut. Works with raw geometry, groups/components,
      # scaled worktops and non-manifold slabs, and follows the actual thickness.
      ok, message = cut_face_through(target, picked_face, face_transform, local_points, sink_transform)
      return [true, nil] if ok

      # Second choice: Solid Tools boolean for clean solid groups/components.
      cutter = build_cutter(active_entities, local_points, sink_transform)
      bool_ok, bool_message = cut_worktop_boolean(target, cutter)
      return [true, nil] if bool_ok

      cutter.erase! if cutter && cutter.valid?
      [false, "#{message}\n\nRezerva boolean: #{bool_message}"]
    end

    class PlacementTool
      def initialize(definition, source_path, auto_cut, margin_mm, scales = nil, original_dimensions = nil, requested_dimensions = nil)
        @definition = definition
        @source_path = source_path
        @auto_cut = auto_cut
        @margin_mm = margin_mm
        scales ||= {}
        @scale_x = scales[:x].to_f
        @scale_y = scales[:y].to_f
        @scale_z = scales[:z].to_f
        @scale_x = 1.0 unless @scale_x.finite? && @scale_x > 0.0
        @scale_y = 1.0 unless @scale_y.finite? && @scale_y > 0.0
        @scale_z = 1.0 unless @scale_z.finite? && @scale_z > 0.0
        @original_dimensions = original_dimensions || {}
        @requested_dimensions = requested_dimensions || {}
        @input = Sketchup::InputPoint.new
        @rotation_steps = 0
        @manual_rotation = false
        @front_candidates = collect_front_candidates
        @auto_front_vector = nil
        @current_transform = nil
        @target = nil
        @target_face = nil
        @face_transform = Geom::Transformation.new
        @anchor = AJLavamanPro.placement_anchor(definition)
        @footprint = AJLavamanPro.placement_footprint_points(definition)
        @local_front_vector = AJLavamanPro.inferred_local_front_vector(definition)
      end

      def activate
        dims = @requested_dimensions
        size_text = if dims[:x] && dims[:y] && dims[:z]
                      format(' | %.0f × %.0f × %.0f mm', dims[:x], dims[:y], dims[:z])
                    else
                      ''
                    end
        Sketchup.status_text = "AJ Lavaman PRO: AUTO FRONT aktiv — lavamani orientohet nga fronti i korpusit. KLIK = vendos/prerje, Q = rrotullo manualisht 90°, ESC = anulo.#{size_text}"
      end

      def deactivate(view)
        view.invalidate if view
        Sketchup.status_text = ''
      end

      def onCancel(_reason, view)
        Sketchup.active_model.select_tool(nil)
        view.invalidate
      end

      def onKeyDown(key, _repeat, _flags, view)
        # Q / q
        if key == 81 || key == 113
          @manual_rotation = true
          @rotation_steps = (@rotation_steps + 1) % 4
          update_transform
          view.invalidate
        end
      end

      def onMouseMove(_flags, x, y, view)
        @input.pick(view, x, y)
        identify_target
        update_transform
        view.tooltip = tooltip_text
        view.invalidate
      end

      def onLButtonDown(_flags, x, y, view)
        @input.pick(view, x, y)
        identify_target
        update_transform
        return UI.beep unless @input.valid? && @current_transform

        model = Sketchup.active_model
        entities = model.active_entities
        model.start_operation('AJ Lavaman - Insert & Cut', true)
        begin
          sink = entities.add_instance(@definition, @current_transform)
          sink.name = File.basename(@source_path, File.extname(@source_path))
          sink.set_attribute(PLUGIN_ID, 'source_path', @source_path)
          sink.set_attribute(PLUGIN_ID, 'auto_cut', @auto_cut)
          sink.set_attribute(PLUGIN_ID, 'scale_x', @scale_x)
          sink.set_attribute(PLUGIN_ID, 'scale_y', @scale_y)
          sink.set_attribute(PLUGIN_ID, 'scale_z', @scale_z)
          sink.set_attribute(PLUGIN_ID, 'width_mm', @requested_dimensions[:x]) if @requested_dimensions[:x]
          sink.set_attribute(PLUGIN_ID, 'depth_mm', @requested_dimensions[:y]) if @requested_dimensions[:y]
          sink.set_attribute(PLUGIN_ID, 'height_mm', @requested_dimensions[:z]) if @requested_dimensions[:z]

          warning = nil
          if @auto_cut
            local_points, cutout_mode = AJLavamanPro.smart_cutout_points(
              @definition, @margin_mm, @scale_x, @scale_y
            )
            sink.set_attribute(PLUGIN_ID, 'cutout_mode', cutout_mode)

            success, message = AJLavamanPro.cut_worktop_smart(
              @target,
              @target_face,
              @face_transform,
              local_points,
              @current_transform,
              entities
            )
            warning = message unless success
          end

          model.commit_operation
          model.selection.clear
          model.selection.add(sink) if sink && sink.valid?
          if warning
            UI.messagebox("Lavamani u vendos, por prerja nuk u krye.\n\n#{warning}")
          else
            Sketchup.status_text = @auto_cut ? 'AJ Lavaman PRO: lavamani u vendos dhe pllaka u pre.' : 'AJ Lavaman PRO: lavamani u vendos.'
          end
        rescue StandardError => e
          model.abort_operation
          UI.messagebox("Gabim gjatë vendosjes:\n#{e.message}")
        ensure
          model.select_tool(nil)
          view.invalidate
        end
      end

      def draw(view)
        @input.draw(view) if @input.display?
        return unless @current_transform

        points = @footprint.map { |p| p.transform(@current_transform) }
        view.line_width = 2
        view.drawing_color = Sketchup::Color.new(30, 136, 229)
        view.draw(GL_LINE_LOOP, points)
        center = @anchor.transform(@current_transform)
        label = @auto_cut ? 'AJ Lavaman • Auto Cut' : 'AJ Lavaman • Pa prerje'
        if @requested_dimensions[:x] && @requested_dimensions[:y]
          label += format(' • %.0f×%.0f mm', @requested_dimensions[:x], @requested_dimensions[:y])
        end
        view.draw_text(center, label, size: 12, bold: true)
      rescue StandardError
        nil
      end

      private

      def tooltip_text
        if @target_face
          orient = @manual_rotation ? 'MANUAL' : (@auto_front_vector ? 'AUTO FRONT' : 'AUTO')
          @auto_cut ? "Kliko për INSERT + CUT | #{orient} | Q rrotullon 90°" : "Kliko për INSERT | #{orient} | Q rrotullon 90°"
        else
          'Vendose mbi faqen e sipërme të pllakës së punës'
        end
      end

      def identify_target
        @target = nil
        @target_face = @input.face
        @face_transform = @input.transformation || Geom::Transformation.new
        return unless @target_face

        path = @input.instance_path
        return unless path
        arr = path.to_a
        # Use the nearest container of the picked face, not blindly the root.
        @target = arr.reverse.find do |entity|
          entity.is_a?(Sketchup::Group) || entity.is_a?(Sketchup::ComponentInstance)
        end
      rescue StandardError
        @target = nil
        @target_face = nil
        @face_transform = Geom::Transformation.new
      end

      def update_transform
        return @current_transform = nil unless @input.valid?
        point = @input.position
        normal = face_normal_in_active_space
        normal = Z_AXIS.clone if normal.nil? || normal.length == 0
        normal.normalize!

        if normal.z.abs >= 0.50 && normal.z < 0.0
          normal = Geom::Vector3d.new(-normal.x, -normal.y, -normal.z)
        end

        xaxis, yaxis, zaxis = preferred_axes(normal)
        origin = Geom::Point3d.new(0, 0, 0)
        basis = Geom::Transformation.axes(origin, xaxis, yaxis, zaxis)

        @auto_front_vector = nearest_cabinet_front_vector(point)
        auto_angle = auto_rotation_angle(basis, zaxis, @auto_front_vector)
        manual_angle = (@rotation_steps * 90).degrees
        local_rotation = Geom::Transformation.rotation(origin, Z_AXIS, auto_angle + manual_angle)
        local_scale = Geom::Transformation.scaling(origin, @scale_x, @scale_y, @scale_z)
        to_origin = Geom::Transformation.translation([-@anchor.x, -@anchor.y, -@anchor.z])
        to_point = Geom::Transformation.translation([point.x, point.y, point.z])

        @current_transform = to_point * basis * local_rotation * local_scale * to_origin
      rescue StandardError => e
        warn("AJ Lavaman PRO transform: #{e.message}")
        @current_transform = nil
      end

      def auto_rotation_angle(basis, zaxis, desired_front)
        return 0.0 unless desired_front && desired_front.length > 0
        desired = desired_front.clone
        desired.z = 0.0
        return 0.0 if desired.length < 0.0001
        desired.normalize!

        source = (@local_front_vector || Geom::Vector3d.new(0, -1, 0)).clone
        source.z = 0.0
        return 0.0 if source.length < 0.0001
        source.normalize!
        world_source = source.transform(basis)
        world_source.z = 0.0
        return 0.0 if world_source.length < 0.0001
        world_source.normalize!

        cross = world_source.cross(desired)
        sin = zaxis.dot(cross)
        cos = [[world_source.dot(desired), -1.0].max, 1.0].min
        Math.atan2(sin, cos)
      rescue StandardError
        0.0
      end

      # Collect AJ Cabinet front faces/components once when the placement tool starts.
      # Coordinates are kept in the current active-editing coordinate system, which
      # is the same system used by InputPoint#position.
      def collect_front_candidates
        out = []
        scan_front_entities(Sketchup.active_model.active_entities, Geom::Transformation.new, nil, out, 0)
        out
      rescue StandardError => e
        warn("AJ Lavaman PRO auto-front scan: #{e.message}")
        []
      end

      def scan_front_entities(entities, parent_tr, cabinet_ctx, out, depth)
        return if depth > 12 || out.length > 3000
        entities.each do |entity|
          next unless entity.valid?
          container = entity.is_a?(Sketchup::Group) || entity.is_a?(Sketchup::ComponentInstance)
          next unless container

          current_ctx = cabinet_ctx
          begin
            if entity.attribute_dictionary('AJ_CABINET_SYSTEM', false)
              current_ctx = [entity, parent_tr]
            end
          rescue StandardError
            nil
          end

          role = entity.get_attribute('AJ_CABINET_PART', 'role', '').to_s.downcase rescue ''
          pname = [
            (entity.get_attribute('AJ_CABINET_PART', 'name', '') rescue ''),
            (entity.get_attribute('AJ_CABINET_PART', 'code', '') rescue ''),
            (entity.respond_to?(:name) ? entity.name.to_s : '')
          ].join(' ').downcase
          is_front = role == 'front' || pname.match?(/\b(front|door|dera|dere|drawer[ _-]*front)\b/)

          if is_front
            fc = entity.bounds.center.transform(parent_tr)
            outward = nil
            if current_ctx
              cab, cab_parent_tr = current_ctx
              cc = cab.bounds.center.transform(cab_parent_tr)
              outward = Geom::Vector3d.new(fc.x - cc.x, fc.y - cc.y, 0.0)
            end
            # Fallback for imported/legacy cabinets without AJ_CABINET_SYSTEM:
            # determine the front plane normal from the thinnest horizontal axis;
            # the sign is resolved later from the placement point.
            if outward.nil? || outward.length < 1.mm
              bb = entity.bounds
              sx = bb.width.abs
              sy = bb.depth.abs
              axis_local = sx >= sy ? Geom::Vector3d.new(0, 1, 0) : Geom::Vector3d.new(1, 0, 0)
              child_tr = parent_tr * entity.transformation
              outward = axis_local.transform(child_tr)
              outward.z = 0.0
            end
            if outward && outward.length > 0
              outward.normalize!
              out << { center: fc, outward: outward }
            end
          end

          child_entities = entity.is_a?(Sketchup::Group) ? entity.entities : entity.definition.entities
          child_tr = parent_tr * entity.transformation
          scan_front_entities(child_entities, child_tr, current_ctx, out, depth + 1)
        end
      rescue StandardError
        nil
      end

      def nearest_cabinet_front_vector(point)
        return nil if @front_candidates.nil? || @front_candidates.empty?
        best = nil
        best_score = Float::INFINITY
        @front_candidates.each do |item|
          c = item[:center]
          dx = point.x - c.x
          dy = point.y - c.y
          dz = point.z - c.z
          horizontal = Math.sqrt((dx * dx) + (dy * dy))
          vertical = dz.abs
          # Strongly favor the front that belongs to the cabinet directly below
          # the mouse; fronts far away must not rotate a neighbouring sink.
          score = horizontal + (vertical * 0.20)
          next if horizontal > 1800.mm
          next unless score < best_score
          v = item[:outward].clone
          # For legacy fronts where the sign cannot be inferred from a cabinet
          # container, orient the normal from the cabinet/interior toward the front.
          to_front = Geom::Vector3d.new(c.x - point.x, c.y - point.y, 0.0)
          if to_front.length > 1.mm && v.dot(to_front) < 0
            v.reverse!
          end
          best = v
          best_score = score
        end
        best
      rescue StandardError
        nil
      end

      def best_rotation_for_front(point, axes, zaxis, desired_front)
        return @rotation_steps unless desired_front && desired_front.length > 0
        desired = desired_front.clone
        desired.z = 0.0
        return @rotation_steps if desired.length < 0.0001
        desired.normalize!

        best_step = 0
        best_dot = -Float::INFINITY
        4.times do |step|
          rot = Geom::Transformation.rotation(point, zaxis, (step * 90).degrees)
          # v1.5.3 legacy helper retained for compatibility.
          # Use the front vector inferred from that model's own rim/faucet geometry.
          source_front = @local_front_vector || Geom::Vector3d.new(0, -1, 0)
          candidate = source_front.transform(rot * axes)
          candidate.z = 0.0
          next if candidate.length < 0.0001
          candidate.normalize!
          d = candidate.dot(desired)
          if d > best_dot
            best_dot = d
            best_step = step
          end
        end
        best_step
      rescue StandardError
        @rotation_steps
      end

      def face_normal_in_active_space
        return Z_AXIS.clone unless @target_face
        tr = @face_transform || Geom::Transformation.new
        @target_face.normal.transform(tr)
      rescue StandardError
        Z_AXIS.clone
      end

      def preferred_axes(zaxis)
        ref = X_AXIS.clone
        ref = Y_AXIS.clone if zaxis.parallel?(ref)
        dot = ref.dot(zaxis)
        xaxis = Geom::Vector3d.new(
          ref.x - (zaxis.x * dot),
          ref.y - (zaxis.y * dot),
          ref.z - (zaxis.z * dot)
        )
        if xaxis.length < 0.0001
          xaxis, yaxis, z = zaxis.axes
          return [xaxis, yaxis, z]
        end
        xaxis.normalize!
        yaxis = zaxis.cross(xaxis)
        yaxis.normalize!
        [xaxis, yaxis, zaxis]
      end
    end

    unless file_loaded?(__FILE__)
      command = UI::Command.new(PLUGIN_NAME) { AJLavamanPro.show_dialog }
      command.tooltip = 'AJ Lavaman PRO'
      command.status_bar_text = 'Biblioteka e lavamanave me Insert + Auto Cut'
      command.small_icon = ICON if File.file?(ICON)
      command.large_icon = ICON if File.file?(ICON)

      toolbar = ::AJStudioPro.module_toolbar(PLUGIN_NAME)
      toolbar.add_item(command)
      toolbar.restore

      menu = UI.menu('Extensions')
      menu.add_item(command)

      file_loaded(__FILE__)
    end
  end
end
