# frozen_string_literal: true

require 'sketchup'
require 'pathname'
require 'digest/md5'
require 'json'
require 'fileutils'

module ArmendComponentFinder
  class ComponentManager
    ComponentInfo = Struct.new(:path, :name, :category, :size, :thumbnail_data, :folder, :mtime, :code, :manufacturer, :tags, :dimensions, :smart_collection) do
      def to_h
        {
          path: path,
          name: name,
          category: category,
          size_kb: size.nil? ? nil : (size / 1024.0).round(1),
          thumbnail: thumbnail_data,
          folder: folder,
          code: code.to_s,
          manufacturer: manufacturer.to_s,
          tags: Array(tags),
          dimensions: dimensions || {},
          smart_collection: smart_collection.to_s
        }
      end
    end

    attr_reader :components

    def initialize(settings, thumb_dir, cache_file = nil)
      @settings = settings
      @thumb_dir = thumb_dir
      @cache_file = cache_file
      @components = []
      FileUtils.mkdir_p(@thumb_dir) unless Dir.exist?(@thumb_dir)
      load_cache
      if @settings.auto_scan?
        performance = @settings.to_h.fetch('performance_mode', true)
        scan_libraries if !performance || @components.empty?
      end
      merge_integrated_components!
    end

    def scan_libraries
      old_cache = {}
      @components.each do |comp|
        old_cache[normalize_path(comp.path)] = comp
      end

      scanned = []
      libs = @settings.libraries
      libs.each do |lib_path|
        next unless lib_path && !lib_path.empty? && File.directory?(lib_path)
        Dir.glob(File.join(lib_path, '**', '*.skp')).each do |file|
          next unless File.file?(file)
          normalized = normalize_path(file)
          stat = File.stat(file) rescue nil
          size = stat ? stat.size : (File.size?(file) || 0)
          mtime = stat ? stat.mtime.to_i : 0
          cached = old_cache[normalized]
          if cached && cached.size.to_i == size.to_i && cached.mtime.to_i == mtime.to_i && cached.thumbnail_data.to_s != ''
            scanned << cached
          else
            comp = build_component_info(lib_path, file, size: size, mtime: mtime)
            scanned << comp if comp
          end
        end
      end
      @components = scanned
      save_cache
      merge_integrated_components!
      @components
    end

    def build_component_info(root_path, file, size: nil, mtime: nil)
      name = File.basename(file, '.skp')
      size ||= File.size?(file) || 0
      mtime ||= (File.mtime(file).to_i rescue 0)
      category = determine_category(root_path, file)
      thumbnail_data = generate_thumbnail(file)
      folder = determine_folder(root_path, file)
      meta = metadata_for(file, root_path, name, category, folder)
      ComponentInfo.new(file, name, category, size, thumbnail_data, folder, mtime, meta[:code], meta[:manufacturer], meta[:tags], meta[:dimensions], meta[:smart_collection])
    rescue
      nil
    end

    def determine_category(root_path, file)
      root = Pathname.new(root_path)
      relative = Pathname.new(file).relative_path_from(root)
      parts = relative.each_filename.to_a
      parts.length > 1 ? parts.first.to_s : 'General'
    rescue
      'General'
    end

    def determine_folder(root_path, file)
      root = Pathname.new(root_path)
      relative = Pathname.new(file).relative_path_from(root)
      folder = relative.dirname
      folder = '' if folder.to_s == '.'
      folder.to_s
    rescue
      ''
    end

    def generate_thumbnail(file)
      hash = Digest::MD5.hexdigest(normalize_path(file))
      thumb_path = File.join(@thumb_dir, "#{hash}.png")
      unless File.exist?(thumb_path)
        begin
          Sketchup.save_thumbnail(file, thumb_path)
        rescue
        end
      end
      return '' unless File.exist?(thumb_path)
      file_uri(thumb_path)
    end

    def place_component(path)
      if integrated_virtual_path?(path)
        return ::ArmendiCabinetStudioPro::IntegrationBridge.place_virtual_component(path)
      end
      model = Sketchup.active_model
      defs  = model.definitions
      normalized_path = normalize_path(path)
      comp_def = defs.find do |cdef|
        next false if cdef.group?
        cdef.path && normalize_path(cdef.path) == normalized_path
      end
      if comp_def
        tag_definition(comp_def, path)
        model.place_component(comp_def, false)
      else
        comp_def = defs.load(path)
        tag_definition(comp_def, path)
        model.place_component(comp_def, false)
      end
    end

    def insert_scaled_component(path, width = nil, depth = nil, height = nil)
      if integrated_virtual_path?(path)
        return ::ArmendiCabinetStudioPro::IntegrationBridge.insert_virtual_component(path, width, depth, height)
      end
      model = Sketchup.active_model
      defs  = model.definitions
      normalized_path = normalize_path(path)
      comp_def = defs.find do |cdef|
        next false if cdef.group?
        cdef.path && normalize_path(cdef.path) == normalized_path
      end
      comp_def ||= defs.load(path)
      tag_definition(comp_def, path)
      bounds = comp_def.bounds
      # Armendi furniture convention used across the plugin:
      # X = depth, Y = width, Z = height.
      base_depth  = bounds.width.to_f
      base_width  = bounds.height.to_f
      base_height = bounds.depth.to_f
      cm_to_in = 1.0 / 2.54
      target_w = width.to_f > 0 ? width.to_f * cm_to_in : nil
      target_d = depth.to_f > 0 ? depth.to_f * cm_to_in : nil
      target_h = height.to_f > 0 ? height.to_f * cm_to_in : nil
      sx = (target_d && base_depth > 0) ? (target_d / base_depth) : 1.0
      sy = (target_w && base_width > 0) ? (target_w / base_width) : 1.0
      sz = (target_h && base_height > 0) ? (target_h / base_height) : 1.0
      model.start_operation('Insert Scaled Component', true)
      begin
        inst = model.active_entities.add_instance(comp_def, Geom::Transformation.new)
        if defined?(::ArmendiCabinetStudioPro::IntegrationBridge)
          ::ArmendiCabinetStudioPro::IntegrationBridge.adopt_library_instance(inst, path)
        end
        bb = inst.bounds
        center = bb.center
        base_origin = Geom::Point3d.new(center.x, center.y, bb.min.z)
        sc_xy = Geom::Transformation.scaling(center, sx, sy, 1.0)
        sc_z  = Geom::Transformation.scaling(base_origin, 1.0, 1.0, sz)
        inst.transformation = sc_z * sc_xy * inst.transformation
        model.selection.clear
        model.selection.add(inst)
        model.commit_operation
        inst
      rescue => e
        model.abort_operation
        raise e
      end
    end


    # Stores stable source metadata directly on the ComponentDefinition.
    # ARMENDI OFFER PRO uses these attributes to identify components in the
    # SketchUp model even after they have been moved, rotated or renamed.
    def tag_definition(comp_def, path)
      return comp_def unless comp_def
      normalized = normalize_path(path)
      info = @components.find { |item| normalize_path(item.path) == normalized } rescue nil
      begin
        comp_def.set_attribute('ArmendiLibrary', 'source_path', File.expand_path(path.to_s))
        comp_def.set_attribute('ArmendiLibrary', 'display_name', info ? info.name.to_s : File.basename(path.to_s, '.skp'))
        comp_def.set_attribute('ArmendiLibrary', 'category', info ? info.category.to_s : '')
        comp_def.set_attribute('ArmendiLibrary', 'folder', info ? info.folder.to_s : '')
        comp_def.set_attribute('ArmendiLibrary', 'code', info ? info.code.to_s : '')
        comp_def.set_attribute('ArmendiLibrary', 'manufacturer', info ? info.manufacturer.to_s : '')
        comp_def.set_attribute('ArmendiLibrary', 'tags', info ? Array(info.tags).join(',') : '')
        comp_def.set_attribute('ArmendiLibrary', 'smart_collection', info ? info.smart_collection.to_s : '')
        comp_def.set_attribute('ArmendiLibrary', 'tag_version', 2)
        if defined?(::ArmendiCabinetStudioPro::IntegrationBridge)
          ::ArmendiCabinetStudioPro::IntegrationBridge.adopt_library_definition(comp_def, path)
        end
      rescue
      end
      comp_def
    end

    def metadata_for(file, root_path, name, category, folder)
      sidecar_candidates = ["#{file}.armendi.json", File.join(File.dirname(file), "#{File.basename(file, '.skp')}.armendi.json")]
      raw = {}
      sidecar_candidates.each do |meta_path|
        next unless File.file?(meta_path)
        raw = JSON.parse(File.read(meta_path, encoding: 'UTF-8')) rescue {}
        break unless raw.empty?
      end
      code = raw['code'].to_s.strip
      code = name.to_s[/\A([A-Za-z0-9][A-Za-z0-9._-]{1,20})(?:\s|_|-)/, 1].to_s if code.empty?
      manufacturer = raw['manufacturer'].to_s.strip
      if manufacturer.empty?
        rel = Pathname.new(file).relative_path_from(Pathname.new(root_path)).each_filename.to_a rescue []
        manufacturer = rel.first.to_s if rel.length > 2
      end
      tags = Array(raw['tags']).map(&:to_s)
      tags += [category, folder].join(' ').split(/[\\\/_\-\s]+/).reject { |x| x.length < 2 }
      tags = tags.map(&:strip).reject(&:empty?).uniq.first(24)
      dimensions = raw['dimensions'].is_a?(Hash) ? raw['dimensions'] : dimensions_from_name(name)
      smart = raw['collection'].to_s.strip
      smart = smart_collection_for(name, folder, category) if smart.empty?
      { code: code, manufacturer: manufacturer, tags: tags, dimensions: dimensions, smart_collection: smart }
    end

    def dimensions_from_name(name)
      m = name.to_s.match(/(\d{2,4})\s*[xX×]\s*(\d{2,4})(?:\s*[xX×]\s*(\d{2,4}))?/)
      return {} unless m
      vals = [m[1], m[2], m[3]].compact.map(&:to_i)
      vals.length == 3 ? { 'width_mm' => vals[0], 'depth_mm' => vals[1], 'height_mm' => vals[2] } : { 'width_mm' => vals[0], 'height_mm' => vals[1] }
    end

    def smart_collection_for(name, folder, category)
      text = [name, folder, category].join(' ').downcase
      return 'Kolona' if text =~ /kolon|column|tall|pantry/
      return 'Poshtë' if text =~ /posht|base|lower/
      return 'Lartë' if text =~ /lart|wall|upper|hanging/
      return 'Ishuj' if text =~ /ishull|island/
      return 'Frigorifer' if text =~ /frigor|fridge|refriger/
      return 'Furra' if text =~ /furr|oven|microwave|mikro/
      return 'Lavaman' if text =~ /lavaman|sink/
      return 'Këndore' if text =~ /kend|kënd|corner/
      return 'Sirtarë' if text =~ /sirtar|drawer/
      'Tjera'
    end

    def integrated_virtual_path?(path)
      defined?(::ArmendiCabinetStudioPro::IntegrationBridge) &&
        ::ArmendiCabinetStudioPro::IntegrationBridge.virtual_component_path?(path)
    rescue
      false
    end

    def merge_integrated_components!
      return @components unless defined?(::ArmendiCabinetStudioPro::IntegrationBridge)
      rows = ::ArmendiCabinetStudioPro::IntegrationBridge.component_finder_rows
      existing = {}
      @components.each { |c| existing[c.path.to_s] = true }
      rows.each do |row|
        next if existing[row[:path].to_s]
        thumb = row[:thumbnail].to_s
        begin
          if thumb.empty? && File.file?(row[:path].to_s) && !integrated_virtual_path?(row[:path].to_s)
            thumb = generate_thumbnail(row[:path].to_s).to_s
          end
        rescue
        end
        @components << ComponentInfo.new(
          row[:path], row[:name], row[:category], 0, thumb,
          row[:folder], 0, row[:code], row[:manufacturer], row[:tags],
          row[:dimensions], row[:smart_collection]
        )
      end
      @components
    rescue
      @components
    end

    private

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
      @components = []
      return unless @cache_file && File.exist?(@cache_file)
      data = JSON.parse(File.read(@cache_file)) rescue {}
      items = Array(data['components'])
      @components = items.map do |item|
        path = item['path'].to_s
        next unless path != '' && File.exist?(path)
        ComponentInfo.new(
          path,
          item['name'].to_s,
          item['category'].to_s,
          item['size'].to_i,
          item['thumbnail'].to_s,
          item['folder'].to_s,
          item['mtime'].to_i,
          item['code'].to_s,
          item['manufacturer'].to_s,
          Array(item['tags']),
          item['dimensions'].is_a?(Hash) ? item['dimensions'] : {},
          item['smart_collection'].to_s
        )
      end.compact
    rescue
      @components = []
    end

    def save_cache
      return unless @cache_file
      payload = {
        'components' => @components.map do |item|
          {
            'path' => item.path,
            'name' => item.name,
            'category' => item.category,
            'size' => item.size.to_i,
            'thumbnail' => item.thumbnail_data.to_s,
            'folder' => item.folder.to_s,
            'mtime' => item.mtime.to_i,
            'code' => item.code.to_s,
            'manufacturer' => item.manufacturer.to_s,
            'tags' => Array(item.tags),
            'dimensions' => item.dimensions || {},
            'smart_collection' => item.smart_collection.to_s
          }
        end
      }
      File.write(@cache_file, JSON.pretty_generate(payload))
    rescue
    end
  end
end
