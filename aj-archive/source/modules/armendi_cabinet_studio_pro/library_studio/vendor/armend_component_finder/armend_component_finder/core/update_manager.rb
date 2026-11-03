# frozen_string_literal: true

require 'net/http'
require 'uri'
require 'cgi'
require 'fileutils'
require 'tmpdir'
require 'securerandom'
require 'digest'
require 'json'
require 'thread'
require 'time'

module ArmendComponentFinder
  # Online updater for user libraries and the full RBZ package.
  #
  # Google Drive notes:
  # - Folder links must be shared as "Anyone with the link".
  # - Google changes its anonymous download endpoints from time to time, so this
  #   updater intentionally has several compatible fallbacks.
  # - Resource keys are preserved when Drive supplies them in a share link.
  #
  # Library updates are non-destructive: new/changed files are copied into the
  # configured local folder while local-only files are left untouched.
  class UpdateManager
    attr_reader :last_plugin_info
    # Use a real browser UA. Google Drive can reject synthetic/non-browser UAs
    # with 401/403 even when the item is publicly shared.
    USER_AGENT = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/151.0.0.0 Safari/537.36'.freeze
    MAX_REDIRECTS = 10
    MAX_HTTP_RETRIES = 3
    DEFAULT_WORKERS = 6
    MAX_WORKERS = 10
    SYNC_CACHE_NAME = '.armendi_remote_sync.json'.freeze
    FAST_ARCHIVE_PATTERN = /\A(?:__)?ARMENDI_(?:LIBRARY_)?FAST_UPDATE(?:[_\-. ].*)?\.zip\z/i

    def initialize(workers: DEFAULT_WORKERS, smart_sync: true, &progress_callback)
      @cookies = {}
      @cookie_mutex = Mutex.new
      @progress_callback = progress_callback
      @last_plugin_info = nil
      @workers = [[workers.to_i, 1].max, MAX_WORKERS].min
      @smart_sync = smart_sync != false
    end

    def update_library(local_path, source_url)
      local_path = File.expand_path(local_path.to_s.strip)
      source_url = source_url.to_s.strip
      raise 'Folderi lokal nuk është caktuar.' if local_path.empty?
      raise 'URL e update-it nuk është caktuar.' if source_url.empty?

      report_progress(1, 'Duke përgatitur TURBO update-in…')
      FileUtils.mkdir_p(local_path)

      Dir.mktmpdir('armendi_library_update_') do |tmp|
        stage = File.join(tmp, 'stage')
        FileUtils.mkdir_p(stage)

        if google_drive_folder_url?(source_url)
          folder_id = extract_google_drive_folder_id(source_url)
          resource_key = extract_resource_key(source_url)
          raise 'Nuk u gjet ID e folderit Google Drive.' if folder_id.to_s.empty?

          report_progress(4, 'TURBO: po kontrollohet fillimisht FAST PACK në rrënjën e Google Drive…')
          cache = load_sync_cache(local_path, folder_id)

          # FAST PACK is detected from the root listing first, so a library with
          # 1,800+ files does not even need a recursive listing when a pack exists.
          _root_name, root_children = read_drive_folder(folder_id, resource_key: resource_key)
          root_files = root_children.reject { |child| child[:folder] }.map do |child|
            name = sanitize_filename(child[:name], child[:id])
            { id: child[:id], name: name, path: name, resource_key: child[:resource_key] }
          end
          fast_archive = choose_fast_archive(root_files)
          if fast_archive
            cached_total = cache['files'].is_a?(Hash) ? cache['files'].length : 0
            previous_pack = cache.dig('fast_pack', 'id').to_s
            if @smart_sync && previous_pack == fast_archive[:id].to_s && all_cached_files_present?(local_path, cache)
              report_progress(100, 'TURBO FAST PACK: paketa online nuk ka ndryshuar; 0 shkarkime.', current: 1, total: 1)
              return {
                ok: true,
                mode: 'google_drive_fast_pack_cached',
                downloaded: 0,
                skipped: cached_total,
                copied: 0,
                message: 'TURBO FAST PACK: nuk ka version të ri; asnjë fajll nuk u shkarkua.'
              }
            end

            archive = File.join(tmp, sanitize_filename(fast_archive[:name], 'ARMENDI_FAST_UPDATE.zip'))
            report_progress(8, "FAST PACK u gjet: #{fast_archive[:name]}. Po shkarkohet vetëm 1 ZIP…", current: 0, total: 1, file: fast_archive[:name])
            download_drive_file(fast_archive[:id], archive, resource_key: fast_archive[:resource_key]) do |received, expected|
              if expected.to_i > 0
                frac = [received.to_f / expected.to_f, 1.0].min
                pct = 8 + (frac * 57).round
                report_progress(pct, "FAST PACK: #{format_mb(received)} / #{format_mb(expected)} MB", current: 0, total: 1, file: fast_archive[:name])
              else
                report_progress(30, "FAST PACK: u shkarkuan #{format_mb(received)} MB…", current: 0, total: 1, file: fast_archive[:name])
              end
            end
            ensure_zip_archive!(archive)
            extracted = File.join(tmp, 'fast_pack')
            FileUtils.mkdir_p(extracted)
            report_progress(68, 'FAST PACK u shkarkua. Po hapet lokalisht…', current: 1, total: 1, file: fast_archive[:name])
            extract_archive(archive, extracted)
            source_root = archive_content_root(extracted, local_path)
            report_progress(80, 'Po aplikohen fajllat lokalisht me shpejtësi të lartë…', current: 0, total: 1)
            copied = merge_tree(source_root, local_path, progress_from: 80, progress_to: 97)
            save_sync_cache(local_path, folder_id, [], fast_pack: fast_archive)
            report_progress(100, "TURBO FAST PACK përfundoi: #{copied} fajlla u aplikuan.", current: 1, total: 1)
            return {
              ok: true,
              mode: 'google_drive_fast_pack',
              downloaded: 1,
              skipped: 0,
              copied: copied,
              message: "TURBO FAST PACK: 1 ZIP u shkarkua dhe #{copied} fajlla u përditësuan."
            }
          end

          report_progress(6, 'FAST PACK nuk u gjet. Po lexohet struktura e plotë për SMART SYNC…')
          files = collect_drive_files(folder_id, '', {}, resource_key: resource_key)
          remote_files = files.reject { |item| fast_archive_item?(item) }
          total = remote_files.length

          if total.zero?
            report_progress(100, 'Folderi online është bosh; nuk ka fajlla për update.', current: 0, total: 0)
            return { ok: true, mode: 'google_drive_folder', downloaded: 0, skipped: 0, copied: 0, message: 'Folderi online është bosh.' }
          end

          changed, skipped = plan_smart_sync(remote_files, local_path, cache)
          if changed.empty?
            save_sync_cache(local_path, folder_id, remote_files)
            report_progress(100, "SMART SYNC: 0 shkarkime, #{skipped} fajlla pa ndryshime.", current: total, total: total)
            return {
              ok: true,
              mode: 'google_drive_smart_sync',
              downloaded: 0,
              skipped: skipped,
              copied: 0,
              message: "SMART SYNC: nuk ka ndryshime; #{skipped} fajlla u anashkaluan pa shkarkim."
            }
          end

          report_progress(8, "TURBO #{@workers}x: #{changed.length} ndryshime, #{skipped} fajlla pa ndryshime. Po shkarkohen paralelisht…", current: skipped, total: total)
          parallel_download_drive_files(changed, stage, total_remote: total, skipped: skipped, workers: @workers)

          report_progress(86, "Shkarkimi TURBO përfundoi. Po aplikohen vetëm #{changed.length} ndryshimet…", current: total, total: total)
          copied = merge_tree(stage, local_path, progress_from: 86, progress_to: 98)
          save_sync_cache(local_path, folder_id, remote_files)
          report_progress(100, "SMART SYNC përfundoi: #{copied} u përditësuan, #{skipped} u anashkaluan.", current: total, total: total)

          return {
            ok: true,
            mode: 'google_drive_smart_sync',
            downloaded: changed.length,
            skipped: skipped,
            copied: copied,
            workers: @workers,
            message: "TURBO Smart Sync: #{copied} fajlla u përditësuan; #{skipped} pa ndryshime nuk u shkarkuan."
          }
        end

        archive = File.join(tmp, 'library_update.zip')
        report_progress(5, 'Duke shkarkuar paketën e update-it…')
        drive_file_id = extract_google_drive_file_id(source_url) if source_url =~ /drive\.google\.com|docs\.google\.com/i
        if drive_file_id
          download_drive_file(drive_file_id, archive, resource_key: extract_resource_key(source_url)) do |received, expected|
            if expected.to_i > 0
              pct = 5 + ([received.to_f / expected.to_f, 1.0].min * 57).round
              report_progress(pct, "ZIP: #{format_mb(received)} / #{format_mb(expected)} MB")
            else
              report_progress(30, "ZIP: u shkarkuan #{format_mb(received)} MB…")
            end
          end
        else
          download_url_to_file(source_url, archive, progress: lambda do |received, expected|
            if expected.to_i > 0
              pct = 5 + ([received.to_f / expected.to_f, 1.0].min * 57).round
              report_progress(pct, "ZIP: #{format_mb(received)} / #{format_mb(expected)} MB")
            else
              report_progress(30, "ZIP: u shkarkuan #{format_mb(received)} MB…")
            end
          end)
        end

        report_progress(66, 'Paketa u shkarkua. Po verifikohet…')
        ensure_zip_archive!(archive)

        extracted = File.join(tmp, 'extracted')
        FileUtils.mkdir_p(extracted)
        report_progress(72, 'Po hapet paketa ZIP…')
        extract_archive(archive, extracted)

        source_root = archive_content_root(extracted, local_path)
        report_progress(84, 'Po kopjohen ndryshimet në bibliotekë…')
        copied = merge_tree(source_root, local_path, progress_from: 84, progress_to: 98)
        report_progress(100, "Update përfundoi: #{copied} fajlla u përditësuan.")

        {
          ok: true,
          mode: 'archive',
          copied: copied,
          message: "Update përfundoi: #{copied} fajlla u përditësuan në folderin lokal."
        }
      end
    end

    def download_plugin_rbz(source_url)
      source_url = source_url.to_s.strip
      raise 'URL e plugin-it nuk është caktuar.' if source_url.empty?

      dir = Dir.mktmpdir('armendi_plugin_update_')
      rbz = File.join(dir, 'ARMENDI_LIBRARY_STUDIO_PRO_UPDATE.rbz')
      chosen_name = File.basename(rbz)
      expected_sha = nil
      report_progress(2, 'Po kontrollohet burimi i RBZ-së…')

      if google_drive_folder_url?(source_url)
        folder_id = extract_google_drive_folder_id(source_url)
        resource_key = extract_resource_key(source_url)
        report_progress(7, 'Po lexohet folderi Google Drive dhe versionet RBZ…')
        all_items = collect_drive_files(folder_id, '', {}, resource_key: resource_key)
        candidates = all_items.select { |item| item[:name].to_s.downcase.end_with?('.rbz') }
        raise 'Në folderin Google Drive nuk u gjet asnjë fajll .RBZ.' if candidates.empty?

        chosen = candidates.max_by { |item| natural_version_key(item[:name]) }
        chosen_name = chosen[:name].to_s
        report_progress(14, "U gjet #{chosen_name}. Po fillon shkarkimi…", file: chosen_name)
        download_drive_file(chosen[:id], rbz, resource_key: chosen[:resource_key]) do |received, expected|
          if expected.to_i > 0
            frac = [received.to_f / expected.to_f, 1.0].min
            pct = 14 + (frac * 56).round
            report_progress(pct, "RBZ: #{format_mb(received)} / #{format_mb(expected)} MB", current: received, total: expected, file: chosen_name)
          else
            report_progress(38, "RBZ: u shkarkuan #{format_mb(received)} MB…", current: received, file: chosen_name)
          end
        end

        checksum_item = find_checksum_item(all_items, chosen_name)
        if checksum_item
          report_progress(73, 'Po shkarkohet checksum SHA256…', file: checksum_item[:name].to_s)
          checksum_path = File.join(dir, 'expected.sha256')
          download_drive_file(checksum_item[:id], checksum_path, resource_key: checksum_item[:resource_key])
          expected_sha = parse_expected_sha(File.read(checksum_path, encoding: 'UTF-8'), chosen_name)
        end
      else
        report_progress(10, 'Po përgatitet URL direkte e RBZ-së…')
        drive_file_id = extract_google_drive_file_id(source_url) if source_url =~ /drive\.google\.com|docs\.google\.com/i
        if drive_file_id
          chosen_name = File.basename(URI.parse(source_url).path.to_s) rescue chosen_name
          download_drive_file(drive_file_id, rbz, resource_key: extract_resource_key(source_url)) do |received, expected|
            if expected.to_i > 0
              frac = [received.to_f / expected.to_f, 1.0].min
              report_progress(14 + (frac * 56).round, "RBZ: #{format_mb(received)} / #{format_mb(expected)} MB", current: received, total: expected)
            else
              report_progress(38, "RBZ: u shkarkuan #{format_mb(received)} MB…", current: received)
            end
          end
        else
          download_url_to_file(source_url, rbz, progress: proc do |received, expected|
            if expected.to_i > 0
              frac = [received.to_f / expected.to_f, 1.0].min
              report_progress(14 + (frac * 56).round, "RBZ: #{format_mb(received)} / #{format_mb(expected)} MB", current: received, total: expected)
            else
              report_progress(38, "RBZ: u shkarkuan #{format_mb(received)} MB…", current: received)
            end
          end)
        end
      end

      report_progress(78, 'Shkarkimi përfundoi. Po verifikohet arkiva RBZ…')
      ensure_zip_archive!(rbz)
      report_progress(86, 'Arkiva është valide. Po llogaritet SHA256…')
      sha = Digest::SHA256.file(rbz).hexdigest
      if expected_sha && !expected_sha.empty? && sha.downcase != expected_sha.downcase
        raise "Checksum SHA256 nuk përputhet. Pritej #{expected_sha}, u mor #{sha}. Update u ndal për siguri."
      end
      report_progress(92, expected_sha.to_s.empty? ? 'RBZ u verifikua. Gati për instalim…' : 'RBZ + SHA256 u verifikuan. Gati për instalim…')
      @last_plugin_info = {
        filename: chosen_name,
        version: version_from_name(chosen_name),
        sha256: sha,
        checksum_verified: !expected_sha.to_s.empty?,
        size_bytes: File.size(rbz)
      }
      [rbz, dir]
    rescue
      report_progress(0, 'Update RBZ dështoi gjatë përgatitjes.') rescue nil
      FileUtils.rm_rf(dir) if defined?(dir) && dir && Dir.exist?(dir)
      raise
    end

    def inspect_plugin_update(source_url, current_version: nil)
      source_url = source_url.to_s.strip
      raise 'URL e plugin-it nuk është caktuar.' if source_url.empty?
      if google_drive_folder_url?(source_url)
        folder_id = extract_google_drive_folder_id(source_url)
        resource_key = extract_resource_key(source_url)
        items = collect_drive_files(folder_id, '', {}, resource_key: resource_key)
        candidates = items.select { |item| item[:name].to_s.downcase.end_with?('.rbz') }
        raise 'Në folder nuk u gjet asnjë RBZ.' if candidates.empty?
        chosen = candidates.max_by { |item| natural_version_key(item[:name]) }
        latest = version_from_name(chosen[:name])
        checksum_available = !find_checksum_item(items, chosen[:name]).nil?
        changelog = read_optional_changelog(items)
        newer = current_version.to_s.empty? || compare_versions(latest, current_version.to_s) > 0
        return {
          ok: true,
          current_version: current_version.to_s,
          online_version: latest,
          filename: chosen[:name].to_s,
          checksum_available: checksum_available,
          changelog: changelog,
          update_available: newer,
          message: newer ? "KEMI UPDATE TË RI: v#{latest}." : "NUK KA VERSION TË RI. Versioni aktiv v#{current_version}; më i riu në folder v#{latest}."
        }
      end
      { ok: true, current_version: current_version.to_s, online_version: '', filename: '', checksum_available: false, update_available: true, message: 'URL direkte: versioni kontrollohet gjatë shkarkimit.' }
    end

    # Downloads the latest text file from a public Google Drive folder whose
    # name matches +name_pattern+. Used by the signed license-control channel.
    # Returns [text, metadata].
    def fetch_latest_text_from_drive_folder(folder_url, name_pattern)
      source_url = folder_url.to_s.strip
      raise 'URL e Google Drive folderit mungon.' if source_url.empty?
      raise 'URL duhet të jetë Google Drive folder publik.' unless google_drive_folder_url?(source_url)

      folder_id = extract_google_drive_folder_id(source_url)
      resource_key = extract_resource_key(source_url)
      items = collect_drive_files(folder_id, '', {}, resource_key: resource_key)
      candidates = items.select { |item| item[:name].to_s.match?(name_pattern) }
      raise 'Nuk u gjet fajlli i kontrollit të licencave në Google Drive.' if candidates.empty?

      chosen = candidates.max_by { |item| natural_version_key(item[:name].to_s) }
      Dir.mktmpdir('armendi_license_control_') do |tmp|
        path = File.join(tmp, sanitize_filename(chosen[:name], 'ARMENDI_LICENSE_CONTROL.json'))
        download_drive_file(chosen[:id], path, resource_key: chosen[:resource_key])
        text = File.read(path, encoding: 'UTF-8')
        return [text, { filename: chosen[:name].to_s, id: chosen[:id].to_s }]
      end
    end


    private

    def report_progress(percent, message = nil, current: nil, total: nil, file: nil)
      return unless @progress_callback

      value = [[percent.to_i, 0].max, 100].min
      payload = { percent: value }
      payload[:message] = message.to_s unless message.to_s.empty?
      payload[:current] = current unless current.nil?
      payload[:total] = total unless total.nil?
      payload[:file] = file.to_s unless file.to_s.empty?

      @progress_callback.call(payload)
    rescue
      # Progresi vizual nuk duhet ta ndërpresë update-in real.
      nil
    end

    def google_drive_folder_url?(url)
      !!(url =~ %r{https?://drive\.google\.com/(?:drive/)?(?:u/\d+/)?folders/[-\w]+}i) ||
        !!(url =~ %r{https?://drive\.google\.com/drive/(?:u/\d+/)?folders/[-\w]+}i)
    end

    def extract_google_drive_folder_id(url)
      match = url.match(%r{/folders/([-\w]+)}i)
      match && match[1]
    end

    def extract_google_drive_file_id(url)
      patterns = [
        %r{/file/d/([-\w]+)}i,
        /[?&]id=([-\w]+)/i,
        %r{/d/([-\w]+)}i
      ]
      patterns.each do |pattern|
        m = url.match(pattern)
        return m[1] if m
      end
      nil
    end

    def extract_resource_key(url)
      uri = URI.parse(url.to_s)
      params = CGI.parse(uri.query.to_s)
      key = Array(params['resourcekey']).first.to_s.strip
      key.empty? ? nil : key
    rescue URI::InvalidURIError
      nil
    end

    def normalize_download_url(url)
      return url unless url =~ /google\.com/i
      return url if google_drive_folder_url?(url)

      id = extract_google_drive_file_id(url)
      return url if id.to_s.empty?
      resource_key = extract_resource_key(url)
      build_drive_download_urls(id, resource_key).first
    end

    def build_drive_download_urls(file_id, resource_key = nil)
      encoded_id = URI.encode_www_form_component(file_id.to_s)
      rk = resource_key.to_s.empty? ? '' : "&resourcekey=#{URI.encode_www_form_component(resource_key.to_s)}"
      [
        "https://drive.usercontent.google.com/download?id=#{encoded_id}&export=download&confirm=t#{rk}",
        "https://drive.google.com/uc?export=download&id=#{encoded_id}&confirm=t#{rk}",
        "https://drive.google.com/uc?id=#{encoded_id}&export=download#{rk}"
      ]
    end

    def download_drive_file(file_id, destination, resource_key: nil, &progress)
      errors = []
      build_drive_download_urls(file_id, resource_key).each do |url|
        begin
          download_url_to_file(url, destination, normalize: false, progress: progress)
          return destination
        rescue => e
          errors << e.message
        end
      end
      raise "Google Drive nuk e lejoi shkarkimin e fajllit. #{drive_permission_help} Detaje: #{errors.uniq.join(' | ')}"
    end

    def download_drive_folder(folder_id, destination, stats:, visited: {}, resource_key: nil)
      raise 'U zbulua një cikël në strukturën e Google Drive.' if visited[folder_id]
      visited[folder_id] = true

      folder_name, children = read_drive_folder(folder_id, resource_key: resource_key)
      stats[:folders] += 1

      children.each do |child|
        name = sanitize_filename(child[:name], child[:id])
        if child[:folder]
          child_dir = safe_join(destination, name)
          FileUtils.mkdir_p(child_dir)
          download_drive_folder(
            child[:id],
            child_dir,
            stats: stats,
            visited: visited,
            resource_key: child[:resource_key]
          )
        else
          target = safe_join(destination, name)
          FileUtils.mkdir_p(File.dirname(target))
          download_drive_file(child[:id], target, resource_key: child[:resource_key])
          stats[:files] += 1
        end
      end

      visited.delete(folder_id)
      folder_name
    end

    def collect_drive_files(folder_id, prefix = '', visited = {}, resource_key: nil)
      raise 'U zbulua një cikël në strukturën e Google Drive.' if visited[folder_id]
      visited[folder_id] = true
      _name, children = read_drive_folder(folder_id, resource_key: resource_key)
      items = []
      children.each do |child|
        child_name = sanitize_filename(child[:name], child[:id])
        if child[:folder]
          child_prefix = prefix.empty? ? child_name : File.join(prefix, child_name)
          items.concat(
            collect_drive_files(
              child[:id],
              child_prefix,
              visited,
              resource_key: child[:resource_key]
            )
          )
        else
          path = prefix.empty? ? child_name : File.join(prefix, child_name)
          items << {
            id: child[:id],
            name: child_name,
            path: path,
            resource_key: child[:resource_key]
          }
        end
      end
      visited.delete(folder_id)
      items
    end

    def fast_archive_item?(item)
      return false unless item
      path = item[:path].to_s.tr('\\', '/')
      File.dirname(path) == '.' && File.basename(path).match?(FAST_ARCHIVE_PATTERN)
    end

    def choose_fast_archive(items)
      candidates = Array(items).select { |item| fast_archive_item?(item) }
      candidates.max_by { |item| natural_version_key(item[:name]) }
    end

    def sync_cache_path(local_path)
      File.join(local_path, SYNC_CACHE_NAME)
    end

    def load_sync_cache(local_path, folder_id)
      path = sync_cache_path(local_path)
      return {} unless File.file?(path)
      data = JSON.parse(File.read(path, encoding: 'UTF-8')) rescue {}
      return {} unless data.is_a?(Hash)
      return {} unless data['folder_id'].to_s == folder_id.to_s
      data
    rescue
      {}
    end

    def save_sync_cache(local_path, folder_id, files, fast_pack: nil)
      data = {
        'version' => 2,
        'folder_id' => folder_id.to_s,
        'updated_at' => Time.now.utc.iso8601,
        'files' => {}
      }
      Array(files).each do |item|
        key = item[:path].to_s.tr('\\', '/')
        data['files'][key] = {
          'id' => item[:id].to_s,
          'resource_key' => item[:resource_key].to_s
        }
      end
      if fast_pack
        data['fast_pack'] = {
          'id' => fast_pack[:id].to_s,
          'name' => fast_pack[:name].to_s
        }
      end
      path = sync_cache_path(local_path)
      tmp = "#{path}.tmp"
      File.write(tmp, JSON.pretty_generate(data))
      FileUtils.mv(tmp, path, force: true)
      true
    rescue
      false
    ensure
      FileUtils.rm_f(tmp) if defined?(tmp) && tmp && File.exist?(tmp)
    end

    def all_cached_files_present?(local_path, cache)
      files = cache['files']
      return false unless files.is_a?(Hash)
      if files.empty?
        return Dir.glob(File.join(local_path, '**', '*')).any? { |p| File.file?(p) && File.basename(p) != SYNC_CACHE_NAME }
      end
      files.keys.all? { |rel| File.file?(safe_join(local_path, rel)) }
    rescue
      false
    end

    def plan_smart_sync(files, local_path, cache)
      return [Array(files), 0] unless @smart_sync
      cached_files = cache['files'].is_a?(Hash) ? cache['files'] : {}
      changed = []
      skipped = 0
      Array(files).each do |item|
        key = item[:path].to_s.tr('\\', '/')
        previous = cached_files[key]
        local_file = safe_join(local_path, item[:path])
        unchanged = previous.is_a?(Hash) && previous['id'].to_s == item[:id].to_s && File.file?(local_file)
        if unchanged
          skipped += 1
        else
          changed << item
        end
      end
      [changed, skipped]
    end

    def parallel_download_drive_files(items, stage, total_remote:, skipped:, workers: DEFAULT_WORKERS)
      queue = Queue.new
      Array(items).each { |item| queue << item }
      worker_count = [[workers.to_i, 1].max, [items.length, 1].max].min
      mutex = Mutex.new
      completed = 0
      errors = []
      started = Process.clock_gettime(Process::CLOCK_MONOTONIC)

      threads = Array.new(worker_count) do
        Thread.new do
          loop do
            item = begin
              queue.pop(true)
            rescue ThreadError
              nil
            end
            break unless item

            begin
              target = safe_join(stage, item[:path])
              FileUtils.mkdir_p(File.dirname(target))
              download_drive_file(item[:id], target, resource_key: item[:resource_key])
              snapshot = nil
              mutex.synchronize do
                completed += 1
                elapsed = [Process.clock_gettime(Process::CLOCK_MONOTONIC) - started, 0.01].max
                rate = completed / elapsed
                remaining = items.length - completed
                eta = rate > 0 ? (remaining / rate) : 0
                snapshot = [completed, rate, eta]
              end
              done, rate, eta = snapshot
              logical_current = [skipped.to_i + done, total_remote.to_i].min
              pct = 8 + ((done.to_f / items.length) * 74).round
              report_progress(
                [pct, 82].min,
                "TURBO #{worker_count}x • #{done}/#{items.length} ndryshime • #{format_rate(rate)} • ETA #{format_eta(eta)} • #{item[:name]}",
                current: logical_current,
                total: total_remote,
                file: item[:name]
              )
            rescue => e
              mutex.synchronize { errors << "#{item[:path]}: #{e.message}" }
            end
          end
        end
      end
      threads.each(&:join)
      unless errors.empty?
        sample = errors.first(5).join(' | ')
        more = errors.length > 5 ? " | +#{errors.length - 5} gabime tjera" : ''
        raise "TURBO download dështoi për #{errors.length} fajlla. #{sample}#{more}"
      end
      completed
    end

    def format_rate(rate)
      rate = rate.to_f
      rate >= 1.0 ? format('%.1f fajlla/s', rate) : format('%.1f s/fajll', rate > 0 ? 1.0 / rate : 0)
    end

    def format_eta(seconds)
      sec = [seconds.to_i, 0].max
      return "#{sec}s" if sec < 60
      min = sec / 60
      return "#{min}m #{sec % 60}s" if min < 60
      "#{min / 60}h #{min % 60}m"
    end

    def format_mb(bytes)
      format('%.1f', bytes.to_f / (1024.0 * 1024.0))
    end

    def read_optional_changelog(items)
      item = items.find do |entry|
        name = entry[:name].to_s.downcase
        name == 'changelog.txt' || name == 'changes.txt' || name == 'release_notes.txt'
      end
      return '' unless item
      Dir.mktmpdir('armendi_changelog_') do |dir|
        path = File.join(dir, 'CHANGELOG.txt')
        download_drive_file(item[:id], path, resource_key: item[:resource_key])
        text = File.read(path, encoding: 'UTF-8').to_s
        text[0, 2400]
      end
    rescue
      ''
    end

    def find_checksum_item(items, rbz_name)
      names = ["#{rbz_name}.sha256", "#{File.basename(rbz_name, '.rbz')}.sha256", 'SHA256SUMS.txt', 'sha256sums.txt']
      items.find { |item| names.any? { |n| item[:name].to_s.casecmp(n).zero? } }
    end

    def parse_expected_sha(text, rbz_name)
      text.to_s.each_line do |line|
        next if line.strip.empty?
        if (m = line.match(/\b([a-fA-F0-9]{64})\b(?:\s+\*?(.+))?/))
          filename = m[2].to_s.strip
          return m[1] if filename.empty? || File.basename(filename).casecmp(File.basename(rbz_name)).zero?
        end
      end
      nil
    end

    def version_parts_from_name(name)
      base = File.basename(name.to_s)
      # 1) Prioritet absolut forma me prefiks V: ..._v5_6_11_..., v5.6.11, v5-6-11.
      # Kjo shmang që një datë si 2026_08_27 të merret gabimisht si version.
      m = base.match(/(?:^|[^0-9A-Za-z])v(\d+)[._-](\d+)[._-](\d+)(?:[._-](\d+))?(?=$|[^0-9])/i)
      # 2) Fallback vetëm kur emri nuk ka fare version me V.
      m ||= base.match(/(?:^|[^0-9A-Za-z])(\d+)[._-](\d+)[._-](\d+)(?:[._-](\d+))?(?=$|[^0-9])/)
      return [] unless m
      [m[1], m[2], m[3], m[4]].compact.map(&:to_i)
    end

    def version_from_name(name)
      nums = version_parts_from_name(name)
      nums.empty? ? '0.0.0' : nums.join('.')
    end

    def compare_versions(a, b)
      aa = a.to_s.scan(/\d+/).map(&:to_i)
      bb = b.to_s.scan(/\d+/).map(&:to_i)
      n = [aa.length, bb.length, 3].max
      (0...n).each do |i|
        cmp = (aa[i] || 0) <=> (bb[i] || 0)
        return cmp unless cmp.zero?
      end
      0
    end

    def natural_version_key(name)
      nums = version_parts_from_name(name)
      nums = [0, 0, 0] if nums.empty?
      nums = nums.first(8) + Array.new([8 - nums.length, 0].max, 0)
      nums + [name.to_s.downcase]
    end

    def read_drive_folder(folder_id, resource_key: nil)
      encoded_id = URI.encode_www_form_component(folder_id.to_s)
      rk = resource_key.to_s.empty? ? '' : "&resourcekey=#{URI.encode_www_form_component(resource_key.to_s)}"

      # Different Google sessions/regions can behave differently. Try the same
      # browser-compatible variants used by successful public-folder tools.
      urls = [
        "https://drive.google.com/u/0/embeddedfolderview?id=#{encoded_id}#{rk}#list",
        "https://drive.google.com/embeddedfolderview?id=#{encoded_id}#{rk}#list",
        "https://drive.google.com/u/0/embeddedfolderview?id=#{encoded_id}#{rk}#grid",
        "https://drive.google.com/embeddedfolderview?id=#{encoded_id}#{rk}#grid"
      ].uniq

      errors = []
      urls.each do |url|
        begin
          html = fetch_text(url)
          parsed = parse_drive_folder_html(html)
          return parsed if parsed
          errors << 'faqja u hap, por struktura e folderit nuk u lexua'
        rescue => e
          errors << e.message
        end
      end

      raise "Google Drive nuk e lejoi leximin e folderit (ID #{folder_id}). #{drive_permission_help} Detaje: #{errors.uniq.join(' | ')}"
    end

    def parse_drive_folder_html(html)
      title = html[/<title[^>]*>(.*?)<\/title>/im, 1]
      folder_name = clean_html_text(title.to_s)
      return nil if folder_name.empty?

      children = []
      html.scan(/<a\b([^>]*)href=["']([^"']+)["']([^>]*)>(.*?)<\/a>/im) do |_before, href, _after, body|
        href = CGI.unescapeHTML(href.to_s)
        name = clean_html_text(body.to_s)
        next if name.empty?

        resource_key = extract_resource_key(href)
        if (m = href.match(%r{https://drive\.google\.com/file/d/([-\w]{10,})/view}i))
          children << { id: m[1], name: name, folder: false, resource_key: resource_key }
        elsif (m = href.match(%r{https://docs\.google\.com/\w+/d/([-\w]{10,})/}i))
          children << { id: m[1], name: name, folder: false, resource_key: resource_key }
        elsif (m = href.match(%r{https://drive\.google\.com/drive/(?:u/\d+/)?folders/([-\w]{10,})}i))
          children << { id: m[1], name: name, folder: true, resource_key: resource_key }
        end
      end

      seen = {}
      children = children.select do |child|
        key = "#{child[:folder] ? 'd' : 'f'}:#{child[:id]}"
        next false if seen[key]
        seen[key] = true
        true
      end

      if children.empty? && html =~ /(request access|sign in|you need access|access denied|unauthorized)/i
        raise "Nuk ka qasje publike në këtë Google Drive folder. #{drive_permission_help}"
      end

      [folder_name, children]
    end

    def drive_permission_help
      "Te Google Drive hape Share → General access → 'Anyone with the link' → Viewer. Pastaj kopjo përsëri linkun e folderit."
    end

    def fetch_text(url)
      buffer = String.new(encoding: Encoding::BINARY)
      request(url, redirects_left: MAX_REDIRECTS) do |response|
        response.read_body { |chunk| buffer << chunk }
      end
      buffer.force_encoding('UTF-8')
      buffer.encode('UTF-8', invalid: :replace, undef: :replace, replace: '')
    end

    def download_url_to_file(url, destination, normalize: true, progress: nil)
      normalized = normalize ? normalize_download_url(url) : url
      FileUtils.mkdir_p(File.dirname(destination))
      tmp = "#{destination}.part"
      FileUtils.rm_f(tmp)

      content_type = nil
      received = 0
      File.open(tmp, 'wb') do |file|
        request(normalized, redirects_left: MAX_REDIRECTS) do |response|
          content_type = response['content-type'].to_s.downcase
          expected = response['content-length'].to_i
          response.read_body do |chunk|
            file.write(chunk)
            received += chunk.bytesize
            progress.call(received, expected) if progress
          end
        end
      end

      if File.size(tmp).zero?
        FileUtils.rm_f(tmp)
        raise 'Serveri ktheu një fajll bosh.'
      end

      head = File.open(tmp, 'rb') { |f| f.read(65_536).to_s }
      if content_type.include?('text/html') || head =~ /<html|<!doctype html/i
        # Some Drive downloads return a confirmation form. Try to resolve it
        # before giving up.
        retry_url = extract_drive_confirmation_url(head, normalized)
        if retry_url && retry_url != normalized
          FileUtils.rm_f(tmp)
          return download_url_to_file(retry_url, destination, normalize: false, progress: progress)
        end

        FileUtils.rm_f(tmp)
        raise "URL nuk dha fajll për shkarkim. #{drive_permission_help}"
      end

      FileUtils.mv(tmp, destination)
      destination
    ensure
      FileUtils.rm_f(tmp) if defined?(tmp) && tmp && File.exist?(tmp)
    end

    def extract_drive_confirmation_url(html, base_url)
      body = html.to_s
      action = body[/<form[^>]+(?:id=["']downloadForm["'][^>]*)?action=["']([^"']+)["']/im, 1]
      return nil if action.to_s.empty?

      action = CGI.unescapeHTML(action)
      params = {}
      body.scan(/<input[^>]+name=["']([^"']+)["'][^>]+value=["']([^"']*)["']/im) do |name, value|
        params[CGI.unescapeHTML(name)] = CGI.unescapeHTML(value)
      end
      uri = URI.join(base_url, action)
      existing = CGI.parse(uri.query.to_s)
      params.each { |k, v| existing[k] = [v] }
      uri.query = URI.encode_www_form(existing.flat_map { |k, values| Array(values).map { |v| [k, v] } })
      uri.to_s
    rescue
      nil
    end

    def request(url, redirects_left:, retries_left: MAX_HTTP_RETRIES, &block)
      raise 'Shumë ridrejtime gjatë shkarkimit.' if redirects_left < 0

      uri = URI.parse(url)
      raise 'Lejohen vetëm URL http/https.' unless %w[http https].include?(uri.scheme)

      http = Net::HTTP.new(uri.host, uri.port)
      http.use_ssl = (uri.scheme == 'https')
      http.open_timeout = 25
      http.read_timeout = 240

      req = Net::HTTP::Get.new(uri.request_uri)
      req['User-Agent'] = USER_AGENT
      req['Accept'] = 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8'
      req['Accept-Language'] = 'en-US,en;q=0.9,sq;q=0.8'
      req['Cache-Control'] = 'no-cache'
      req['Pragma'] = 'no-cache'
      req['Referer'] = 'https://drive.google.com/' if uri.host.to_s.include?('google')
      cookie = cookie_header
      req['Cookie'] = cookie unless cookie.empty?

      http.request(req) do |response|
        store_cookies(response)
        case response
        when Net::HTTPSuccess
          return block.call(response)
        when Net::HTTPRedirection
          location = response['location']
          raise 'Serveri dha redirect pa adresë.' if location.to_s.empty?
          next_uri = URI.join(uri.to_s, location).to_s
          return request(next_uri, redirects_left: redirects_left - 1, retries_left: retries_left, &block)
        when Net::HTTPTooManyRequests, Net::HTTPInternalServerError, Net::HTTPBadGateway, Net::HTTPServiceUnavailable, Net::HTTPGatewayTimeOut
          if retries_left > 0
            retry_after = response['retry-after'].to_i
            wait = retry_after > 0 ? [retry_after, 10].min : (MAX_HTTP_RETRIES - retries_left + 1)
            sleep(wait)
            return request(url, redirects_left: redirects_left, retries_left: retries_left - 1, &block)
          end
          raise "Shkarkimi dështoi (HTTP #{response.code}) pas retry."
        else
          raise "Shkarkimi dështoi (HTTP #{response.code})."
        end
      end
    rescue URI::InvalidURIError
      raise 'URL nuk është valide.'
    rescue SocketError, IOError, SystemCallError, Timeout::Error => e
      raise "Gabim rrjeti: #{e.message}"
    end

    def store_cookies(response)
      @cookie_mutex.synchronize do
        Array(response.get_fields('set-cookie')).each do |cookie_line|
          cookie = cookie_line.to_s.split(';', 2).first
          key, value = cookie.split('=', 2)
          @cookies[key] = value if key && value
        end
      end
    end

    def cookie_header
      @cookie_mutex.synchronize { @cookies.map { |k, v| "#{k}=#{v}" }.join('; ') }
    end

    def clean_html_text(value)
      text = value.to_s.gsub(/<[^>]+>/m, '')
      CGI.unescapeHTML(text).gsub(/\s+/, ' ').strip
    end

    def sanitize_filename(name, fallback = 'item')
      value = name.to_s.encode('UTF-8', invalid: :replace, undef: :replace, replace: '')
      value = value.gsub(/[<>:"\\\/|?*\x00-\x1F]/, '_')
      value = value.gsub(/\A\.+|\.+\z/, '').strip
      value = value.gsub(/[\. ]+\z/, '')
      value = fallback.to_s if value.empty? || value == '.' || value == '..'
      value[0, 180]
    end

    def safe_join(root, child)
      root_abs = File.expand_path(root)
      full = File.expand_path(File.join(root_abs, child))
      prefix = root_abs.end_with?(File::SEPARATOR) ? root_abs : "#{root_abs}#{File::SEPARATOR}"
      raise 'Emër i pasigurt në paketën e update-it.' unless full == root_abs || full.start_with?(prefix)
      full
    end

    def ensure_zip_archive!(path)
      signature = File.open(path, 'rb') { |f| f.read(4) }
      valid = signature && (signature.start_with?("PK\x03\x04") || signature.start_with?("PK\x05\x06") || signature.start_with?("PK\x07\x08"))
      raise 'Fajlli i shkarkuar nuk është ZIP/RBZ valid.' unless valid
    end

    def extract_archive(archive, destination)
      if RUBY_PLATFORM =~ /mswin|mingw|cygwin/i
        # Windows 10/11 ships bsdtar and it is substantially faster than
        # PowerShell Expand-Archive for libraries with thousands of files.
        ok = system('tar.exe', '-xf', archive, '-C', destination)
        unless ok
          ps_archive = archive.gsub("'", "''")
          ps_dest = destination.gsub("'", "''")
          command = "Expand-Archive -LiteralPath '#{ps_archive}' -DestinationPath '#{ps_dest}' -Force"
          ok = system('powershell.exe', '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', command)
        end
        raise 'Nuk u arrit të hapej ZIP-i i bibliotekës.' unless ok
      else
        ok = system('unzip', '-o', archive, '-d', destination)
        raise 'Nuk u arrit të hapej ZIP-i i bibliotekës.' unless ok
      end
    end

    def archive_content_root(extracted, local_path = nil)
      entries = Dir.children(extracted).reject { |name| name.start_with?('.') }
      if entries.length == 1
        only_name = entries.first
        only = File.join(extracted, only_name)
        if File.directory?(only)
          local_name = File.basename(File.expand_path(local_path.to_s)).downcase rescue ''
          wrapper = only_name.to_s.downcase
          # Strip a wrapper only when it clearly represents the library itself.
          # Do not strip an arbitrary single category folder such as "KOLONA".
          return only if !local_name.empty? && wrapper == local_name
          return only if wrapper =~ /\A(?:armendi_)?(?:library|biblioteka|update|fast_update)(?:[_\-. ].*)?\z/i
        end
      end
      extracted
    end

    def atomic_replace_file(source, destination)
      dir = File.dirname(destination)
      FileUtils.mkdir_p(dir)
      tmp = File.join(dir, ".#{File.basename(destination)}.armendi_#{SecureRandom.hex(5)}.part")
      FileUtils.copy_file(source, tmp)
      # Removing the old path before rename is deliberate: if a FAST BACKUP
      # uses NTFS hard links, this preserves the old backup inode unchanged.
      FileUtils.rm_f(destination)
      File.rename(tmp, destination)
      destination
    ensure
      FileUtils.rm_f(tmp) if defined?(tmp) && tmp && File.exist?(tmp)
    end

    def merge_tree(source, destination, progress_from: nil, progress_to: nil)
      copied = 0
      FileUtils.mkdir_p(destination)

      entries = Dir.glob(File.join(source, '**', '*'), File::FNM_DOTMATCH)
      files = entries.select { |src| File.file?(src) }
      total_files = files.length
      processed_files = 0

      entries.each do |src|
        rel = src.sub(/\A#{Regexp.escape(source)}[\\\/]?/, '')
        next if rel.empty? || rel == '.' || rel == '..'
        next if rel.split(/[\\\/]/).any? { |part| part == '.' || part == '..' }

        dest = File.join(destination, rel)
        if File.directory?(src)
          FileUtils.mkdir_p(dest)
        elsif File.file?(src)
          FileUtils.mkdir_p(File.dirname(dest))
          atomic_replace_file(src, dest)
          copied += 1
          processed_files += 1

          if progress_from && progress_to
            span = progress_to.to_i - progress_from.to_i
            fraction = total_files.zero? ? 1.0 : (processed_files.to_f / total_files)
            pct = progress_from.to_i + (span * fraction).round
            report_progress(
              pct,
              "Po aplikohen fajllat #{processed_files}/#{total_files}…",
              current: processed_files,
              total: total_files,
              file: File.basename(src)
            )
          end
        end
      end
      copied
    end
  end
end
