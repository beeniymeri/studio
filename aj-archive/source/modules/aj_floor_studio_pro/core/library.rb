# frozen_string_literal: true
require 'fileutils'

module AJ
  module FloorStudioPro
    module Library
      extend self

      LIBRARY_PATH = File.join(ROOT, 'materials', 'library.json')
      CUSTOM_DIR = File.join(Dir.home, '.aj_floor_studio_pro')
      CUSTOM_LIBRARY = File.join(CUSTOM_DIR, 'custom_presets.json')
      CUSTOM_TEXTURES = File.join(CUSTOM_DIR, 'textures')

      def presets
        @presets ||= begin
          built_in = JSON.parse(File.read(LIBRARY_PATH, encoding: 'UTF-8')).fetch('presets', [])
          built_in + custom_presets
        rescue StandardError => e
          puts("AJ Floor Studio library error: #{e.message}")
          []
        end
      end

      def reload!
        @presets = nil
        presets
      end

      def custom_presets
        return [] unless File.exist?(CUSTOM_LIBRARY)
        JSON.parse(File.read(CUSTOM_LIBRARY, encoding: 'UTF-8')).fetch('presets', [])
      rescue StandardError
        []
      end

      def find(id)
        presets.find { |p| p['id'].to_s == id.to_s }
      end

      def texture_path(preset)
        tex = preset && preset['texture']
        return nil if tex.nil? || tex.to_s.empty?
        if preset['custom']
          File.join(CUSTOM_TEXTURES, tex)
        else
          File.join(ROOT, 'assets', 'textures', tex)
        end
      end

      def import_custom_material
        path = UI.openpanel('Importo materialin e dyshemesë', nil, 'Images|*.jpg;*.jpeg;*.png;*.webp||')
        return nil unless path && File.file?(path)
        FileUtils.mkdir_p(CUSTOM_TEXTURES)
        ext = File.extname(path).downcase
        base = "custom_#{Time.now.to_i}_#{rand(1000..9999)}#{ext}"
        dest = File.join(CUSTOM_TEXTURES, base)
        FileUtils.cp(path, dest)
        base
      rescue StandardError => e
        UI.messagebox("Importi dështoi: #{e.message}")
        nil
      end

      def save_custom_preset(data)
        FileUtils.mkdir_p(CUSTOM_DIR)
        current = custom_presets
        record = {
          'id' => "custom_#{Time.now.to_i}_#{rand(1000..9999)}",
          'name' => data['name'].to_s.empty? ? 'My Floor' : data['name'].to_s,
          'category' => 'custom',
          'width_mm' => data['width_mm'].to_f,
          'height_mm' => data['height_mm'].to_f,
          'thickness_mm' => data['thickness_mm'].to_f,
          'default_pattern' => data['pattern'].to_s,
          'allowed_patterns' => [data['pattern'].to_s, 'straight', 'stagger_50', 'diagonal_45'],
          'texture' => data['texture'].to_s,
          'price' => data['price'].to_f,
          'price_unit' => 'm2',
          'pieces_per_box' => data['pieces_per_box'].to_i,
          'area_per_box' => data['area_per_box'].to_f,
          'custom' => true
        }
        current << record
        File.write(CUSTOM_LIBRARY, JSON.pretty_generate('presets' => current))
        reload!
        record
      end
    end
  end
end
