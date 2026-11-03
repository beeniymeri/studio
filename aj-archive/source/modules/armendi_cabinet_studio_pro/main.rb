# encoding: UTF-8
require 'sketchup.rb'
require 'digest/sha1'
require 'base64'
require 'json'

# Load AJ Cabinet as an embedded engine: keep its observers and production logic,
# but suppress its standalone menu/toolbar so the user sees one unified plugin.
module AJCabinetProductionSystem
  EMBEDDED_MODE = true unless const_defined?(:EMBEDDED_MODE)
end
require_relative 'aj_cabinet/main'
require_relative 'aj_cnc_studio/main'

# Reuse Library Studio's licensed vendor modules without loading its standalone UI.
require_relative 'library_studio/license_manager'
require_relative 'library_studio/vendor_loader'
require_relative 'wardrobe_designer_pro'
require_relative 'door_editor_pro'
require_relative 'corner_cabinet_editor_pro'
require_relative 'custom_cabinet_part_editor_pro'
require_relative 'under_stairs_studio_pro'
require_relative 'user_component_library'

module ArmendiCabinetStudioPro
  extend self

  EXTENSION_NAME = 'ARMENDI CABINET STUDIO PRO'.freeze unless const_defined?(:EXTENSION_NAME)
  EXTENSION_VERSION = '5.6.116'.freeze unless const_defined?(:EXTENSION_VERSION)
  ICON_DIR = File.join(__dir__, 'library_studio', 'assets', 'pro_icons').freeze
  AJ_ICON_DIR = File.join(__dir__, 'aj_cabinet', 'icons').freeze

  # Deep integration layer shared by AJ Cabinet and Armendi Component Finder.
  # AJ catalog items are exposed as virtual Finder components (no duplicate SKP files),
  # while external Finder components are adopted into AJ Cabinet metadata so both
  # editors can work on the same object in the SketchUp model.
  module IntegrationBridge
    extend self

    VIRTUAL_PREFIX = 'ajcabinet://'.freeze

    def aj
      ::AJCabinetProductionSystem
    end

    def virtual_component_path?(path)
      path.to_s.start_with?(VIRTUAL_PREFIX)
    end

    def parse_virtual_path(path)
      raw = path.to_s.sub(VIRTUAL_PREFIX, '')
      source, code = raw.split('/', 2)
      source = source.to_s.downcase
      source = 'catalog' unless %w[catalog gola].include?(source)
      [source, code.to_s]
    end

    def file_uri(path)
      p = File.expand_path(path.to_s).tr('\\', '/')
      p = p.sub(/\A([A-Za-z]):/) { "/#{$1}:" }
      "file://#{p.gsub(' ', '%20')}"
    rescue
      ''
    end

    # Generic icon used only as a last-resort fallback. Real AJ Cabinet
    # thumbnails are generated lazily from each parametric JSON model so the
    # Component Finder shows the cabinet itself, not the orange AJ icon.
    def virtual_thumbnail_icon
      @virtual_thumbnail_icon ||= begin
        icon = File.join(ArmendiCabinetStudioPro::AJ_ICON_DIR, 'aj_catalog_64.png')
        File.file?(icon) ? file_uri(icon) : ''
      end
    end

    def preview_hex(hex, factor = 1.0)
      value = hex.to_s.strip
      value = '#D8DEE8' unless value.match?(/\A#[0-9A-Fa-f]{6}\z/)
      rgb = [value[1,2], value[3,2], value[5,2]].map { |v| v.to_i(16) }
      out = rgb.map do |c|
        n = if factor >= 1.0
              c + ((255 - c) * (factor - 1.0))
            else
              c * factor
            end
        [[n.round, 0].max, 255].min
      end
      format('#%02X%02X%02X', *out)
    rescue
      '#D8DEE8'
    end

    def virtual_payload_for_preview(path)
      source, code = parse_virtual_path(path)
      raw_index = source == 'gola' ? aj.raw_gola_index : aj.raw_catalog_index
      item = Array(raw_index['items']).find { |row| row['code'].to_s == code.to_s }
      return [nil, nil] unless item
      file_name = item['file'].to_s
      json_path = source == 'gola' ? aj.gola_path(file_name) : aj.template_path(file_name)
      payload = File.file?(json_path) ? JSON.parse(File.read(json_path, encoding: 'UTF-8')) : nil
      # GOLA database uses a compact CAD schema: p[] entries store
      # size=[depth,width,height] and translation=[depth,width,z]. Convert it
      # to the same 8-vertex box format used by the standard AJ catalog so the
      # preview engine shows the actual handleless geometry too.
      if payload && !payload['boxes'].is_a?(Array) && payload['p'].is_a?(Array)
        payload = payload.dup
        payload['boxes'] = Array(payload['p']).map do |part|
          origin = Array(part['o'] || [0,0,0]).map(&:to_f)
          size = Array(part['s']).map(&:to_f)
          pos = Array(part['t']).map(&:to_f)
          next unless origin.length >= 3 && size.length >= 3 && pos.length >= 3
          depth, width, height = size
          local = [
            [origin[0], origin[1], origin[2]],
            [origin[0] + depth, origin[1], origin[2]],
            [origin[0] + depth, origin[1] + width, origin[2]],
            [origin[0], origin[1] + width, origin[2]],
            [origin[0], origin[1], origin[2] + height],
            [origin[0] + depth, origin[1], origin[2] + height],
            [origin[0] + depth, origin[1] + width, origin[2] + height],
            [origin[0], origin[1] + width, origin[2] + height]
          ]
          rad = part['a'].to_f * Math::PI / 180.0
          ca = Math.cos(rad)
          sa = Math.sin(rad)
          # Same normalization as AJ build_gola_definition:
          # historical compact JSON X=depth/Y=width -> preview X=width/Y=depth.
          vertices = local.map do |x, y, z|
            xr = x * ca - y * sa + pos[0]
            yr = x * sa + y * ca + pos[1]
            [yr, xr, z + pos[2]]
          end
          rgb = Array(part['m']).first(3).map(&:to_i)
          color = if rgb.length == 3
                    format('#%02X%02X%02X', *rgb.map { |c| [[c, 0].max, 255].min })
                  else
                    '#D8DEE8'
                  end
          {
            'code' => part['c'].to_s,
            'label' => part['n'].to_s,
            'role' => part['r'].to_s,
            'color' => color,
            'v' => vertices
          }
        end.compact
      end
      [item, payload]
    rescue
      [nil, nil]
    end

    def preview_project(point)
      x, y, z = Array(point).map(&:to_f)
      [x + (y * 0.42), -z - (y * 0.24)]
    end

    def virtual_preview_svg(path)
      item, payload = virtual_payload_for_preview(path)
      return '' unless item && payload
      boxes = Array(payload['boxes'])
      return '' if boxes.empty?

      # Keep the model faithful but cap pathological accessory-heavy models so
      # scrolling the library remains instant. Fronts/GOLA/glass are retained.
      if boxes.length > 120
        important, normal = boxes.partition do |box|
          role = box['role'].to_s.downcase
          role =~ /front|door|drawer|glass|gola|profile|handle|plinth|side|bottom|top|shelf/
        end
        boxes = (important + normal).first(120)
      end

      infos = []
      all_points = []
      boxes.each_with_index do |box, idx|
        verts = Array(box['v']).first(8)
        next unless verts.length == 8 && verts.all? { |v| Array(v).length >= 3 }
        pts = verts.map { |v| preview_project(v) }
        all_points.concat(pts)
        ys = verts.map { |v| v[1].to_f }
        zs = verts.map { |v| v[2].to_f }
        role = box['role'].to_s
        infos << {
          index: idx,
          box: box,
          points: pts,
          cy: ys.sum / ys.length.to_f,
          cz: zs.sum / zs.length.to_f,
          front_priority: (role.downcase =~ /front|door|drawer|glass|gola|profile|handle/ ? 1 : 0)
        }
      end
      return '' if infos.empty? || all_points.empty?

      xs = all_points.map(&:first)
      ys = all_points.map(&:last)
      min_x, max_x = xs.minmax
      min_y, max_y = ys.minmax
      span_x = [max_x - min_x, 1.0].max
      span_y = [max_y - min_y, 1.0].max
      view_w = 300.0
      view_h = 220.0
      pad = 16.0
      scale = [[(view_w - pad * 2.0) / span_x, (view_h - pad * 2.0) / span_y].min, 0.001].max
      obj_w = span_x * scale
      obj_h = span_y * scale
      off_x = pad + ((view_w - pad * 2.0 - obj_w) / 2.0) - min_x * scale
      off_y = pad + ((view_h - pad * 2.0 - obj_h) / 2.0) - min_y * scale
      transform = lambda { |pt| [pt[0] * scale + off_x, pt[1] * scale + off_y] }
      poly = lambda do |pts|
        pts.map { |pt| transform.call(pt).map { |v| format('%.2f', v) }.join(',') }.join(' ')
      end

      # Draw back-to-front so doors, drawers and GOLA profiles remain visible.
      infos.sort_by! { |info| [-info[:cy], info[:cz], info[:front_priority]] }
      faces = []
      infos.each do |info|
        box = info[:box]
        p = info[:points]
        role = box['role'].to_s.downcase
        base = box['color'].to_s
        # Default industrial preview: panels/fronts/back are white; GOLA, glass and
        # technical hardware keep their functional finish/colour.
        unless role =~ /gola|profile|glass|hardware|hinge|handle|leg|appliance/
          base = '#FFFFFF'
        end
        base = '#E7C98B' if role =~ /front|door|drawer/ && !base.match?(/\A#[0-9A-Fa-f]{6}\z/)
        base = '#D8DEE8' unless base.match?(/\A#[0-9A-Fa-f]{6}\z/)
        opacity = role.include?('glass') ? 0.48 : 0.98
        stroke = role =~ /front|door|drawer|gola|profile/ ? '#475569' : '#64748B'
        stroke_w = role =~ /front|door|drawer|gola|profile/ ? 0.85 : 0.55
        # Original AJ box vertex convention:
        # 0..3 bottom loop, 4..7 top loop; y=min is cabinet front.
        top_face   = [p[4], p[5], p[6], p[7]]
        side_face  = [p[1], p[2], p[6], p[5]]
        front_face = [p[0], p[1], p[5], p[4]]
        faces << %(<polygon points="#{poly.call(top_face)}" fill="#{preview_hex(base, 1.10)}" fill-opacity="#{opacity}" stroke="#{stroke}" stroke-width="#{stroke_w}" stroke-linejoin="round"/> )
        faces << %(<polygon points="#{poly.call(side_face)}" fill="#{preview_hex(base, 0.84)}" fill-opacity="#{opacity}" stroke="#{stroke}" stroke-width="#{stroke_w}" stroke-linejoin="round"/> )
        faces << %(<polygon points="#{poly.call(front_face)}" fill="#{base}" fill-opacity="#{opacity}" stroke="#{stroke}" stroke-width="#{stroke_w}" stroke-linejoin="round"/> )
      end

      code = item['code'].to_s
      gola_badge = item['gola'] ? '<g transform="translate(16 15)"><rect width="54" height="20" rx="10" fill="#111827" fill-opacity=".78"/><text x="27" y="13.5" text-anchor="middle" font-family="Arial,sans-serif" font-size="9" font-weight="700" fill="#F8FAFC">GOLA</text></g>' : ''
      <<~SVG
        <svg xmlns="http://www.w3.org/2000/svg" width="300" height="220" viewBox="0 0 300 220">
          <defs>
            <linearGradient id="bg" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stop-color="#F8FAFC"/><stop offset="1" stop-color="#E9EEF5"/>
            </linearGradient>
            <filter id="shadow" x="-20%" y="-20%" width="140%" height="150%"><feDropShadow dx="0" dy="5" stdDeviation="5" flood-color="#0F172A" flood-opacity=".16"/></filter>
          </defs>
          <rect width="300" height="220" rx="12" fill="url(#bg)"/>
          <ellipse cx="154" cy="197" rx="101" ry="10" fill="#334155" fill-opacity=".11"/>
          <g filter="url(#shadow)">#{faces.join}</g>
          #{gola_badge}
          <text x="286" y="207" text-anchor="end" font-family="Arial,sans-serif" font-size="8" font-weight="700" fill="#64748B">#{code.gsub('&','&amp;').gsub('<','&lt;').gsub('>','&gt;')}</text>
        </svg>
      SVG
    rescue
      ''
    end

    # A few wardrobe catalog rows are backed by real reference .SKP masters
    # rather than parametric boxes. For those, ask SketchUp for the native
    # component thumbnail and cache it in Finder's thumbnail folder.
    def reference_model_thumbnail(path)
      item, payload = virtual_payload_for_preview(path)
      return '' unless item && payload
      ref_code = payload['reference_wardrobe_code'].to_s
      return '' if ref_code.empty?
      refs = aj.const_defined?(:WARDROBE_REFERENCE_MODELS) ? aj.const_get(:WARDROBE_REFERENCE_MODELS) : {}
      ref = refs[ref_code]
      skp_path = ref.is_a?(Hash) ? ref['file'].to_s : ''
      return '' unless File.file?(skp_path)

      thumb_dir = if defined?(::ArmendComponentFinder::THUMB_DIR)
                    ::ArmendComponentFinder::THUMB_DIR
                  else
                    File.join(__dir__, 'library_studio', 'vendor', 'armend_component_finder', 'armend_component_finder', 'data', 'thumbnails')
                  end
      Dir.mkdir(thumb_dir) unless Dir.exist?(thumb_dir)
      thumb_path = File.join(thumb_dir, "ajref_#{Digest::SHA1.hexdigest(path.to_s)}.png")
      unless File.file?(thumb_path)
        begin
          Sketchup.save_thumbnail(skp_path, thumb_path)
        rescue
          return ''
        end
      end
      File.file?(thumb_path) ? file_uri(thumb_path) : ''
    rescue
      ''
    end

    def virtual_thumbnail(path = nil)
      return virtual_thumbnail_icon unless path && virtual_component_path?(path)
      key = path.to_s
      @virtual_thumbnail_cache ||= {}
      return @virtual_thumbnail_cache[key] if @virtual_thumbnail_cache.key?(key)

      # Prefer the native .SKP thumbnail for reference-master wardrobes; all
      # other AJ/GOLA items are rendered from their actual parametric geometry.
      data = reference_model_thumbnail(key)
      if data.to_s.empty?
        svg = virtual_preview_svg(key)
        data = if svg.to_s.empty?
                 virtual_thumbnail_icon
               else
                 "data:image/svg+xml;base64,#{Base64.strict_encode64(svg)}"
               end
      end
      @virtual_thumbnail_cache[key] = data
      @virtual_thumbnail_order ||= []
      @virtual_thumbnail_order << key
      # Bound memory use while keeping recently viewed cabinets instant.
      while @virtual_thumbnail_order.length > 600
        old = @virtual_thumbnail_order.shift
        @virtual_thumbnail_cache.delete(old)
      end
      data
    rescue
      virtual_thumbnail_icon
    end

    def smart_collection(category, name)
      text = [category, name].join(' ').downcase
      return 'Kolona' if text =~ /kolon|frigor|tall/
      return 'Poshtë' if text =~ /baz[eë]|posht|base/
      return 'Lartë' if text =~ /lart|wall|upper/
      return 'Këndore' if text =~ /k[eë]nd|corner/
      return 'Sirtarë' if text =~ /sirtar|drawer/
      'AJ Cabinet'
    end

    def component_finder_rows
      @component_finder_rows ||= begin
        rows = []
        [['catalog', aj.raw_catalog_index], ['gola', aj.raw_gola_index]].each do |source, db|
          Array(db['items']).each do |item|
            code = item['code'].to_s
            next if code.empty?
            category = item['category'].to_s
            name = item['name'].to_s.empty? ? code : item['name'].to_s
            family = source == 'gola' ? 'KORPUSE GOLA' : 'KORPUSE STANDARDE'
            family_tag = source == 'gola' ? 'GOLA' : 'STANDARD'
            rows << {
              path: "#{VIRTUAL_PREFIX}#{source}/#{code}",
              name: name,
              category: "#{family_tag} — #{category}",
              folder: "AJ Cabinet Production/#{family}/#{category}",
              code: code,
              manufacturer: 'Armend Jetishi Edition',
              tags: ['AJ Cabinet', family, family_tag, source, category, item['type'].to_s, code].reject(&:empty?).uniq,
              dimensions: {
                'width_mm' => item['w'].to_f,
                'depth_mm' => item['d'].to_f,
                'height_mm' => item['h'].to_f
              },
              smart_collection: "#{family_tag} • #{smart_collection(category, name)}",
              thumbnail: '' # generated lazily from the real AJ cabinet geometry
            }
          end
        end
        rows.freeze
      end
    end


    # Component Finder is the visible source-of-truth for the cabinet database.
    # The built-in AJ JSON indexes remain only as the parametric generator backend.
    def ensure_component_finder_loaded
      unless defined?(::ArmendComponentFinder)
        ::ArmendiEditionDizajni3D::VendorLoader.load_component_finder if defined?(::ArmendiEditionDizajni3D::VendorLoader)
      end
      defined?(::ArmendComponentFinder) ? ::ArmendComponentFinder : nil
    rescue
      nil
    end

    def component_finder_manager
      mod = ensure_component_finder_loaded
      return nil unless mod
      return mod.component_manager if mod.respond_to?(:component_manager)
      mod.instance_variable_get(:@component_manager)
    rescue
      nil
    end

    def invalidate_finder_indexes!
      @finder_catalog_index = nil
      @finder_gola_index = nil
      @finder_definition_cache = {}
      true
    end

    def finder_component_code(comp)
      path = comp.path.to_s
      if virtual_component_path?(path)
        _source, code = parse_virtual_path(path)
        return code
      end
      original = comp.code.to_s.strip
      base = original.empty? ? File.basename(path, '.skp') : original
      safe = base.gsub(/[^A-Za-z0-9._-]+/, '-').gsub(/\A-+|-+\z/, '')
      safe = 'COMP' if safe.empty?
      "CF-#{safe[0, 36]}-#{Digest::SHA1.hexdigest(path)[0, 8]}"
    rescue
      "CF-#{Digest::SHA1.hexdigest(comp.path.to_s)[0, 10]}"
    end

    def finder_component_to_aj_item(comp)
      path = comp.path.to_s
      dims = comp.dimensions.is_a?(Hash) ? comp.dimensions : {}
      if virtual_component_path?(path)
        source, code = parse_virtual_path(path)
        raw = source == 'gola' ? aj.raw_gola_index : aj.raw_catalog_index
        original = Array(raw['items']).find { |x| x['code'].to_s == code }
        return nil unless original
        row = original.dup
        row['finder_path'] = path
        row['finder_provider'] = 'component_finder'
        row['finder_folder'] = comp.folder.to_s
        row['finder_manufacturer'] = comp.manufacturer.to_s
        return row
      end

      width = dims['width_mm'].to_f
      depth = dims['depth_mm'].to_f
      height = dims['height_mm'].to_f
      category = comp.category.to_s.strip
      category = comp.smart_collection.to_s.strip if category.empty?
      category = 'Component Finder' if category.empty?
      description_bits = []
      description_bits << comp.folder.to_s unless comp.folder.to_s.empty?
      description_bits << comp.manufacturer.to_s unless comp.manufacturer.to_s.empty?
      description_bits << 'Komponent i lexuar direkt nga Component Finder'
      {
        'code' => finder_component_code(comp),
        'finder_original_code' => comp.code.to_s,
        'category' => category,
        'name' => comp.name.to_s.empty? ? File.basename(path, '.skp') : comp.name.to_s,
        'description' => description_bits.join(' • '),
        'type' => comp.smart_collection.to_s.empty? ? 'Component Finder' : comp.smart_collection.to_s,
        'file' => '',
        'w' => width,
        'h' => height,
        'd' => depth,
        'gola' => false,
        'finder_path' => path,
        'finder_provider' => 'component_finder',
        'finder_folder' => comp.folder.to_s,
        'finder_manufacturer' => comp.manufacturer.to_s,
        'finder_tags' => Array(comp.tags)
      }
    rescue
      nil
    end

    def build_finder_indexes
      manager = component_finder_manager
      unless manager
        return [aj.raw_catalog_index, aj.raw_gola_index]
      end
      rows = Array(manager.components)
      catalog = []
      gola = []
      rows.each do |comp|
        item = finder_component_to_aj_item(comp)
        next unless item
        if virtual_component_path?(comp.path.to_s) && parse_virtual_path(comp.path.to_s).first == 'gola'
          gola << item
        else
          catalog << item
        end
      end
      # If Component Finder has not finished initialising, never blank the AJ database.
      catalog = Array(aj.raw_catalog_index['items']).map { |x| x.dup.merge('finder_path'=>"#{VIRTUAL_PREFIX}catalog/#{x['code']}", 'finder_provider'=>'component_finder') } if catalog.empty?
      gola = Array(aj.raw_gola_index['items']).map { |x| x.dup.merge('finder_path'=>"#{VIRTUAL_PREFIX}gola/#{x['code']}", 'finder_provider'=>'component_finder') } if gola.empty?
      [
        {'count'=>catalog.length, 'items'=>catalog, 'provider'=>'Component Finder'},
        {'count'=>gola.length, 'items'=>gola, 'provider'=>'Component Finder'}
      ]
    rescue
      [aj.raw_catalog_index, aj.raw_gola_index]
    end

    def finder_catalog_index
      @finder_catalog_index ||= build_finder_indexes[0]
    end

    def finder_gola_index
      @finder_gola_index ||= build_finder_indexes[1]
    end

    def finder_preview_payload(item)
      w = item['w'].to_f
      h = item['h'].to_f
      d = item['d'].to_f
      path = item['finder_path'].to_s
      if !virtual_component_path?(path) && (w <= 0 || h <= 0 || d <= 0)
        definition = finder_definition(path)
        if definition
          bounds = definition.bounds
          # Component Finder furniture convention: X=depth, Y=width, Z=height.
          d = bounds.width.to_mm.to_f if d <= 0
          w = bounds.height.to_mm.to_f if w <= 0
          h = bounds.depth.to_mm.to_f if h <= 0
          item['w'] = w.round(3)
          item['h'] = h.round(3)
          item['d'] = d.round(3)
        end
      end
      preview_w = w > 0 ? w : 600.0
      preview_h = h > 0 ? h : 720.0
      preview_d = d > 0 ? d : 560.0
      # AJ preview coordinates use X=depth, Y=width, Z=height.
      verts = [
        [0,0,0], [preview_d,0,0], [preview_d,preview_w,0], [0,preview_w,0],
        [0,0,preview_h], [preview_d,0,preview_h], [preview_d,preview_w,preview_h], [0,preview_w,preview_h]
      ]
      {
        'code'=>item['code'].to_s,
        'name'=>item['name'].to_s,
        'category'=>item['category'].to_s,
        'description'=>item['description'].to_s,
        'source'=>'component_finder',
        'finder_dims'=>{'width_mm'=>w.round(3), 'height_mm'=>h.round(3), 'depth_mm'=>d.round(3)},
        'spec'=>{},
        'boxes'=>[{'v'=>verts, 'color'=>'#d7dde5', 'role'=>'ComponentFinder', 'code'=>item['code'].to_s}]
      }
    end

    def finder_definition(path)
      return build_virtual_definition(path) if virtual_component_path?(path)
      manager = component_finder_manager
      model = Sketchup.active_model
      normalized = path.to_s.tr('\\', '/').gsub(%r{/+}, '/')
      @finder_definition_cache ||= {}
      cached = @finder_definition_cache[normalized]
      begin
        return cached if cached && (!cached.respond_to?(:valid?) || cached.valid?)
      rescue
      end
      definition = model.definitions.find do |cdef|
        next false if cdef.group?
        cdef.path && cdef.path.to_s.tr('\\', '/').gsub(%r{/+}, '/') == normalized
      end
      definition ||= model.definitions.load(path)
      manager.tag_definition(definition, path) if manager && manager.respond_to?(:tag_definition)
      adopt_library_definition(definition, path)
      @finder_definition_cache[normalized] = definition if definition
      @finder_definition_cache.shift if @finder_definition_cache.length > 120
      definition
    rescue
      nil
    end

    def insert_finder_component_auto(path, dims, req = {}, gap_mm = 50.0)
      definition = finder_definition(path)
      raise 'Komponenta nga Component Finder nuk u hap.' unless definition
      model = Sketchup.active_model
      others = aj.model_cabinet_instances
      x_mm = others.empty? ? 0.0 : others.map { |i| i.bounds.max.x.to_mm }.max + gap_mm.to_f
      model.start_operation('ARMENDI — Vendos nga Component Finder', true)
      inst = model.active_entities.add_instance(definition, Geom::Transformation.new)
      adopt_library_instance(inst, path)
      model.selection.clear
      model.selection.add(inst)
      model.commit_operation
      if Array(dims).length == 3 && dims.all? { |v| v.to_f > 0 }
        aj.resize_component_finder_cabinet!(inst, dims, req)
      end
      dx = x_mm.mm - inst.bounds.min.x
      dy = -inst.bounds.min.y
      dz = -inst.bounds.min.z
      model.start_operation('ARMENDI — Rreshto Component Finder', true)
      inst.transform!(Geom::Transformation.translation([dx, dy, dz]))
      model.commit_operation
      inst
    rescue
      model.abort_operation rescue nil
      raise
    end

    def notify_finder_changed!
      invalidate_finder_indexes!
      aj.refresh_component_finder_library! if aj.respond_to?(:refresh_component_finder_library!)
      true
    rescue
      false
    end

    def default_request(path, width_cm = nil, depth_cm = nil, height_cm = nil)
      source, code = parse_virtual_path(path)
      item = aj.index_item(code, source)
      raise "Komponenta AJ Cabinet nuk u gjet: #{code}" unless item
      w = width_cm.to_f > 0 ? width_cm.to_f * 10.0 : item['w'].to_f
      d = depth_cm.to_f > 0 ? depth_cm.to_f * 10.0 : item['d'].to_f
      h = height_cm.to_f > 0 ? height_cm.to_f * 10.0 : item['h'].to_f
      [{ 'code' => code, 'source' => source, 'width' => w, 'height' => h, 'depth' => d }, [w, h, d]]
    end

    def build_virtual_definition(path, width_cm = nil, depth_cm = nil, height_cm = nil)
      req, dims = default_request(path, width_cm, depth_cm, height_cm)
      source = req['source']
      payload = aj.load_template(req['code'], source)
      source == 'gola' ? aj.build_gola_definition(payload, dims, req) : aj.build_parametric_definition(payload, dims, req)
    end

    def place_virtual_component(path)
      req, = default_request(path)
      aj.insert_cabinet(req)
      true
    end

    def insert_virtual_component(path, width_cm = nil, depth_cm = nil, height_cm = nil)
      definition = build_virtual_definition(path, width_cm, depth_cm, height_cm)
      model = Sketchup.active_model
      model.start_operation('ARMENDI — Vendos AJ Cabinet nga Component Finder', true)
      inst = model.active_entities.add_instance(definition, Geom::Transformation.new)
      model.selection.clear
      model.selection.add(inst)
      model.commit_operation
      if aj.respond_to?(:schedule_refresh_ui)
        aj.schedule_refresh_ui
      elsif aj.respond_to?(:refresh_ui)
        aj.refresh_ui
      end
      inst
    rescue
      model.abort_operation rescue nil
      raise
    end

    def replace_selected_with_virtual(path, selected)
      selected = Array(selected).select { |e| e.is_a?(Sketchup::ComponentInstance) && e.valid? }
      return 0 if selected.empty?
      definition = build_virtual_definition(path)
      model = Sketchup.active_model
      model.start_operation('ARMENDI — Replace me AJ Cabinet', true)
      selected.each { |inst| inst.definition = definition }
      model.commit_operation
      if aj.respond_to?(:schedule_refresh_ui)
        aj.schedule_refresh_ui
      elsif aj.respond_to?(:refresh_ui)
        aj.refresh_ui
      end
      selected.length
    rescue
      model.abort_operation rescue nil
      raise
    end

    def adopt_library_definition(definition, path = nil)
      return definition unless definition
      source_path = path.to_s
      source_path = definition.get_attribute('ArmendiLibrary', 'source_path', '').to_s if source_path.empty?
      return definition if source_path.empty? || virtual_component_path?(source_path)

      bounds = definition.bounds
      code = definition.get_attribute('ArmendiLibrary', 'code', '').to_s
      code = File.basename(source_path, '.skp') if code.empty?
      name = definition.get_attribute('ArmendiLibrary', 'display_name', '').to_s
      name = definition.name.to_s if name.empty?
      category = definition.get_attribute('ArmendiLibrary', 'category', '').to_s

      # Component Finder furniture convention: X=depth, Y=width, Z=height.
      attrs = {
        'aj_component' => true,
        'plugin_version' => ArmendiCabinetStudioPro::EXTENSION_VERSION,
        'source' => 'component_finder',
        'code' => code,
        'name' => name,
        'category' => category.empty? ? 'Component Finder' : category,
        'cabinet_type' => 'Library Component',
        'width_mm' => bounds.height.to_mm.to_f.round(3),
        'height_mm' => bounds.depth.to_mm.to_f.round(3),
        'depth_mm' => bounds.width.to_mm.to_f.round(3),
        'template_ref' => source_path,
        'axis_standard' => 'X=THELLESI;Y=GJERESI;Z=LARTESI',
        'component_finder_source_path' => source_path,
        'integrated_component' => true
      }
      attrs.each { |k, v| definition.set_attribute(aj::DICT, k, v) }
      definition
    rescue
      definition
    end

    def adopt_library_instance(instance, path = nil)
      return instance unless instance.is_a?(Sketchup::ComponentInstance)
      adopt_library_definition(instance.definition, path)
      if aj.respond_to?(:ensure_component_finder_parts!) && instance.definition.get_attribute(aj::DICT, 'source', '').to_s == 'component_finder'
        aj.ensure_component_finder_parts!(instance)
      end
      instance
    end

    def preview_virtual_component(path)
      definition = build_virtual_definition(path)
      model = Sketchup.active_model
      model.entities.to_a.each do |ent|
        next unless ent.respond_to?(:get_attribute)
        ent.erase! if ent.get_attribute('ARMENDI_VIRTUAL_PREVIEW', 'temporary', false) && ent.valid?
      end
      inst = model.entities.add_instance(definition, Geom::Transformation.new)
      inst.set_attribute('ARMENDI_VIRTUAL_PREVIEW', 'temporary', true)
      model.selection.clear
      model.selection.add(inst)
      model.active_view.zoom(inst)
      { ok: true, message: 'Preview 3D i AJ Cabinet u hap në model.' }
    rescue => e
      { ok: false, message: e.message }
    end

    def cancel_virtual_preview
      model = Sketchup.active_model
      removed = 0
      model.entities.to_a.each do |ent|
        next unless ent.respond_to?(:get_attribute)
        next unless ent.get_attribute('ARMENDI_VIRTUAL_PREVIEW', 'temporary', false)
        ent.erase! if ent.valid?
        removed += 1
      end
      model.selection.clear if removed > 0
      removed
    rescue
      0
    end
  end

  def aj
    ::AJCabinetProductionSystem
  end

  # Defensive loader: SketchUp can keep an older ArmendiCabinetStudioPro constant
  # alive during extension reload/update. Ensure Library Studio services exist
  # before any licensed module is opened.
  def ensure_library_studio_services!
    unless defined?(::ArmendiEditionDizajni3D::LicenseManager)
      require File.join(__dir__, 'library_studio', 'license_manager')
    end
    unless defined?(::ArmendiEditionDizajni3D::VendorLoader)
      require File.join(__dir__, 'library_studio', 'vendor_loader')
    end
    true
  end

  def license_manager
    ensure_library_studio_services!
    ::ArmendiEditionDizajni3D::LicenseManager
  end

  def vendor_loader
    ensure_library_studio_services!
    ::ArmendiEditionDizajni3D::VendorLoader
  end

  def selected_entity
    Sketchup.active_model.selection.first
  rescue
    nil
  end

  def selected_cabinet
    if aj.respond_to?(:selected_cabinet_instance)
      aj.selected_cabinet_instance
    else
      selected_entity
    end
  rescue
    selected_entity
  end

  def run_licensed
    return false unless license_manager.ensure_active!
    yield if block_given?
    true
  rescue => e
    UI.messagebox("Gabim gjatë hapjes së modulit:\n#{e.class}: #{e.message}")
    false
  end

  def open_home
    run_licensed { aj.show_dialog }
  end

  def open_aj_tab(tab)
    run_licensed { aj.show_dialog(tab) }
  end

  def open_machine_export_center
    return unless license_manager.ensure_active!
    if aj.respond_to?(:show_machine_export_center)
      aj.show_machine_export_center
    else
      UI.messagebox('Machine Export Center nuk u ngarkua.')
    end
  end

  def open_edge_editor
    run_licensed do
      aj.show_dialog('cutlist')
      UI.start_timer(0.35, false) { aj.execute_js('window.AJ.openEdgeEditor', nil) if aj.respond_to?(:execute_js) }
    end
  end

  def show_build_info
    UI.messagebox("ARMENDI CABINET STUDIO PRO\nVersion: #{EXTENSION_VERSION}\nBuild: 2026-09-08 v5.6.76\n\nAktive: AJ Under Stairs Studio PRO (H1/H2, 2 pika/Edge, prerje reale trapezoidale, RESET non-destructive + Cut List), Door Editor PRO Industrial (DERË/SIRTAR ON-OFF, dimensione W/H të pavarura edhe më të mëdha se korpusi, offset/inset/hapje/material/prodhim), Corner Cabinet Editor PRO (blind/L/palosës + NËN SHKALL pjerrësi/shkallë, kënd prerjeje, base/wall, rafte/panele custom + hardware presets), Garderoba PRO me Material Finder të sistemit kryesor,  FRIDGE SAFE (dera poshtë/mes fikse, dera lart AUTO), UNIFIED EDITOR PARITY standard/GOLA, Column Family Editor (dimensione editable → APLIKO; ngritja e derës lart mbi mikrovalë; dera lart AUTO kompenson), GOLA Panel Thickness Safe, Hinge Right Side Pivot Fix, Editor Kantimi, Shop Drawing A3/A4 PRO panel-by-panel + Parts List/Exploded + pamje izometrike reale nga Workplace, RBZ Updater Progress, raportet teknike në CAD Editor, Editor konstruktiv INDUSTRIAL Tavan/Fund/Traversë — parent-bounds + ONE EDGE / ONE ACTION: Fundi dhe Tavani aplikohen veçmas, CNC Front Generator PRO me 201 modele parametrike/preview + groove me ngjyrën/materialin e frontit + INDUSTRIAL PROFILE + PANEL POCKET + SMART UV, Rafte dinamike me ngjyrën e korpusit + Kantim individual + gjerësi sipas hapësirës reale, Standard Oven/Microwave Empty Cavity, Hinge Opening From Mechanism Editor, profile formati sipas materialit, Machine Export Hub V2 me HOMAG Cut Rite PTX V1.16, BIESSE SELCO/OSI XML CutList bridge, HOLZ-HER CSV, SCM CSV/PTX bridge, China/OEM Adaptive Sample Mapping + CSV/PTX/XML/DXF/TXT/Print/JSON, Back Panel Groove Calculator PA KANAL/ME KANAL me thellësi të zgjedhshme dhe Cut List/CNC të sinkronizuar, Lista e prerjes Përmbledhëse me grupim të sigurt sipas dimensioneve/spec-it, Nesting Smart Snap / Auto Align sipas vijave X/Y të sharres me kerf + trim, Edito Sirtarët GOLA PRO (GOLA ON/OFF për çdo front, lartësi AUTO/manuale, sistem metalik vetëm fundi druri / kuti druri e plotë), Library Studio GOLA deleted-Group fix, Hap/Mbyll korpusin dhe toolbar industrial.")
  end

  def open_catalog_family(family)
    run_licensed do
      mode = family.to_s == 'gola' ? 'gola' : 'catalog'
      aj.show_dialog('catalog')
      UI.start_timer(0.12, false) { aj.execute_js('window.AJ.setLibrary', mode) if aj.respond_to?(:execute_js) }
    end
  end

  def open_global_settings
    current = {
      'theme' => Sketchup.read_default('AJStudioPro','theme','graphite'),
      'icon_style' => Sketchup.read_default('AJStudioPro','icon_style','blue'),
      'language' => Sketchup.read_default('AJStudioPro','language','sq')
    }
    dlg = UI::HtmlDialog.new(dialog_title: 'AJ STUDIO PRO — Settings', preferences_key: 'AJStudioProGlobalSettings', scrollable: false, resizable: false, width: 560, height: 560, style: UI::HtmlDialog::STYLE_DIALOG)
    html = <<~HTML
      <!doctype html><html><head><meta charset="utf-8"><style>body{font:14px Segoe UI,Arial;background:#111827;color:#f3f4f6;padding:22px}h2{margin:0 0 6px;color:#fbbf24}p{color:#cbd5e1}label{display:block;margin:18px 0 6px;font-weight:700}select{width:100%;padding:11px;border-radius:7px;border:1px solid #475569;background:#1f2937;color:#fff}button{margin-top:24px;padding:12px 18px;border:0;border-radius:7px;background:#d4a94d;color:#171717;font-weight:800;cursor:pointer}.hint{font-size:12px;color:#94a3b8;line-height:1.5}</style></head><body><h2>AJ STUDIO PRO</h2><b>Global Interface Settings</b><p>Choose the preferred appearance, toolbar icon family and language.</p>
      <label>Theme / Pamja</label><select id="theme"><option value="graphite">1 — Graphite Professional</option><option value="midnight">2 — Midnight Dark</option><option value="ivory">3 — Ivory Studio</option><option value="ocean">4 — Ocean Blue</option><option value="forest">5 — Forest Green</option></select>
      <label>Toolbar Icon Style / Ikonat</label><select id="icons"><option value="gold">1 — Gold Industrial</option><option value="mono">2 — Monochrome Line</option><option value="blue">3 — Blue Technical</option><option value="glass">4 — Glass / Gradient</option><option value="classic">5 — Classic Workshop</option></select>
      <label>Language / Gjuha</label><select id="language"><option value="sq">Shqip</option><option value="en">English</option><option value="de">Deutsch</option></select>
      <div class="hint">Theme and language are stored globally. Garderoba PRO reads the selected theme when opened; toolbar icon style refreshes immediately. Legacy dialogs that do not read AJStudioPro preferences need separate localization/theme integration.</div><button onclick="sketchup.saveSettings(JSON.stringify({theme:document.getElementById('theme').value,icon_style:document.getElementById('icons').value,language:document.getElementById('language').value}))">SAVE SETTINGS</button>
      <script>document.getElementById('theme').value=#{JSON.generate(current['theme'])};document.getElementById('icons').value=#{JSON.generate(current['icon_style'])};document.getElementById('language').value=#{JSON.generate(current['language'])};</script></body></html>
    HTML
    dlg.set_html(html)
    dlg.add_action_callback('saveSettings') do |_d, raw|
      begin
        cfg = JSON.parse(raw.to_s)
        Sketchup.write_default('AJStudioPro','theme', %w[graphite midnight ivory ocean forest].include?(cfg['theme']) ? cfg['theme'] : 'graphite')
        Sketchup.write_default('AJStudioPro','icon_style', %w[gold mono blue glass classic].include?(cfg['icon_style']) ? cfg['icon_style'] : 'blue')
        Sketchup.write_default('AJStudioPro','language', %w[sq en de].include?(cfg['language']) ? cfg['language'] : 'sq')
        # The actual unified toolbar is owned by the root AJStudioPro loader;
        # this module's toolbar is intentionally a NullToolbar to prevent duplicates.
        begin
          if defined?(::AJStudioPro) && ::AJStudioPro.respond_to?(:refresh_unified_toolbar)
            ::AJStudioPro.refresh_unified_toolbar
          end
          if @toolbar
            @toolbar.hide rescue nil
            @toolbar = nil
          end
          build_toolbar
        rescue => toolbar_error
          puts("AJ Studio toolbar refresh: #{toolbar_error.class}: #{toolbar_error.message}")
        end
        # Existing HTML dialogs cannot all be hot-translated safely; the
        # persisted global config is read by the integrated editors on reopen.
        dlg.close rescue nil
        UI.start_timer(0.25, false) do
          UI.messagebox('Cilësimet u ruajtën. Ikonat e toolbar-it u rifreskuan kur ishte e mundur. Garderoba PRO merr temën e zgjedhur kur hapet përsëri. Dritaret e vjetra që nuk lexojnë cilësimet globale nuk përkthehen automatikisht.')
        end
      rescue => e
        UI.messagebox("Settings could not be saved: #{e.message}")
      end
    end
    dlg.show
  end

  def open_wardrobe_designer
    return unless license_manager.ensure_active!
    inst = selected_cabinet
    ::ArmendiCabinetStudioPro::WardrobeDesignerPro.show(inst)
  rescue => e
    UI.messagebox("Wardrobe Designer PRO nuk u hap.\n\n#{e.message}")
  end

  def open_door_editor
    return unless license_manager.ensure_active!
    inst = selected_cabinet
    unless inst
      UI.messagebox('Selekto një korpus/komponent dhe provo përsëri.')
      return
    end
    ::ArmendiCabinetStudioPro::DoorEditorPro.show(inst)
  rescue => e
    UI.messagebox("Door Editor PRO nuk u hap.\n\n#{e.message}")
  end

  def open_corner_editor
    return unless license_manager.ensure_active!
    inst = selected_cabinet
    unless inst
      UI.messagebox('Selekto korpusin këndor ose korpusin që do ta konvertosh në kënd.')
      return
    end
    ::ArmendiCabinetStudioPro::CornerCabinetEditorPro.show(inst)
  rescue => e
    UI.messagebox("Corner Cabinet Editor PRO nuk u hap.\n\n#{e.message}")
  end

  def open_under_stairs_editor
    return unless license_manager.ensure_active!
    if selected_cabinet.nil? && Sketchup.active_model.selection.grep(Sketchup::ComponentInstance).empty?
      UI.messagebox('Selekto një ose më shumë korpuse që do t’i përshtatësh nën shkallë.')
      return
    end
    ::ArmendiCabinetStudioPro::UnderStairsStudioPro.show
  rescue => e
    UI.messagebox("AJ Under Stairs Studio PRO nuk u hap.\n\n#{e.message}")
  end

  def open_quick_editor
    return unless license_manager.ensure_active!
    inst = selected_cabinet
    unless inst
      UI.messagebox('Selekto një korpus/komponent në model dhe provo përsëri.')
      return
    end
    if aj.respond_to?(:show_quick_editor)
      aj.show_quick_editor(inst)
    else
      aj.show_dialog('builder')
    end
  end

  def open_modular_editor(kind = 'dimensions')
    return unless license_manager.ensure_active!
    inst = selected_cabinet
    unless inst
      UI.messagebox('Selekto një korpus/komponent në model dhe provo përsëri.')
      return
    end
    if aj.respond_to?(:show_module_editor)
      aj.show_module_editor(inst, kind.to_s)
    else
      open_quick_editor
    end
  end

  def open_material_editor
    return unless license_manager.ensure_active!
    inst = selected_cabinet
    if inst && aj.respond_to?(:show_module_editor)
      aj.show_module_editor(inst, 'materials')
    else
      open_component_finder(:materials)
    end
  end

  def open_hardware_editor
    return unless license_manager.ensure_active!
    inst = selected_cabinet
    unless inst
      UI.messagebox('Selekto një korpus/komponent dhe provo përsëri.')
      return
    end
    if aj.respond_to?(:show_module_editor)
      aj.show_module_editor(inst, 'hardware')
    else
      open_aj_tab('hardware')
    end
  end


  def open_cabinet_edge_editor
    return unless license_manager.ensure_active!
    inst = selected_cabinet
    unless inst
      UI.messagebox('Selekto një korpus/komponent dhe provo përsëri.')
      return
    end
    if aj.respond_to?(:show_module_editor)
      aj.show_module_editor(inst, 'edge')
    else
      open_edge_editor
    end
  end

  def open_structure_editor
    return unless license_manager.ensure_active!
    ent = selected_entity
    unless ent
      UI.messagebox('Selekto një korpus/komponent dhe provo përsëri.')
      return
    end
    with_library_license do
      vendor_loader.load_redakto
      if defined?(::ArmendJetishi) && defined?(::ArmendJetishi::RedaktoKomponenten) && ::ArmendJetishi::RedaktoKomponenten.respond_to?(:open_structure_editor)
        ::ArmendJetishi::RedaktoKomponenten.open_structure_editor(ent)
      else
        UI.messagebox('Editor Tavan / Fund / Traversë nuk u ngarkua saktë.')
      end
    end
  end

  def open_cnc_machining_studio
    UI.messagebox(
      "AJ CNC MACHINING STUDIO PRO

" \
      "Ky opsion është në proces të zhvillimit dhe do të jetë aktiv në versionet e ardhshme.

" \
      "Faleminderit për mirëkuptim."
    )
  rescue => e
    UI.messagebox("AJ CNC Machining Studio — opsioni është në proces.

#{e.message}")
  end

  def open_cnc_front_editor
    return unless license_manager.ensure_active!
    inst = selected_cabinet
    unless inst
      UI.messagebox('Selekto korpusin/komponentin që ka dyert dhe provo përsëri.')
      return
    end
    if aj.respond_to?(:show_cnc_front_editor)
      aj.show_cnc_front_editor(inst)
    else
      UI.messagebox('CNC Front Generator nuk u ngarkua saktë.')
    end
  end

  def toggle_selected_cabinet_open
    return unless license_manager.ensure_active!
    inst = selected_cabinet
    unless inst
      UI.messagebox('Selekto një korpus/komponent dhe pastaj kliko Hap / Mbyll.')
      return
    end
    if aj.respond_to?(:toggle_cabinet_open)
      aj.toggle_cabinet_open(inst)
    else
      UI.messagebox('Moduli Hap / Mbyll nuk u ngarkua.')
    end
  end

  def show_about
    file = File.join(__dir__, 'about.html')
    unless File.file?(file)
      UI.messagebox("ARMENDI CABINET STUDIO PRO v#{EXTENSION_VERSION}\n\nPunuar nga Armend Jetishi — Ferizaj, Kosovë")
      return
    end
    @about_dialog ||= UI::HtmlDialog.new(
      dialog_title: 'Rreth ARMENDI CABINET STUDIO PRO',
      preferences_key: 'ArmendiCabinetStudioProAbout_v560',
      scrollable: true, resizable: true,
      width: 720, height: 620, min_width: 560, min_height: 480,
      style: UI::HtmlDialog::STYLE_DIALOG
    )
    @about_dialog.set_file(file)
    @about_dialog.show
    @about_dialog.bring_to_front
  rescue => e
    UI.messagebox("Rreth Programit nuk u hap.\n\n#{e.message}")
  end

  def open_part_quick_editor
    return unless license_manager.ensure_active!
    # AJ Cabinet resolves the selected cabinet/part and exposes the detailed builder.
    # This command deliberately falls back to the full builder when a nested part
    # cannot be resolved from the current selection.
    aj.show_dialog('builder')
    UI.start_timer(0.15, false) { aj.sync_selection_to_ui if aj.respond_to?(:sync_selection_to_ui) }
  end

  def with_library_license
    return false unless license_manager.ensure_active!
    yield
    true
  rescue => e
    UI.messagebox("Gabim gjatë hapjes së modulit:\n#{e.class}: #{e.message}")
    false
  end

  def open_smart_editor
    with_library_license do
      vendor_loader.load_redakto
      if defined?(::ArmendJetishi) && defined?(::ArmendJetishi::RedaktoKomponenten)
        mod = ::ArmendJetishi::RedaktoKomponenten
        target = mod.pick_target
        mod.open_dialog(target)
      else
        UI.messagebox('Smart Component Editor nuk u ngarkua saktë.')
      end
    end
  end

  def open_component_finder(mode = :home)
    with_library_license do
      vendor_loader.load_component_finder
      unless defined?(::ArmendComponentFinder)
        UI.messagebox('Component Finder nuk u ngarkua saktë.')
        next
      end
      case mode
      when :components then ::ArmendComponentFinder.open_components_dialog
      when :materials then ::ArmendComponentFinder.open_materials_dialog
      when :settings then ::ArmendComponentFinder.open_settings_dialog
      when :update
        if ::ArmendComponentFinder.respond_to?(:update_plugin_from_saved_url)
          ::ArmendComponentFinder.update_plugin_from_saved_url
        end
      else ::ArmendComponentFinder.open_main_dialog
      end
    end
  end

  def open_room(mode = :create)
    with_library_license do
      vendor_loader.load_room_builder
      unless defined?(::AJE) && defined?(::AJE::RoomBuilderProV3)
        UI.messagebox('Room Builder Pro nuk u ngarkua saktë.')
        next
      end
      mod = ::AJE::RoomBuilderProV3
      case mode
      when :edit then mod.ui_edit_room if mod.respond_to?(:ui_edit_room)
      when :openings then mod.activate_opening_tool if mod.respond_to?(:activate_opening_tool)
      when :settings then mod.ui_settings if mod.respond_to?(:ui_settings)
      else mod.ui_create_room if mod.respond_to?(:ui_create_room)
      end
    end
  end

  def open_offer_pro
    with_library_license do
      vendor_loader.load_offer_pro
      if defined?(::ArmendiEditionDizajni3D::OfferPro) && ::ArmendiEditionDizajni3D::OfferPro.respond_to?(:open_dialog)
        ::ArmendiEditionDizajni3D::OfferPro.open_dialog
      else
        UI.messagebox('ARMENDI OFFER PRO nuk u ngarkua saktë.')
      end
    end
  end

  def icon(name, size = nil)
    candidates = []
    # Use style-specific icon assets when supplied by a theme pack; retain the
    # existing production icons as a reliable fallback for all commands.
    style = Sketchup.read_default('AJStudioPro', 'icon_style', 'blue').to_s
    style_dirs = {
      'gold' => File.expand_path('../../assets/icon_styles/gold', __dir__),
      'mono' => File.expand_path('../../assets/icon_styles/mono', __dir__),
      'blue' => File.expand_path('../../assets/icon_styles/blue', __dir__),
      'glass' => File.expand_path('../../assets/icon_styles/glass', __dir__),
      'classic' => File.expand_path('../../assets/icon_styles/classic', __dir__)
    }
    style_dir = style_dirs[style]
    candidates << File.join(style_dir, "#{name}_#{size}.png") if style_dir && size
    candidates << File.join(style_dir, "#{name}.png") if style_dir
    # Prefer raster icons that match the requested toolbar size. This is more
    # reliable on Windows/SketchUp installations where an SVG can load blank.
    candidates << File.join(ICON_DIR, "#{name}_#{size}.png") if size
    candidates << File.join(AJ_ICON_DIR, "#{name}_#{size}.png") if size
    candidates << File.join(ICON_DIR, "#{name}.svg")
    candidates << File.join(ICON_DIR, "#{name}.png")
    candidates << File.join(AJ_ICON_DIR, "#{name}.png")
    candidates.find { |path| File.file?(path) }
  end

  # Dedicated CNC toolbar command. The CNC icon is packaged in both the
  # unified PRO icon folder and AJ Cabinet icon folder so Windows/SketchUp
  # always has a raster fallback and never shows a blank toolbar button.
  def cnc_toolbar_command
    cmd = UI::Command.new('CNC Machining') { open_cnc_machining_studio }
    tooltip = 'AJ CNC Machining Studio — Në proces; do të aktivizohet në versionet e ardhshme'
    cmd.tooltip = tooltip
    cmd.status_bar_text = tooltip

    small_candidates = [
      File.join(ICON_DIR, 'cnc_machining_24.png'),
      File.join(AJ_ICON_DIR, 'aj_cnc_24.png'),
      File.join(ICON_DIR, 'cnc_machining.svg')
    ]
    large_candidates = [
      File.join(ICON_DIR, 'cnc_machining_32.png'),
      File.join(AJ_ICON_DIR, 'aj_cnc_32.png'),
      File.join(ICON_DIR, 'cnc_machining_48.png'),
      File.join(ICON_DIR, 'cnc_machining.svg')
    ]
    small = small_candidates.find { |path| File.file?(path) }
    large = large_candidates.find { |path| File.file?(path) }
    cmd.small_icon = small if small
    cmd.large_icon = large if large
    cmd
  end

  def command(label, tooltip, icon_name = nil, aj_icon = nil, &block)
    cmd = UI::Command.new(label, &block)
    cmd.tooltip = tooltip
    cmd.status_bar_text = tooltip
    # Resolve small and large icons independently so SketchUp does not have to
    # scale one tiny SVG/PNG for both toolbar states.
    small = icon_name ? icon(icon_name, 24) : nil
    large = icon_name ? icon(icon_name, 32) : nil
    if !small && aj_icon
      small = icon(aj_icon, 24)
    end
    if !large && aj_icon
      large = icon(aj_icon, 32)
    end
    large ||= small
    small ||= large
    cmd.small_icon = small if small && File.file?(small)
    cmd.large_icon = large if large && File.file?(large)
    cmd
  end

  def open_license_center
    if license_manager.valid?
      answer = UI.messagebox("#{license_manager.status_text}\n\nShtyp YES për të futur një licencë tjetër.", MB_YESNO)
      license_manager.activate_dialog if answer == IDYES
    else
      license_manager.activate_dialog
    end
  rescue => e
    UI.messagebox("Licenca nuk u hap.\n\n#{e.message}")
  end

  def open_update_center
    # Unified update center: plugin RBZ + material/component libraries + Update All.
    vendor_loader.load_component_finder
    if aj.respond_to?(:load_material_library_folders) && aj.respond_to?(:sync_material_folder_to_component_finder)
      Array(aj.load_material_library_folders).each { |r| aj.sync_material_folder_to_component_finder(r['path'].to_s) }
    end
    if defined?(::ArmendComponentFinder)
      ::ArmendComponentFinder.open_settings_dialog
    else
      UI.messagebox('Update Center nuk u ngarkua saktë.')
    end
  rescue => e
    UI.messagebox("Update Center nuk u hap.\n\n#{e.message}")
  end

  def build_menu
    root = UI.menu('Extensions').add_submenu(EXTENSION_NAME)
    root.add_item('HOME — Cabinet Production System') { open_home }
    root.add_item('SETTINGS — Theme / Toolbar Icons / Language') { open_global_settings }

    cabinet = root.add_submenu('KORPUSE & EDITORË')
    cabinet.add_item('Korpuset STANDARDE') { open_catalog_family(:catalog) }
    cabinet.add_item('Korpuset me GOLA') { open_catalog_family(:gola) }
    cabinet.add_item('Garderoba — Wardrobe Designer PRO') { open_wardrobe_designer }
    cabinet.add_item('Dyert — Door Editor PRO Industrial') { open_door_editor }
    cabinet.add_item('Korpuset në KËND — Corner Cabinet Editor PRO') { open_corner_editor }
    cabinet.add_item('NËN SHKALLË — AJ Under Stairs Studio PRO') { open_under_stairs_editor }
    cabinet.add_item('Cabinet Editor — i plotë') { open_aj_tab('builder') }
    cabinet.add_item('Editor Modular — korpusi i zgjedhur') { open_quick_editor }
    cabinet.add_item('Edito ngjyrat — Material Finder i veçantë') { open_material_editor }
    cabinet.add_item('Edito mekanizmat — dritare e veçantë') { open_hardware_editor }
    cabinet.add_item('Editor Kantimi — korpusi i zgjedhur') { open_cabinet_edge_editor }
    cabinet.add_item('Editor INDUSTRIAL Tavan / Fund / Traversë') { open_structure_editor }
    cabinet.add_item('CNC Front Generator — modele dyersh') { open_cnc_front_editor }
    cabinet.add_item('Hap / Mbyll dyert, sirtarët & AVENTOS') { toggle_selected_cabinet_open }
    cabinet.add_item('Part Editor — pjesa e zgjedhur') { open_part_quick_editor }
    cabinet.add_separator
    cabinet.add_item('SMART COMPONENT EDITOR PRO 3D') { open_smart_editor }

    design = root.add_submenu('DIZAJN & BIBLIOTEKË')
    design.add_item('Dizajni 3D') { open_aj_tab('design') }
    design.add_item('Components Library') { open_component_finder(:components) }
    design.add_item('Materials Library') { open_component_finder(:materials) }
    design.add_item('Materialet e Cabinet System') { open_aj_tab('materials') }
    design.add_item('Hardware / Mekanizma') { open_aj_tab('hardware') }
    design.add_item('Library Settings') { open_component_finder(:settings) }

    room = root.add_submenu('ROOM BUILDER PRO')
    room.add_item('Create Room') { open_room(:create) }
    room.add_item('Edit Room') { open_room(:edit) }
    room.add_item('Openings — Dyer / Dritare') { open_room(:openings) }
    room.add_item('Settings') { open_room(:settings) }

    production = root.add_submenu('PRODHIM & OPTIMIZIM')
    production.add_item('Cut List / BOM + Furnizimi') { open_aj_tab('cutlist') }
    production.add_item('Lista për Sharrë — Machine Export') { open_machine_export_center }
    production.add_item('AJ CNC Machining Studio — Editor / Barcode / Simulator') { open_cnc_machining_studio }
    production.add_item('Editor Kantimi PRO — Multi Select') { open_edge_editor }
    production.add_item('Nesting Industrial PRO') { open_aj_tab('nesting') }
    production.add_item('Lista e plotë: Material + ABS + Mekanizma') { aj.print_requirements_report if aj.respond_to?(:print_requirements_report) }
    production.add_item('Raporte / CNC / Etiketa') { open_aj_tab('reports') }
    production.add_item('LayOut Production Set (.layout + PDF)') { aj.generate_layout_production_set({}) }
    production.add_item('Hap LayOut Production Set të fundit') { aj.open_last_layout_set }

    offers = root.add_submenu('OFERTA')
    offers.add_item('AJ Cabinet — Ofertat') { open_aj_tab('offers') }
    offers.add_item('ARMENDI OFFER PRO') { open_offer_pro }

    license = root.add_submenu('LICENCA & UPDATE')
    license.add_item('Aktivizo licencën offline — kod') { license_manager.activate_dialog }
    license.add_item('Aktivizo licencën nga file') { license_manager.activate_file_dialog }
    license.add_item('Shfaq PC ID') { license_manager.show_pc_id }
    license.add_item('Statusi i licencës') { UI.messagebox(license_manager.status_text) }
    license.add_item('Kontrollo versionin / Build') { show_build_info }
    license.add_separator
    license.add_item('UPDATE CENTER — Google Drive / Plugin / Biblioteka') { open_update_center }
    license.add_item('Update i shpejtë i RBZ') { open_component_finder(:update) }
    root.add_separator
    root.add_item('RRETH PROGRAMIT — Armend Jetishi') { show_about }
  end

  def build_toolbar
    return if @toolbar
    tb = ::AJStudioPro.module_toolbar(EXTENSION_NAME)

    tb.add_item(command('HOME', 'Hap ARMENDI CABINET STUDIO PRO', 'home') { open_home })
    # CNC is intentionally kept next to HOME so it is always visible even on
    # narrow screens where the long unified toolbar can overflow.
    tb.add_item(cnc_toolbar_command)
    tb.add_separator
    tb.add_item(command('STANDARD', 'Korpuset standarde — databaza e ndarë', 'cabinet_standard') { open_catalog_family(:catalog) })
    tb.add_item(command('GOLA', 'Korpuset me GOLA — databaza e ndarë', 'cabinet_gola') { open_catalog_family(:gola) })
    tb.add_item(command('GARDEROBA PRO', 'Krijo garderobë nga zero ose edito garderobën e zgjedhur — CAD, rafte, sirtarë, lajsne', 'cab_wardrobe') { open_wardrobe_designer })
    tb.add_item(command('Cabinet Editor', 'Editor i plotë i korpusit', 'cabinet_editor') { open_aj_tab('builder') })
    tb.add_item(command('Editor Modular', 'Kliko korpusin: Dimensione / Ngjyra / Kantim / Doreza / Mekanizma / Transform', 'quick_edit') { open_quick_editor })
    tb.add_item(command('Door Editor', 'Ndaj 1 derë në 2/3/4, dimensione manuale, hapje dhe prodhim', 'cnc_front') { open_door_editor })
    tb.add_item(command('Nën Shkallë', 'Përshtat korpuset ekzistuese nën shkallë me H1/H2 ose 2 pika me maus', 'under_stairs') { open_under_stairs_editor })
    tb.add_item(command('Tavan/Fund/Traversë', 'Editor industrial: Fund/Tavan aplikohen veçmas dhe kompensojnë vetëm skajin përkatës të anësoreve', 'structure_editor') { open_structure_editor })
    tb.add_item(command('CNC Front', 'Gjenerator CNC për dyer/fronte: preview Modeli 001–072 dhe aplikim 3D', 'cnc_front') { open_cnc_front_editor })
    tb.add_item(command('Hap / Mbyll', 'Hap ose mbyll korpusin e zgjedhur sipas menteshave, sirtarëve dhe sistemit AVENTOS', 'cabinet_open') { toggle_selected_cabinet_open })
    tb.add_item(command('Smart Editor 3D', 'Smart Component Editor: dimensione, lock trashësie, role, resize, align, mirror, materiale, undo/redo', 'smart_edit') { open_smart_editor })
    tb.add_separator
    tb.add_item(command('Components', 'Component Finder — komponentët e të dy sistemeve', 'components') { open_component_finder(:components) })
    tb.add_item(command('Ngjyrat', 'Material Editor PRO — role, folderë, preview real, H/V dhe scale', 'materials_editor') { open_material_editor })
    tb.add_item(command('Mekanizma', 'Editor i veçantë: mentesha / sirtarë / mekanizma për korpusin e zgjedhur', 'mechanisms') { open_hardware_editor })
    tb.add_item(command('Material Finder', 'Material Finder i përgjithshëm — Horizontal / Vertikal / Scale / Real Scale', 'materials') { open_component_finder(:materials) })
    tb.add_item(command('Hardware', 'Mentesha, sirtarë, mekanizma dhe pajisje', 'hardware') { open_aj_tab('hardware') })
    tb.add_item(command('Room Builder', 'Krijo dhomë', 'room') { open_room(:create) })
    tb.add_item(command('Openings', 'Shto dyer/dritare në Room Builder', 'opening') { open_room(:openings) })
    tb.add_separator
    tb.add_item(command('Cut List', 'Lista e prerjes / BOM e integruar me Nesting', 'cutlist') { open_aj_tab('cutlist') })
    tb.add_item(command('Lista për Sharrë', 'Machine Export Center — CSV / DXF / TXT / Print / JSON sipas profilit të makinës', 'production_list') { open_machine_export_center })
    tb.add_item(command('Kantimi', 'Editor Kantimi PRO — ruaj ABS pjesë pas pjese dhe në fund gjithë korpusin', 'edge_editor') { open_cabinet_edge_editor })
    tb.add_item(command('Nesting', 'Optimizer PRO: MaxRects / Guillotine / Panel Saw / Offcuts / Grain / DXF', 'nesting') { open_aj_tab('nesting') })
    tb.add_item(command('Furnizimi', 'Gjenero materialet + ABS + GOLA + këmbë + mekanizma', 'production_list') { open_aj_tab('cutlist') })
    tb.add_item(command('Ofertat', 'Oferta profesionale', 'offers_pro') { open_aj_tab('offers') })
    tb.add_item(command('Raporte / CNC', 'Raporte, CNC, etiketa dhe lista e prodhimit', 'cnc') { open_aj_tab('reports') })
    tb.add_separator
    tb.add_item(command('LICENCA', 'Aktivizo ose shiko statusin e licencës sipas PC ID', 'license') { open_license_center })
    tb.add_item(command('UPDATE', 'Update Center — Google Drive, plugin dhe biblioteka', 'update_center') { open_update_center })
    tb.add_item(command('Rreth', 'Rreth ARMENDI CABINET STUDIO PRO — Armend Jetishi, Ferizaj, Kosovë', 'about') { show_about })
    tb.show
    @toolbar = tb
  end

  def install_context_menu
    return if @context_installed
    UI.add_context_menu_handler do |menu|
      next if Sketchup.active_model.selection.empty?
      menu.add_separator
      sub = menu.add_submenu(EXTENSION_NAME)
      sub.add_item('Editor Modular') { open_quick_editor }
      sub.add_item('Edito ngjyrat') { open_material_editor }
      sub.add_item('Door Editor PRO') { open_door_editor }
      sub.add_item('Corner Cabinet Editor PRO') { open_corner_editor }
      sub.add_item('AJ Under Stairs Studio PRO') { open_under_stairs_editor }
      sub.add_item('Edito mekanizmat') { open_hardware_editor }
      sub.add_item('Editor Kantimi') { open_cabinet_edge_editor }
      sub.add_item('Editor Tavan / Fund / Traversë') { open_structure_editor }
      sub.add_item('CNC Front Generator') { open_cnc_front_editor }
      sub.add_item('AJ CNC Machining Studio') { open_cnc_machining_studio }
      sub.add_item('Hap / Mbyll korpusin') { toggle_selected_cabinet_open }
      sub.add_item('Cabinet Editor i plotë') { open_aj_tab('builder') }
      sub.add_item('Smart Component Editor PRO 3D') { open_smart_editor }
      sub.add_separator
      sub.add_item('Materialet') { open_aj_tab('materials') }
      sub.add_item('Cut List / BOM') { open_aj_tab('cutlist') }
    end
    @context_installed = true
  end

  def install
    return if @installed
    @installed = true
    build_menu
    build_toolbar
    install_context_menu
  end

  install unless file_loaded?(__FILE__)
  file_loaded(__FILE__)
end
