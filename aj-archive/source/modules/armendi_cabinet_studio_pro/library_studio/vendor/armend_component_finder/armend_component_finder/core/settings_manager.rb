# frozen_string_literal: true

#=============================================================================
# SettingsManager
#
# Handles persistent configuration for the Armend Component Finder.  Settings
# are stored in a JSON file under the extension’s data directory.  Users can
# modify the list of component libraries and toggle features such as automatic
# scanning.  The manager provides safe defaults if the configuration file
# cannot be read.
#=============================================================================

require 'json'

module ArmendComponentFinder
  class SettingsManager
    # Default configuration.  Users can override these values via the
    # settings dialog.  Additional keys may be added in future versions.
    DEFAULT_SETTINGS = {
      'libraries' => [],
      'material_libraries' => [],
      'material_libraries_initialized' => false,
      'auto_scan' => false,
      'ui_theme' => 'midnight',
      'ui_lang' => 'sq',
      'start_mode' => 'components',
      'library_update_urls' => {},
      'plugin_update_url' => '',
      'performance_mode' => true,
      'backup_before_update' => true,
      'fast_backup' => true,
      'backup_retention' => 3,
      'turbo_update' => true,
      'turbo_workers' => 6,
      'admin_pin_hash' => '',
      'admin_mode_enabled' => false,
      'license_control_url' => '',
      'license_check_hours' => 6,
      'license_offline_grace_hours' => 72
    }.freeze

    # @param config_path [String] absolute path to the config JSON file
    def initialize(config_path)
      @config_path = config_path
      @data = DEFAULT_SETTINGS.dup
      load
    end

    # Reads configuration from disk.  If the file does not exist or is
    # malformed, defaults are used.  Any missing keys are filled in with
    # default values.
    def load
      if File.exist?(@config_path)
        begin
          json = File.read(@config_path)
          loaded = JSON.parse(json)
          # Merge to ensure defaults for missing keys
          @data = DEFAULT_SETTINGS.merge(loaded)
        rescue JSON::ParserError
          @data = DEFAULT_SETTINGS.dup
        end
      else
        @data = DEFAULT_SETTINGS.dup
      end
      # Normalise the libraries list
      @data['libraries'] = Array(@data['libraries'])
      @data['material_libraries'] = Array(@data['material_libraries']).map(&:to_s).reject(&:empty?).uniq
      @data['material_libraries_initialized'] = !!@data['material_libraries_initialized']
      @data['library_update_urls'] = @data['library_update_urls'].is_a?(Hash) ? @data['library_update_urls'] : {}
      @data['plugin_update_url'] = @data['plugin_update_url'].to_s
      @data['performance_mode'] = @data['performance_mode'] != false
      @data['backup_before_update'] = @data['backup_before_update'] != false
      @data['fast_backup'] = @data['fast_backup'] != false
      @data['backup_retention'] = [@data['backup_retention'].to_i, 1].max
      @data['turbo_update'] = @data['turbo_update'] != false
      @data['turbo_workers'] = [[@data['turbo_workers'].to_i, 1].max, 10].min
      @data['turbo_workers'] = 6 if @data['turbo_workers'] <= 0
      @data['admin_pin_hash'] = @data['admin_pin_hash'].to_s
      @data['admin_mode_enabled'] = !!@data['admin_mode_enabled']
      @data['license_control_url'] = @data['license_control_url'].to_s
      @data['license_check_hours'] = [@data['license_check_hours'].to_i, 1].max
      @data['license_offline_grace_hours'] = [@data['license_offline_grace_hours'].to_i, 1].max
    end

    # Writes the current configuration back to disk in a pretty printed
    # format.  Exceptions are allowed to propagate to the caller as they are
    # handled by the loader.
    def save
      File.open(@config_path, 'w') do |file|
        file.write(JSON.pretty_generate(@data))
      end
    end

    # Applies an update from the settings dialog.  Only recognised keys
    # are applied.  The updated configuration is not saved automatically;
    # callers should invoke ``save`` after calling this method.
    #
    # @param new_settings [Hash] keys and values to update
    def update(new_settings)
      if new_settings.is_a?(Hash)
        @data['libraries'] = Array(new_settings['libraries']).map(&:to_s) if new_settings.key?('libraries')
        if new_settings.key?('material_libraries')
          @data['material_libraries'] = Array(new_settings['material_libraries']).map(&:to_s).reject(&:empty?).uniq
          @data['material_libraries_initialized'] = true
        end
        if new_settings.key?('auto_scan')
          @data['auto_scan'] = !!new_settings['auto_scan']
        end
        @data['ui_theme'] = new_settings['ui_theme'].to_s if new_settings.key?('ui_theme')
        @data['ui_lang'] = new_settings['ui_lang'].to_s if new_settings.key?('ui_lang')
        @data['start_mode'] = new_settings['start_mode'].to_s if new_settings.key?('start_mode')
        if new_settings.key?('library_update_urls')
          urls = new_settings['library_update_urls'].is_a?(Hash) ? new_settings['library_update_urls'] : {}
          @data['library_update_urls'] = urls.each_with_object({}) do |(path, url), out|
            next if path.to_s.strip.empty?
            out[path.to_s] = url.to_s
          end
        end
        @data['plugin_update_url'] = new_settings['plugin_update_url'].to_s if new_settings.key?('plugin_update_url')
        @data['performance_mode'] = !!new_settings['performance_mode'] if new_settings.key?('performance_mode')
        @data['backup_before_update'] = !!new_settings['backup_before_update'] if new_settings.key?('backup_before_update')
        @data['fast_backup'] = !!new_settings['fast_backup'] if new_settings.key?('fast_backup')
        @data['backup_retention'] = [new_settings['backup_retention'].to_i, 1].max if new_settings.key?('backup_retention')
        @data['turbo_update'] = !!new_settings['turbo_update'] if new_settings.key?('turbo_update')
        @data['turbo_workers'] = [[new_settings['turbo_workers'].to_i, 1].max, 10].min if new_settings.key?('turbo_workers')
        @data['admin_pin_hash'] = new_settings['admin_pin_hash'].to_s if new_settings.key?('admin_pin_hash')
        @data['admin_mode_enabled'] = !!new_settings['admin_mode_enabled'] if new_settings.key?('admin_mode_enabled')
        @data['license_control_url'] = new_settings['license_control_url'].to_s if new_settings.key?('license_control_url')
        @data['license_check_hours'] = [new_settings['license_check_hours'].to_i, 1].max if new_settings.key?('license_check_hours')
        @data['license_offline_grace_hours'] = [new_settings['license_offline_grace_hours'].to_i, 1].max if new_settings.key?('license_offline_grace_hours')
      end
    end

    # Returns a copy of the configuration hash for use by callers.  Using
    # ``dup`` prevents accidental modification of internal state.
    def to_h
      @data.dup
    end

    # Convenience accessor for the library paths.
    #
    # @return [Array<String>] array of absolute paths
    def libraries
      @data['libraries']
    end

    # Folderë të dedikuar vetëm për bibliotekën e materialeve.
    # Në instalimet e vjetra, nëse kjo listë është bosh, Material Finder
    # përdor për kompatibilitet folderët e përgjithshëm `libraries`.
    def material_libraries
      list = Array(@data['material_libraries']).map(&:to_s).reject(&:empty?)
      return list if @data['material_libraries_initialized'] == true
      list.empty? ? Array(@data['libraries']).map(&:to_s).reject(&:empty?) : list
    end

    # Returns true if the automatic scan on startup is enabled.
    #
    # @return [Boolean]
    def auto_scan?
      @data['auto_scan'] == true
    end
  end
end
