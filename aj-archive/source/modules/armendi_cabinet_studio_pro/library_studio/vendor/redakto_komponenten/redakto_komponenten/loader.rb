# frozen_string_literal: true
require 'sketchup.rb'
require_relative 'core/settings_manager'
require 'json'

module ArmendJetishi
  module RedaktoKomponenten
    CM_PER_INCH = 2.54
    MM_PER_INCH = 25.4
    MAX_PARTS = 1200
    MAX_DEPTH = 8
    MAX_PREVIEW_FACES = 3500
    MAX_FACE_VERTICES = 48

    class << self
      def cm_to_in(cm)
        cm.to_f / CM_PER_INCH
      end

      def mm_to_in(mm)
        mm.to_f / MM_PER_INCH
      end

      def in_to_cm(inch)
        inch.to_f * CM_PER_INCH
      end

      def in_to_mm(inch)
        inch.to_f * MM_PER_INCH
      end

      def pick_target(selection = Sketchup.active_model.selection)
        return nil if selection.empty?
        ent = selection.first
        editable_instance?(ent) ? ent : nil
      end

      def editable_instance?(ent)
        ent && ent.valid? && (ent.is_a?(Sketchup::ComponentInstance) || ent.is_a?(Sketchup::Group))
      rescue
        false
      end

      def target_instance(ent)
        editable_instance?(ent) ? ent : nil
      end

      def root_instance
        editable_instance?(@root_instance) ? @root_instance : nil
      end

      def set_root(ent)
        @root_instance = target_instance(ent)
        @root_unique_prepared = false
        @session_started_at = Time.now.to_f
        @root_instance
      end

      def instance_label(ent, fallback = 'Pjesë')
        name = ent.respond_to?(:name) ? ent.name.to_s.strip : ''
        if name.empty? && ent.is_a?(Sketchup::ComponentInstance)
          name = ent.definition.name.to_s.strip
        end
        name.empty? ? fallback : name
      end

      def children_for_container(container)
        ents = if container.is_a?(Sketchup::Group)
                 container.entities
               elsif container.is_a?(Sketchup::ComponentInstance)
                 container.definition.entities
               elsif container.respond_to?(:entities)
                 container.entities
               else
                 nil
               end
        return [] unless ents
        ents.select { |e| editable_instance?(e) }
      rescue
        []
      end

      def root_entities(root)
        return nil unless editable_instance?(root)
        root.is_a?(Sketchup::Group) ? root.entities : root.definition.entities
      end

      def entities_for_entity(ent)
        return nil unless editable_instance?(ent)
        ent.is_a?(Sketchup::Group) ? ent.entities : ent.definition.entities
      end

      def child_instances(ent)
        ents = entities_for_entity(ent)
        return [] unless ents
        ents.select { |e| editable_instance?(e) }
      rescue
        []
      end

      def bounds_corners(bb)
        min = bb.min
        max = bb.max
        [
          Geom::Point3d.new(min.x, min.y, min.z),
          Geom::Point3d.new(max.x, min.y, min.z),
          Geom::Point3d.new(max.x, max.y, min.z),
          Geom::Point3d.new(min.x, max.y, min.z),
          Geom::Point3d.new(min.x, min.y, max.z),
          Geom::Point3d.new(max.x, min.y, max.z),
          Geom::Point3d.new(max.x, max.y, max.z),
          Geom::Point3d.new(min.x, max.y, max.z)
        ]
      end

      def transformed_bounds_points(ent, parent_to_root)
        bb = ent.bounds
        bounds_corners(bb).map { |p| p.transform(parent_to_root) }
      end

      def box_payload(points)
        return { corners: [], center: [0, 0, 0], size_mm: [0, 0, 0] } if points.empty?
        xs = points.map(&:x)
        ys = points.map(&:y)
        zs = points.map(&:z)
        minx, maxx = xs.minmax
        miny, maxy = ys.minmax
        minz, maxz = zs.minmax
        {
          corners: points.map { |p| [in_to_mm(p.x).round(2), in_to_mm(p.y).round(2), in_to_mm(p.z).round(2)] },
          center: [in_to_mm((minx + maxx) * 0.5).round(2), in_to_mm((miny + maxy) * 0.5).round(2), in_to_mm((minz + maxz) * 0.5).round(2)],
          size_mm: [in_to_mm(maxx - minx).abs.round(2), in_to_mm(maxy - miny).abs.round(2), in_to_mm(maxz - minz).abs.round(2)]
        }
      end


      SMART_ROLES = %w[auto panel side top bottom shelf door drawer back plinth leg hardware appliance part free].freeze
      PANELISH_ROLES = %w[panel side top bottom shelf plinth].freeze
      FULLY_FIXED_ROLES = %w[leg hardware appliance].freeze

      def part_role(ent)
        manual = ent.get_attribute('RK_PART', 'smart_role', '').to_s.strip.downcase rescue ''
        return manual if SMART_ROLES.include?(manual) && !%w[auto free].include?(manual)

        # Deep integration with AJ Cabinet Production System: use the manufacturing
        # role already assigned by Editor 1 instead of guessing from the name.
        aj_role = ent.get_attribute('AJ_CABINET_PART', 'role', '').to_s rescue ''
        unless aj_role.empty?
          mapped = case aj_role
                   when 'SideLeft', 'SideRight' then 'side'
                   when 'Top' then 'top'
                   when 'Bottom' then 'bottom'
                   when 'Shelf' then 'shelf'
                   when 'Front', 'GlassFrameStile', 'GlassFrameRail' then 'door'
                   when 'Drawer' then 'drawer'
                   when 'Back' then 'back'
                   when 'Plinth' then 'plinth'
                   when 'HardwareFoot' then 'leg'
                   when 'ApplianceVolume' then 'appliance'
                   when /Hardware|GolaProfile|GolaAssembly/ then 'hardware'
                   when 'Stretcher', 'Panel', 'FillerPanel' then 'panel'
                   else nil
                   end
          return mapped if mapped
        end

        n = instance_label(ent).downcase
        return 'leg' if n =~ /(këmb|kemb|leg|foot|feet|fuss|pied)/
        return 'hardware' if n =~ /(mentesh|hinge|dorez|dorëz|handle|mekaniz|slider|runner|rail|lift|blum|hettich|dtc|hafele|vida|screw|fitting)/
        return 'appliance' if n =~ /(frigor|fridge|refriger|furr|oven|mikro|microwave|lavastovil|dishwasher|lavatrice|washing)/
        return 'plinth' if n =~ /(sokll|cokll|plinth|kick|toe)/
        return 'door' if n =~ /(der[eë]|door|front|fasad)/
        return 'drawer' if n =~ /(sirtar|drawer)/
        return 'top' if n =~ /(tavan|top|kapak[ _-]*(sip[eë]r|lart)|upper[ _-]*(panel|top))/
        return 'bottom' if n =~ /(fund|bottom|base[ _-]*(panel|board)|panel[ _-]*posht)/
        return 'shelf' if n =~ /(raft|shelf)/
        return 'back' if n =~ /(shpin|back|hdf)/
        return 'side' if n =~ /(ansor|side|faqe)/
        return 'panel' if n =~ /(panel|pllak|board|mdf|iver|travers|ndar[eë]s|divider)/
        return 'free' if manual == 'free'
        'part'
      rescue
        'part'
      end

      def material_color_payload(material)
        return [222, 228, 238, 235] unless material
        c = material.color
        alpha = material.respond_to?(:alpha) ? material.alpha.to_f : 1.0
        alpha = alpha <= 1.0 ? (alpha * 255.0) : alpha
        [c.red.to_i, c.green.to_i, c.blue.to_i, [[alpha.round, 45].max, 255].min]
      rescue
        [222, 228, 238, 235]
      end

      def preview_faces_for(ent, to_root, state)
        return [] unless editable_instance?(ent)
        state ||= { count: 0, truncated: false }
        ents = entities_for_entity(ent)
        return [] unless ents
        inherited = ent.material
        out = []
        ents.each do |face|
          next unless face.is_a?(Sketchup::Face)
          if state[:count] >= MAX_PREVIEW_FACES
            state[:truncated] = true
            break
          end
          verts = face.outer_loop.vertices.map(&:position)
          next if verts.length < 3
          # Huge decorative faces are decimated only for the editor preview.
          if verts.length > MAX_FACE_VERTICES
            step = (verts.length.to_f / MAX_FACE_VERTICES).ceil
            verts = verts.each_with_index.select { |_v, i| (i % step).zero? }.map(&:first)
          end
          pts = verts.map { |p| p.transform(to_root) }
          mat = face.material || inherited
          out << {
            points: pts.map { |p| [in_to_mm(p.x).round(2), in_to_mm(p.y).round(2), in_to_mm(p.z).round(2)] },
            color: material_color_payload(mat)
          }
          state[:count] += 1
        end
        out
      rescue
        []
      end

      def transform_to_parent_of_path(root, path)
        tr = Geom::Transformation.new
        current = root
        Array(path)[0...-1].each do |idx|
          child = child_instances(current)[idx.to_i]
          break unless editable_instance?(child)
          tr = tr * child.transformation
          current = child
        end
        tr
      rescue
        Geom::Transformation.new
      end

      def thickness_settings(ent)
        sizes = part_local_size_mm(ent)
        axes = %w[x y z]
        detected_index = sizes.each_with_index.min_by { |v, _i| v.to_f }&.last || 0
        detected_axis = axes[detected_index]
        axis = ent.get_attribute('RK_PART', 'thickness_axis', detected_axis).to_s
        axis = detected_axis unless axes.include?(axis)
        idx = axes.index(axis) || detected_index
        mm = ent.get_attribute('RK_PART', 'thickness_mm', sizes[idx]).to_f
        mm = sizes[idx].to_f if mm <= 0
        {
          locked: !!ent.get_attribute('RK_PART', 'thickness_lock', false),
          axis: axis,
          mm: mm.round(2)
        }
      rescue
        { locked: false, axis: 'x', mm: 18.0 }
      end

      def bb_anchor_point(bb, anchor)
        case anchor.to_s
        when 'min' then bb.min
        when 'max' then bb.max
        else bb.center
        end
      end

      def apply_resize!(ent, tx, ty, tz, anchor = 'origin')
        current = part_local_size_mm(ent)
        target = [tx.to_f, ty.to_f, tz.to_f]
        3.times { |i| target[i] = current[i] if target[i] <= 0 }

        thick = thickness_settings(ent)
        if thick[:locked]
          idx = %w[x y z].index(thick[:axis]) || 0
          target[idx] = thick[:mm].to_f
        end

        factors = 3.times.map do |i|
          current[i].to_f > 1e-9 ? target[i].to_f / current[i].to_f : 1.0
        end

        before = ent.bounds
        tr = ent.transformation
        xa = tr.xaxis.clone
        ya = tr.yaxis.clone
        za = tr.zaxis.clone
        xa.length = xa.length * factors[0] if xa.length > 1e-9
        ya.length = ya.length * factors[1] if ya.length > 1e-9
        za.length = za.length * factors[2] if za.length > 1e-9
        ent.transformation = Geom::Transformation.axes(tr.origin, xa, ya, za)

        unless anchor.to_s == 'origin'
          after = ent.bounds
          before_p = bb_anchor_point(before, anchor)
          after_p = bb_anchor_point(after, anchor)
          ent.transform!(Geom::Transformation.translation(before_p - after_p))
        end
        target
      end

      def copy_entity(parent_ents, ent)
        return nil unless parent_ents
        if ent.is_a?(Sketchup::ComponentInstance)
          copy = parent_ents.add_instance(ent.definition, ent.transformation)
          copy.name = ent.name.to_s unless ent.name.to_s.empty?
          copy.material = ent.material if ent.material
          copy.hidden = ent.hidden? if copy.respond_to?(:hidden=)
          copy.locked = ent.locked? if copy.respond_to?(:locked=) && ent.respond_to?(:locked?)
          %w[thickness_lock thickness_axis thickness_mm smart_role].each do |key|
            value = ent.get_attribute('RK_PART', key, nil)
            copy.set_attribute('RK_PART', key, value) unless value.nil?
          end
          copy
        elsif ent.is_a?(Sketchup::Group) && ent.respond_to?(:copy)
          ent.copy
        end
      rescue
        nil
      end

      def available_materials
        model = Sketchup.active_model
        mats = []
        model.materials.each { |m| mats << m }
        mats.first(800).map do |m|
          { name: m.display_name.to_s, color: material_color_payload(m) }
        end
      rescue
        []
      end

      def part_payload(ent, path, depth, parent_to_root, preview_state = nil)
        box = box_payload(transformed_bounds_points(ent, parent_to_root))
        child_to_root = parent_to_root * ent.transformation
        thick = thickness_settings(ent)
        {
          id: path.join('.'),
          path: path,
          depth: depth,
          name: instance_label(ent, "Pjesë #{path.join('.') }"),
          type: ent.is_a?(Sketchup::Group) ? 'group' : 'component',
          role: part_role(ent),
          smart_role: (ent.get_attribute('RK_PART', 'smart_role', 'auto').to_s rescue 'auto'),
          visible: !ent.hidden?,
          locked: ent.respond_to?(:locked?) ? !!ent.locked? : false,
          material: (ent.material ? ent.material.display_name.to_s : ''),
          material_color: material_color_payload(ent.material),
          corners: box[:corners],
          center: box[:center],
          size_mm: part_local_size_mm(ent).map { |v| v.round(2) },
          world_size_mm: box[:size_mm],
          children: child_instances(ent).length,
          thickness_lock: thick[:locked],
          thickness_axis: thick[:axis],
          thickness_mm: thick[:mm],
          faces: preview_state ? preview_faces_for(ent, child_to_root, preview_state) : []
        }
      rescue => e
        {
          id: path.join('.'), path: path, depth: depth,
          name: instance_label(ent), type: 'unknown', role: 'part', visible: true, locked: false,
          material: '', material_color: [222,228,238,235], corners: [], center: [0,0,0],
          size_mm: [0,0,0], world_size_mm: [0,0,0], children: 0, faces: [],
          thickness_lock: false, thickness_axis: 'x', thickness_mm: 18.0,
          error: e.message
        }
      end

      def scan_parts(root, preview_state = nil)
        parts = []
        return parts unless editable_instance?(root)
        scan_children = lambda do |container, base_path, depth, parent_to_root|
          return if depth > MAX_DEPTH || parts.length >= MAX_PARTS
          kids = child_instances(container)
          kids.each_with_index do |child, idx|
            break if parts.length >= MAX_PARTS
            path = base_path + [idx]
            parts << part_payload(child, path, depth, parent_to_root, preview_state)
            child_to_root = parent_to_root * child.transformation
            scan_children.call(child, path, depth + 1, child_to_root)
          end
        end
        scan_children.call(root, [], 1, Geom::Transformation.new)
        parts
      end

      def resolve_path(root, path)
        return nil unless editable_instance?(root)
        current = root
        Array(path).each do |idx|
          kids = child_instances(current)
          current = kids[idx.to_i]
          return nil unless editable_instance?(current)
        end
        current
      rescue
        nil
      end

      def parent_of_path(root, path)
        p = Array(path)
        return [nil, nil] if p.empty?
        parent_path = p[0...-1]
        parent = parent_path.empty? ? root : resolve_path(root, parent_path)
        [parent, p[-1].to_i]
      end

      def aj_cabinet_root?(inst)
        return false unless inst
        definition = inst.is_a?(Sketchup::ComponentInstance) ? inst.definition : nil
        return false unless definition
        source = definition.get_attribute('AJ_CABINET_SYSTEM', 'source', '').to_s
        axis = definition.get_attribute('AJ_CABINET_SYSTEM', 'axis_standard', '').to_s.upcase
        %w[catalog gola].include?(source) || axis.start_with?('X=GJERESI')
      rescue
        false
      end

      # v5.6.42 — resolve the real AJ cabinet root even when the user is editing
      # inside the component and has a nested panel/front selected. This matters for
      # GOLA: a nested front must NEVER fall through to generic Smart Resize.
      def aj_gola_root_for(ent = nil)
        candidates = []
        candidates << ent if editable_instance?(ent)
        candidates << @root_instance if editable_instance?(@root_instance)

        begin
          path = Sketchup.active_model.active_path
          if path
            arr = path.respond_to?(:to_a) ? path.to_a : Array(path)
            # active_path is outer -> inner; prefer the outer AJ GOLA cabinet.
            arr.each { |x| candidates << x if editable_instance?(x) }
          end
        rescue
          nil
        end

        candidates.compact.uniq.each do |candidate|
          next unless candidate.is_a?(Sketchup::ComponentInstance)
          d = candidate.definition
          next unless d
          return candidate if d.get_attribute('AJ_CABINET_SYSTEM','source','').to_s == 'gola'
        end
        nil
      rescue
        nil
      end

      def read_dims_cm(ent)
        inst = target_instance(ent)
        return nil unless inst

        dict = 'RK'
        ax = inst.get_attribute(dict, 'x_cm', nil)
        ay = inst.get_attribute(dict, 'y_cm', nil)
        az = inst.get_attribute(dict, 'z_cm', nil)

        bb = inst.bounds
        use_world = Settings.get('use_world_axes', true)

        if use_world
          x_in = (bb.max.x - bb.min.x).abs
          y_in = (bb.max.y - bb.min.y).abs
          z_in = (bb.max.z - bb.min.z).abs
        else
          if inst.is_a?(Sketchup::ComponentInstance)
            dbb = inst.definition.bounds
          else
            dbb = inst.entities.bounds
          end
          sx = inst.transformation.xaxis.length
          sy = inst.transformation.yaxis.length
          sz = inst.transformation.zaxis.length
          x_in = dbb.width * sx
          y_in = dbb.height * sy
          z_in = dbb.depth * sz
        end

        measured_x = in_to_cm(x_in)
        measured_y = in_to_cm(y_in)
        # Editor UI semantics are X=depth, Y=width. AJ Cabinet native geometry is
        # X=width, Y=depth, therefore only the semantic values are swapped here.
        if aj_cabinet_root?(inst)
          measured_x, measured_y = measured_y, measured_x
        end
        # v5.6.42 — AJ Cabinet roots carry the manufacturing values in
        # AJ_CABINET_SYSTEM.  Reading generic RK defaults here could silently turn
        # an 18 mm / 150 mm GOLA cabinet into 18 mm / 100 mm when the user only
        # wanted to change W/H/D in Edito Komponentat.
        aj_def = inst.is_a?(Sketchup::ComponentInstance) ? inst.definition : nil
        aj_panel_cm = aj_def ? aj_def.get_attribute('AJ_CABINET_SYSTEM', 'panel_thickness_mm', 0).to_f / 10.0 : 0.0
        aj_plinth_cm = aj_def ? aj_def.get_attribute('AJ_CABINET_SYSTEM', 'plinth_height_mm', 0).to_f / 10.0 : 0.0
        panel_cm = aj_cabinet_root?(inst) && aj_panel_cm > 0 ? aj_panel_cm : inst.get_attribute(dict, 'panel_thickness_cm', Settings.get('panel_thickness_cm', 1.8)).to_f
        plinth_cm = aj_cabinet_root?(inst) && aj_plinth_cm > 0 ? aj_plinth_cm : inst.get_attribute(dict, 'soklla_cm', Settings.get('soklla_cm', 10.0)).to_f
        {
          x_cm: (ax || measured_x).round(1),
          y_cm: (ay || measured_y).round(1),
          z_cm: (az || in_to_cm(z_in)).round(1),
          panel_thickness_cm: panel_cm.round(2),
          soklla_cm: plinth_cm.round(2),
          use_world_axes: Settings.get('use_world_axes', true) ? true : false
        }
      end

      def root_local_bounds(inst)
        ents = root_entities(inst)
        return nil unless ents
        ents.bounds
      rescue
        nil
      end

      def smart_root_dims_cm(inst)
        return read_dims_cm(inst) unless editable_instance?(inst)
        bb = root_local_bounds(inst)
        return read_dims_cm(inst) unless bb
        tr = inst.transformation
        scales = [tr.xaxis.length, tr.yaxis.length, tr.zaxis.length]
        dims = [bb.width, bb.height, bb.depth]
        local_x = in_to_cm(dims[0] * scales[0])
        local_y = in_to_cm(dims[1] * scales[1])
        semantic_x, semantic_y = aj_cabinet_root?(inst) ? [local_y, local_x] : [local_x, local_y]
        {
          x_cm: semantic_x.round(2),
          y_cm: semantic_y.round(2),
          z_cm: in_to_cm(dims[2] * scales[2]).round(2),
          panel_thickness_cm: (aj_cabinet_root?(inst) ? [inst.definition.get_attribute('AJ_CABINET_SYSTEM','panel_thickness_mm',18.0).to_f / 10.0, 0.1].max : inst.get_attribute('RK', 'panel_thickness_cm', Settings.get('panel_thickness_cm', 1.8)).to_f),
          soklla_cm: (aj_cabinet_root?(inst) && inst.definition.get_attribute('AJ_CABINET_SYSTEM','plinth_height_mm',0).to_f > 0 ? inst.definition.get_attribute('AJ_CABINET_SYSTEM','plinth_height_mm',100.0).to_f / 10.0 : inst.get_attribute('RK', 'soklla_cm', Settings.get('soklla_cm', 10.0)).to_f),
          feet_cm: (aj_cabinet_root?(inst) && inst.definition.get_attribute('AJ_CABINET_SYSTEM','leg_height_mm',0).to_f > 0 ? inst.definition.get_attribute('AJ_CABINET_SYSTEM','leg_height_mm',100.0).to_f / 10.0 : inst.get_attribute('RK', 'feet_cm', Settings.get('feet_cm', 10.0)).to_f),
          use_world_axes: false,
          smart_cabinet_resize: true,
          force_standard_panel_thickness: Settings.get('force_standard_panel_thickness', true) ? true : false,
          preserve_hardware_size: Settings.get('preserve_hardware_size', true) ? true : false,
          smart_anchor: Settings.get('smart_anchor', 'min').to_s,
          top_layout: inst.get_attribute('RK', 'top_layout', 'between').to_s,
          bottom_layout: inst.get_attribute('RK', 'bottom_layout', 'between').to_s
        }
      rescue
        read_dims_cm(inst)
      end

      def axis_components(point)
        [point.x, point.y, point.z]
      end

      def point_from_components(values)
        Geom::Point3d.new(values[0].to_f, values[1].to_f, values[2].to_f)
      end

      def bbox_arrays(bb)
        [axis_components(bb.min), axis_components(bb.max)]
      end

      def axis_alignment_map(ent)
        tr = ent.transformation
        vectors = [tr.xaxis, tr.yaxis, tr.zaxis]
        used = []
        map = []
        vectors.each do |v|
          return nil if v.length <= 1e-9
          n = v.normalize
          comps = [n.x.abs, n.y.abs, n.z.abs]
          idx = comps.each_with_index.max_by { |value, _i| value }[1]
          return nil if comps[idx] < 0.965 || used.include?(idx)
          used << idx
          map << idx
        end
        map
      rescue
        nil
      end

      def container_loose_faces?(container)
        ents = entities_for_entity(container)
        return false unless ents
        ents.any? { |e| e.is_a?(Sketchup::Face) }
      rescue
        false
      end

      def make_unique_if_shared!(ent)
        if ent.is_a?(Sketchup::ComponentInstance) && ent.definition.instances.length > 1
          ent.make_unique
        end
        ent
      rescue
        ent
      end

      def smart_part_snapshot(ent)
        bb = ent.bounds
        minv, maxv = bbox_arrays(bb)
        {
          ent: ent,
          bb: bb,
          min: minv,
          max: maxv,
          size: 3.times.map { |i| (maxv[i] - minv[i]).abs },
          role: part_role(ent),
          name: instance_label(ent)
        }
      end

      def smart_fixed_axes(snapshot, options, physical_scale, depth)
        role = snapshot[:role].to_s
        sizes = snapshot[:size]
        phys_mm = 3.times.map do |i|
          scale = physical_scale[i].to_f
          scale = 1.0 if scale <= 1e-9
          in_to_mm(sizes[i] * scale).abs
        end
        fixed = {}

        if role == 'leg'
          # Feet are manufacturing hardware: never scale them with the cabinet.
          3.times { |i| fixed[i] = sizes[i] }
          if depth.zero? && options[:feet_cm].to_f > 0
            scale = physical_scale[2].to_f
            scale = 1.0 if scale <= 1e-9
            fixed[2] = cm_to_in(options[:feet_cm].to_f) / scale
          end
          return fixed
        end

        if %w[hardware appliance].include?(role) && options[:preserve_hardware_size]
          3.times { |i| fixed[i] = sizes[i] }
          return fixed
        end

        # Detect the structural thickness axis. Only the thinnest axis is locked;
        # the other two dimensions remain free to follow the cabinet resize.
        min_idx = phys_mm.each_with_index.min_by { |value, _i| value.to_f }&.last || 0
        min_mm = phys_mm[min_idx].to_f
        panel_ref = [options[:panel_thickness_cm].to_f * 10.0, 18.0].max
        thin_limit = [panel_ref * 2.4, 45.0].max
        panelish = PANELISH_ROLES.include?(role) || %w[door back shelf drawer].include?(role)
        auto_panel = role == 'part' && min_mm > 0.5 && min_mm <= thin_limit && phys_mm.max.to_f >= (min_mm * 3.0)

        if panelish || auto_panel
          if min_mm <= thin_limit || %w[door back].include?(role)
            fixed[min_idx] = sizes[min_idx]
          end
        end

        # Standard 18 mm (or the value entered by the user) is enforced only on
        # real board/panel roles. Door and back thickness stay exactly as modeled.
        if options[:force_standard_panel_thickness] && PANELISH_ROLES.include?(role)
          idx = min_idx
          if phys_mm[idx].to_f >= 8.0 && phys_mm[idx].to_f <= 40.0
            scale = physical_scale[idx].to_f
            scale = 1.0 if scale <= 1e-9
            fixed[idx] = cm_to_in(options[:panel_thickness_cm].to_f) / scale
          end
        end

        if role == 'plinth'
          # Plinth height is a fixed manufacturing rule and must never grow when
          # the cabinet height changes. Width may grow; thickness stays locked.
          if depth.zero? && options[:soklla_cm].to_f > 0
            scale = physical_scale[2].to_f
            scale = 1.0 if scale <= 1e-9
            fixed[2] = cm_to_in(options[:soklla_cm].to_f) / scale
          else
            fixed[2] ||= sizes[2]
          end
        end

        # A manual thickness lock set in the part editor has the highest priority.
        ent = snapshot[:ent]
        if ent && ent.get_attribute('RK_PART', 'thickness_lock', false)
          local_axis_name = ent.get_attribute('RK_PART', 'thickness_axis', 'x').to_s
          local_axis = %w[x y z].index(local_axis_name) || 0
          alignment = axis_alignment_map(ent)
          if alignment
            parent_axis = alignment[local_axis]
            mm = ent.get_attribute('RK_PART', 'thickness_mm', 18.0).to_f
            if mm > 0
              scale = physical_scale[parent_axis].to_f
              scale = 1.0 if scale <= 1e-9
              fixed[parent_axis] = mm_to_in(mm) / scale
            end
          end
        end

        fixed
      rescue
        {}
      end

      def smart_edge_tolerance(root_size, axis, options, physical_scale)
        scale = physical_scale[axis].to_f
        scale = 1.0 if scale <= 1e-9
        mm = [options[:panel_thickness_cm].to_f * 10.0 * 1.8, 12.0].max
        [mm_to_in(mm) / scale, root_size.to_f * 0.018].max
      rescue
        root_size.to_f * 0.02
      end

      def smart_target_bounds(snapshot, old_root_min, old_root_max, new_root_min, new_root_max, fixed_axes, options, physical_scale)
        out_min = Array.new(3, 0.0)
        out_max = Array.new(3, 0.0)
        3.times do |axis|
          r0 = old_root_min[axis].to_f
          r1 = old_root_max[axis].to_f
          nr0 = new_root_min[axis].to_f
          nr1 = new_root_max[axis].to_f
          old_dim = (r1 - r0).abs
          new_dim = (nr1 - nr0).abs
          a = snapshot[:min][axis].to_f
          b = snapshot[:max][axis].to_f
          if fixed_axes.key?(axis)
            size = fixed_axes[axis].to_f.abs
            left_offset = (a - r0).abs
            right_offset = (r1 - b).abs
            tol = smart_edge_tolerance(old_dim, axis, options, physical_scale)
            if left_offset <= tol && left_offset <= right_offset
              out_min[axis] = nr0 + (a - r0)
              out_max[axis] = out_min[axis] + size
            elsif right_offset <= tol
              out_max[axis] = nr1 - (r1 - b)
              out_min[axis] = out_max[axis] - size
            else
              center = (a + b) * 0.5
              ratio = old_dim > 1e-9 ? (center - r0) / old_dim : 0.5
              target_center = nr0 + ratio * new_dim
              out_min[axis] = target_center - size * 0.5
              out_max[axis] = target_center + size * 0.5
            end
          else
            u0 = old_dim > 1e-9 ? (a - r0) / old_dim : 0.0
            u1 = old_dim > 1e-9 ? (b - r0) / old_dim : 1.0
            out_min[axis] = nr0 + u0 * new_dim
            out_max[axis] = nr0 + u1 * new_dim
          end
          if out_max[axis] < out_min[axis]
            out_min[axis], out_max[axis] = out_max[axis], out_min[axis]
          end
        end
        [out_min, out_max]
      end

      def smart_child_physical_scale(ent, parent_physical_scale, alignment)
        tr = ent.transformation
        local_axes = [tr.xaxis.length, tr.yaxis.length, tr.zaxis.length]
        3.times.map do |local_axis|
          parent_axis = alignment[local_axis]
          parent_physical_scale[parent_axis].to_f * local_axes[local_axis].to_f
        end
      end

      def smart_resize_entity_to_bounds!(ent, target_min, target_max, options, physical_scale, depth, warnings)
        target_parent_sizes = 3.times.map { |i| (target_max[i] - target_min[i]).abs }
        target_center = 3.times.map { |i| (target_min[i] + target_max[i]) * 0.5 }
        alignment = axis_alignment_map(ent)

        unless alignment
          warnings << "#{instance_label(ent)}: rotacion jo-ortogonal; u ruajt forma dhe u ripozicionua." if warnings.length < 20
          bb = ent.bounds
          delta = Geom::Vector3d.new(target_center[0] - bb.center.x, target_center[1] - bb.center.y, target_center[2] - bb.center.z)
          ent.transform!(Geom::Transformation.translation(delta))
          return false
        end

        tr = ent.transformation
        local_axis_lengths = [tr.xaxis.length, tr.yaxis.length, tr.zaxis.length]
        target_local_sizes = Array.new(3, 0.0)
        3.times do |local_axis|
          parent_axis = alignment[local_axis]
          axis_scale = local_axis_lengths[local_axis].to_f
          axis_scale = 1.0 if axis_scale <= 1e-9
          target_local_sizes[local_axis] = target_parent_sizes[parent_axis] / axis_scale
        end

        kids = child_instances(ent)
        can_recurse = !kids.empty? && depth < 6
        if can_recurse
          if container_loose_faces?(ent) && warnings.length < 20
            warnings << "#{instance_label(ent)}: ka edhe loose geometry; pjesët Group/Component u ruajtën strukturalisht."
          end
          make_unique_if_shared!(ent)
          child_scale = smart_child_physical_scale(ent, physical_scale, alignment)
          smart_resize_container_children!(ent, target_local_sizes, options, depth + 1, child_scale, warnings)
        else
          # apply_resize! expects the physical size of the instance in its parent
          # coordinate system (after the instance transform), not definition units.
          target_local_physical = Array.new(3, 0.0)
          3.times do |local_axis|
            parent_axis = alignment[local_axis]
            target_local_physical[local_axis] = target_parent_sizes[parent_axis]
          end
          target_mm = target_local_physical.map { |v| in_to_mm(v) }
          apply_resize!(ent, target_mm[0], target_mm[1], target_mm[2], 'origin')
        end

        after = ent.bounds
        delta = Geom::Vector3d.new(target_center[0] - after.center.x, target_center[1] - after.center.y, target_center[2] - after.center.z)
        ent.transform!(Geom::Transformation.translation(delta))
        true
      rescue => e
        warnings << "#{instance_label(ent)}: #{e.message}" if warnings.length < 20
        false
      end

      def smart_resize_container_children!(container, target_dims, options, depth, physical_scale, warnings)
        ents = entities_for_entity(container)
        return false unless ents
        children = ents.select { |e| editable_instance?(e) }
        return false if children.empty?

        old_bb = ents.bounds
        old_min, old_max = bbox_arrays(old_bb)
        old_dims = 3.times.map { |i| (old_max[i] - old_min[i]).abs }
        desired = 3.times.map do |i|
          v = target_dims[i].to_f
          v > 1e-9 ? v : old_dims[i]
        end

        anchor = options[:smart_anchor].to_s
        new_min = Array.new(3, 0.0)
        new_max = Array.new(3, 0.0)
        3.times do |i|
          if anchor == 'center'
            c = (old_min[i] + old_max[i]) * 0.5
            new_min[i] = c - desired[i] * 0.5
            new_max[i] = c + desired[i] * 0.5
          else
            new_min[i] = old_min[i]
            new_max[i] = old_min[i] + desired[i]
          end
        end

        snapshots = children.map { |child| smart_part_snapshot(child) }
        snapshots.each do |snapshot|
          child = snapshot[:ent]
          next unless child && child.valid?
          fixed = smart_fixed_axes(snapshot, options, physical_scale, depth)
          target_min, target_max = smart_target_bounds(snapshot, old_min, old_max, new_min, new_max, fixed, options, physical_scale)
          smart_resize_entity_to_bounds!(child, target_min, target_max, options, physical_scale, depth, warnings)
        end
        true
      rescue => e
        warnings << "Container: #{e.message}" if warnings.length < 20
        false
      end

      def bbox_axis_min(bb, axis)
        axis == 0 ? bb.min.x : (axis == 1 ? bb.min.y : bb.min.z)
      end

      def bbox_axis_max(bb, axis)
        axis == 0 ? bb.max.x : (axis == 1 ? bb.max.y : bb.max.z)
      end

      def bbox_axis_center(bb, axis)
        axis == 0 ? bb.center.x : (axis == 1 ? bb.center.y : bb.center.z)
      end

      def structure_children(root)
        ents = root_entities(root)
        return [] unless ents
        ents.select { |e| editable_instance?(e) }
      rescue
        []
      end

      def auto_side_candidates(root, children)
        explicit = children.select { |e| part_role(e) == 'side' }
        return explicit if explicit.length >= 2
        rbb = root_local_bounds(root)
        return explicit unless rbb
        rh = (rbb.max.z - rbb.min.z).abs
        auto = children.select do |e|
          bb = e.bounds
          z = (bb.max.z - bb.min.z).abs
          xy = [(bb.max.x - bb.min.x).abs, (bb.max.y - bb.min.y).abs]
          thin_mm = in_to_mm(xy.min).abs
          z >= rh * 0.55 && thin_mm > 2.0 && thin_mm <= 60.0
        end
        (explicit + auto).uniq
      rescue
        explicit || []
      end

      def choose_side_pair(root, children)
        candidates = auto_side_candidates(root, children)
        return nil if candidates.length < 2
        best = nil
        candidates.combination(2) do |a,b|
          dx = (a.bounds.center.x - b.bounds.center.x).abs
          dy = (a.bounds.center.y - b.bounds.center.y).abs
          axis = dx >= dy ? 0 : 1
          sep = [dx,dy].max
          score = sep
          if best.nil? || score > best[:score]
            left,right = [a,b].sort_by { |e| bbox_axis_center(e.bounds, axis) }
            best = { left:left, right:right, axis:axis, score:score }
          end
        end
        best
      rescue
        nil
      end

      def auto_horizontal_candidate(root, children, kind)
        role = kind.to_s
        explicit = children.select { |e| part_role(e) == role }
        return explicit.first unless explicit.empty?
        rbb = root_local_bounds(root)
        return nil unless rbb
        rz = (rbb.max.z-rbb.min.z).abs
        center_target = role == 'top' ? rbb.max.z : rbb.min.z
        panels = children.select do |e|
          bb=e.bounds
          z=(bb.max.z-bb.min.z).abs
          z_mm=in_to_mm(z).abs
          wide=[(bb.max.x-bb.min.x).abs,(bb.max.y-bb.min.y).abs].max
          z_mm > 2.0 && z_mm <= 60.0 && wide > z*4.0 && !%w[door drawer back hardware appliance leg plinth].include?(part_role(e))
        end
        panels.min_by { |e| (bbox_axis_center(e.bounds,2)-center_target).abs }
      rescue
        nil
      end

      def structure_part_rows(root)
        children = structure_children(root)
        children.each_with_index.map do |e, idx|
          bb = e.bounds
          {
            index: idx,
            pid: (e.respond_to?(:persistent_id) ? e.persistent_id.to_i : 0),
            name: instance_label(e),
            role: part_role(e),
            size_mm: [
              in_to_mm((bb.max.x-bb.min.x).abs).round(1),
              in_to_mm((bb.max.y-bb.min.y).abs).round(1),
              in_to_mm((bb.max.z-bb.min.z).abs).round(1)
            ]
          }
        end
      rescue
        []
      end

      def structure_saved_entity(root, key, children)
        pid = root.get_attribute('RK', "structure_#{key}_pid", 0).to_i rescue 0
        return nil if pid <= 0
        children.find { |e| e.respond_to?(:persistent_id) && e.persistent_id.to_i == pid }
      rescue
        nil
      end

      def structure_detect_entities(root, children = nil)
        children ||= structure_children(root)
        pair = choose_side_pair(root, children)
        left = structure_saved_entity(root, 'left', children) || (pair && pair[:left])
        right = structure_saved_entity(root, 'right', children) || (pair && pair[:right])
        top = structure_saved_entity(root, 'top', children) || auto_horizontal_candidate(root, children, 'top')
        bottom = structure_saved_entity(root, 'bottom', children) || auto_horizontal_candidate(root, children, 'bottom')
        axis = if left && right
                 dx=(left.bounds.center.x-right.bounds.center.x).abs
                 dy=(left.bounds.center.y-right.bounds.center.y).abs
                 dx >= dy ? 0 : 1
               elsif pair
                 pair[:axis]
               else
                 nil
               end
        {left:left,right:right,top:top,bottom:bottom,axis:axis}
      rescue
        {left:nil,right:nil,top:nil,bottom:nil,axis:nil}
      end

      def structure_layout_status(root)
        children=structure_children(root)
        det=structure_detect_entities(root,children)
        {
          sides_found: det[:left] && det[:right] ? 2 : 0,
          top_found: !!det[:top],
          bottom_found: !!det[:bottom],
          width_axis: det[:axis] == 0 ? 'X' : (det[:axis] == 1 ? 'Y' : '—')
        }
      rescue
        { sides_found:0, top_found:false, bottom_found:false, width_axis:'—' }
      end

      # v5.6.10 — resize on the entity LOCAL axis that maps to the requested
      # parent/root axis. The previous parent-axis scaling could silently fail or
      # distort rotated panels (very common for Side/Top/Bottom parts).
      def structure_scale_parent_axis!(ent, axis, target_min, target_max)
        raise 'Pjesa nuk është valide.' unless ent && ent.valid?
        parent_axis = axis.to_i
        raise 'Boshti strukturor nuk është valid.' unless [0,1,2].include?(parent_axis)
        alignment = axis_alignment_map(ent)
        raise "#{instance_label(ent)} ka rotacion jo-ortogonal; nuk ndryshohet për siguri." unless alignment
        local_axis = alignment.index(parent_axis)
        raise "#{instance_label(ent)} nuk ka bosht lokal për drejtimin e kërkuar." if local_axis.nil?

        target_min = target_min.to_f
        target_max = target_max.to_f
        target_min, target_max = target_max, target_min if target_max < target_min
        target_parent_size = target_max - target_min
        raise "#{instance_label(ent)} ka target zero." if target_parent_size <= 1e-9

        before_sizes = part_local_size_mm(ent).map(&:to_f)
        target_sizes = before_sizes.dup
        target_sizes[local_axis] = in_to_mm(target_parent_size).abs

        # Resize only this instance's mapped local axis. No full-cabinet scale and
        # no change to the other two local dimensions (depth/thickness stay intact).
        make_unique_if_shared!(ent)
        apply_resize!(ent, target_sizes[0], target_sizes[1], target_sizes[2], 'origin')

        # Move to exact target center in the parent coordinate system.
        after = ent.bounds
        target_center = (target_min + target_max) * 0.5
        delta = target_center - bbox_axis_center(after, parent_axis)
        vec = [0.0,0.0,0.0]
        vec[parent_axis] = delta
        ent.transform!(Geom::Transformation.translation(vec))

        # Hard post-condition: if SketchUp/plugin locks prevented the physical
        # result, fail and abort the whole operation instead of pretending it worked.
        check = ent.bounds
        actual_min = bbox_axis_min(check, parent_axis)
        actual_max = bbox_axis_max(check, parent_axis)
        tol = mm_to_in(0.80)
        unless (actual_min - target_min).abs <= tol && (actual_max - target_max).abs <= tol
          raise "#{instance_label(ent)} nuk arriti pozicionin/dimensionin e kërkuar (kontroll fizik dështoi)."
        end
        true
      end

      def structure_move_parent_axis_center!(ent, axis, target_center)
        bb=ent.bounds
        delta=target_center.to_f-bbox_axis_center(bb,axis)
        vec=[0.0,0.0,0.0]; vec[axis]=delta
        ent.transform!(Geom::Transformation.translation(vec))
        true
      end

      def structure_envelope(root, left, right, top, bottom, axis)
        vals=[left,right,top,bottom].compact
        raise 'Nuk ka pjesë të mjaftueshme për envelope strukturor.' if vals.empty?
        saved = %w[width_min width_max z_min z_max].map { |k| root.get_attribute('RK',"structure_envelope_#{k}",nil) rescue nil }
        if saved.all? { |v| !v.nil? }
          return {width_min:saved[0].to_f,width_max:saved[1].to_f,z_min:saved[2].to_f,z_max:saved[3].to_f}
        end
        env={
          width_min: vals.map{|e| bbox_axis_min(e.bounds,axis)}.min,
          width_max: vals.map{|e| bbox_axis_max(e.bounds,axis)}.max,
          z_min: vals.map{|e| bbox_axis_min(e.bounds,2)}.min,
          z_max: vals.map{|e| bbox_axis_max(e.bounds,2)}.max
        }
        env.each { |k,v| root.set_attribute('RK',"structure_envelope_#{k}",v.to_f) }
        env
      end

      def sync_aj_structure_overrides!(root, left, right, top, bottom, width_axis)
        return true unless root && root.respond_to?(:definition)
        definition = root.definition
        return true unless definition.respond_to?(:get_attribute)
        dict = 'AJ_CABINET_SYSTEM'
        raw = definition.get_attribute(dict, 'part_overrides_json', '{}').to_s
        overrides = JSON.parse(raw) rescue {}
        overrides = {} unless overrides.is_a?(Hash)
        depth_axis = width_axis.to_i == 0 ? 1 : 0
        [[left,'side'],[right,'side'],[top,'horizontal'],[bottom,'horizontal']].each do |ent,kind|
          next unless ent && ent.valid? && ent.respond_to?(:get_attribute)
          code = ent.get_attribute('AJ_CABINET_PART','code','').to_s
          next if code.empty?
          bb = ent.bounds
          vals = [
            in_to_mm((bb.max.x-bb.min.x).abs),
            in_to_mm((bb.max.y-bb.min.y).abs),
            in_to_mm((bb.max.z-bb.min.z).abs)
          ]
          ov = overrides[code].is_a?(Hash) ? overrides[code].dup : {}
          if kind == 'side'
            ov['length'] = vals[2].round(3)
            ov['width'] = vals[depth_axis].round(3)
            ov['thickness'] = vals[width_axis.to_i].round(3)
          else
            ov['length'] = vals[width_axis.to_i].round(3)
            ov['width'] = vals[depth_axis].round(3)
            ov['thickness'] = vals[2].round(3)
          end
          overrides[code] = ov
        end
        definition.set_attribute(dict, 'part_overrides_json', JSON.generate(overrides))
        true
      rescue
        true
      end

      # Safe structural rule: only the two sides + top + bottom are touched.
      # The outer cabinet envelope remains fixed. No full-component Scale is used.
      def apply_structure_layout!(root, top_mode, bottom_mode, manage_operation = true, selection = nil)
        top_mode = %w[between outside].include?(top_mode.to_s) ? top_mode.to_s : 'between'
        bottom_mode = %w[between outside].include?(bottom_mode.to_s) ? bottom_mode.to_s : 'between'
        model = Sketchup.active_model
        model.start_operation('Editor Strukturë - Tavan/Fund', true) if manage_operation

        # Critical safety rule: make root unique BEFORE resolving child entities.
        # Otherwise a shared component definition could edit sibling cabinets.
        make_unique_if_shared!(root)
        children = structure_children(root)
        sel = selection.is_a?(Hash) ? selection : {}
        idx = ->(key) do
          raw = sel[key] || sel[key.to_s]
          i = raw.nil? ? nil : raw.to_i
          i && i >= 0 && i < children.length ? children[i] : nil
        end
        det = structure_detect_entities(root, children)
        left = idx.call(:left_index) || det[:left]
        right = idx.call(:right_index) || det[:right]
        top = idx.call(:top_index) || det[:top]
        bottom = idx.call(:bottom_index) || det[:bottom]
        raise 'Zgjidh dy anësoret: MAJTAS dhe DJATHTAS.' unless left && right && left != right
        raise 'Zgjidh panelin TAVAN.' unless top
        raise 'Zgjidh panelin FUND.' unless bottom
        raise 'Tavani dhe Fundi duhet të jenë pjesë të ndryshme.' if top == bottom
        raise 'Tavani/Fundi nuk mund të jenë të njëjta me anësoret.' if [left,right].include?(top) || [left,right].include?(bottom)

        dx=(left.bounds.center.x-right.bounds.center.x).abs
        dy=(left.bounds.center.y-right.bounds.center.y).abs
        axis = dx >= dy ? 0 : 1
        left,right=[left,right].sort_by{|e| bbox_axis_center(e.bounds,axis)}
        lb=left.bounds; rb=right.bounds
        outer_min=[bbox_axis_min(lb,axis),bbox_axis_min(rb,axis)].min
        outer_max=[bbox_axis_max(lb,axis),bbox_axis_max(rb,axis)].max
        inner_min=bbox_axis_max(left.bounds,axis)
        inner_max=bbox_axis_min(right.bounds,axis)
        raise 'Anësoret mbivendosen; nuk aplikohet asnjë ndryshim.' if inner_max <= inner_min

        env=structure_envelope(root,left,right,top,bottom,axis)
        # Width envelope is dictated by actual side faces; keeps external width unchanged.
        env[:width_min]=outer_min; env[:width_max]=outer_max
        top_t=(bbox_axis_max(top.bounds,2)-bbox_axis_min(top.bounds,2)).abs
        bottom_t=(bbox_axis_max(bottom.bounds,2)-bbox_axis_min(bottom.bounds,2)).abs
        raise 'Trashësia e Tavanit/Fundit nuk është valide.' if top_t <= 1e-9 || bottom_t <= 1e-9

        # Side vertical spans change only as required by construction style.
        side_z_min = env[:z_min] + (bottom_mode == 'outside' ? bottom_t : 0.0)
        side_z_max = env[:z_max] - (top_mode == 'outside' ? top_t : 0.0)
        raise 'Konfigurimi lë lartësi të pavlefshme për anësoret.' if side_z_max <= side_z_min
        structure_scale_parent_axis!(left,2,side_z_min,side_z_max)
        structure_scale_parent_axis!(right,2,side_z_min,side_z_max)

        # Top/bottom always stay inside the original external height envelope.
        # Only their WIDTH and Z position changes; depth and thickness stay untouched.
        tw_min,tw_max = top_mode == 'between' ? [inner_min,inner_max] : [outer_min,outer_max]
        bw_min,bw_max = bottom_mode == 'between' ? [inner_min,inner_max] : [outer_min,outer_max]
        structure_scale_parent_axis!(top,axis,tw_min,tw_max)
        structure_move_parent_axis_center!(top,2,env[:z_max]-top_t*0.5)
        structure_scale_parent_axis!(bottom,axis,bw_min,bw_max)
        structure_move_parent_axis_center!(bottom,2,env[:z_min]+bottom_t*0.5)

        # Keep AJ Cut List / production overrides in sync with the real geometry.
        sync_aj_structure_overrides!(root,left,right,top,bottom,axis)

        left.set_attribute('RK_PART','smart_role','side')
        right.set_attribute('RK_PART','smart_role','side')
        top.set_attribute('RK_PART','smart_role','top')
        bottom.set_attribute('RK_PART','smart_role','bottom')
        {'left'=>left,'right'=>right,'top'=>top,'bottom'=>bottom}.each do |key,e|
          root.set_attribute('RK',"structure_#{key}_pid",e.persistent_id.to_i) if e.respond_to?(:persistent_id)
        end
        root.set_attribute('RK','top_layout',top_mode)
        root.set_attribute('RK','bottom_layout',bottom_mode)
        model.commit_operation if manage_operation
        model.active_view.invalidate
        {
          ok:true,
          note:"Struktura u aplikua FIZIKISHT: Tavan=#{top_mode == 'between' ? 'MES ANËSOREVE' : 'MBI ANËSORET'} • Fund=#{bottom_mode == 'between' ? 'MES ANËSOREVE' : 'NËN ANËSORET'}. Fundi=#{in_to_mm((bbox_axis_max(bottom.bounds,axis)-bbox_axis_min(bottom.bounds,axis)).abs).round(1)} mm • Tavani=#{in_to_mm((bbox_axis_max(top.bounds,axis)-bbox_axis_min(top.bounds,axis)).abs).round(1)} mm.",
          top_mode:top_mode,bottom_mode:bottom_mode
        }
      rescue => e
        model.abort_operation rescue nil if manage_operation
        {ok:false,note:"Nuk u aplikua ndryshimi. #{e.message}"}
      end


      # v5.6.14 — SIMPLE PHYSICAL STRUCTURE EDITOR
      # The dedicated editor changes ONE requested panel at a time. Side panels
      # are reference geometry only and are never resized/moved by this editor.
      def simple_structure_traverse_candidate(children)
        explicit = children.select do |e|
          aj = e.get_attribute('AJ_CABINET_PART','role','').to_s rescue ''
          nm = instance_label(e).to_s.downcase
          aj == 'Stretcher' || nm =~ /(travers|stretcher|cross[ _-]*rail|lidh[eë]s)/
        end
        explicit.first
      rescue
        nil
      end

      def simple_structure_entity_by_index(children, raw)
        i = raw.nil? ? nil : raw.to_i
        return nil if i.nil? || i < 0 || i >= children.length
        children[i]
      rescue
        nil
      end

      def sync_aj_single_structure_override!(root, ent, width_axis)
        return true unless root && ent && ent.valid? && root.respond_to?(:definition)
        definition = root.definition
        dict = 'AJ_CABINET_SYSTEM'
        code = ent.get_attribute('AJ_CABINET_PART','code','').to_s rescue ''
        return true if code.empty?
        raw = definition.get_attribute(dict, 'part_overrides_json', '{}').to_s
        overrides = JSON.parse(raw) rescue {}
        overrides = {} unless overrides.is_a?(Hash)
        depth_axis = width_axis.to_i == 0 ? 1 : 0
        bb = ent.bounds
        vals = [
          in_to_mm((bb.max.x-bb.min.x).abs),
          in_to_mm((bb.max.y-bb.min.y).abs),
          in_to_mm((bb.max.z-bb.min.z).abs)
        ]
        ov = overrides[code].is_a?(Hash) ? overrides[code].dup : {}
        ov['length'] = vals[width_axis.to_i].round(3)
        ov['width'] = vals[depth_axis].round(3)
        ov['thickness'] = vals[2].round(3)
        overrides[code] = ov
        definition.set_attribute(dict, 'part_overrides_json', JSON.generate(overrides))
        true
      rescue
        true
      end


      # v5.6.14 — PHYSICAL PARENT-BOUNDS ENGINE
      # Resize a child panel directly in its parent coordinate system. This avoids
      # the previous dependency on local definition axis sizes and makes the
      # visible panel bounds land exactly on the requested side faces.
      def structure_force_parent_axis_bounds!(ent, axis, target_min, target_max)
        raise 'Pjesa nuk është valide.' unless ent && ent.valid?
        axis = axis.to_i
        raise 'Boshti strukturor nuk është valid.' unless [0,1,2].include?(axis)
        target_min = target_min.to_f
        target_max = target_max.to_f
        target_min, target_max = target_max, target_min if target_max < target_min
        target_size = target_max - target_min
        raise 'Targeti i panelit është zero.' if target_size <= 1e-9

        # We only allow orthogonal parts for this editor. This guarantees that a
        # parent-axis scale changes exactly one structural dimension, not depth or thickness.
        alignment = axis_alignment_map(ent)
        raise "#{instance_label(ent)} ka rotacion jo-ortogonal; nuk ndryshohet për siguri." unless alignment && alignment.include?(axis)

        before = ent.bounds
        current_min = bbox_axis_min(before, axis)
        current_max = bbox_axis_max(before, axis)
        current_size = (current_max - current_min).abs
        raise "#{instance_label(ent)} ka dimension zero." if current_size <= 1e-9

        factor = target_size / current_size
        scales = [1.0, 1.0, 1.0]
        scales[axis] = factor
        pivot = before.center
        if axis == 0
          pivot = Geom::Point3d.new(current_min, pivot.y, pivot.z)
        elsif axis == 1
          pivot = Geom::Point3d.new(pivot.x, current_min, pivot.z)
        else
          pivot = Geom::Point3d.new(pivot.x, pivot.y, current_min)
        end

        scale_tr = Geom::Transformation.scaling(pivot, scales[0], scales[1], scales[2])
        ent.transformation = scale_tr * ent.transformation

        # Snap the physical minimum face exactly to the requested coordinate.
        after_scale = ent.bounds
        delta = target_min - bbox_axis_min(after_scale, axis)
        move = [0.0,0.0,0.0]
        move[axis] = delta
        ent.transform!(Geom::Transformation.translation(move)) if delta.abs > 1e-10

        # Final correction by centre, useful for tiny floating-point errors.
        check = ent.bounds
        wanted_center = (target_min + target_max) * 0.5
        center_delta = wanted_center - bbox_axis_center(check, axis)
        if center_delta.abs > 1e-10
          move2 = [0.0,0.0,0.0]
          move2[axis] = center_delta
          ent.transform!(Geom::Transformation.translation(move2))
        end

        final = ent.bounds
        tol = mm_to_in(0.25)
        amin = bbox_axis_min(final, axis)
        amax = bbox_axis_max(final, axis)
        unless (amin-target_min).abs <= tol && (amax-target_max).abs <= tol
          raise "#{instance_label(ent)} nuk arriti bounds fizik: #{in_to_mm(amin).round(2)}..#{in_to_mm(amax).round(2)} mm, target #{in_to_mm(target_min).round(2)}..#{in_to_mm(target_max).round(2)} mm."
        end
        true
      end


      # v5.6.30 — INDUSTRIAL BOUNDS ENGINE
      # Works directly in the parent/root coordinate system. It does not depend on
      # the child's local axes, so Side/Top/Bottom groups with rotated local axes
      # still land on the exact requested construction faces. Only ONE parent axis
      # is scaled; the other two physical dimensions remain unchanged.
      def structure_set_parent_axis_bounds_industrial!(ent, axis, target_min, target_max, tolerance_mm = 0.80)
        raise 'Pjesa nuk është valide.' unless ent && ent.valid?
        axis = axis.to_i
        raise 'Boshti strukturor nuk është valid.' unless [0,1,2].include?(axis)
        target_min = target_min.to_f
        target_max = target_max.to_f
        target_min, target_max = target_max, target_min if target_max < target_min
        target_size = target_max - target_min
        raise 'Targeti konstruktiv është zero.' if target_size <= 1e-9

        # A few correction passes make this robust against pre-existing instance
        # scaling and small floating-point drift in SketchUp bounds.
        4.times do
          bb = ent.bounds
          current_min = bbox_axis_min(bb, axis)
          current_max = bbox_axis_max(bb, axis)
          current_size = current_max - current_min
          raise "#{instance_label(ent)} ka dimension fizik zero." if current_size.abs <= 1e-9

          tol = mm_to_in(tolerance_mm.to_f)
          break if (current_min-target_min).abs <= tol && (current_max-target_max).abs <= tol

          factor = target_size / current_size
          center = bb.center
          pivot = Geom::Point3d.new(center.x, center.y, center.z)
          scales = [1.0,1.0,1.0]
          scales[axis] = factor
          ent.transform!(Geom::Transformation.scaling(pivot, scales[0], scales[1], scales[2]))

          bb2 = ent.bounds
          target_center = (target_min + target_max) * 0.5
          delta = target_center - bbox_axis_center(bb2, axis)
          if delta.abs > 1e-10
            vec = [0.0,0.0,0.0]
            vec[axis] = delta
            ent.transform!(Geom::Transformation.translation(vec))
          end
        end

        final = ent.bounds
        amin = bbox_axis_min(final, axis)
        amax = bbox_axis_max(final, axis)
        tol = mm_to_in(tolerance_mm.to_f)
        unless (amin-target_min).abs <= tol && (amax-target_max).abs <= tol
          raise "#{instance_label(ent)} nuk arriti pozicionin industrial: #{in_to_mm(amin).round(2)}..#{in_to_mm(amax).round(2)} mm; target #{in_to_mm(target_min).round(2)}..#{in_to_mm(target_max).round(2)} mm."
        end
        true
      end

      def structure_entity_signature(ent, index=nil)
        return nil unless ent
        {
          index: index,
          code: (ent.get_attribute('AJ_CABINET_PART','code','').to_s rescue ''),
          role: (ent.get_attribute('AJ_CABINET_PART','role','').to_s rescue ''),
          name: instance_label(ent).to_s
        }
      rescue
        { index:index, code:'', role:'', name:'' }
      end

      def structure_resolve_signature(children, sig)
        return nil unless sig.is_a?(Hash)
        code=sig[:code].to_s
        unless code.empty?
          hit=children.find{|e| (e.get_attribute('AJ_CABINET_PART','code','').to_s rescue '') == code}
          return hit if hit
        end
        role=sig[:role].to_s; name=sig[:name].to_s
        unless name.empty?
          hit=children.find do |e|
            instance_label(e).to_s == name && (role.empty? || (e.get_attribute('AJ_CABINET_PART','role','').to_s rescue '') == role)
          end
          return hit if hit
        end
        i=sig[:index]
        i && i.to_i >= 0 && i.to_i < children.length ? children[i.to_i] : nil
      rescue
        nil
      end

      # v5.6.25 — LINKED CONSTRUCTION ENGINE
      # Tavan/Fund are not isolated panels: changing BETWEEN/OUTSIDE changes the
      # required vertical length of both side panels while the OUTER cabinet
      # envelope stays fixed. Front/Back are intentionally NOT resized.
      def structure_infer_horizontal_mode(panel, axis, inner_min, inner_max, outer_min, outer_max)
        return 'between' unless panel && panel.valid?
        amin=bbox_axis_min(panel.bounds,axis); amax=bbox_axis_max(panel.bounds,axis)
        e_between=(amin-inner_min).abs+(amax-inner_max).abs
        e_outside=(amin-outer_min).abs+(amax-outer_max).abs
        e_outside < e_between ? 'outside' : 'between'
      rescue
        'between'
      end

      def structure_reference_z_envelope(root, children, left, right, top, bottom)
        # Prefer a real full-height back panel as the vertical datum. This also
        # repairs cabinets previously affected by the old editor that moved a
        # bottom/top outside the original envelope.
        backs=children.select{|e| part_role(e)=='back'}
        if !backs.empty?
          ref=backs.max_by{|e| (bbox_axis_max(e.bounds,2)-bbox_axis_min(e.bounds,2)).abs}
          span=(bbox_axis_max(ref.bounds,2)-bbox_axis_min(ref.bounds,2)).abs
          if span > mm_to_in(80.0)
            return {z_min:bbox_axis_min(ref.bounds,2),z_max:bbox_axis_max(ref.bounds,2),source:'BACK'}
          end
        end

        # If no back exists, a set of fronts/doors often covers the complete
        # cabinet height. Use their union only when it is not suspiciously short.
        doors=children.select{|e| %w[door drawer].include?(part_role(e))}
        unless doors.empty?
          dz_min=doors.map{|e| bbox_axis_min(e.bounds,2)}.min
          dz_max=doors.map{|e| bbox_axis_max(e.bounds,2)}.max
          side_union_min=[bbox_axis_min(left.bounds,2),bbox_axis_min(right.bounds,2),bbox_axis_min(bottom.bounds,2)].min
          side_union_max=[bbox_axis_max(left.bounds,2),bbox_axis_max(right.bounds,2),bbox_axis_max(top.bounds,2)].max
          door_span=dz_max-dz_min; structural_span=side_union_max-side_union_min
          if door_span > 0 && structural_span > 0 && door_span >= structural_span*0.90
            # Small overlay gaps are normal; expand to the structural union only
            # when it differs by <= 3 mm per edge.
            tol=mm_to_in(3.0)
            zmin=(dz_min-side_union_min).abs<=tol ? [dz_min,side_union_min].min : dz_min
            zmax=(dz_max-side_union_max).abs<=tol ? [dz_max,side_union_max].max : dz_max
            return {z_min:zmin,z_max:zmax,source:'FRONT'}
          end
        end

        vals=[left,right,top,bottom].compact
        {z_min:vals.map{|e| bbox_axis_min(e.bounds,2)}.min,
         z_max:vals.map{|e| bbox_axis_max(e.bounds,2)}.max,
         source:'STRUCTURE'}
      end

      # v5.6.28 — INDEPENDENT EDGE CONSTRUCTION ENGINE
      # Each button edits ONE construction edge only:
      #   FUND  -> bottom panel + LOWER edge of the two sides.
      #   TAVAN -> top panel    + UPPER edge of the two sides.
      #   TRAVERSA -> only its width.
      # The opposite edge and the opposite horizontal panel are never touched.
      def apply_simple_structure_panel!(root, kind, mode, selection = nil)
        kind = kind.to_s
        raise 'Lloji i panelit nuk është valid.' unless %w[top bottom traverse].include?(kind)
        mode = mode.to_s
        allowed = kind == 'traverse' ? %w[between full] : %w[between outside]
        mode = allowed.first unless allowed.include?(mode)
        model = Sketchup.active_model
        model.start_operation("Editor konstruktiv i pavarur - #{kind}", true)

        pre_children = structure_children(root)
        sel = selection.is_a?(Hash) ? selection : {}
        pre_det = structure_detect_entities(root, pre_children)
        l0 = simple_structure_entity_by_index(pre_children, sel['left_index']) || pre_det[:left]
        r0 = simple_structure_entity_by_index(pre_children, sel['right_index']) || pre_det[:right]
        p0 = simple_structure_entity_by_index(pre_children, sel['panel_index'])
        p0 ||= if kind == 'top'
                 simple_structure_entity_by_index(pre_children, sel['top_index']) || pre_det[:top]
               elsif kind == 'bottom'
                 simple_structure_entity_by_index(pre_children, sel['bottom_index']) || pre_det[:bottom]
               else
                 simple_structure_traverse_candidate(pre_children)
               end

        l_sig = structure_entity_signature(l0, pre_children.index(l0))
        r_sig = structure_entity_signature(r0, pre_children.index(r0))
        p_sig = structure_entity_signature(p0, pre_children.index(p0))

        # Make the cabinet unique first, then resolve the same physical children
        # again. This prevents another instance of the same component from changing.
        make_unique_if_shared!(root)
        children = structure_children(root)
        det = structure_detect_entities(root, children)
        left = structure_resolve_signature(children, l_sig) || det[:left]
        right = structure_resolve_signature(children, r_sig) || det[:right]
        panel = structure_resolve_signature(children, p_sig)
        panel ||= if kind == 'top'
                    det[:top]
                  elsif kind == 'bottom'
                    det[:bottom]
                  else
                    simple_structure_traverse_candidate(children)
                  end

        raise 'Zgjidh anësoren MAJTAS dhe DJATHTAS.' unless left && right && left != right
        panel_label = kind == 'top' ? 'TAVAN' : (kind == 'bottom' ? 'FUND' : 'TRAVERSË')
        raise "Zgjidh panelin #{panel_label}." unless panel && panel.valid?
        raise 'Paneli nuk mund të jetë njëra nga anësoret.' if panel == left || panel == right

        dx = (left.bounds.center.x - right.bounds.center.x).abs
        dy = (left.bounds.center.y - right.bounds.center.y).abs
        axis = dx >= dy ? 0 : 1
        left, right = [left, right].sort_by { |e| bbox_axis_center(e.bounds, axis) }
        inner_min = bbox_axis_max(left.bounds, axis)
        inner_max = bbox_axis_min(right.bounds, axis)
        outer_min = [bbox_axis_min(left.bounds, axis), bbox_axis_min(right.bounds, axis)].min
        outer_max = [bbox_axis_max(left.bounds, axis), bbox_axis_max(right.bounds, axis)].max
        raise 'Anësoret mbivendosen; kontrollo selektimin.' if inner_max <= inner_min

        old_width_mm = in_to_mm((bbox_axis_max(panel.bounds, axis) - bbox_axis_min(panel.bounds, axis)).abs).round(2)

        # TRAVERSA is fully independent: only left/right span changes.
        if kind == 'traverse'
          target_min, target_max = mode == 'between' ? [inner_min, inner_max] : [outer_min, outer_max]
          structure_set_parent_axis_bounds_industrial!(panel, axis, target_min, target_max)
          panel.set_attribute('RK_PART', 'smart_role', 'panel')
          root.set_attribute('RK', 'simple_traverse_pid', panel.persistent_id.to_i) if panel.respond_to?(:persistent_id)
          root.set_attribute('RK', 'simple_traverse_layout', mode)
          root.set_attribute('RK', 'structure_left_pid', left.persistent_id.to_i) if left.respond_to?(:persistent_id)
          root.set_attribute('RK', 'structure_right_pid', right.persistent_id.to_i) if right.respond_to?(:persistent_id)
          sync_aj_single_structure_override!(root, panel, axis)
          model.commit_operation
          model.active_view.invalidate
          new_width_mm = in_to_mm((bbox_axis_max(panel.bounds, axis) - bbox_axis_min(panel.bounds, axis)).abs).round(2)
          return {ok:true, note:"TRAVERSA: #{mode == 'between' ? 'MES ANËSOREVE' : 'GJERËSI E PLOTË'} • #{old_width_mm} → #{new_width_mm} mm. Fundi, Tavani dhe anësoret nuk u prekën."}
        end

        # Only the selected horizontal panel is resized in WIDTH.
        target_min, target_max = mode == 'between' ? [inner_min, inner_max] : [outer_min, outer_max]
        structure_set_parent_axis_bounds_industrial!(panel, axis, target_min, target_max)

        panel_t = (bbox_axis_max(panel.bounds, 2) - bbox_axis_min(panel.bounds, 2)).abs
        raise "Trashësia e panelit #{panel_label} nuk është valide." if panel_t <= 1e-9

        left_old_min = bbox_axis_min(left.bounds, 2)
        left_old_max = bbox_axis_max(left.bounds, 2)
        right_old_min = bbox_axis_min(right.bounds, 2)
        right_old_max = bbox_axis_max(right.bounds, 2)
        tol = mm_to_in(0.80)

        if kind == 'bottom'
          # Stable lower datum comes ONLY from Fund + the two side panels.
          # The top panel is deliberately ignored and cannot be changed here.
          outer_z = [bbox_axis_min(panel.bounds, 2), left_old_min, right_old_min].min
          structure_move_parent_axis_center!(panel, 2, outer_z + panel_t * 0.5)
          target_side_min = mode == 'outside' ? outer_z + panel_t : outer_z

          # Preserve each side's CURRENT upper edge exactly.
          raise 'Fundi do ta bënte anësoren majtas me lartësi zero.' if left_old_max <= target_side_min
          raise 'Fundi do ta bënte anësoren djathtas me lartësi zero.' if right_old_max <= target_side_min
          structure_set_parent_axis_bounds_industrial!(left, 2, target_side_min, left_old_max)
          structure_set_parent_axis_bounds_industrial!(right, 2, target_side_min, right_old_max)

          # Hard guarantee: TOP EDGE did not move.
          raise 'Skaji i sipërm i anësores majtas ndryshoi pa leje.' if (bbox_axis_max(left.bounds,2)-left_old_max).abs > tol
          raise 'Skaji i sipërm i anësores djathtas ndryshoi pa leje.' if (bbox_axis_max(right.bounds,2)-right_old_max).abs > tol
          raise 'Skaji poshtë i anësores majtas nuk u aplikua.' if (bbox_axis_min(left.bounds,2)-target_side_min).abs > tol
          raise 'Skaji poshtë i anësores djathtas nuk u aplikua.' if (bbox_axis_min(right.bounds,2)-target_side_min).abs > tol
        else
          # Stable upper datum comes ONLY from Tavan + the two side panels.
          # The bottom panel is deliberately ignored and cannot be changed here.
          outer_z = [bbox_axis_max(panel.bounds, 2), left_old_max, right_old_max].max
          structure_move_parent_axis_center!(panel, 2, outer_z - panel_t * 0.5)
          target_side_max = mode == 'outside' ? outer_z - panel_t : outer_z

          # Preserve each side's CURRENT lower edge exactly.
          raise 'Tavani do ta bënte anësoren majtas me lartësi zero.' if target_side_max <= left_old_min
          raise 'Tavani do ta bënte anësoren djathtas me lartësi zero.' if target_side_max <= right_old_min
          structure_set_parent_axis_bounds_industrial!(left, 2, left_old_min, target_side_max)
          structure_set_parent_axis_bounds_industrial!(right, 2, right_old_min, target_side_max)

          # Hard guarantee: BOTTOM EDGE did not move.
          raise 'Skaji i poshtëm i anësores majtas ndryshoi pa leje.' if (bbox_axis_min(left.bounds,2)-left_old_min).abs > tol
          raise 'Skaji i poshtëm i anësores djathtas ndryshoi pa leje.' if (bbox_axis_min(right.bounds,2)-right_old_min).abs > tol
          raise 'Skaji lart i anësores majtas nuk u aplikua.' if (bbox_axis_max(left.bounds,2)-target_side_max).abs > tol
          raise 'Skaji lart i anësores djathtas nuk u aplikua.' if (bbox_axis_max(right.bounds,2)-target_side_max).abs > tol
        end

        # Confirm selected panel width physically reached the requested faces.
        actual_min = bbox_axis_min(panel.bounds, axis)
        actual_max = bbox_axis_max(panel.bounds, axis)
        unless (actual_min-target_min).abs <= tol && (actual_max-target_max).abs <= tol
          raise "#{panel_label} nuk arriti fizikisht gjerësinë e kërkuar."
        end

        left.set_attribute('RK_PART','smart_role','side')
        right.set_attribute('RK_PART','smart_role','side')
        panel.set_attribute('RK_PART','smart_role', kind)
        root.set_attribute('RK','structure_left_pid',left.persistent_id.to_i) if left.respond_to?(:persistent_id)
        root.set_attribute('RK','structure_right_pid',right.persistent_id.to_i) if right.respond_to?(:persistent_id)
        if kind == 'bottom'
          root.set_attribute('RK','simple_bottom_pid',panel.persistent_id.to_i) if panel.respond_to?(:persistent_id)
          root.set_attribute('RK','simple_bottom_layout',mode)
          root.set_attribute('RK','bottom_layout',mode)
          # Sync only sides + Fund. Tavan is not touched or overwritten.
          sync_aj_structure_overrides!(root,left,right,nil,panel,axis)
        else
          root.set_attribute('RK','simple_top_pid',panel.persistent_id.to_i) if panel.respond_to?(:persistent_id)
          root.set_attribute('RK','simple_top_layout',mode)
          root.set_attribute('RK','top_layout',mode)
          # Sync only sides + Tavan. Fund is not touched or overwritten.
          sync_aj_structure_overrides!(root,left,right,panel,nil,axis)
        end
        root.set_attribute('RK','independent_structure_engine','V5.6.30_INDUSTRIAL_ONE_EDGE')

        model.commit_operation
        model.active_view.invalidate
        new_width_mm = in_to_mm((bbox_axis_max(panel.bounds,axis)-bbox_axis_min(panel.bounds,axis)).abs).round(2)
        new_side_l = in_to_mm((bbox_axis_max(left.bounds,2)-bbox_axis_min(left.bounds,2)).abs).round(2)
        new_side_r = in_to_mm((bbox_axis_max(right.bounds,2)-bbox_axis_min(right.bounds,2)).abs).round(2)
        place = if kind == 'bottom'
                  mode == 'between' ? 'MES ANËSOREVE' : 'NËN ANËSORET'
                else
                  mode == 'between' ? 'MES ANËSOREVE' : 'MBI ANËSORET'
                end
        untouched = kind == 'bottom' ? 'Tavani dhe skaji LART i anësoreve' : 'Fundi dhe skaji POSHTË i anësoreve'
        {ok:true, note:"#{panel_label}: #{place} • #{old_width_mm} → #{new_width_mm} mm • anësoret tani #{new_side_l}/#{new_side_r} mm. #{untouched} NUK u prekën."}
      rescue => e
        model.abort_operation rescue nil
        {ok:false,note:"NUK U APLIKUA — #{e.message}"}
      end

      def simple_structure_editor_payload(root)
        rows=structure_part_rows(root)
        children=structure_children(root)
        det=structure_detect_entities(root,children)
        saved = ->(kind, fallback) do
          pid = root.get_attribute('RK',"simple_#{kind}_pid",0).to_i rescue 0
          ent = pid > 0 ? children.find{|e| e.respond_to?(:persistent_id) && e.persistent_id.to_i == pid} : nil
          ent || fallback
        end
        trav=saved.call('traverse',simple_structure_traverse_candidate(children))
        top=saved.call('top',det[:top]); bottom=saved.call('bottom',det[:bottom])
        idx=->(e){e ? children.index(e) : nil}
        local_bb=root_local_bounds(root) || root.bounds
        inferred_top='between'; inferred_bottom='between'
        if det[:left] && det[:right] && top && bottom
          dx=(det[:left].bounds.center.x-det[:right].bounds.center.x).abs
          dy=(det[:left].bounds.center.y-det[:right].bounds.center.y).abs
          axis=dx>=dy ? 0 : 1
          l,r=[det[:left],det[:right]].sort_by{|e| bbox_axis_center(e.bounds,axis)}
          inner_min=bbox_axis_max(l.bounds,axis); inner_max=bbox_axis_min(r.bounds,axis)
          outer_min=[bbox_axis_min(l.bounds,axis),bbox_axis_min(r.bounds,axis)].min
          outer_max=[bbox_axis_max(l.bounds,axis),bbox_axis_max(r.bounds,axis)].max
          inferred_top=structure_infer_horizontal_mode(top,axis,inner_min,inner_max,outer_min,outer_max)
          inferred_bottom=structure_infer_horizontal_mode(bottom,axis,inner_min,inner_max,outer_min,outer_max)
        end
        saved_top_mode=root.get_attribute('RK','simple_top_layout','').to_s rescue ''
        saved_bottom_mode=root.get_attribute('RK','simple_bottom_layout','').to_s rescue ''
        {
          ok:true, root_name:instance_label(root,'Komponenti'),
          root_dims_mm:[in_to_mm((local_bb.max.x-local_bb.min.x).abs).round(1),in_to_mm((local_bb.max.y-local_bb.min.y).abs).round(1),in_to_mm((local_bb.max.z-local_bb.min.z).abs).round(1)],
          parts:rows,
          left_index:idx.call(det[:left]), right_index:idx.call(det[:right]),
          top_index:idx.call(top), bottom_index:idx.call(bottom), traverse_index:idx.call(trav),
          top_mode:%w[between outside].include?(saved_top_mode) ? saved_top_mode : inferred_top,
          bottom_mode:%w[between outside].include?(saved_bottom_mode) ? saved_bottom_mode : inferred_bottom,
          traverse_mode:root.get_attribute('RK','simple_traverse_layout','between').to_s,
          note:'Tavan/Fund punojnë si konstruksion i lidhur: anësoret kompensohen automatikisht, ndërsa H total, Dera dhe Shpina mbesin të pandryshuara.'
        }
      rescue => e
        {ok:false,note:"Gabim gjatë leximit: #{e.message}",parts:[]}
      end

      def structure_editor_payload(root)
        rows=structure_part_rows(root)
        children=structure_children(root)
        det=structure_detect_entities(root,children)
        index_of=->(e){ e ? children.index(e) : nil }
        bb=root.bounds
        {
          ok:true,
          root_name:instance_label(root,'Komponenti'),
          root_dims_mm:[in_to_mm((bb.max.x-bb.min.x).abs).round(1),in_to_mm((bb.max.y-bb.min.y).abs).round(1),in_to_mm((bb.max.z-bb.min.z).abs).round(1)],
          parts:rows,
          left_index:index_of.call(det[:left]), right_index:index_of.call(det[:right]),
          top_index:index_of.call(det[:top]), bottom_index:index_of.call(det[:bottom]),
          top_mode:root.get_attribute('RK','top_layout','between').to_s,
          bottom_mode:root.get_attribute('RK','bottom_layout','between').to_s,
          status:structure_layout_status(root),
          note:'Zgjidh 2 anësoret, tavanin dhe fundin. Apliko prek vetëm këto 4 panele.'
        }
      rescue => e
        {ok:false,note:"Gabim gjatë analizës së strukturës: #{e.message}",parts:[]}
      end

      def sync_structure_editor
        return unless @structure_dlg && @structure_dlg.visible?
        root=root_instance || pick_target
        return unless root
        set_root(root) unless root == root_instance
        @structure_dlg.execute_script("loadStructure(#{simple_structure_editor_payload(root).to_json})")
      rescue
        nil
      end

      def open_structure_editor(ent=nil)
        root=ent || pick_target
        return UI.messagebox('Selekto një komponent/korpus para se të hapësh Editorin Tavan / Fund / Traversë.') unless editable_instance?(root)
        set_root(root)
        if @structure_dlg && @structure_dlg.visible?
          @structure_dlg.bring_to_front
          sync_structure_editor
          return @structure_dlg
        end
        @structure_dlg=UI::HtmlDialog.new(
          dialog_title:'ARMENDI — EDITOR TAVAN / FUND / TRAVERSË',
          preferences_key:'ArmendiStructureEditor_v5628_INDEPENDENT',
          scrollable:true,resizable:true,width:700,height:720,min_width:560,min_height:600,
          style:UI::HtmlDialog::STYLE_DIALOG
        )
        @structure_dlg.set_file(File.join(__dir__,'ui','structure_editor.html'))
        @structure_dlg.add_action_callback('rk_structure_ready'){|_| sync_structure_editor}
        @structure_dlg.add_action_callback('rk_structure_refresh') do |_|
          ent2=pick_target
          set_root(ent2) if ent2
          sync_structure_editor
        end
        @structure_dlg.add_action_callback('rk_structure_apply_one') do |_,raw|
          req=JSON.parse(raw.to_s) rescue {}
          root2=root_instance || pick_target
          result=root2 ? apply_simple_structure_panel!(root2,req['kind'],req['mode'],req) : {ok:false,note:'Selekto një komponent.'}
          data=root2 ? simple_structure_editor_payload(root2) : {ok:false,parts:[]}
          data[:note]=result[:note]; data[:ok]=result[:ok]
          @structure_dlg.execute_script("loadStructure(#{data.to_json})") rescue nil
        end

        @structure_dlg.add_action_callback('rk_structure_apply_safe') do |_,raw|
          req=JSON.parse(raw.to_s) rescue {}
          root2=root_instance || pick_target
          result=root2 ? apply_structure_layout!(root2,req['top_mode'],req['bottom_mode'],true,req) : {ok:false,note:'Selekto një komponent.'}
          data=root2 ? structure_editor_payload(root2) : {ok:false,parts:[]}
          data[:note]=result[:note]; data[:ok]=result[:ok]
          @structure_dlg.execute_script("loadStructure(#{data.to_json})") rescue nil
        end
        @structure_dlg.add_action_callback('rk_structure_zoom') do |_|
          root2=root_instance
          if root2
            Sketchup.active_model.selection.clear
            Sketchup.active_model.selection.add(root2)
            Sketchup.active_model.active_view.zoom(Sketchup.active_model.selection)
          end
        end
        @structure_dlg.set_on_closed{@structure_dlg=nil}
        @structure_dlg.show
        UI.start_timer(0.1,false){sync_structure_editor}
        @structure_dlg
      end

      # v5.6.44 — NATIVE AJ GOLA RESIZE BRIDGE + STANDARD SOURCE PARITY
      # The generic Smart Component Editor is excellent for arbitrary components,
      # but AJ Cabinet GOLA units are parametric manufacturing assemblies. In an
      # oven/microwave column a generic proportional mapping treats Front as a normal
      # panel and moves/resizes it around the fixed ApplianceVolume. The result is the
      # exact bug reported by the user: standard cabinet OK, GOLA column distorted.
      #
      # For every native GOLA cabinet, W/H/D edits are therefore delegated back to
      # AJCabinetProductionSystem.update_cabinet. That builder already owns the
      # SOURCE_DVH + ABSOLUTE TOP FRONT rules, GOLA profile placement, cut metadata,
      # materials and column locks. Never fall back to generic scaling if this bridge
      # is available but fails — a visible error is safer than corrupt geometry.
      def native_aj_gola_resize!(inst, x_cm, y_cm, z_cm, options)
        # If the selection is a nested GOLA front/panel, climb back to the actual
        # AJ Cabinet root through active_path / current editor root.
        gola_root = aj_gola_root_for(inst)
        return nil unless gola_root
        inst = gola_root
        d = inst.definition
        return nil unless d && d.get_attribute('AJ_CABINET_SYSTEM','source','').to_s == 'gola'
        unless defined?(::AJCabinetProductionSystem) && ::AJCabinetProductionSystem.respond_to?(:update_cabinet)
          return { ok:false, note:'Motori parametrik AJ Cabinet nuk është i ngarkuar; GOLA nuk u ndryshua për siguri.' }
        end

        tx, ty, tz = [x_cm, y_cm, z_cm].map(&:to_f)
        return { ok:false, note:'Dimensionet duhet të jenë më të mëdha se 0.' } if [tx,ty,tz].any? { |v| v <= 0 }

        req = {
          'pid'=>(inst.respond_to?(:persistent_id) ? inst.persistent_id : nil),
          # Smart Editor UI: X=thellësi, Y=gjerësi, Z=lartësi.
          # AJ Cabinet API: width, height, depth në mm.
          'width'=>ty * 10.0,
          'height'=>tz * 10.0,
          'depth'=>tx * 10.0,
          'panel_thickness_mm'=>options[:panel_thickness_cm].to_f * 10.0,
          'plinth_height_mm'=>options[:soklla_cm].to_f * 10.0,
          'component_editor_native_gola'=>true,
          'component_editor_use_standard_source_anchors'=>true
        }
        return { ok:false, note:'GOLA nuk ka persistent ID të vlefshëm.' } unless req['pid']

        ::AJCabinetProductionSystem.update_cabinet(req)
        model = Sketchup.active_model
        new_inst = model.selection.to_a.find { |e| editable_instance?(e) && aj_cabinet_root?(e) }
        if !new_inst && ::AJCabinetProductionSystem.respond_to?(:selected_cabinet_instance)
          new_inst = ::AJCabinetProductionSystem.selected_cabinet_instance rescue nil
        end
        return { ok:false, note:'Korpusi GOLA u rindërtua, por instanca e re nuk u gjet për sinkronizim.' } unless new_inst && new_inst.valid?

        new_inst.set_attribute('RK','x_cm',tx)
        new_inst.set_attribute('RK','y_cm',ty)
        new_inst.set_attribute('RK','z_cm',tz)
        new_inst.set_attribute('RK','panel_thickness_cm',options[:panel_thickness_cm].to_f)
        new_inst.set_attribute('RK','soklla_cm',options[:soklla_cm].to_f)
        new_inst.set_attribute('RK','smart_resize',true)
        new_inst.set_attribute('RK','resize_engine','AJ_CABINET_NATIVE_GOLA_V5644')
        nd = new_inst.is_a?(Sketchup::ComponentInstance) ? new_inst.definition : nil
        if nd
          nd.set_attribute('AJ_CABINET_SYSTEM','component_editor_resize_engine','NATIVE_STANDARD_SOURCE_PARITY_V5.6.44')
          nd.set_attribute('AJ_CABINET_SYSTEM','gola_component_editor_standard_parity',true)
          nd.set_attribute('AJ_CABINET_SYSTEM','gola_component_editor_root_resolved',true)
        end
        # The old instance was erased by AJ Cabinet; keep this editor session bound
        # to the replacement so the next Apply cannot accidentally target stale data.
        @root_instance = new_inst
        @root_unique_prepared = false
        model.active_view.invalidate
        result = smart_root_dims_cm(new_inst)
        result.merge(ok:true, note:'GOLA u rindërtua nga i njëjti STANDARD SOURCE si korpusi pa GOLA. Edito Komponentat nuk aktivizon më Column Snapshot; mikrovala/furra/OM ndjekin ankorat origjinale dv.w/dv.h/dv.d. Te MICRO-only ndarjet sipër/poshtë mbeten full-depth sa korpusi.')
      rescue => e
        { ok:false, note:"Gabim NATIVE GOLA RESIZE: #{e.class} #{e.message}. Korpusi nuk u kalua në generic scale." }
      end

      def smart_resize_root!(inst, x_cm, y_cm, z_cm, options)
        model = Sketchup.active_model
        return { ok: false, note: 'Selektro një komponent ose grup.' } unless editable_instance?(inst)
        tx, ty, tz = [x_cm, y_cm, z_cm].map(&:to_f)
        return { ok: false, note: 'Dimensionet duhet të jenë më të mëdha se 0.' } if [tx, ty, tz].any? { |v| v <= 0 }

        make_unique_if_shared!(inst)
        @root_unique_prepared = true

        ents = root_entities(inst)
        return { ok: false, note: 'Komponenti nuk ka përmbajtje të editueshme.' } unless ents
        children = ents.select { |e| editable_instance?(e) }
        return { ok: false, note: 'SMART RESIZE kërkon që panelet/pjesët të jenë Group ose Component. Nuk u gjetën pjesë të ndara.' } if children.empty?

        tr = inst.transformation
        physical_scale = [tr.xaxis.length, tr.yaxis.length, tr.zaxis.length]
        physical_scale.map! { |v| v.to_f <= 1e-9 ? 1.0 : v.to_f }
        target_local = if aj_cabinet_root?(inst)
                         [cm_to_in(ty) / physical_scale[0], cm_to_in(tx) / physical_scale[1], cm_to_in(tz) / physical_scale[2]]
                       else
                         [cm_to_in(tx) / physical_scale[0], cm_to_in(ty) / physical_scale[1], cm_to_in(tz) / physical_scale[2]]
                       end

        warnings = []
        model.start_operation('SMART CABINET RESIZE - Armendi', true)
        ok = smart_resize_container_children!(inst, target_local, options, 0, physical_scale, warnings)
        unless ok
          model.abort_operation
          return { ok: false, note: 'SMART RESIZE nuk mundi ta analizojë strukturën e këtij komponenti.' }
        end

        saved_top = inst.get_attribute('RK','top_layout','').to_s
        saved_bottom = inst.get_attribute('RK','bottom_layout','').to_s
        if %w[between outside].include?(saved_top) || %w[between outside].include?(saved_bottom)
          layout_result = apply_structure_layout!(inst, saved_top.empty? ? 'between' : saved_top, saved_bottom.empty? ? 'between' : saved_bottom, false)
          warnings << layout_result[:note] unless layout_result[:ok] || warnings.length >= 20
        end

        inst.set_attribute('RK', 'x_cm', tx)
        inst.set_attribute('RK', 'y_cm', ty)
        inst.set_attribute('RK', 'z_cm', tz)
        inst.set_attribute('RK', 'panel_thickness_cm', options[:panel_thickness_cm].to_f)
        inst.set_attribute('RK', 'soklla_cm', options[:soklla_cm].to_f)
        inst.set_attribute('RK', 'feet_cm', options[:feet_cm].to_f)
        inst.set_attribute('RK', 'smart_resize', true)
        model.commit_operation
        model.active_view.invalidate

        result = smart_root_dims_cm(inst)
        warning_note = warnings.empty? ? '' : " • Vërejtje: #{warnings.first(3).join(' | ')}"
        result.merge(ok: true, note: "SMART RESIZE u aplikua pa scale të komplet korpusit. Panelet/dera/shpina ruajnë trashësinë; këmbët dhe soklla ruajnë lartësinë.#{warning_note}")
      rescue => e
        model.abort_operation rescue nil
        { ok: false, note: "Gabim SMART RESIZE: #{e.class} #{e.message}" }
      end

      def apply_dims(ent, x_cm, y_cm, z_cm, panel_th_cm, soklla_cm, use_world_axes, extra_options = {})
        inst = target_instance(ent)
        return { ok: false, note: 'Selektro një komponent ose grup.' } unless inst

        opts = extra_options.is_a?(Hash) ? extra_options : {}
        options = {
          panel_thickness_cm: panel_th_cm.to_f > 0 ? panel_th_cm.to_f : Settings.get('panel_thickness_cm', 1.8).to_f,
          soklla_cm: soklla_cm.to_f > 0 ? soklla_cm.to_f : Settings.get('soklla_cm', 10.0).to_f,
          feet_cm: opts['feet_cm'].to_f > 0 ? opts['feet_cm'].to_f : Settings.get('feet_cm', 10.0).to_f,
          force_standard_panel_thickness: opts.key?('force_standard_panel_thickness') ? !!opts['force_standard_panel_thickness'] : Settings.get('force_standard_panel_thickness', true),
          preserve_hardware_size: opts.key?('preserve_hardware_size') ? !!opts['preserve_hardware_size'] : Settings.get('preserve_hardware_size', true),
          smart_anchor: %w[min center].include?(opts['smart_anchor'].to_s) ? opts['smart_anchor'].to_s : Settings.get('smart_anchor', 'min').to_s
        }

        Settings.set('use_world_axes', false)
        Settings.set('panel_thickness_cm', options[:panel_thickness_cm])
        Settings.set('soklla_cm', options[:soklla_cm])
        Settings.set('feet_cm', options[:feet_cm])
        Settings.set('force_standard_panel_thickness', options[:force_standard_panel_thickness])
        Settings.set('preserve_hardware_size', options[:preserve_hardware_size])
        Settings.set('smart_anchor', options[:smart_anchor])
        Settings.set('smart_cabinet_resize', true)

        # Native GOLA cabinets must never go through proportional generic mapping.
        # Standard/non-AJ components retain the proven Smart Resize path unchanged.
        native = native_aj_gola_resize!(inst, x_cm, y_cm, z_cm, options)
        return native if native

        smart_resize_root!(inst, x_cm, y_cm, z_cm, options)
      end

      def ensure_unique_root!
        root = root_instance
        return false unless root
        return true if @root_unique_prepared

        if root.is_a?(Sketchup::ComponentInstance) && root.definition.instances.length > 1
          root.make_unique
        end
        @root_unique_prepared = true
        true
      rescue
        false
      end


      def axis_value(point, axis)
        case axis.to_s
        when 'x' then point.x
        when 'y' then point.y
        else point.z
        end
      end

      def axis_vector(axis, delta)
        case axis.to_s
        when 'x' then Geom::Vector3d.new(delta, 0, 0)
        when 'y' then Geom::Vector3d.new(0, delta, 0)
        else Geom::Vector3d.new(0, 0, delta)
        end
      end

      def align_part!(root, path, ent, axis, target, margin_mm = 0.0)
        parent, _idx = parent_of_path(root, path)
        parent_ents = parent ? entities_for_entity(parent) : root_entities(root)
        return false unless parent_ents
        ref = parent_ents.bounds
        bb = ent.bounds
        margin = mm_to_in(margin_mm.to_f)
        current = case target.to_s
                  when 'min' then axis_value(bb.min, axis)
                  when 'max' then axis_value(bb.max, axis)
                  else axis_value(bb.center, axis)
                  end
        desired = case target.to_s
                  when 'min' then axis_value(ref.min, axis) + margin
                  when 'max' then axis_value(ref.max, axis) - margin
                  else axis_value(ref.center, axis)
                  end
        ent.transform!(Geom::Transformation.translation(axis_vector(axis, desired - current)))
        true
      end

      def mirror_part!(ent, axis)
        bb = ent.bounds
        sx = axis.to_s == 'x' ? -1.0 : 1.0
        sy = axis.to_s == 'y' ? -1.0 : 1.0
        sz = axis.to_s == 'z' ? -1.0 : 1.0
        ent.transform!(Geom::Transformation.scaling(bb.center, sx, sy, sz))
        true
      end

      def set_part_material!(ent, name)
        if name.to_s.strip.empty?
          ent.material = nil
          return true
        end
        model = Sketchup.active_model
        mat = nil
        model.materials.each do |m|
          if m.display_name.to_s == name.to_s || m.name.to_s == name.to_s
            mat = m
            break
          end
        end
        return false unless mat
        ent.material = mat
        true
      end

      def part_details(path)
        root = root_instance
        path = Array(path).map(&:to_i)
        ent = resolve_path(root, path)
        return { ok: false, note: 'Pjesa nuk u gjet. Bëj REFRESH.' } unless ent
        parent_to_root = transform_to_parent_of_path(root, path)
        box = part_payload(ent, path, path.length, parent_to_root, { count: 0, truncated: false })
        tr = ent.transformation
        box.merge(
          ok: true,
          origin_mm: [in_to_mm(tr.origin.x).round(2), in_to_mm(tr.origin.y).round(2), in_to_mm(tr.origin.z).round(2)],
          scale: [tr.xaxis.length.round(5), tr.yaxis.length.round(5), tr.zaxis.length.round(5)]
        )
      end

      def axis_distance_vector(axis, distance)
        v = axis.clone
        return Geom::Vector3d.new(0, 0, 0) if v.length <= 1e-9 || distance.to_f.abs <= 1e-12
        v.length = distance.to_f.abs
        v.reverse! if distance.to_f < 0
        v
      rescue
        Geom::Vector3d.new(0, 0, 0)
      end

      def edit_part(path, action, payload = {})
        model = Sketchup.active_model
        root = root_instance
        return { ok: false, note: 'Komponenti kryesor nuk është aktiv.' } unless root

        path = Array(path).map(&:to_i)
        ent = resolve_path(root, path)
        return { ok: false, note: 'Pjesa nuk u gjet. Bëj REFRESH.' } unless ent
        return { ok: false, note: 'Pjesa është e bllokuar. Zhbllokoje fillimisht.' } if ent.respond_to?(:locked?) && ent.locked? && action.to_s != 'lock'

        model.start_operation("Editor PRO - #{action}", true)

        # Edits inside a component definition should affect only the selected cabinet/object.
        if root.is_a?(Sketchup::ComponentInstance) && root.definition.instances.length > 1
          root.make_unique
          @root_unique_prepared = true
          ent = resolve_path(root, path)
          unless ent
            model.abort_operation
            return { ok: false, note: 'Pjesa ndryshoi pas Make Unique. Bëj REFRESH dhe provo prapë.' }
          end
        end

        case action.to_s
        when 'move'
          dx = mm_to_in(payload['x'].to_f)
          dy = mm_to_in(payload['y'].to_f)
          dz = mm_to_in(payload['z'].to_f)
          mode = payload['mode'].to_s
          if mode == 'local'
            tr = ent.transformation
            vx = axis_distance_vector(tr.xaxis, dx)
            vy = axis_distance_vector(tr.yaxis, dy)
            vz = axis_distance_vector(tr.zaxis, dz)
            vec = vx + vy + vz
          else
            vec = Geom::Vector3d.new(dx, dy, dz)
          end
          ent.transform!(Geom::Transformation.translation(vec))
        when 'rotate'
          deg = payload['deg'].to_f
          axis_name = payload['axis'].to_s.downcase
          mode = payload['mode'].to_s
          tr = ent.transformation
          axis = if mode == 'local'
                   case axis_name
                   when 'x' then tr.xaxis
                   when 'y' then tr.yaxis
                   else tr.zaxis
                   end
                 else
                   case axis_name
                   when 'x' then Geom::Vector3d.new(1,0,0)
                   when 'y' then Geom::Vector3d.new(0,1,0)
                   else Geom::Vector3d.new(0,0,1)
                   end
                 end
          axis = axis.normalize if axis.length > 1e-9
          center = ent.bounds.center
          ent.transform!(Geom::Transformation.rotation(center, axis, deg.degrees))
        when 'resize'
          anchor = payload['anchor'].to_s
          anchor = 'origin' if anchor.empty?
          apply_resize!(ent, payload['x'], payload['y'], payload['z'], anchor)
        when 'resize_handle'
          axis = payload['axis'].to_s.downcase
          side = payload['side'].to_s
          delta = payload['delta'].to_f
          cur = part_local_size_mm(ent)
          idx = %w[x y z].index(axis) || 0
          target = cur.dup
          target[idx] = side == 'min' ? (cur[idx] - delta) : (cur[idx] + delta)
          return abort_edit(model, 'Madhësia minimale është 1 mm.') if target[idx] < 1.0
          anchor = side == 'min' ? 'max' : 'min'
          apply_resize!(ent, target[0], target[1], target[2], anchor)
        when 'thickness_lock'
          value = !!payload['value']
          axis = payload['axis'].to_s.downcase
          axis = detect_thickness_axis_for_action(ent) unless %w[x y z].include?(axis)
          mm = payload['mm'].to_f
          sizes = part_local_size_mm(ent)
          idx = %w[x y z].index(axis) || 0
          mm = sizes[idx] if mm <= 0
          ent.set_attribute('RK_PART', 'thickness_lock', value)
          ent.set_attribute('RK_PART', 'thickness_axis', axis)
          ent.set_attribute('RK_PART', 'thickness_mm', mm)
        when 'align'
          ok = align_part!(root, path, ent, payload['axis'], payload['target'], payload['margin'])
          return abort_edit(model, 'Align nuk mund të aplikohej te kjo pjesë.') unless ok
        when 'mirror'
          mirror_part!(ent, payload['axis'])
        when 'material'
          ok = set_part_material!(ent, payload['name'])
          return abort_edit(model, 'Materiali nuk u gjet në model.') unless ok
        when 'duplicate_offset'
          parent, _idx = parent_of_path(root, path)
          parent_ents = parent ? entities_for_entity(parent) : root_entities(root)
          copy = copy_entity(parent_ents, ent)
          return abort_edit(model, 'Kjo pjesë nuk mund të kopjohet.') unless copy
          dx = mm_to_in(payload['x'].to_f)
          dy = mm_to_in(payload['y'].to_f)
          dz = mm_to_in(payload['z'].to_f)
          copy.transform!(Geom::Transformation.translation(Geom::Vector3d.new(dx, dy, dz)))
        when 'smart_role'
          role = payload['role'].to_s.strip.downcase
          role = 'auto' unless SMART_ROLES.include?(role)
          if role == 'auto'
            ent.delete_attribute('RK_PART', 'smart_role') rescue nil
          else
            ent.set_attribute('RK_PART', 'smart_role', role)
          end
        when 'rename'
          new_name = payload['name'].to_s.strip
          return abort_edit(model, 'Emri nuk mund të jetë bosh.') if new_name.empty?
          ent.name = new_name if ent.respond_to?(:name=)
        when 'hide'
          ent.hidden = true
        when 'show'
          ent.hidden = false
        when 'lock'
          value = !!payload['value']
          ent.locked = value if ent.respond_to?(:locked=)
        when 'delete'
          ent.erase!
        when 'duplicate'
          parent, _idx = parent_of_path(root, path)
          parent_ents = parent ? entities_for_entity(parent) : root_entities(root)
          return abort_edit(model, 'Nuk u gjet prindi i pjesës.') unless parent_ents
          copy = copy_entity(parent_ents, ent)
          return abort_edit(model, 'Kjo pjesë nuk mund të kopjohet me këtë metodë.') unless copy
        else
          return abort_edit(model, "Veprim i panjohur: #{action}")
        end

        model.commit_operation
        model.active_view.invalidate
        { ok: true, note: 'Ndryshimi u aplikua vetëm te pjesa e zgjedhur.', data: editor_payload }
      rescue => e
        model.abort_operation rescue nil
        { ok: false, note: "Gabim: #{e.class} #{e.message}" }
      end

      def detect_thickness_axis_for_action(ent)
        sizes = part_local_size_mm(ent)
        idx = sizes.each_with_index.min_by { |v, _i| v.to_f }&.last || 0
        %w[x y z][idx]
      rescue
        'x'
      end

      def abort_edit(model, note)
        model.abort_operation rescue nil
        { ok: false, note: note }
      end

      def part_local_size_mm(ent)
        bb = if ent.is_a?(Sketchup::ComponentInstance)
               ent.definition.bounds
             else
               ent.entities.bounds
             end
        tr = ent.transformation
        [
          in_to_mm(bb.width * tr.xaxis.length).abs,
          in_to_mm(bb.height * tr.yaxis.length).abs,
          in_to_mm(bb.depth * tr.zaxis.length).abs
        ]
      rescue
        [0.0, 0.0, 0.0]
      end

      def select_part_in_model(path)
        model = Sketchup.active_model
        root = root_instance
        return { ok: false, note: 'Komponenti kryesor nuk është aktiv.' } unless root
        path = Array(path).map(&:to_i)
        target = resolve_path(root, path)
        return { ok: false, note: 'Pjesa nuk u gjet.' } unless target

        begin
          model.active_path = nil if model.respond_to?(:active_path=)
          parent_instances = [root]
          current = root
          path[0...-1].each do |idx|
            current = child_instances(current)[idx]
            parent_instances << current if current
          end
          if model.respond_to?(:active_path=)
            instance_path = defined?(Sketchup::InstancePath) ? Sketchup::InstancePath.new(parent_instances) : parent_instances
            model.active_path = instance_path
          end
          model.selection.clear
          model.selection.add(target)
          model.active_view.zoom(model.selection) unless model.selection.empty?
          { ok: true, note: 'Pjesa u selektua edhe në SketchUp.' }
        rescue => e
          model.active_path = nil rescue nil
          model.selection.clear
          model.selection.add(root) rescue nil
          { ok: false, note: "SketchUp nuk lejoi hyrjen automatike në këtë nivel: #{e.message}" }
        end
      end

      def editor_payload
        root = root_instance
        return { ok: false, note: 'Selektro një komponent ose grup në SketchUp.' } unless root
        dims = smart_root_dims_cm(root) || {}
        root_box = box_payload(bounds_corners(root.bounds))
        preview_state = { count: 0, truncated: false }
        root_faces = preview_faces_for(root, Geom::Transformation.new, preview_state)
        parts = scan_parts(root, preview_state)
        roles = Hash.new(0)
        parts.each { |p| roles[p[:role].to_s] += 1 }
        {
          ok: true,
          root_name: instance_label(root, 'Komponenti'),
          root_dims: dims,
          root_box: root_box,
          root_faces: root_faces,
          parts: parts,
          materials: available_materials,
          roles: roles,
          preview_faces: preview_state[:count],
          preview_truncated: !!preview_state[:truncated],
          structure_status: structure_layout_status(root),
          note: "U gjetën #{parts.length} pjesë • #{preview_state[:count]} faqe për preview 3D."
        }
      rescue => e
        { ok: false, note: "Gabim gjatë leximit: #{e.class} #{e.message}", parts: [], materials: [] }
      end

      def sync_editor
        return unless @dlg && @dlg.visible?
        data = editor_payload
        @dlg.execute_script("loadEditor(#{data.to_json})")
      rescue
        nil
      end

      def dialog
        return @dlg if @dlg && @dlg.visible?

        opts = {
          dialog_title: 'ARMENDI COMPONENT EDITOR PRO 3D — CAD EDITOR',
          preferences_key: PLUGIN_ID,
          scrollable: true,
          resizable: true,
          width: 1480,
          height: 860,
          min_width: 1080,
          min_height: 650,
          style: UI::HtmlDialog::STYLE_DIALOG
        }
        @dlg = UI::HtmlDialog.new(opts)
        @dlg.set_file(File.join(__dir__, 'ui', 'dialog.html'))

        @dlg.add_action_callback('rk_editor_ready') { |_| sync_editor }

        @dlg.add_action_callback('rk_refresh') do |_|
          ent = pick_target
          set_root(ent) if ent
          sync_editor
        end

        @dlg.add_action_callback('rk_apply') do |_, x,y,z,t,s,world,options_json|
          root = root_instance || pick_target
          set_root(root) if root && root != root_instance
          options = JSON.parse(options_json.to_s) rescue {}
          data = apply_dims(root, x,y,z,t,s,world,options)
          result = editor_payload
          result[:note] = data[:note] if data && data[:note]
          result[:ok] = data[:ok] unless data[:ok].nil? if data.is_a?(Hash)
          @dlg.execute_script("loadEditor(#{result.to_json})")
        end

        @dlg.add_action_callback('rk_part_details') do |_, path_json|
          path = JSON.parse(path_json.to_s) rescue []
          @dlg.execute_script("showPartDetails(#{part_details(path).to_json})")
        end

        @dlg.add_action_callback('rk_part_action') do |_, path_json, action, payload_json|
          path = JSON.parse(path_json.to_s) rescue []
          payload = JSON.parse(payload_json.to_s) rescue {}
          result = edit_part(path, action, payload)
          @dlg.execute_script("actionResult(#{result.to_json})")
        end

        @dlg.add_action_callback('rk_select_in_model') do |_, path_json|
          path = JSON.parse(path_json.to_s) rescue []
          result = select_part_in_model(path)
          @dlg.execute_script("setMessage(#{result[:note].to_json}, #{result[:ok] ? 'true' : 'false'})")
        end

        @dlg.add_action_callback('rk_undo') do |_|
          Sketchup.send_action('editUndo:')
          UI.start_timer(0.08, false) { sync_editor }
        rescue => e
          @dlg.execute_script("setMessage(#{("Undo dështoi: " + e.message).to_json}, false)") rescue nil
        end

        @dlg.add_action_callback('rk_redo') do |_|
          Sketchup.send_action('editRedo:')
          UI.start_timer(0.08, false) { sync_editor }
        rescue => e
          @dlg.execute_script("setMessage(#{("Redo dështoi: " + e.message).to_json}, false)") rescue nil
        end

        @dlg.add_action_callback('rk_zoom_root') do |_|
          root = root_instance
          if root
            Sketchup.active_model.active_path = nil rescue nil
            Sketchup.active_model.selection.clear
            Sketchup.active_model.selection.add(root)
            Sketchup.active_model.active_view.zoom(Sketchup.active_model.selection)
          end
        end

        @dlg.add_action_callback('rk_structure_layout') do |_, top_mode, bottom_mode|
          root = root_instance || pick_target
          set_root(root) if root && root != root_instance
          result = root ? apply_structure_layout!(root, top_mode, bottom_mode, true) : {ok:false,note:'Selekto një komponent.'}
          data = editor_payload
          data[:note] = result[:note]
          data[:ok] = result[:ok]
          @dlg.execute_script("loadEditor(#{data.to_json})")
        end

        @dlg.add_action_callback('rk_toggle_open') do |_|
          root = root_instance || pick_target
          result = begin
            if root && defined?(::AJCabinetProductionSystem) && ::AJCabinetProductionSystem.respond_to?(:toggle_cabinet_open)
              ::AJCabinetProductionSystem.toggle_cabinet_open(root)
              { ok: true, note: 'Hap / Mbyll u ekzekutua për korpusin e zgjedhur.' }
            else
              { ok: false, note: 'Motori Hap / Mbyll nuk u gjet.' }
            end
          rescue => e
            { ok: false, note: "Gabim Hap / Mbyll: #{e.message}" }
          end
          @dlg.execute_script("setMessage(#{result[:note].to_json}, #{result[:ok] ? 'true' : 'false'})") rescue nil
          UI.start_timer(0.12, false) { sync_editor }
        end

        @dlg.add_action_callback('rk_save_skp') do |_|
          root = root_instance || pick_target
          result = begin
            if root && defined?(::AJCabinetProductionSystem) && ::AJCabinetProductionSystem.respond_to?(:save_component_skp) && ::AJCabinetProductionSystem.respond_to?(:persistent_id)
              ::AJCabinetProductionSystem.save_component_skp(::AJCabinetProductionSystem.persistent_id(root))
              { ok: true, note: 'Ruajtja SKP u hap.' }
            else
              { ok: false, note: 'Ruajtja SKP nuk është e disponueshme.' }
            end
          rescue => e
            { ok: false, note: "Gabim gjatë ruajtjes SKP: #{e.message}" }
          end
          @dlg.execute_script("setMessage(#{result[:note].to_json}, #{result[:ok] ? 'true' : 'false'})") rescue nil
        end

        @dlg.add_action_callback('rk_report_technical') do |_|
          result = begin
            root = root_instance || pick_target
            if defined?(::AJCabinetProductionSystem) && ::AJCabinetProductionSystem.respond_to?(:print_technical_shop_drawing_report)
              ::AJCabinetProductionSystem.print_technical_shop_drawing_report(root ? [root] : nil)
              { ok: true, note: 'U hap vizatimi teknik / shop drawing për korpusin e zgjedhur.' }
            else
              { ok: false, note: 'Raporti teknik nuk u gjet.' }
            end
          rescue => e
            { ok: false, note: "Gabim raport teknik: #{e.message}" }
          end
          @dlg.execute_script("setMessage(#{result[:note].to_json}, #{result[:ok] ? 'true' : 'false'})") rescue nil
        end

        @dlg.add_action_callback('rk_report_exploded') do |_|
          result = begin
            root = root_instance || pick_target
            if defined?(::AJCabinetProductionSystem) && ::AJCabinetProductionSystem.respond_to?(:print_technical_exploded_report)
              ::AJCabinetProductionSystem.print_technical_exploded_report(root ? [root] : nil)
              { ok: true, note: 'U hap raporti technical exploded për korpusin e zgjedhur.' }
            else
              { ok: false, note: 'Raporti exploded nuk u gjet.' }
            end
          rescue => e
            { ok: false, note: "Gabim raport exploded: #{e.message}" }
          end
          @dlg.execute_script("setMessage(#{result[:note].to_json}, #{result[:ok] ? 'true' : 'false'})") rescue nil
        end

        @dlg.add_action_callback('rk_report_assembly') do |_|
          result = begin
            root = root_instance || pick_target
            if defined?(::AJCabinetProductionSystem) && ::AJCabinetProductionSystem.respond_to?(:print_assembly_report)
              ::AJCabinetProductionSystem.print_assembly_report(root ? [root] : nil)
              { ok: true, note: 'U hap raporti i montimit për korpusin e zgjedhur.' }
            else
              { ok: false, note: 'Raporti i montimit nuk u gjet.' }
            end
          rescue => e
            { ok: false, note: "Gabim raport montimi: #{e.message}" }
          end
          @dlg.execute_script("setMessage(#{result[:note].to_json}, #{result[:ok] ? 'true' : 'false'})") rescue nil
        end

        @dlg.add_action_callback('rk_report_production') do |_|
          result = begin
            if defined?(::AJCabinetProductionSystem) && ::AJCabinetProductionSystem.respond_to?(:print_production_report)
              ::AJCabinetProductionSystem.print_production_report
              { ok: true, note: 'U hap raporti i prodhimit.' }
            else
              { ok: false, note: 'Raporti i prodhimit nuk u gjet.' }
            end
          rescue => e
            { ok: false, note: "Gabim raport prodhimi: #{e.message}" }
          end
          @dlg.execute_script("setMessage(#{result[:note].to_json}, #{result[:ok] ? 'true' : 'false'})") rescue nil
        end

        @dlg.add_action_callback('rk_export_dxf') do |_|
          result = begin
            if defined?(::AJCabinetProductionSystem) && ::AJCabinetProductionSystem.respond_to?(:export_dxf_batch)
              ::AJCabinetProductionSystem.export_dxf_batch
              { ok: true, note: 'Eksporti DXF u hap.' }
            else
              { ok: false, note: 'Eksporti DXF nuk u gjet.' }
            end
          rescue => e
            { ok: false, note: "Gabim eksport DXF: #{e.message}" }
          end
          @dlg.execute_script("setMessage(#{result[:note].to_json}, #{result[:ok] ? 'true' : 'false'})") rescue nil
        end

        @dlg.set_on_closed do
          @dlg = nil
          @root_instance = nil
          @root_unique_prepared = false
        end
        @dlg
      end

      def open_dialog(ent = nil)
        root = ent || pick_target
        set_root(root) if root
        d = dialog
        d.show
        UI.start_timer(0.15, false) { sync_editor }
      end

      def install_ui
        return if @ui_installed
        @ui_installed = true
        icon = File.join(__dir__, 'icons', 'edit_component_pro.svg')
        cmd = UI::Command.new('COMPONENT EDITOR PRO 3D') { open_dialog(pick_target) }
        cmd.small_icon = icon
        cmd.large_icon = icon
        cmd.tooltip = 'COMPONENT EDITOR PRO 3D'
        cmd.status_bar_text = 'CAD Editor: preview me faqe reale, gizmo Move/Resize, lock trashësie, align, mirror, materiale dhe Undo/Redo.'
        tb = ::AJStudioPro.module_toolbar('COMPONENT EDITOR PRO 3D')
        tb.add_item(cmd)
        tb.restore
        UI.menu('Extensions').add_item('COMPONENT EDITOR PRO 3D') { open_dialog(pick_target) }
      end
    end

    install_ui
  end
end
