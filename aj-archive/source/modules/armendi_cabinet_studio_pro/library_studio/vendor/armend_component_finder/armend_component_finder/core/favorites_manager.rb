# frozen_string_literal: true

#=============================================================================
# FavoritesManager
#
# Manages favourite components and custom collections.  Favourites allow the
# user to quickly access frequently used components.  Collections group
# components under a user chosen name (e.g. “Living Room Pack”).  Data is
# persisted in a JSON file stored in the extension’s data directory.
#=============================================================================

require 'json'

module ArmendComponentFinder
  class FavoritesManager
    DEFAULT_DATA = {
      'favorites'  => [],
      'collections' => {}
    }.freeze

    # @param file_path [String] path to favourites JSON file
    def initialize(file_path)
      @file_path = file_path
      @data = DEFAULT_DATA.dup
      load
    end

    # Load favourites and collections from disk.  If the file does not exist
    # defaults are used.  Any parse error results in resetting to defaults.
    def load
      if File.exist?(@file_path)
        begin
          json = File.read(@file_path)
          loaded = JSON.parse(json)
          @data = DEFAULT_DATA.merge(loaded)
        rescue JSON::ParserError
          @data = DEFAULT_DATA.dup
        end
      else
        @data = DEFAULT_DATA.dup
      end
      normalise
    end

    # Writes favourites and collections back to disk.
    def save
      File.open(@file_path, 'w') do |file|
        file.write(JSON.pretty_generate(@data))
      end
    end

    # Ensures internal arrays and hashes are of correct types.
    def normalise
      @data['favorites'] = Array(@data['favorites'])
      @data['collections'] = {} unless @data['collections'].is_a?(Hash)
    end

    # Toggle the favourite state of a component path.  Adds the path to the
    # favourites list if it wasn’t present, or removes it if it was.  Saves
    # changes and returns the new state.
    #
    # @param path [String] absolute component path
    # @return [Boolean] true if now favourited, false otherwise
    def toggle(path)
      path = path.to_s
      if @data['favorites'].include?(path)
        @data['favorites'].delete(path)
        state = false
      else
        @data['favorites'] << path
        state = true
      end
      save
      state
    end

    # Returns an array of favourited component paths.
    #
    # @return [Array<String>]
    def list
      @data['favorites'].dup
    end

    # Returns a hash of collections mapping collection names to arrays of paths.
    #
    # @return [Hash<String, Array<String>>]
    def collections
      @data['collections'].transform_values { |arr| Array(arr) }
    end

    # Adds or updates a collection with a set of component paths.
    #
    # @param name [String] name of the collection
    # @param paths [Array<String>] component paths to include
    def set_collection(name, paths)
      return if name.to_s.strip.empty?
      @data['collections'][name] = Array(paths)
      save
    end

    # Removes a collection by name.
    #
    # @param name [String]
    def remove_collection(name)
      @data['collections'].delete(name)
      save
    end
  end
end