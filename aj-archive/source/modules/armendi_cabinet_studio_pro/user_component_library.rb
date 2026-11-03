# encoding: UTF-8
require 'sketchup.rb'
require 'fileutils'

module ArmendiCabinetStudioPro
  module UserComponentLibrary
    extend self

    VERSION = '5.6.75'.freeze

    def root
      base = ENV['USERPROFILE'].to_s
      base = Dir.home if base.empty?
      File.join(base, 'Documents', 'AJ Cabinet Studio', 'Komponentat e mia')
    end

    def ensure_root!
      FileUtils.mkdir_p(root)
      register_root_with_finder(root)
      root
    end

    def sanitize_name(name)
      s = name.to_s.strip.gsub(/[\\\/:*?"<>|]+/, '_').gsub(/\s+/, ' ')
      s = 'Folder i ri' if s.empty?
      s[0, 80]
    end

    def register_root_with_finder(path)
      return false unless defined?(::ArmendComponentFinder)
      if ::ArmendComponentFinder.respond_to?(:register_component_library)
        ::ArmendComponentFinder.register_component_library(path)
      elsif ::ArmendComponentFinder.respond_to?(:refresh_component_index!)
        ::ArmendComponentFinder.refresh_component_index!
      end
      true
    rescue
      false
    end

    def create_folder(name=nil)
      ensure_root!
      if name.to_s.strip.empty?
        vals = UI.inputbox(['Emri i folderit'], ['Korpuset e mia'], 'AJ Cabinet — Krijo folder komponentash')
        return nil unless vals
        name = vals[0]
      end
      path = File.join(root, sanitize_name(name))
      FileUtils.mkdir_p(path)
      register_root_with_finder(root)
      path
    end

    def choose_folder
      ensure_root!
      selected = UI.select_directory(title: 'Zgjidh folderin ku do të ruhet komponenti') rescue nil
      selected = root if selected.to_s.empty?
      FileUtils.mkdir_p(selected)
      selected
    end

    def selected_component(inst=nil)
      return inst if inst && inst.valid?
      model = Sketchup.active_model
      ent = model.selection.to_a.find { |e| e.is_a?(Sketchup::ComponentInstance) || e.is_a?(Sketchup::Group) }
      return ent if ent && ent.valid?
      ArmendiCabinetStudioPro.selected_cabinet rescue nil
    end

    def save_component(inst=nil)
      ent = selected_component(inst)
      raise 'Selekto një korpus ose komponent para ruajtjes.' unless ent && ent.valid?
      folder = choose_folder
      return nil unless folder
      definition = ent.is_a?(Sketchup::Group) ? ent.to_component.definition : ent.definition
      default_name = definition.name.to_s.strip
      default_name = 'Komponent AJ' if default_name.empty?
      vals = UI.inputbox(['Emri i komponentit'], [default_name], 'Ruaj në bibliotekën personale')
      return nil unless vals
      filename = sanitize_name(vals[0]) + '.skp'
      path = File.join(folder, filename)
      definition.save_as(path)
      register_root_with_finder(root)
      ::ArmendComponentFinder.refresh_component_index! if defined?(::ArmendComponentFinder) && ::ArmendComponentFinder.respond_to?(:refresh_component_index!)
      path
    end

    def open_root
      path = ensure_root!
      UI.openURL("file:///#{path.tr('\\','/')}")
      path
    end
  end
end
