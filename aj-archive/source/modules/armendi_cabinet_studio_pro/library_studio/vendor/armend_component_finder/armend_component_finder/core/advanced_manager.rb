# frozen_string_literal: true

require 'json'
require 'fileutils'
require 'digest'
require 'time'

module ArmendComponentFinder
  # Advanced utilities for Library Studio PRO.
  # This module intentionally keeps expensive operations user-triggered.
  class AdvancedManager
    PREVIEW_DICT = 'ArmendiLibraryPreview'.freeze

    def initialize(settings, component_manager, material_manager, favorites_manager, usage_manager, recent_manager, data_dir)
      @settings = settings
      @component_manager = component_manager
      @material_manager = material_manager
      @favorites_manager = favorites_manager
      @usage_manager = usage_manager
      @recent_manager = recent_manager
      @data_dir = data_dir
      @backup_root = File.join(@data_dir, 'backups')
      FileUtils.mkdir_p(@backup_root)
    end

    attr_writer :component_manager, :material_manager

    def dashboard_state
      comps = @component_manager.components
      mats = @material_manager.materials
      counts = @usage_manager.counts
      popular = comps.sort_by { |x| -(counts[normalize(x.path)] || counts[x.path] || 0).to_i }.first(8)
      recent_paths = @recent_manager.items
      recent = recent_paths.map { |p| comps.find { |x| normalize(x.path) == normalize(p) } }.compact.first(8)
      {
        version: '3.0.0',
        components: comps.length,
        materials: mats.length,
        favorites: @favorites_manager.list.length,
        libraries: @settings.libraries.map { |p| library_status(p) },
        smart_collections: smart_collection_counts(comps),
        popular: popular.map(&:to_h),
        recent: recent.map(&:to_h),
        project_library: project_library,
        performance: {
          component_cache: File.exist?(ArmendComponentFinder::COMPONENT_CACHE_FILE),
          material_cache: File.exist?(ArmendComponentFinder::MATERIAL_CACHE_FILE),
          mode: @settings.to_h.fetch('performance_mode', true) ? 'FAST INDEX' : 'FULL SCAN'
        }
      }
    rescue => e
      { version: '3.0.0', error: e.message, components: 0, materials: 0, favorites: 0, libraries: [], smart_collections: {}, popular: [], recent: [], project_library: [] }
    end

    def smart_collection_for(name, folder = '', category = '')
      text = [name, folder, category].join(' ').downcase
      return 'Kolona' if text =~ /kolon|column|tall|pantry/
      return 'Poshtë' if text =~ /posht|base|lower|floor cabinet/
      return 'Lartë' if text =~ /lart|wall|upper|hanging/
      return 'Ishuj' if text =~ /ishull|island/
      return 'Frigorifer' if text =~ /frigor|fridge|refriger/
      return 'Furra' if text =~ /furr|oven|microwave|mikro/
      return 'Lavaman' if text =~ /lavaman|sink/
      return 'Këndore' if text =~ /kend|kënd|corner/
      return 'Sirtarë' if text =~ /sirtar|drawer/
      return 'Dyer' if text =~ /der|door|front/
      'Tjera'
    end

    def project_library
      model = Sketchup.active_model
      defs = model.definitions
      rows = []
      defs.each do |definition|
        next if definition.group?
        next if definition.instances.empty?
        source = definition.get_attribute('ArmendiLibrary', 'source_path', '').to_s
        next if source.empty?
        rows << {
          name: definition.get_attribute('ArmendiLibrary', 'display_name', definition.name).to_s,
          path: source,
          category: definition.get_attribute('ArmendiLibrary', 'category', '').to_s,
          count: definition.instances.length,
          collection: smart_collection_for(definition.name, definition.get_attribute('ArmendiLibrary', 'folder', '').to_s, definition.get_attribute('ArmendiLibrary', 'category', '').to_s)
        }
      end
      rows.sort_by { |r| [-r[:count].to_i, r[:name].to_s.downcase] }
    rescue
      []
    end

    # Exact duplicate detection is hash based. Potential duplicates are grouped
    # by normalized name and file size, so the user can inspect them without
    # hashing every file in a very large library.
    def detect_duplicates
      comps = @component_manager.components.reject do |c|
        defined?(::ArmendiCabinetStudioPro::IntegrationBridge) &&
          ::ArmendiCabinetStudioPro::IntegrationBridge.virtual_component_path?(c.path)
      end
      possible = comps.group_by { |c| [normalize_name(c.name), c.size.to_i] }.values.select { |g| g.length > 1 }
      exact = []
      possible.each do |group|
        by_hash = group.group_by { |c| sha256_file(c.path) }
        by_hash.each_value do |same|
          exact << same.map(&:to_h) if same.length > 1
        end
      end
      {
        ok: true,
        exact_groups: exact,
        exact_count: exact.sum(&:length),
        possible_groups: possible.map { |g| g.map(&:to_h) },
        possible_count: possible.sum(&:length),
        scanned: comps.length
      }
    rescue => e
      { ok: false, message: e.message, exact_groups: [], possible_groups: [] }
    end

    def health_check
      checks = []
      @settings.libraries.each_with_index do |path, i|
        exists = File.directory?(path.to_s)
        writable = exists && File.writable?(path.to_s)
        url = (@settings.to_h['library_update_urls'] || {})[path.to_s].to_s
        checks << { name: "Biblioteka #{i + 1}", ok: exists, detail: exists ? path.to_s : "Nuk ekziston: #{path}" }
        checks << { name: "Shkrimi #{i + 1}", ok: writable, detail: writable ? 'OK' : 'Folderi nuk është writable' }
        checks << { name: "URL update #{i + 1}", ok: !url.strip.empty?, detail: url.strip.empty? ? 'URL mungon' : 'URL e ruajtur' }
      end
      checks << { name: 'Index komponentësh', ok: File.exist?(ArmendComponentFinder::COMPONENT_CACHE_FILE), detail: File.exist?(ArmendComponentFinder::COMPONENT_CACHE_FILE) ? 'Cache aktive' : 'Do të krijohet në skanim' }
      checks << { name: 'Index materialesh', ok: File.exist?(ArmendComponentFinder::MATERIAL_CACHE_FILE), detail: File.exist?(ArmendComponentFinder::MATERIAL_CACHE_FILE) ? 'Cache aktive' : 'Do të krijohet në skanim' }
      plugin_url = @settings.to_h['plugin_update_url'].to_s
      checks << { name: 'URL plugin update', ok: !plugin_url.strip.empty?, detail: plugin_url.strip.empty? ? 'URL mungon' : 'URL e ruajtur' }
      checks << { name: 'Backup Center', ok: File.directory?(@backup_root) && File.writable?(@backup_root), detail: "#{backup_sets.length} backup-e" }
      { ok: checks.all? { |x| x[:ok] }, checks: checks, checked_at: Time.now.iso8601 }
    rescue => e
      { ok: false, checks: [{ name: 'Health Check', ok: false, detail: e.message }] }
    end

    def create_library_backup(local_path, progress = nil)
      src = File.expand_path(local_path.to_s)
      raise 'Folderi për backup nuk ekziston.' unless File.directory?(src)
      key = backup_key(src)
      stamp = Time.now.strftime('%Y%m%d_%H%M%S')
      fast = @settings.to_h.fetch('fast_backup', true) != false
      backup_base = fast ? same_volume_backup_base(src) : @backup_root
      begin
        FileUtils.mkdir_p(backup_base)
      rescue
        backup_base = @backup_root
        FileUtils.mkdir_p(backup_base)
      end
      dest = File.join(backup_base, key, stamp)
      FileUtils.mkdir_p(dest)
      files = Dir.glob(File.join(src, '**', '*'), File::FNM_DOTMATCH).select { |x| File.file?(x) }
      total = files.length
      linked = 0
      copied = 0
      files.each_with_index do |file, i|
        rel = file.sub(/\A#{Regexp.escape(src)}[\\\/]?/, '')
        target = File.join(dest, rel)
        FileUtils.mkdir_p(File.dirname(target))
        if fast
          begin
            File.link(file, target)
            linked += 1
          rescue SystemCallError, NotImplementedError
            FileUtils.copy_file(file, target)
            copied += 1
          end
        else
          FileUtils.copy_file(file, target)
          copied += 1
        end
        progress.call(i + 1, total, File.basename(file)) if progress
      end
      mode = linked > 0 ? (copied > 0 ? 'hardlink+copy' : 'hardlink') : 'copy'
      meta = { source: src, created_at: Time.now.iso8601, files: total, mode: mode, hardlinks: linked, copied: copied }
      File.write(File.join(dest, '_armendi_backup.json'), JSON.pretty_generate(meta))
      prune_backups(src)
      { ok: true, path: dest, files: total, hardlinks: linked, copied: copied, mode: mode, message: "FAST Backup: #{total} fajlla (#{linked} hard-link, #{copied} kopje)." }
    end

    def rollback_last(local_path)
      src = File.expand_path(local_path.to_s)
      latest = latest_backup(src)
      raise 'Nuk u gjet backup për këtë folder.' unless latest
      rescue_copy = "#{src}.before_rollback_#{Time.now.strftime('%Y%m%d_%H%M%S')}"
      FileUtils.mv(src, rescue_copy) if File.exist?(src)
      begin
        FileUtils.mkdir_p(src)
        copy_tree_without_meta(latest, src)
      rescue => e
        FileUtils.rm_rf(src)
        FileUtils.mv(rescue_copy, src) if File.exist?(rescue_copy)
        raise e
      end
      { ok: true, message: "U rikthye backup-i #{File.basename(latest)}. Gjendja para rollback u ruajt te #{rescue_copy}", backup: latest, safety_copy: rescue_copy }
    end

    def backup_sets
      roots = [@backup_root]
      Array(@settings.libraries).each { |path| roots << same_volume_backup_base(path.to_s) rescue nil }
      roots.compact.uniq.flat_map do |root|
        next [] unless File.directory?(root)
        Dir.glob(File.join(root, '*', '*', '_armendi_backup.json')).map do |meta_path|
          JSON.parse(File.read(meta_path)) rescue nil
        end.compact
      end
    end

    def preview_component_3d(path)
      cancel_preview
      model = Sketchup.active_model
      definition = model.definitions.load(path.to_s)
      raise 'Komponenti nuk u ngarkua.' unless definition
      tr = Geom::Transformation.new
      inst = model.entities.add_instance(definition, tr)
      inst.set_attribute(PREVIEW_DICT, 'temporary', true)
      inst.set_attribute(PREVIEW_DICT, 'source_path', path.to_s)
      model.selection.clear
      model.selection.add(inst)
      model.active_view.zoom(inst)
      { ok: true, message: 'Preview 3D është në model. Mund ta orbitosh me maus. Shtyp “Mbyll Preview 3D” për ta hequr.' }
    rescue => e
      { ok: false, message: e.message }
    end

    def cancel_preview
      model = Sketchup.active_model
      removed = 0
      model.entities.to_a.each do |ent|
        next unless ent.respond_to?(:get_attribute)
        next unless ent.get_attribute(PREVIEW_DICT, 'temporary', false)
        ent.erase! if ent.valid?
        removed += 1
      end
      model.selection.clear if removed > 0
      { ok: true, removed: removed }
    rescue => e
      { ok: false, message: e.message }
    end

    private

    def normalize(path)
      path.to_s.tr('\\', '/').gsub(%r{/+}, '/')
    end

    def normalize_name(name)
      name.to_s.downcase.gsub(/[_\-]+/, ' ').gsub(/\s+/, ' ').strip
    end

    def sha256_file(path)
      digest = Digest::SHA256.new
      File.open(path, 'rb') do |io|
        buffer = String.new(capacity: 1024 * 1024)
        digest.update(buffer) while io.read(1024 * 1024, buffer)
      end
      digest.hexdigest
    end

    def smart_collection_counts(components)
      h = Hash.new(0)
      components.each { |c| h[smart_collection_for(c.name, c.folder, c.category)] += 1 }
      h.sort_by { |name, count| [-count, name] }.to_h
    end

    def library_status(path)
      p = path.to_s
      { path: p, name: File.basename(p), exists: File.directory?(p), writable: File.directory?(p) && File.writable?(p), update_url: (@settings.to_h['library_update_urls'] || {})[p].to_s }
    end

    def backup_key(path)
      "#{File.basename(path).gsub(/[^0-9A-Za-z_-]/, '_')}_#{Digest::SHA1.hexdigest(normalize(path))[0, 10]}"
    end

    def same_volume_backup_base(path)
      parent = File.dirname(File.expand_path(path.to_s))
      File.join(parent, 'ARMENDI_BACKUPS')
    end

    def backup_roots_for(path)
      [same_volume_backup_base(path), @backup_root].uniq
    rescue
      [@backup_root]
    end

    def backups_for(path)
      key = backup_key(path)
      backup_roots_for(path).flat_map do |base|
        root = File.join(base, key)
        next [] unless File.directory?(root)
        Dir.children(root).map { |name| File.join(root, name) }.select { |p| File.directory?(p) }
      end.sort_by { |p| File.mtime(p) rescue Time.at(0) }.reverse
    end

    def latest_backup(path)
      backups_for(path).first
    end

    def prune_backups(path)
      keep = @settings.to_h.fetch('backup_retention', 3).to_i
      keep = 3 if keep <= 0
      backups_for(path)[keep..]&.each { |p| FileUtils.rm_rf(p) }
    end

    def copy_tree_without_meta(source, destination)
      Dir.glob(File.join(source, '**', '*'), File::FNM_DOTMATCH).each do |src|
        rel = src.sub(/\A#{Regexp.escape(source)}[\\\/]?/, '')
        next if rel.empty? || rel == '_armendi_backup.json'
        dest = File.join(destination, rel)
        if File.directory?(src)
          FileUtils.mkdir_p(dest)
        elsif File.file?(src)
          FileUtils.mkdir_p(File.dirname(dest))
          FileUtils.copy_file(src, dest)
        end
      end
    end
  end
end
