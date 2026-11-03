# frozen_string_literal: true

module AJ
  module FloorStudioPro
    module MaterialManager
      extend self

      GROUT_COLORS = {
        'white' => [242, 242, 238],
        'light_grey' => [205, 205, 202],
        'grey' => [150, 150, 148],
        'dark_grey' => [82, 84, 86],
        'black' => [35, 35, 35],
        'beige' => [196, 181, 153],
        'brown' => [112, 87, 67]
      }.freeze

      def floor_material(model, preset, params)
        id = preset ? preset['id'].to_s : 'custom'
        name = "AJF_#{id}"
        mats = model.materials
        mat = mats[name] || mats.add(name)
        path = Library.texture_path(preset)
        if path && File.exist?(path)
          begin
            mat.texture = path if !mat.texture || mat.texture.filename.to_s != path.to_s
            if mat.texture
              w = [params['width_mm'].to_f, 1.0].max.mm
              h = [params['height_mm'].to_f, 1.0].max.mm
              mat.texture.size = [w, h]
            end
          rescue StandardError => e
            puts("AJ Floor texture warning: #{e.message}")
          end
        else
          mat.color = deterministic_color(id)
        end
        mat
      end

      def grout_material(model, color_name)
        key = color_name.to_s.downcase.gsub(/\s+/, '_')
        rgb = GROUT_COLORS[key] || GROUT_COLORS['grey']
        name = "AJF_Grout_#{key}"
        mat = model.materials[name] || model.materials.add(name)
        mat.color = Sketchup::Color.new(*rgb)
        mat
      end

      def deterministic_color(seed)
        v = seed.to_s.each_byte.reduce(0) { |a, b| (a * 33 + b) & 0xffff }
        r = 120 + (v % 95)
        g = 110 + ((v / 7) % 95)
        b = 100 + ((v / 13) % 95)
        Sketchup::Color.new([r, 235].min, [g, 235].min, [b, 235].min)
      end
    end
  end
end
