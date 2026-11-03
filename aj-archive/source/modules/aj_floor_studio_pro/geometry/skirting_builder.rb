# frozen_string_literal: true

module AJ
  module FloorStudioPro
    module SkirtingBuilder
      extend self

      DICT = 'AJ_FLOOR_STUDIO_PRO'
      MIN_SEGMENT = 1.0.mm.to_f

      MODELS = {
        'flat_80' => {
          'name' => 'MDF Flat 80', 'height_mm' => 80.0, 'depth_mm' => 16.0,
          'profile' => [[0, 0], [1, 0], [1, 1], [0, 1]]
        },
        'flat_120' => {
          'name' => 'MDF Flat 120', 'height_mm' => 120.0, 'depth_mm' => 18.0,
          'profile' => [[0, 0], [1, 0], [1, 1], [0, 1]]
        },
        'bevel' => {
          'name' => 'Modern Bevel', 'height_mm' => 100.0, 'depth_mm' => 18.0,
          'profile' => [[0, 0], [1, 0], [1, 0.70], [0.70, 1], [0, 1]]
        },
        'round_top' => {
          'name' => 'Round Top', 'height_mm' => 90.0, 'depth_mm' => 18.0,
          'profile' => [[0, 0], [1, 0], [1, 0.70], [0.98, 0.80], [0.92, 0.89], [0.83, 0.96], [0.70, 1], [0, 1]]
        },
        'bullnose' => {
          'name' => 'Bullnose', 'height_mm' => 100.0, 'depth_mm' => 20.0,
          'profile' => [[0, 0], [1, 0], [1, 0.58], [0.98, 0.70], [0.92, 0.82], [0.82, 0.92], [0.70, 0.98], [0.58, 1], [0, 1]]
        },
        'ogee' => {
          'name' => 'Classic Ogee', 'height_mm' => 120.0, 'depth_mm' => 22.0,
          'profile' => [[0, 0], [1, 0], [1, 0.52], [0.94, 0.60], [0.82, 0.68], [0.76, 0.76], [0.82, 0.84], [0.96, 0.91], [0.88, 0.97], [0.72, 1], [0, 1]]
        },
        'stepped' => {
          'name' => 'Stepped Modern', 'height_mm' => 100.0, 'depth_mm' => 20.0,
          'profile' => [[0, 0], [1, 0], [1, 0.58], [0.72, 0.58], [0.72, 0.78], [0.90, 0.78], [0.90, 1], [0, 1]]
        },
        'classic' => {
          'name' => 'Classic 3-Step', 'height_mm' => 140.0, 'depth_mm' => 24.0,
          'profile' => [[0, 0], [1, 0], [1, 0.48], [0.82, 0.48], [0.82, 0.63], [0.96, 0.63], [0.96, 0.76], [0.78, 0.76], [0.78, 0.88], [0.90, 0.88], [0.90, 1], [0, 1]]
        },
        'shadow' => {
          'name' => 'Shadow Line', 'height_mm' => 100.0, 'depth_mm' => 18.0,
          'profile' => [[0, 0], [1, 0], [1, 0.68], [0.68, 0.68], [0.68, 0.82], [0.94, 0.82], [0.94, 1], [0, 1]]
        },
        'aluminium' => {
          'name' => 'Aluminium Slim', 'height_mm' => 60.0, 'depth_mm' => 12.0,
          'profile' => [[0, 0], [1, 0], [1, 0.88], [0.82, 1], [0, 1]]
        },
        'tile' => {
          'name' => 'Tile Skirting', 'height_mm' => 80.0, 'depth_mm' => 10.0,
          'profile' => [[0, 0], [1, 0], [1, 1], [0, 1]]
        },
        'stone' => {
          'name' => 'Stone Skirting', 'height_mm' => 100.0, 'depth_mm' => 20.0,
          'profile' => [[0, 0], [1, 0], [1, 0.84], [0.92, 0.94], [0.80, 1], [0, 1]]
        }
      }.freeze

      FINISHES = {
        'white' => ['White MDF', [238, 238, 234]],
        'black' => ['Black', [35, 35, 37]],
        'oak' => ['Natural Oak', [179, 132, 81]],
        'walnut' => ['Walnut', [92, 58, 38]],
        'grey' => ['Grey', [132, 135, 139]],
        'aluminium' => ['Aluminium', [172, 177, 181]],
        'brass' => ['Brass', [177, 141, 72]],
        'stone' => ['Stone', [194, 188, 176]]
      }.freeze

      def models_for_ui
        MODELS.map do |id, row|
          {
            'id' => id,
            'name' => row['name'],
            'height_mm' => row['height_mm'],
            'depth_mm' => row['depth_mm'],
            'profile' => row['profile']
          }
        end
      end

      def normalize_params(raw)
        p = raw.is_a?(Hash) ? raw.dup : {}
        model_id = p['model_id'].to_s
        model_id = 'flat_80' unless MODELS.key?(model_id)
        base = MODELS[model_id]
        p['model_id'] = model_id
        p['name'] = base['name']
        p['height_mm'] = positive(p['height_mm'], base['height_mm'])
        p['depth_mm'] = positive(p['depth_mm'], base['depth_mm'])
        p['offset_mm'] = [Utils.safe_float(p['offset_mm'], 0.0), 0.0].max
        p['z_offset_mm'] = Utils.safe_float(p['z_offset_mm'], 0.0)
        p['side'] = %w[left right].include?(p['side'].to_s) ? p['side'].to_s : 'left'
        p['close_loop'] = truthy?(p['close_loop'])
        p['finish'] = FINISHES.key?(p['finish'].to_s) ? p['finish'].to_s : 'white'
        p
      end

      def build(group, points, raw_params, up_vector = nil)
        params = normalize_params(raw_params)
        pts = clean_points(points)
        raise ArgumentError, 'Duhen së paku 2 pika për llajsnen.' if pts.length < 2

        if params['close_loop'] && pts.length >= 3 && pts.first.distance(pts.last) > MIN_SEGMENT
          pts << pts.first.clone
        end

        up = normalized_up(up_vector)
        first_dir = pts[1] - pts[0]
        first_dir = reject_parallel_component(first_dir, up)
        raise ArgumentError, 'Dy pikat e para janë shumë afër ose vertikale.' if first_dir.length < MIN_SEGMENT
        first_dir.normalize!

        side = up.cross(first_dir)
        raise ArgumentError, 'Nuk mund të përcaktohet ana e llajsnes.' if side.length < 1.0e-9
        side.normalize!
        side.reverse! if params['side'] == 'right'

        height = params['height_mm'].to_f.mm.to_f
        depth = params['depth_mm'].to_f.mm.to_f
        offset = params['offset_mm'].to_f.mm.to_f
        zoff = params['z_offset_mm'].to_f.mm.to_f
        profile = MODELS.fetch(params['model_id'])['profile']

        entities = group.entities
        path_edges = []
        pts.each_cons(2) do |a, b|
          next if a.distance(b) < MIN_SEGMENT
          edge = entities.add_line(a, b)
          path_edges << edge if edge
        end
        raise ArgumentError, 'Path-i nuk përmban segmente valide.' if path_edges.empty?

        base = pts.first.offset(up, zoff)
        profile_points = profile.map do |t, z|
          p = base.offset(side, offset + depth * t.to_f)
          p.offset(up, height * z.to_f)
        end

        face = entities.add_face(profile_points)
        raise ArgumentError, 'Profili i llajsnes nuk mund të krijohet.' unless face && face.valid?
        face.reverse! if face.normal.dot(first_dir) < 0

        sweep_mode = 'followme'
        begin
          face.followme(path_edges)
          # FollowMe can fail silently on pathological paths. Verify that it produced side faces.
          raise 'FollowMe nuk prodhoi gjeometri.' if entities.grep(Sketchup::Face).length < 2
        rescue StandardError
          sweep_mode = 'segment_fallback'
          entities.erase_entities(entities.to_a) if entities.length > 0
          build_segment_fallback(entities, pts, profile, up, params['side'], height, depth, offset, zoff)
        end

        material = material_for(Sketchup.active_model, params['finish'])
        entities.grep(Sketchup::Face).each do |f|
          f.material = material
          f.back_material = material
        end

        # The path is construction geometry for the sweep. Remove only loose path edges
        # that are not used by a resulting face, keeping generated boundary edges intact.
        path_edges.each do |edge|
          next unless edge.valid?
          edge.erase! if edge.faces.empty?
        rescue StandardError
          nil
        end

        total_length = pts.each_cons(2).sum { |a, b| a.distance(b).to_f } * 25.4
        persist(group, pts, params, up, total_length)
        {
          'model' => params['name'],
          'height_mm' => params['height_mm'].round(1),
          'depth_mm' => params['depth_mm'].round(1),
          'length_mm' => total_length.round(1),
          'length_m' => (total_length / 1000.0).round(3),
          'segments' => pts.length - 1,
          'closed' => params['close_loop'],
          'sweep_mode' => sweep_mode
        }
      end

      def skirting_group?(entity)
        entity.respond_to?(:get_attribute) && entity.get_attribute(DICT, 'AJ_SKIRTING') == true
      end

      def data_from_group(group)
        return nil unless skirting_group?(group)
        {
          'params' => Utils.parse_json(group.get_attribute(DICT, 'skirting_params_json'), {}),
          'points' => Utils.parse_json(group.get_attribute(DICT, 'skirting_points_json'), []),
          'up' => Utils.parse_json(group.get_attribute(DICT, 'skirting_up_json'), [0, 0, 1]),
          'length_mm' => group.get_attribute(DICT, 'skirting_length_mm').to_f
        }
      rescue StandardError
        nil
      end

      private

      def positive(value, fallback)
        v = Utils.safe_float(value, fallback)
        v > 0.1 ? v : fallback.to_f
      end

      def truthy?(value)
        value == true || value.to_s == 'true' || value.to_s == '1'
      end

      def clean_points(points)
        out = []
        Array(points).each do |p|
          pt = p.is_a?(Geom::Point3d) ? p.clone : Geom::Point3d.new(p)
          next if out.any? && out.last.distance(pt) < MIN_SEGMENT
          out << pt
        end
        out
      end

      def normalized_up(vector)
        up = if vector && vector.respond_to?(:length) && vector.length > 1.0e-9
               vector.clone
             else
               Geom::Vector3d.new(0, 0, 1)
             end
        up.normalize!
        up
      end

      def reject_parallel_component(vector, normal)
        dot = vector.dot(normal)
        vector - Geom::Vector3d.new(normal.x * dot, normal.y * dot, normal.z * dot)
      end

      def build_segment_fallback(entities, points, profile, up, side_name, height, depth, offset, zoff)
        created = 0
        points.each_cons(2) do |a, b|
          dir = b - a
          dir = reject_parallel_component(dir, up)
          next if dir.length < MIN_SEGMENT
          dir.normalize!
          side = up.cross(dir)
          next if side.length < 1.0e-9
          side.normalize!
          side.reverse! if side_name == 'right'

          sa = a.offset(up, zoff)
          sb = b.offset(up, zoff)
          start_pts = profile.map do |t, z|
            sa.offset(side, offset + depth * t.to_f).offset(up, height * z.to_f)
          end
          end_pts = profile.map do |t, z|
            sb.offset(side, offset + depth * t.to_f).offset(up, height * z.to_f)
          end

          entities.add_face(start_pts.reverse)
          entities.add_face(end_pts)
          n = start_pts.length
          n.times do |i|
            j = (i + 1) % n
            entities.add_face(start_pts[i], start_pts[j], end_pts[j], end_pts[i])
          end
          created += 1
        end
        raise ArgumentError, 'Path-i nuk mund të gjenerojë llajsne.' if created == 0
      end

      def material_for(model, finish_id)
        key = FINISHES.key?(finish_id.to_s) ? finish_id.to_s : 'white'
        label, rgb = FINISHES.fetch(key)
        name = "AJ Skirting — #{label}"
        mat = model.materials[name] || model.materials.add(name)
        mat.color = Sketchup::Color.new(rgb[0], rgb[1], rgb[2])
        mat
      end

      def persist(group, points, params, up, total_length)
        group.name = "AJ Skirting — #{params['name']} — #{(total_length / 1000.0).round(2)} m"
        group.set_attribute(DICT, 'AJ_SKIRTING', true)
        group.set_attribute(DICT, 'skirting_id', group.get_attribute(DICT, 'skirting_id') || SecureRandom.uuid)
        group.set_attribute(DICT, 'version', VERSION)
        group.set_attribute(DICT, 'skirting_params_json', JSON.generate(params))
        group.set_attribute(DICT, 'skirting_points_json', JSON.generate(points.map(&:to_a)))
        group.set_attribute(DICT, 'skirting_up_json', JSON.generate(up.to_a))
        group.set_attribute(DICT, 'skirting_length_mm', total_length)
      end
    end
  end
end
