# frozen_string_literal: true

require 'sketchup'
require 'pathname'
require 'json'
require 'digest/md5'
require 'fileutils'

module ArmendComponentFinder
  class MaterialManager
    MaterialInfo = Struct.new(:path, :name, :category, :size, :thumbnail, :folder, :mtime, :code, :manufacturer, :collection, :price, :tags) do
      def to_h
        {
          path: path,
          name: name,
          category: category,
          size_kb: size.nil? ? nil : (size / 1024.0).round(1),
          thumbnail: thumbnail,
          folder: folder,
          code: code.to_s,
          manufacturer: manufacturer.to_s,
          collection: collection.to_s,
          price: price.to_f,
          tags: Array(tags)
        }
      end
    end

    SUPPORTED_EXTS = %w[.jpg .jpeg .png .skm].freeze

    attr_reader :materials

    def library_paths
      if @settings.respond_to?(:material_libraries)
        @settings.material_libraries
      else
        @settings.libraries
      end
    end

    def initialize(settings, thumb_dir = nil, cache_file = nil)
      @last_applied_material = nil
      @last_applied_path = nil
      @last_scale = 1.0
      @last_orientation = 'horizontal'
      @last_mode = 'stretch'
      @settings = settings
      @materials = []
      @thumb_dir = thumb_dir
      @cache_file = cache_file
      begin
        FileUtils.mkdir_p(@thumb_dir) if @thumb_dir && !@thumb_dir.empty?
      rescue
        @thumb_dir = nil
      end
      load_cache
      if @settings.auto_scan?
        performance = @settings.to_h.fetch('performance_mode', true)
        scan_libraries if !performance || @materials.empty?
      end
    end

    def ensure_face_material(face, mat, front)
      return unless mat
      if front
        face.material = mat if face.material.nil?
      else
        face.back_material = mat if face.back_material.nil?
      end
    end

    def fallback_material_from_entity(entity)
      entity.respond_to?(:material) ? entity.material : nil
    rescue
      nil
    end

    def scan_libraries
      old_cache = {}
      @materials.each { |m| old_cache[normalize_path(m.path)] = m }
      scanned = []
      library_paths.each do |lib_path|
        next unless lib_path && File.directory?(lib_path)
        Dir.glob(File.join(lib_path, '**', '*')).each do |file|
          next unless File.file?(file)
          ext = File.extname(file).downcase
          next unless SUPPORTED_EXTS.include?(ext)
          normalized = normalize_path(file)
          stat = File.stat(file) rescue nil
          size = stat ? stat.size : (File.size?(file) || 0)
          mtime = stat ? stat.mtime.to_i : 0
          cached = old_cache[normalized]
          if cached && cached.size.to_i == size.to_i && cached.mtime.to_i == mtime.to_i && cached.thumbnail.to_s != ''
            scanned << cached
          else
            mat = build_material_info(lib_path, file, size: size, mtime: mtime)
            scanned << mat if mat
          end
        end
      end
      seen = {}
      @materials = scanned.select { |m| key = normalize_path(m.path); !seen[key] && (seen[key] = true) }
      save_cache
      @materials
    end

    def build_material_info(root_path, file, size: nil, mtime: nil)
      name = File.basename(file, File.extname(file))
      size ||= File.size?(file) || 0
      mtime ||= (File.mtime(file).to_i rescue 0)
      category = determine_category(root_path, file)
      thumbnail = generate_thumbnail(file)
      folder = determine_folder(root_path, file)
      meta = metadata_for(file, root_path, name, category, folder)
      MaterialInfo.new(file, name, category, size, thumbnail, folder, mtime, meta[:code], meta[:manufacturer], meta[:collection], meta[:price], meta[:tags])
    rescue
      nil
    end

    def library_label(root_path)
      expanded = File.expand_path(root_path.to_s)
      expanded = expanded[0..-2] while expanded.length > 1 && (expanded.end_with?('/') || expanded.end_with?('\\'))
      File.basename(expanded)
    rescue
      'Materiale'
    end

    def determine_category(root_path, file)
      root = Pathname.new(root_path)
      relative = Pathname.new(file).relative_path_from(root)
      parts = relative.each_filename.to_a
      # Nëse materialet janë direkt në root (p.sh. AlfaWood/*.jpg),
      # emri i vetë folderit është kategoria. Kjo bën që sidebar-i të
      # tregojë AlfaWood / Kronospan / Egger edhe pa nënfolderë.
      parts.length > 1 ? parts.first.to_s : library_label(root_path)
    rescue
      library_label(root_path)
    end

    def determine_folder(root_path, file)
      root = Pathname.new(root_path)
      relative = Pathname.new(file).relative_path_from(root)
      folder = relative.dirname.to_s
      base = library_label(root_path)
      return base if folder == '.' || folder.empty?
      [base, folder].reject(&:empty?).join('/')
    rescue
      library_label(root_path)
    end

    def generate_thumbnail(file)
      ext = File.extname(file).downcase
      if ext == '.skm' && @thumb_dir
        hash = Digest::MD5.hexdigest(normalize_path(file))
        thumb_path = File.join(@thumb_dir, "#{hash}.png")
        unless File.exist?(thumb_path)
          begin
            FileUtils.cp(file, thumb_path)
          rescue
          end
        end
        return File.exist?(thumb_path) ? file_uri(thumb_path) : ''
      end
      file_uri(file)
    rescue
      ''
    end

    def save_metadata(path, attrs)
      path = File.expand_path(path.to_s)
      raise 'Materiali nuk ekziston.' unless File.file?(path)
      payload = {
        'code' => attrs['code'].to_s,
        'manufacturer' => attrs['manufacturer'].to_s,
        'collection' => attrs['collection'].to_s,
        'price' => attrs['price'].to_f,
        'tags' => Array(attrs['tags']).map(&:to_s)
      }
      meta_path = "#{path}.armendi.json"
      File.write(meta_path, JSON.pretty_generate(payload), mode: 'w', encoding: 'UTF-8')
      scan_libraries
      payload.merge('ok' => true)
    end

    def metadata_for(file, root_path, name, category, folder)
      raw = {}
      ["#{file}.armendi.json", File.join(File.dirname(file), "#{File.basename(file, File.extname(file))}.armendi.json")].each do |meta_path|
        next unless File.file?(meta_path)
        raw = JSON.parse(File.read(meta_path, encoding: 'UTF-8')) rescue {}
        break unless raw.empty?
      end
      rel = Pathname.new(file).relative_path_from(Pathname.new(root_path)).each_filename.to_a rescue []
      manufacturer = raw['manufacturer'].to_s.strip
      manufacturer = rel.first.to_s if manufacturer.empty? && rel.length > 2
      collection = raw['collection'].to_s.strip
      collection = rel[1].to_s if collection.empty? && rel.length > 2
      code = raw['code'].to_s.strip
      code = name.to_s[/\A([A-Za-z0-9][A-Za-z0-9._-]{1,20})(?:\s|_|-)/, 1].to_s if code.empty?
      tags = Array(raw['tags']).map(&:to_s)
      tags += [category, folder, manufacturer, collection].join(' ').split(/[\\\/_\-\s]+/).reject { |x| x.length < 2 }
      { code: code, manufacturer: manufacturer, collection: collection, price: raw['price'].to_f, tags: tags.uniq.first(24) }
    end

    def apply_material(path, scope = 'instance', orientation: 'horizontal', stretch: true, scale: 1.0, mode: 'stretch')
      scope = scope.to_s == 'definition' ? 'definition' : 'instance'
      orientation = orientation.to_s == 'vertical' ? 'vertical' : 'horizontal'
      scale = scale.to_f
      scale = 1.0 if scale <= 0.0
      model = Sketchup.active_model
      materials = model.materials
      path = File.expand_path(path)
      base_name = File.basename(path, File.extname(path))
      safe_name = base_name.empty? ? 'Material' : base_name
      mat = materials[safe_name] || materials.add(safe_name)
      begin
        mat.texture = path
      rescue => e
        raise "Tekstura nuk u ngarkua: #{e.message}"
      end

      sel = model.selection.to_a
      @last_applied_material = mat
      @last_applied_path = path
      @last_scale = scale
      @last_orientation = orientation
      @last_mode = mode.to_s
      return if sel.empty?

      model.start_operation('Apply Material', true)
      begin
        sel.each do |ent|
          apply_material_to_entity(ent, mat, scope: scope, orientation: orientation, stretch: stretch, scale: scale, mode: mode)
        end
        model.commit_operation
      rescue => e
        model.abort_operation
        raise e
      end
    end



    # Position an existing SketchUp material on explicit entities with the
    # same mapping engine used by Material Finder.
    def position_material_on_entities(entities, mat, orientation: 'horizontal', scale: 1.0, mode: 'stretch', scope: 'definition')
      raise 'Materiali nuk është valid.' unless mat
      orientation = orientation.to_s == 'vertical' ? 'vertical' : 'horizontal'
      mode = mode.to_s == 'real' ? 'real' : 'stretch'
      scale = scale.to_f
      scale = 1.0 if scale <= 0.0
      Array(entities).compact.each do |ent|
        next if ent.respond_to?(:valid?) && !ent.valid?
        apply_material_to_entity(ent, mat, scope: scope.to_s == 'instance' ? 'instance' : 'definition', orientation: orientation, stretch: true, scale: scale, mode: mode)
      end
      @last_applied_material = mat
      @last_scale = scale
      @last_orientation = orientation
      @last_mode = mode
      mat
    end

    # Public bridge for ARMENDI CABINET STUDIO PRO. Applies the same
    # orientation/scale mapping engine used by Material Finder to a caller-
    # supplied list of groups/components/faces without depending on selection.
    def apply_material_to_entities(entities, path, orientation: 'horizontal', scale: 1.0, mode: 'stretch', scope: 'definition')
      orientation = orientation.to_s == 'vertical' ? 'vertical' : 'horizontal'
      mode = mode.to_s == 'real' ? 'real' : 'stretch'
      scale = scale.to_f
      scale = 1.0 if scale <= 0.0
      model = Sketchup.active_model
      path = File.expand_path(path.to_s)
      raise 'Tekstura nuk u gjet.' unless File.file?(path)
      base_name = File.basename(path, File.extname(path))
      safe_name = base_name.empty? ? 'Material' : base_name
      mat = model.materials[safe_name] || model.materials.add(safe_name)
      mat.texture = path
      position_material_on_entities(entities, mat, orientation: orientation, scale: scale, mode: mode, scope: scope)
      @last_applied_path = path
      mat
    end

    def reapply_last_material(orientation: nil, scale: nil, mode: nil, scope: 'instance')
      return unless @last_applied_material
      orientation = (orientation || @last_orientation || 'horizontal').to_s == 'vertical' ? 'vertical' : 'horizontal'
      mode = (mode || @last_mode || 'stretch').to_s == 'real' ? 'real' : 'stretch'
      scale_f = scale.nil? ? (@last_scale || 1.0) : scale.to_f
      scale_f = 1.0 if scale_f <= 0.0
      model = Sketchup.active_model
      sel = model.selection.to_a
      return if sel.empty?
      model.start_operation('Reapply Material Settings', true)
      begin
        sel.each do |ent|
          apply_material_to_entity(ent, @last_applied_material, scope: scope.to_s == 'definition' ? 'definition' : 'instance', orientation: orientation, stretch: true, scale: scale_f, mode: mode)
        end
        @last_scale = scale_f
        @last_orientation = orientation
        @last_mode = mode
        model.commit_operation
      rescue => e
        model.abort_operation
        raise e
      end
    end

    def auto_fit_texture_to_selection(front: true, orientation: 'horizontal')
      model = Sketchup.active_model
      mat = @last_applied_material
      return unless mat
      orientation = orientation.to_s == 'vertical' ? 'vertical' : 'horizontal'
      sel = model.selection.to_a
      model.start_operation('Auto Fit Texture', true)
      begin
        sel.each do |ent|
          case ent
          when Sketchup::Face
            fit_face_material(ent, mat, Geom::Transformation.new, orientation, front)
          when Sketchup::ComponentInstance, Sketchup::Group
            fit_faces_for_container(ent, mat, orientation)
          end
        end
        model.commit_operation
      rescue
        model.abort_operation
      end
    rescue
    end

    private

    def apply_material_to_entity(ent, mat, scope:, orientation:, stretch:, scale:, mode:)
      case ent
      when Sketchup::Face
        ent.material = mat
        ent.back_material = mat
        fit_face_material(ent, mat, Geom::Transformation.new, orientation, true, nil, scale, mode) if stretch
      when Sketchup::ComponentInstance, Sketchup::Group
        container = (scope == 'instance') ? make_unique_container(ent) : ent
        container.material = mat if container.respond_to?(:material=)
        fit_faces_for_container(container, mat, orientation, set_face_material: true, scale: scale, mode: mode) if stretch
      else
        ent.material = mat if ent.is_a?(Sketchup::Drawingelement) && ent.respond_to?(:material=)
      end
    end

    def make_unique_container(ent)
      ent.make_unique if ent.respond_to?(:make_unique)
      ent
    rescue
      ent
    end

    def fit_faces_for_container(container, mat, orientation, set_face_material: false, scale: 1.0, mode: 'stretch')
      tr = container.transformation
      faces = container.definition.entities.grep(Sketchup::Face)
      return if faces.empty?

      faces.each do |face|
        face.material = mat if set_face_material
        face.back_material = mat if set_face_material
      end

      dominant = faces.max_by { |f| begin f.area.to_f rescue 0.0 end }
      return unless dominant
      dominant_normal = dominant.normal.transform(tr)
      dominant_normal.normalize! if dominant_normal.length > 0

      target_faces = faces.select do |face|
        n = face.normal.transform(tr)
        n.normalize! if n.length > 0
        dot = (n.x * dominant_normal.x + n.y * dominant_normal.y + n.z * dominant_normal.z).abs
        dot > 0.985
      end
      target_faces = [dominant] if target_faces.empty?

      bbox_pts = target_faces.flat_map { |f| f.vertices.map { |v| v.position.transform(tr) } }
      bbox_pts = faces.flat_map { |f| f.vertices.map { |v| v.position.transform(tr) } } if bbox_pts.empty?

      target_faces.each do |face|
        fit_face_material(face, mat, tr, orientation, true, bbox_pts, scale, mode)
      end
    end

    def fit_face_material(face, mat, tr, orientation, front, bbox = nil, scale = 1.0, mode = 'stretch')
      verts = face.vertices.map { |v| v.position.transform(tr) }
      bbox ||= verts
      return if verts.length < 3

      normal = face.normal.transform(tr)
      normal.length == 0 ? normal = Geom::Vector3d.new(0, 0, 1) : normal.normalize!
      x_axis = Geom::Vector3d.new(1, 0, 0)
      y_axis = Geom::Vector3d.new(0, 1, 0)
      z_axis = Geom::Vector3d.new(0, 0, 1)

      vertical_axis = project_axis_to_plane(z_axis, normal)
      primary_horizontal = if axis_usable_on_face?(verts, x_axis, normal) && axis_usable_on_face?(verts, y_axis, normal)
                           span_on_axis(verts, x_axis) >= span_on_axis(verts, y_axis) ? x_axis : y_axis
                         elsif axis_usable_on_face?(verts, x_axis, normal)
                           x_axis
                         else
                           y_axis
                         end
      horizontal_axis = project_axis_to_plane(primary_horizontal, normal)
      if vertical_axis.length == 0
        vertical_axis = normal * horizontal_axis
      end
      if horizontal_axis.length == 0
        horizontal_axis = normal * vertical_axis
      end
      horizontal_axis.normalize! if horizontal_axis.length > 0
      vertical_axis.normalize! if vertical_axis.length > 0
      return if horizontal_axis.length == 0 || vertical_axis.length == 0

      u_axis, v_axis = orientation == 'vertical' ? [vertical_axis, horizontal_axis] : [horizontal_axis, vertical_axis]
      bbox_pts = bbox.is_a?(Array) ? bbox : world_points_from_bounds(bbox, Geom::Transformation.new)
      u_min, u_max = min_max_on_axis(bbox_pts, u_axis)
      v_min, v_max = min_max_on_axis(bbox_pts, v_axis)
      if (u_max - u_min).abs < 1e-6 || (v_max - v_min).abs < 1e-6
        u_min, u_max = min_max_on_axis(verts, u_axis)
        v_min, v_max = min_max_on_axis(verts, v_axis)
      end
      return if (u_max - u_min).abs < 1e-6 || (v_max - v_min).abs < 1e-6

      scale = scale.to_f
      scale = 1.0 if scale <= 0.0
      u_span = (u_max - u_min).abs
      v_span = (v_max - v_min).abs

      if mode.to_s == 'real' && mat.texture && mat.texture.respond_to?(:width) && mat.texture.respond_to?(:height)
        tex_w = mat.texture.width.to_f
        tex_h = mat.texture.height.to_f
        tex_w = u_span if tex_w <= 0.0
        tex_h = v_span if tex_h <= 0.0
        rep_u = (u_span / tex_w) * scale
        rep_v = (v_span / tex_h) * scale
        rep_u = 1.0 if rep_u <= 0.0
        rep_v = 1.0 if rep_v <= 0.0

        plane_origin = plane_origin_for_points(verts, normal)
        origin = point_from_uv(u_min, v_min, u_axis, v_axis, plane_origin)
        u_pt   = point_from_uv(u_max, v_min, u_axis, v_axis, plane_origin)
        v_pt   = point_from_uv(u_min, v_max, u_axis, v_axis, plane_origin)
        uv_origin = Geom::Point3d.new(0, 0, 1)
        uv_u = Geom::Point3d.new(rep_u, 0, 1)
        uv_v = Geom::Point3d.new(0, rep_v, 1)
      else
        center_u = (u_min + u_max) / 2.0
        center_v = (v_min + v_max) / 2.0
        half_u = (u_span / scale) / 2.0
        half_v = (v_span / scale) / 2.0
        mu_min = center_u - half_u
        mu_max = center_u + half_u
        mv_min = center_v - half_v
        mv_max = center_v + half_v

        plane_origin = plane_origin_for_points(verts, normal)
        origin = point_from_uv(mu_min, mv_min, u_axis, v_axis, plane_origin)
        u_pt   = point_from_uv(mu_max, mv_min, u_axis, v_axis, plane_origin)
        v_pt   = point_from_uv(mu_min, mv_max, u_axis, v_axis, plane_origin)
        uv_origin = Geom::Point3d.new(0, 0, 1)
        uv_u      = Geom::Point3d.new(1, 0, 1)
        uv_v      = Geom::Point3d.new(0, 1, 1)
      end

      mapping = [origin, uv_origin, u_pt, uv_u, v_pt, uv_v]
      face.position_material(mat, mapping, front)
      face.position_material(mat, mapping, false) rescue nil
    rescue
      nil
    end

    def transformed_bounds(bounds, tr)
      pts = []
      8.times { |i| pts << bounds.corner(i).transform(tr) }
      pts
    end

    def world_points_from_bounds(bounds, tr)
      pts = []
      8.times { |i| pts << bounds.corner(i).transform(tr) }
      pts
    end

    def axis_usable_on_face?(verts, axis, normal)
      proj = project_axis_to_plane(axis, normal)
      proj.length > 1e-6 && span_on_axis(verts, proj) > 1e-6
    end

    def span_on_axis(points, axis)
      axis = axis.clone
      axis.normalize! if axis.length > 0
      min_v, max_v = min_max_on_axis(points, axis)
      max_v - min_v
    end

    def min_max_on_axis(points, axis)
      vals = points.map { |pt| pt.x * axis.x + pt.y * axis.y + pt.z * axis.z }
      [vals.min.to_f, vals.max.to_f]
    end

    def point_from_uv(u_val, v_val, u_axis, v_axis, origin = Geom::Point3d.new(0, 0, 0))
      Geom::Point3d.new(
        origin.x + u_axis.x * u_val + v_axis.x * v_val,
        origin.y + u_axis.y * u_val + v_axis.y * v_val,
        origin.z + u_axis.z * u_val + v_axis.z * v_val
      )
    end

    def plane_origin_for_points(points, normal)
      ref = points.first || Geom::Point3d.new(0, 0, 0)
      n = normal.clone
      n.normalize! if n.length > 0
      return ref if n.length == 0
      d = ref.x * n.x + ref.y * n.y + ref.z * n.z
      Geom::Point3d.new(n.x * d, n.y * d, n.z * d)
    end

    def project_axis_to_plane(axis, normal)
      a = axis.clone
      n = normal.clone
      a.normalize! if a.length > 0
      n.normalize! if n.length > 0
      dot = a.x * n.x + a.y * n.y + a.z * n.z
      Geom::Vector3d.new(a.x - n.x * dot, a.y - n.y * dot, a.z - n.z * dot)
    end

    def normalize_path(path)
      path.to_s.tr('\\', '/').gsub(%r{/+}, '/')
    end

    def file_uri(path)
      p = File.expand_path(path).tr('\\', '/')
      p = p.sub(%r{\A([A-Za-z]):}) { "/#{$1}:" }
      escaped = p.split('/').map { |seg| seg.gsub('%', '%25').gsub(' ', '%20').gsub('#', '%23') }.join('/')
      "file://#{escaped}"
    end

    def load_cache
      @materials = []
      return unless @cache_file && File.exist?(@cache_file)
      data = JSON.parse(File.read(@cache_file)) rescue {}
      items = Array(data['materials'])
      @materials = items.map do |item|
        path = item['path'].to_s
        next unless path != '' && File.exist?(path)
        MaterialInfo.new(
          path,
          item['name'].to_s,
          item['category'].to_s,
          item['size'].to_i,
          item['thumbnail'].to_s,
          item['folder'].to_s,
          item['mtime'].to_i,
          item['code'].to_s,
          item['manufacturer'].to_s,
          item['collection'].to_s,
          item['price'].to_f,
          Array(item['tags'])
        )
      end.compact
    rescue
      @materials = []
    end

    def save_cache
      return unless @cache_file
      payload = {
        'materials' => @materials.map do |item|
          {
            'path' => item.path,
            'name' => item.name,
            'category' => item.category,
            'size' => item.size.to_i,
            'thumbnail' => item.thumbnail.to_s,
            'folder' => item.folder.to_s,
            'mtime' => item.mtime.to_i,
            'code' => item.code.to_s,
            'manufacturer' => item.manufacturer.to_s,
            'collection' => item.collection.to_s,
            'price' => item.price.to_f,
            'tags' => Array(item.tags)
          }
        end
      }
      File.write(@cache_file, JSON.pretty_generate(payload))
    rescue
    end
  end
end
