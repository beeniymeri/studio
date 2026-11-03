# frozen_string_literal: true

#=============================================================================
# UsageManager
#
# Tracks how many times individual component or material files have been
# inserted or applied within SketchUp.  Each entry is keyed by the absolute
# file path of the item.  Counts are persisted to a JSON file on disk so
# that usage statistics persist across sessions.  This information can be
# surfaced in the UI to show popular items or simply provide feedback to
# the user.
#
# The manager normalises path separators to forward slashes to avoid
# duplicate keys on Windows where backslashes are common.
#=============================================================================

require 'json'
require 'fileutils'

module ArmendComponentFinder
  class UsageManager
    # @return [Hash<String, Integer>] mapping of normalised file paths to count
    attr_reader :counts

    # @param file_path [String] absolute path to the JSON storage file
    def initialize(file_path)
      @file_path = file_path
      @counts = {}
      load_counts
    end

    # Increments the usage count for the given file path.  Paths are
    # normalised to forward slashes to avoid duplicate keys.  After
    # incrementing the count the updated counts are saved to disk.
    #
    # @param path [String] absolute file path of the component or material
    def increment(path)
      key = normalise(path)
      @counts[key] = (@counts[key] || 0) + 1
      save_counts
    end

    # Returns the current usage count for the given path.  If the path has
    # not been used yet it returns 0.
    #
    # @param path [String] absolute file path
    # @return [Integer] usage count
    def count(path)
      key = normalise(path)
      @counts[key] || 0
    end

    private

    # Converts backslashes to forward slashes and collapses duplicate
    # separators.  This produces a consistent key for Windows and Unix.
    def normalise(path)
      path.to_s.tr('\\', '/').gsub(%r{/+}, '/')
    end

    # Loads the counts from the JSON file.  If the file does not exist
    # or cannot be parsed an empty hash is used.
    def load_counts
      if File.exist?(@file_path)
        begin
          data = JSON.parse(File.read(@file_path))
          # Ensure all values are integers
          @counts = data.transform_values { |v| v.to_i }
        rescue
          @counts = {}
        end
      else
        @counts = {}
      end
    end

    # Saves the current counts to the JSON file.  Directories are
    # created as necessary.  Errors are silently ignored.
    def save_counts
      begin
        dir = File.dirname(@file_path)
        FileUtils.mkdir_p(dir) unless Dir.exist?(dir)
        File.open(@file_path, 'w') do |f|
          f.write(JSON.pretty_generate(@counts))
        end
      rescue
        # ignore any filesystem errors
      end
    end
  end
end